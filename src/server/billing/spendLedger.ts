import { and, eq, inArray, sql } from "drizzle-orm";
import { AppError } from "@/server/lib/errors";
import { creditsForProviderUsd } from "@/shared/billing";

// RFC-0009 5.2: the ledger writes after admission. One row follows one
// Autumn hold from admission to settlement. These writes never throw: a
// ledger problem must not fail a request the customer already paid for.

type Hold = { lockId: string; estimatedCredits: number };

/**
 * Runtime invariant guard: spend credit amounts must be finite positive
 * safe integers before entering SQL limit arithmetic or the ledger.
 */
export function assertPositiveIntCredits(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      `${field} must be a positive safe integer`,
    );
  }
  return value;
}

export function assertNonNegativeIntCredits(
  value: number,
  field: string,
): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      `${field} must be a non-negative safe integer`,
    );
  }
  return value;
}

/**
 * A rendering lock covers a whole audit, so it lives far longer than a
 * DataForSEO hold. Autumn allows 24 hours at most; a minute of margin covers
 * clock skew. Reconciliation leaves `rendering` rows alone until then.
 */
export const RENDERING_HOLD_TTL_MS = 24 * 60 * 60_000 - 60_000;

/**
 * The ledger feature of a queued AI visibility post. Its hold stays open
 * until collection ends (AI_TRACKING_HOLD_TTL_MS), so reconciliation must
 * not release it as a short DataForSEO hold.
 */
export const AI_TRACKING_LEDGER_FEATURE = "ai_tracking";

// Loaded on first use: upstream's subscription.ts imports this module, and
// the database modules read the Worker environment when they load.
async function ledgerDb() {
  const [{ db }, { runBatch }, { spendLedger }] = await Promise.all([
    import("@/db"),
    import("@/db/runBatch"),
    import("@/db/schema"),
  ]);
  return { db, runBatch, spendLedger };
}

async function logLedgerError(
  stage: string,
  error: unknown,
  context: Record<string, string | undefined> = {},
): Promise<void> {
  console.error("[spend] ledger write failed", {
    stage,
    ...context,
    error: error instanceof Error ? error.name : "unknown",
  });
  try {
    const { captureServerError } = await import("@/server/lib/posthog");
    await captureServerError(
      error,
      { source: "spend_ledger", stage, ...context },
      typeof context.organizationId === "string"
        ? context.organizationId
        : undefined,
    );
  } catch {
    // PostHog error capture is best-effort; never fail a paid request.
  }
}

/**
 * Links the Autumn holds to the admitted row. A batch that draws on two
 * credit pools gets one row per hold; refused calls drop out of the estimate.
 */
export async function attachHolds(
  ledgerId: string,
  holds: readonly Hold[],
): Promise<void> {
  try {
    const [first, ...rest] = holds;
    if (!first) return;
    const { db, runBatch, spendLedger } = await ledgerDb();
    if (!rest.length) {
      await db
        .update(spendLedger)
        .set({
          holdLockId: first.lockId,
          estimatedCredits: first.estimatedCredits,
        })
        .where(eq(spendLedger.id, ledgerId));
      return;
    }
    const [row] = await db
      .select()
      .from(spendLedger)
      .where(eq(spendLedger.id, ledgerId));
    if (!row) return;
    await runBatch((tx) => [
      tx
        .update(spendLedger)
        .set({
          holdLockId: first.lockId,
          estimatedCredits: first.estimatedCredits,
        })
        .where(eq(spendLedger.id, ledgerId)),
      tx.insert(spendLedger).values(
        rest.map((hold, index) => ({
          ...row,
          id: crypto.randomUUID(),
          idempotencyKey: `${row.idempotencyKey}:${index + 1}`,
          holdLockId: hold.lockId,
          estimatedCredits: hold.estimatedCredits,
        })),
      ),
    ]);
  } catch (error) {
    await logLedgerError("attach", error, { ledgerId });
  }
}

