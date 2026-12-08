import { and, eq, gte, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { audits, growthJobRuns, spendLedger } from "@/db/schema";
import {
  AI_TRACKING_LEDGER_FEATURE,
  RENDERING_HOLD_TTL_MS,
} from "@/server/billing/spendLedger";
import {
  jsonNoStore,
  notFound,
  readSignedBody,
} from "@/server/features/growth/internalAuth";
import { AI_TRACKING_HOLD_TTL_MS } from "@/server/lib/dataforseo/ai-tracking-billing";
import { logWarn } from "@/server/lib/logger";
import { AuditStatus } from "@/shared/audit-status";
import { STANDARD_HOLD_TTL_MS } from "@/shared/billing";

const MAX_RECONCILE_ATTEMPTS = 10;
const STALE_SHORT_HOLD_MS = Math.max(STANDARD_HOLD_TTL_MS, 2 * 60 * 60 * 1_000);
const STALE_LONG_HOLD_MS =
  Math.max(RENDERING_HOLD_TTL_MS, AI_TRACKING_HOLD_TTL_MS) + 5 * 60 * 1_000;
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
 * Normalizes both D1 `(current_timestamp)` ("YYYY-MM-DD HH:MM:SS") and Postgres
 * ISO-8601 timestamps into UTC epoch milliseconds (matching auditReconciler).
 */
function parseUtcTimestampMs(raw: string): number {
  const normalized = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
  return Date.parse(normalized);
}

/**
 * Checks runtime production invariants across spend reconciliation, growth
 * execution jobs, and site audits so stuck or dead-lettered work surfaces
 * automatically via internal health probes.
 */
export async function checkRuntimeInvariants(
  now = new Date(),
): Promise<InvariantHealthReport> {
  const nowMs = now.getTime();
  const checkedAt = now.toISOString();
  const staleShortHoldCutoff = new Date(
    nowMs - STALE_SHORT_HOLD_MS,
  ).toISOString();
  const staleLongHoldCutoff = new Date(
    nowMs - STALE_LONG_HOLD_MS,
  ).toISOString();
  const stuckGrowthCutoff = new Date(nowMs - STUCK_GROWTH_RUN_MS).toISOString();

  const [deadLetter, staleHolds, stuckGrowth, runningAudits] =
    await Promise.all([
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
            or(
              and(
                ne(spendLedger.provider, "rendering"),
                or(
                  isNull(spendLedger.feature),
                  ne(spendLedger.feature, AI_TRACKING_LEDGER_FEATURE),
                ),
                lt(spendLedger.createdAt, staleShortHoldCutoff),
              ),
              lt(spendLedger.createdAt, staleLongHoldCutoff),
            ),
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
        .select({ startedAt: audits.startedAt })
        .from(audits)
        .where(eq(audits.status, AuditStatus.Running)),
    ]);

  const stuckAuditThresholdMs = nowMs - STUCK_AUDIT_MS;
  const stuckAuditsCount = runningAudits.filter((row) => {
    const startedMs = parseUtcTimestampMs(row.startedAt);
    return Number.isNaN(startedMs) || startedMs < stuckAuditThresholdMs;
  }).length;

  const anomalies = {
    deadLetterSpendRows: Number(deadLetter[0]?.count ?? 0),
    staleAdmittedHolds: Number(staleHolds[0]?.count ?? 0),
    stuckGrowthRuns: Number(stuckGrowth[0]?.count ?? 0),
    stuckAudits: stuckAuditsCount,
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
