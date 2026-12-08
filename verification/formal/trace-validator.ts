import { z } from "zod";

const spendTraceEventSchema = z.object({
  action: z.enum([
    "admit",
    "refuse",
    "release",
    "settle",
    "settlement_failed",
    "reconcile_settle",
    "reconcile_release",
  ]),
  ledgerId: z.string().min(1),
  status: z.enum([
    "reserved",
    "settled",
    "settlement_failed",
    "released",
    "refused",
  ]),
  estimatedCredits: z.number().int().nonnegative(),
  actualCredits: z.number().int().nonnegative().nullable(),
  chargedCount: z.number().int().nonnegative().optional(),
});

export type SpendLedgerTraceEvent = z.infer<typeof spendTraceEventSchema>;

const opportunityTraceEventSchema = z.object({
  action: z.enum([
    "review",
    "expire_evidence",
    "approve",
    "reject",
    "begin_execution",
    "checkpoint",
    "merge_pr",
    "confirm_deployed",
    "complete",
    "confirm_revert",
  ]),
  status: z.enum([
    "discovered",
    "reviewed",
    "approved",
    "rejected",
    "in_progress",
    "implemented",
    "measuring",
    "completed",
    "reverted",
  ]),
  evidenceFresh: z.boolean(),
  prMerged: z.boolean(),
  checkpointSeq: z.number().int().nonnegative(),
});

export type OpportunityLifecycleTraceEvent = z.infer<
  typeof opportunityTraceEventSchema
>;

export interface TraceValidationResult {
  readonly ok: boolean;
  readonly stepsValidated: number;
  readonly violations: readonly string[];
}

function parseNdjsonLines<T>(
  ndjson: string,
  schema: z.ZodType<T>,
): { events: T[]; errors: string[] } {
  const events: T[] = [];
  const errors: string[] = [];
  const lines = ndjson
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  for (const [i, line] of lines.entries()) {
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      errors.push(`Line ${i + 1}: invalid JSON`);
      continue;
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      errors.push(
        `Line ${i + 1}: ${parsed.error.issues[0]?.message ?? "invalid event"}`,
      );
      continue;
    }
    events.push(parsed.data);
  }
  return { events, errors };
}

/**
 * Validates an NDJSON execution trace emitted from real SpendLedger DB transitions
 * against the safety invariants and legal state transitions modeled in SpendLedger.tla.
 */