/** Ends an admitted row that never charged: refused by Autumn, or failed. */
export async function closeSpend(
  ledgerId: string,
  status: "refused" | "released",
): Promise<void> {
  try {
    const { db, spendLedger } = await ledgerDb();
    await db
      .update(spendLedger)
      .set({ status, settledAt: new Date().toISOString() })
      .where(
        and(eq(spendLedger.id, ledgerId), eq(spendLedger.status, "admitted")),
      );
  } catch (error) {
    await logLedgerError("close", error, { ledgerId, status });
  }
}

/**
 * Records a hold's settlement. The real cost is stored before the outcome,
 * so a failed finalize keeps what reconciliation needs to charge it later.
 * Only non-terminal (`admitted`, `settle_failed`) rows may transition so a
 * duplicate or late callback cannot overwrite an already `settled`/`released`
 * row (enforcing SpendLedger.tla terminal immutability).
 */
export async function recordSettlement(
  lockId: string,
  input: {
    costs: readonly { costUsd: number }[];
    /** The credits charged, when the hold split one cost with another. */
    credits?: number;
    landed: boolean;
    error?: unknown;
    creditFeature?: string;
  },
): Promise<void> {
  try {
    const { db, spendLedger } = await ledgerDb();
    const costUsd = input.costs.reduce((sum, cost) => sum + cost.costUsd, 0);
    const actualCredits =
      input.credits !== undefined
        ? assertNonNegativeIntCredits(input.credits, "credits")
        : input.costs.reduce(
            (sum, cost) => sum + creditsForProviderUsd(cost.costUsd),
            0,
          );
    const status = !input.landed
      ? "settle_failed"
      : actualCredits > 0
        ? "settled"
        : "released";
    const updated = await db
      .update(spendLedger)
      .set({
        actualCredits,
        costUsd,
        status,
        feature: sql`coalesce(${spendLedger.feature}, ${input.creditFeature ?? null})`,
        attempts: sql`${spendLedger.attempts} + 1`,
        lastError: input.landed
          ? null
          : input.error instanceof Error
            ? input.error.name
            : "Finalize failed",
        settledAt: input.landed ? new Date().toISOString() : null,
      })
      .where(
        and(
          eq(spendLedger.holdLockId, lockId),
          inArray(spendLedger.status, ["admitted", "settle_failed"]),
        ),
      )
      .returning({ id: spendLedger.id });
    if (updated.length === 0) {
      console.warn("[spend] ignored settlement for missing or terminal row", {
        lockId,
        targetStatus: status,
      });
    }
  } catch (error) {
    await logLedgerError("settle", error, { lockId });
  }
}

/**
 * Records spend that was charged without a hold, such as the assistant's
 * metered chunks. It counts against the limits like any settled row.
 */
export async function recordChargedSpend(input: {
  organizationId: string;
  projectId: string;
  actor: string;
  feature: string;
  provider: "dataforseo" | "openrouter";
  credits: number;
  costUsd: number;
  idempotencyKey?: string;
}): Promise<void> {
  assertNonNegativeIntCredits(input.credits, "credits");
  if (!Number.isFinite(input.costUsd) || input.costUsd < 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "costUsd must be a finite non-negative number",
    );
  }
  try {
    const { db, spendLedger } = await ledgerDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await db
      .insert(spendLedger)
      .values({
        id,
        organizationId: input.organizationId,
        projectId: input.projectId,
        feature: input.feature,
        provider: input.provider,
        actor: input.actor,
        periodMonth: now.slice(0, 7),
        estimatedCredits: input.credits,
        actualCredits: input.credits,
        costUsd: input.costUsd,
        status: "settled",
        idempotencyKey: input.idempotencyKey
          ? `${input.organizationId}:${input.idempotencyKey}`
          : id,
        createdAt: now,
        settledAt: now,
      })
      .onConflictDoNothing({ target: spendLedger.idempotencyKey });
  } catch (error) {
    await logLedgerError("charge", error, {
      organizationId: input.organizationId,
      projectId: input.projectId,
      feature: input.feature,
    });
  }
}
