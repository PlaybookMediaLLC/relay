import { and, eq, gte, lt, sql } from "drizzle-orm";
import { AuditStatus } from "@/shared/audit-status";
import { db } from "@/db";
import { audits, growthJobRuns, spendLedger } from "@/db/schema";
import {
  jsonNoStore,
  notFound,
  readSignedBody,
} from "@/server/features/growth/internalAuth";
import { logWarn } from "@/server/lib/logger";

const MAX_RECONCILE_ATTEMPTS = 10;
const STALE_HOLD_MS = 2 * 60 * 60 * 1_000;
const STUCK_GROWTH_RUN_MS = 60 * 60 * 1_000;
const STUCK_AUDIT_MS = 2 * 60 * 60 * 1_000;

export interface InvariantHealthReport {
  readonly ok: boolean;
  readonly checkedAt: string;
  readonly anomalies: {
    readonly deadLetterSpendRows: number;
    readonly staleAdmittedHolds: number;
    readonly stuckGrowthRuns: number;
    readonly stuckAudits: number;
  };
}

/**
 * Checks runtime production invariants across spend reconciliation, growth
 * execution jobs, and site audits so stuck or dead-lettered work surfaces
 * automatically via internal health probes.
 */
export async function checkRuntimeInvariants(
  now = new Date(),
): Promise<InvariantHealthReport> {
  const checkedAt = now.toISOString();
  const staleHoldCutoff = new Date(now.getTime() - STALE_HOLD_MS).toISOString();
  const stuckGrowthCutoff = new Date(
    now.getTime() - STUCK_GROWTH_RUN_MS,
  ).toISOString();
  const stuckAuditCutoff = new Date(
    now.getTime() - STUCK_AUDIT_MS,
  ).toISOString();

  const [deadLetter, staleHolds, stuckGrowth, stuckAudits] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)` })
      .from(spendLedger)
      .where(
        and(
          eq(spendLedger.status, "settle_failed"),
          gte(spendLedger.attempts, MAX_RECONCILE_ATTEMPTS),
        ),
      ),
    db
      .select({ count: sql<number>`count(*)` })
      .from(spendLedger)
      .where(
        and(
          eq(spendLedger.status, "admitted"),
          lt(spendLedger.createdAt, staleHoldCutoff),
        ),
      ),
    db
      .select({ count: sql<number>`count(*)` })
      .from(growthJobRuns)
      .where(
        and(
          eq(growthJobRuns.status, "running"),
          lt(growthJobRuns.startedAt, stuckGrowthCutoff),
        ),
      ),
    db
      .select({ count: sql<number>`count(*)` })
      .from(audits)
      .where(
        and(
          eq(audits.status, AuditStatus.Running),
          lt(audits.startedAt, stuckAuditCutoff),
        ),
      ),
  ]);

  const anomalies = {
    deadLetterSpendRows: Number(deadLetter[0]?.count ?? 0),
    staleAdmittedHolds: Number(staleHolds[0]?.count ?? 0),
    stuckGrowthRuns: Number(stuckGrowth[0]?.count ?? 0),
    stuckAudits: Number(stuckAudits[0]?.count ?? 0),
  };

  const ok =
    anomalies.deadLetterSpendRows === 0 &&
    anomalies.staleAdmittedHolds === 0 &&
    anomalies.stuckGrowthRuns === 0 &&
    anomalies.stuckAudits === 0;

  if (!ok) {
    logWarn("health.invariants.anomaly_detected", {
      checkedAt,
      ...anomalies,
    });
  }

  return { ok, checkedAt, anomalies };
}

export async function handleInvariantHealthRequest(
  request: Request,
): Promise<Response> {
  if ((await readSignedBody(request)) === null) return notFound();
  const report = await checkRuntimeInvariants();
  return jsonNoStore(report, report.ok ? 200 : 503);
}