export function validateSpendLedgerTrace(
  ndjson: string,
  monthlyLimitCredits: number,
): TraceValidationResult {
  const { events, errors } = parseNdjsonLines(ndjson, spendTraceEventSchema);
  const violations = [...errors];

  const rows = new Map<
    string,
    {
      status: SpendLedgerTraceEvent["status"];
      estimated: number;
      actual: number | null;
      chargedCount: number;
    }
  >();

  for (const [i, ev] of events.entries()) {
    const prev = rows.get(ev.ledgerId);
    const step = `Step ${i + 1} (${ev.action} on ${ev.ledgerId})`;

    // Transition legality checks matching SpendLedger.tla
    if (ev.action === "admit") {
      if (prev) violations.push(`${step}: admitted existing ledgerId`);
      if (ev.status !== "reserved")
        violations.push(`${step}: admit must produce status=reserved`);
    } else if (ev.action === "settle") {
      if (!prev || prev.status !== "reserved")
        violations.push(`${step}: settle requires prior status=reserved`);
      if (ev.status !== "settled")
        violations.push(`${step}: settle must produce status=settled`);
    } else if (ev.action === "release") {
      if (!prev || prev.status !== "reserved")
        violations.push(`${step}: release requires prior status=reserved`);
      if (ev.status !== "released")
        violations.push(`${step}: release must produce status=released`);
    } else if (ev.action === "settlement_failed") {
      if (!prev || prev.status !== "reserved")
        violations.push(
          `${step}: settlement_failed requires prior status=reserved`,
        );
      if (ev.status !== "settlement_failed")
        violations.push(
          `${step}: settlement_failed must produce status=settlement_failed`,
        );
    } else if (
      ev.action === "reconcile_settle" ||
      ev.action === "reconcile_release"
    ) {
      if (!prev || prev.status !== "settlement_failed")
        violations.push(
          `${step}: reconcile requires prior status=settlement_failed`,
        );
    }

    const nextCharged =
      ev.chargedCount ??
      (prev?.chargedCount ?? 0) +
        (ev.action === "settle" || ev.action === "reconcile_settle" ? 1 : 0);

    rows.set(ev.ledgerId, {
      status: ev.status,
      estimated: ev.estimatedCredits,
      actual: ev.actualCredits,
      chargedCount: nextCharged,
    });

    // Safety invariants matching SpendLedger.tla
    if (nextCharged > 1) {
      violations.push(
        `${step}: NoDoubleCharge violated (chargedCount=${nextCharged})`,
      );
    }
    if (
      ev.status === "settled" &&
      (!ev.actualCredits || ev.actualCredits <= 0)
    ) {
      violations.push(
        `${step}: SettledPositiveActual violated (actualCredits=${String(ev.actualCredits)})`,
      );
    }
    if (
      (ev.status === "released" || ev.status === "refused") &&
      (ev.actualCredits ?? 0) !== 0
    ) {
      violations.push(
        `${step}: TerminalZeroCommitted violated (actualCredits=${String(ev.actualCredits)})`,
      );
    }

    let totalCommitted = 0;
    for (const row of rows.values()) {
      if (row.status === "reserved") totalCommitted += row.estimated;
      else if (row.status === "settled" || row.status === "settlement_failed")
        totalCommitted += row.actual ?? row.estimated;
    }
    if (totalCommitted > monthlyLimitCredits) {
      violations.push(
        `${step}: WithinMonthlyLimit violated (committed=${totalCommitted} > limit=${monthlyLimitCredits})`,
      );
    }
  }

  return {
    ok: violations.length === 0,
    stepsValidated: events.length,
    violations,
  };
}

const REVERTIBLE_STATUSES = new Set([
  "in_progress",
  "implemented",
  "measuring",
  "completed",
]);

/**
 * Validates an NDJSON execution trace of an OpportunityLifecycle against
 * OpportunityLifecycle.tla invariants (including INC-004 revert eligibility).
 */
export function validateOpportunityLifecycleTrace(
  ndjson: string,
): TraceValidationResult {
  const { events, errors } = parseNdjsonLines(
    ndjson,
    opportunityTraceEventSchema,
  );
  const violations = [...errors];

  let prevStatus: OpportunityLifecycleTraceEvent["status"] = "discovered";
  let prevCheckpoint = 0;

  for (const [i, ev] of events.entries()) {
    const step = `Step ${i + 1} (${ev.action})`;

    if (ev.checkpointSeq < prevCheckpoint) {
      violations.push(
        `${step}: CheckpointMonotonic violated (${ev.checkpointSeq} < ${prevCheckpoint})`,
      );
    }

    if (ev.action === "approve") {
      if (prevStatus !== "reviewed" || !ev.evidenceFresh) {
        violations.push(
          `${step}: ApprovalRequiresReviewAndFreshness violated (prev=${prevStatus}, fresh=${String(ev.evidenceFresh)})`,
        );
      }
    }

    if (ev.action === "confirm_deployed" && !ev.prMerged) {
      violations.push(`${step}: DeploymentRequiresMergedPr violated`);
    }

    if (ev.action === "confirm_revert") {
      if (!ev.prMerged) {
        violations.push(`${step}: RevertRequiresMergedPr violated`);
      }
      if (!REVERTIBLE_STATUSES.has(prevStatus)) {
        violations.push(
          `${step}: Revert requires post-PR status, got ${prevStatus}`,
        );
      }
    }

    prevStatus = ev.status;
    prevCheckpoint = ev.checkpointSeq;
  }

  return {
    ok: violations.length === 0,
    stepsValidated: events.length,
    violations,
  };
}
