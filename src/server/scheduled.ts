import { getAuthMode, isHostedAuthMode, usesBetterAuth } from "@/lib/auth-mode";
import { withPgClient } from "@/db";
import { logError } from "@/server/lib/logger";
import { withSpan } from "@/server/lib/tracing";
import { hasOperatorSecret } from "@/server/standalone/operator-auth";
import type { OpenSeoOAuthEnv } from "@/server/mcp/oauth-provider";

// Daily OAuth KV garbage collection; must match a trigger in wrangler.jsonc.
const MCP_OAUTH_PURGE_CRON = "17 3 * * *";

async function runCronTask<T>(
  task: string,
  fn: () => Promise<T>,
  swallow = false,
): Promise<T | undefined> {
  const startedAt = Date.now();
  try {
    return await withSpan(
      "cron.task",
      { "relay.cron.task": task },
      async (span) => {
        const result = await fn();
        span?.setAttribute("relay.duration_ms", Date.now() - startedAt);
        return result;
      },
    );
  } catch (err) {
    logError("cron.task.failed", err, {
      task,
      durationMs: Date.now() - startedAt,
    });
    if (swallow) return undefined;
    throw err;
  }
}

export async function runScheduledTasks(
  controller: ScheduledController,
  env: Env,
  purgeOAuthData: (oauthEnv: OpenSeoOAuthEnv) => Promise<unknown>,
): Promise<void> {
  // A legacy Docker import owns the database until it finishes.
  if (hasOperatorSecret()) {
    const { isLegacyImportActive } = await import("@/server/standalone/import");
    if (await isLegacyImportActive()) return;
  }
  // So does a move from a self-hosted install: a tracker that arrived
  // before its keywords would run half a check.
  if (getAuthMode(env.AUTH_MODE) === "everyapp") {
    const { EveryAppTransferReceiver } =
      await import("@/server/features/every-app-transfer/EveryAppTransferReceiver");
    if (await EveryAppTransferReceiver.isTransferRunning()) return;
  }
  if (controller.cron === MCP_OAUTH_PURGE_CRON) {
    const authMode = getAuthMode(env.AUTH_MODE);
    if (usesBetterAuth(authMode)) {
      await runCronTask("mcp_oauth_purge", async () => {
        const result = await purgeOAuthData(env as OpenSeoOAuthEnv);
        console.log("[mcp-oauth] purged expired OAuth data", result);
      });
    }
    if (isHostedAuthMode(authMode)) {
      await runCronTask(
        "dub_referral_sweep",
        async () => {
          const { sweepDubReferredOrganizations } =
            await import("@/server/referrals/dub");
          await sweepDubReferredOrganizations();
        },
        true,
      );
      await runCronTask(
        "google_retention_purge",
        async () => {
          const { purgeUnusedGoogleData } =
            await import("@/server/features/google/googleDataRetention");
          const purged = await withPgClient(() => purgeUnusedGoogleData());
          console.log("[retention] purged unused Google data", purged);
        },
        true,
      );
      // playbook-seam: AI visibility retention runs once daily instead of 288x/day on the 5-min cron
      await runCronTask(
        "ai_visibility_prune",
        async () => {
          const { pruneAiVisibility } =
            await import("@/server/features/ai-visibility/services/aiVisibilityRetention");
          await withPgClient(() => pruneAiVisibility());
        },
        true,
      );
      await runCronTask(
        "account_deletions",
        async () => {
          const { AccountDeletionService } =
            await import("@/server/account-deletion/AccountDeletionService");
          const result = await withPgClient(() =>
            AccountDeletionService.runDueDeletions(),
          );
          console.log("[account-deletion] daily run", result);
        },
        true,
      );
    }
    return;
  }

  let watchdogError: unknown;
  try {
    await runCronTask("reconcile_stale_audits", async () => {
      const { reconcileStaleAudits } =
        await import("@/server/features/audit/services/auditReconciler");
      await withPgClient(() => reconcileStaleAudits());
    });
  } catch (err) {
    watchdogError = err;
  }
  const checks = await Promise.allSettled([
    runCronTask("scheduled_rank_checks", () =>
      withPgClient(async () => {
        const { runScheduledRankChecks } =
          await import("@/server/features/rank-tracking/services/scheduledRankChecks");
        await runScheduledRankChecks(env);
      }),
    ),
    runCronTask("scheduled_ai_visibility", () =>
      withPgClient(async () => {
        const { runScheduledAiVisibility } =
          await import("@/server/features/ai-visibility/services/scheduledAiVisibility");
        await runScheduledAiVisibility();
      }),
    ),
    runCronTask("growth_cron", () =>
      withPgClient(async () => {
        const { runGrowthCron } =
          await import("@/server/features/growth/cronScheduler"); // playbook-seam
        await runGrowthCron(controller.scheduledTime);
      }),
    ),
    runCronTask("first_audit_emails", () =>
      withPgClient(async () => {
        const { sendFirstAuditEmails } =
          await import("@/server/features/audit/services/firstAuditEmails");
        await sendFirstAuditEmails();
      }),
    ),
    runCronTask("weekly_report_enqueue", () =>
      withPgClient(async () => {
        const { enqueueWeeklyReportWorkflow } =
          await import("@/server/features/weekly-report/sendWeeklyReports");
        await enqueueWeeklyReportWorkflow(env);
      }),
    ),
  ]);
  for (const result of checks)
    if (result.status === "rejected") throw result.reason;
  // oxlint-disable-next-line typescript/only-throw-error -- rethrows the caught value unchanged
  if (watchdogError) throw watchdogError;
}
