import { and, eq, isNull, lt, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { spendLedger } from "@/db/schema";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import type { CreditFeature } from "@/shared/billing-credit-features";
import {
  AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
  STANDARD_HOLD_TTL_MS as HOLD_TTL_MS,
} from "@/shared/billing";
import { AI_TRACKING_HOLD_TTL_MS } from "@/server/lib/dataforseo/ai-tracking-billing";
import {
  AI_TRACKING_LEDGER_FEATURE,
  RENDERING_HOLD_TTL_MS,
} from "./spendLedger";
import {
  finalizeHold,
  getUsageCreditsRemaining,
  trackUsageCreditSpend,
} from "./subscription";

// RFC-0009 5.4, debt 2: charges whose finalize failed, retried every 15
// minutes by the Trigger.dev task `spend-reconcile`.
const GRACE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 10;
const BATCH = 100;
const METERED_FEATURES = [
  "keyword_research",
  "domain_overview",
  "backlinks",
  "site_audit",
  "rank_tracking",
  "ai_citations",
  "ai_prompt_responses",
  "local_seo",
  "web_research",
] as const satisfies readonly CreditFeature[];
const creditFeatureOf = (feature: string | null): CreditFeature =>
  feature === AI_TRACKING_LEDGER_FEATURE
    ? "ai_prompt_responses"
    : (METERED_FEATURES.find((known) => known === feature) ?? "agent");

type Row = typeof spendLedger.$inferSelect;
// A rendering lock lives for the whole audit, and a queued AI visibility
// hold for the whole run, so their rows are neither released nor tracked
// while the lock can still be finalized.
const holdMsOf = (row: Pick<Row, "provider" | "feature">) =>
  row.provider === "rendering"
    ? RENDERING_HOLD_TTL_MS
    : row.feature === AI_TRACKING_LEDGER_FEATURE
      ? AI_TRACKING_HOLD_TTL_MS
      : HOLD_TTL_MS;
const LONG_HOLD_MS = Math.max(RENDERING_HOLD_TTL_MS, AI_TRACKING_HOLD_TTL_MS);

/**
 * Charges one failed settlement: the hold while it is valid, else a direct
 * track. ponytail: a crash between the track and the row update charges
 * again on the next run; Autumn track has no idempotency key.
 */
async function charge(row: Row, now: Date) {
  const credits = row.actualCredits ?? 0;
  const holdValid =
    row.holdLockId !== null &&
    now.getTime() - new Date(row.createdAt).getTime() < holdMsOf(row);
  if (holdValid && row.holdLockId) {
    const { landed, error } = await finalizeHold(
      {
        lockId: row.holdLockId,
        featureId: AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
        estimatedCredits: row.estimatedCredits,
        callIndexes: [],
      },
      credits,
      { ledgerId: row.id, reconciled: true },
    );
    if (!landed)
      throw error instanceof Error ? error : new Error("Finalize failed");
    return;
  }
  if (credits <= 0 || !row.costUsd) return;
  const { monthlyRemaining, topupRemaining } = await getUsageCreditsRemaining(
    row.organizationId,
  );
  await trackUsageCreditSpend({
    customer: {
      organizationId: row.organizationId,
      userId: row.actor,
      userEmail: "",
      projectId: row.projectId ?? undefined,
    },
    customerId: row.organizationId,
    creditFeature: creditFeatureOf(row.feature),
    costUsd: row.costUsd,
    monthlyRemaining,
    overdraft: { topupRemaining },
    properties: { provider: row.provider, ledgerId: row.id, reconciled: true },
  });
}

export async function reconcileSpend(now = new Date()) {
  const counts = { settled: 0, released: 0, failed: 0 };
  if (!(await isHostedServerAuthMode())) return counts;
  const staleSince = (holdMs: number) =>
    new Date(now.getTime() - holdMs - GRACE_MS).toISOString();
  const rows = await db
    .select()
    .from(spendLedger)
    .where(
      or(
        // Rows that stopped after 10 attempts wait for a person.
        and(
          eq(spendLedger.status, "settle_failed"),
          lt(spendLedger.attempts, MAX_ATTEMPTS),
        ),
        and(
          eq(spendLedger.status, "admitted"),
          or(
            and(
              ne(spendLedger.provider, "rendering"),
              or(
                isNull(spendLedger.feature),
                ne(spendLedger.feature, AI_TRACKING_LEDGER_FEATURE),
              ),
              lt(spendLedger.createdAt, staleSince(HOLD_TTL_MS)),
            ),
            lt(spendLedger.createdAt, staleSince(LONG_HOLD_MS)),
          ),
        ),
      ),
    )
    .limit(BATCH);
  const RECONCILE_CONCURRENCY = 5;
  const DEADLINE_MS = 80_000;
  const deadline = Date.now() + DEADLINE_MS;
  for (let i = 0; i < rows.length; i += RECONCILE_CONCURRENCY) {
    if (Date.now() >= deadline) break;
    await Promise.all(
      rows.slice(i, i + RECONCILE_CONCURRENCY).map(async (row) => {
        if (row.status === "admitted") {
          // The hold expired without a settlement, so nothing was charged.
          const [released] = await db
            .update(spendLedger)
            .set({
              status: "released",
              lastError: "Expired without settlement",
              settledAt: now.toISOString(),
            })
            .where(
              and(
                eq(spendLedger.id, row.id),
                eq(spendLedger.status, "admitted"),
              ),
            )
            .returning({ id: spendLedger.id });
          if (released) counts.released++;
          return;
        }
        // Claim the attempt, so two runs never charge the same row.
        const nextAttempts = row.attempts + 1;
        const [claimed] = await db
          .update(spendLedger)
          .set({ attempts: nextAttempts })
          .where(
            and(
              eq(spendLedger.id, row.id),
              eq(spendLedger.status, "settle_failed"),
              eq(spendLedger.attempts, row.attempts),
            ),
          )
          .returning({ id: spendLedger.id });
        if (!claimed) return;
        try {
          await charge(row, now);
          const nextStatus =
            (row.actualCredits ?? 0) > 0 ? "settled" : "released";
          const [updated] = await db
            .update(spendLedger)
            .set({
              status: nextStatus,
              lastError: null,
              settledAt: now.toISOString(),
            })
            .where(
              and(
                eq(spendLedger.id, row.id),
                eq(spendLedger.status, "settle_failed"),
              ),
            )
            .returning({ id: spendLedger.id });
          if (updated) {
            if (nextStatus === "settled") counts.settled++;
            else counts.released++;
          }
        } catch (error) {
          await db
            .update(spendLedger)
            .set({ lastError: error instanceof Error ? error.name : "unknown" })
            .where(eq(spendLedger.id, row.id));
          counts.failed++;
          if (nextAttempts >= MAX_ATTEMPTS) {
            console.error(
              "[spend] reconciliation dead-lettered after max attempts",
              {
                ledgerId: row.id,
                organizationId: row.organizationId,
                attempts: nextAttempts,
                provider: row.provider,
                feature: row.feature,
                error: error instanceof Error ? error.name : "unknown",
              },
            );
            try {
              const { captureServerError } =
                await import("@/server/lib/posthog");
              await captureServerError(
                error,
                {
                  source: "spend_reconcile_dead_letter",
                  ledgerId: row.id,
                  attempts: String(nextAttempts),
                  provider: row.provider,
                  feature: row.feature ?? undefined,
                },
                row.organizationId,
              );
            } catch {
              // Telemetry failure must not abort reconciliation of other rows.
            }
          }
        }
      }),
    );
  }
  return counts;
}
