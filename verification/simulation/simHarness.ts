import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organization, projects, spendLedger, spendLimits } from "@/db/schema";
import { admitSpend } from "@/server/billing/spendAdmission";
import {
  attachHolds,
  closeSpend,
  recordSettlement,
} from "@/server/billing/spendLedger";

/**
 * Deterministic Mulberry32 PRNG for reproducible simulation testing.
 * Any failure prints the exact seed so interleavings can be replayed identically.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SimClock {
  private nowMs: number;
  constructor(startMs = Date.UTC(2026, 5, 1, 12, 0, 0)) {
    this.nowMs = startMs;
  }
  now(): Date {
    return new Date(this.nowMs);
  }
  advanceMs(deltaMs: number): void {
    this.nowMs += Math.max(0, Math.floor(deltaMs));
  }
}

export const HOLD_TTL_MS = 15 * 60 * 1000;

interface SimLedgerEntry {
  ledgerId: string;
  lockId: string | null;
  estimatedCredits: number;
  createdAtMs: number;
}

export interface SimulationOutcome {
  readonly ok: boolean;
  readonly seed: number;
  readonly stepsExecuted: number;
  readonly history: readonly string[];
  readonly violation?: string;
}

function pickInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

async function assertOrgInvariants(
  organizationId: string,
  monthlyLimit: number,
): Promise<string | null> {
  const rows = await db
    .select()
    .from(spendLedger)
    .where(eq(spendLedger.organizationId, organizationId));

  let totalCommitted = 0;
  for (const row of rows) {
    if (row.estimatedCredits <= 0) {
      return `Row ${row.id} has non-positive estimatedCredits=${row.estimatedCredits}`;
    }
    if (row.status === "settled") {
      if (row.actualCredits === null || row.actualCredits <= 0) {
        return `Settled row ${row.id} violates SettledPositiveActual (actual=${String(row.actualCredits)})`;
      }
      totalCommitted += row.actualCredits;
    } else if (row.status === "admitted") {
      totalCommitted += row.estimatedCredits;
    } else if (row.status === "settle_failed") {
      totalCommitted += row.actualCredits ?? row.estimatedCredits;
    } else if (row.status === "released" || row.status === "refused") {
      if (row.actualCredits !== null && row.actualCredits !== 0) {
        return `Terminal row ${row.id} (${row.status}) has non-zero actualCredits=${row.actualCredits}`;
      }
    }
  }

  if (totalCommitted > monthlyLimit) {
    return `WithinMonthlyLimit violated: totalCommitted=${totalCommitted} > limit=${monthlyLimit}`;
  }
  return null;
}

/**
 * Runs one deterministic seeded interleaving against real SQLite exercising
 * admitSpend, attachHolds (single & split holds), recordSettlement (landed &
 * settlement_failed), closeSpend (released), and clock jumps past HOLD_TTL_MS.
 */
export async function runSpendLedgerSimulation(
  seed: number,
  steps = 16,
): Promise<SimulationOutcome> {
  const rng = createSeededRng(seed);
  const clock = new SimClock();
  const monthlyLimit = 100;
  const orgId = `sim-org-${seed}-${crypto.randomUUID().slice(0, 8)}`;
  const projectId = `sim-proj-${seed}-${crypto.randomUUID().slice(0, 8)}`;

  await db.insert(organization).values({
    id: orgId,
    name: `Sim Org ${seed}`,
    slug: orgId,
    createdAt: clock.now(),
  });
  await db.insert(projects).values({
    id: projectId,
    organizationId: orgId,
    name: `Sim Project ${seed}`,
    domain: `sim-${seed}.example.com`,
  });
  await db.insert(spendLimits).values({
    id: crypto.randomUUID(),
    organizationId: orgId,
    projectId: null,
    monthlyLimitCredits: monthlyLimit,
    updatedBy: "sim-owner",
    updatedAt: clock.now().toISOString(),
  });

  const customer = {
    organizationId: orgId,
    projectId,
    userId: "sim-user",
    userEmail: "sim@example.com",
  };

  const openEntries: SimLedgerEntry[] = [];
  const history: string[] = [];

  for (let step = 0; step < steps; step += 1) {
    const roll = rng();

    if (roll < 0.45 || openEntries.length === 0) {
      const estimate = pickInt(rng, 10, 45);
      try {
        const ledgerId = await admitSpend({
          customer,
          provider: "dataforseo",
          feature: "keyword-research",
          estimatedCredits: estimate,
          now: clock.now(),
        });
        const lockId = `sim-lock-${seed}-${step}`;
        const split = estimate >= 20 && rng() < 0.4;
        if (split) {
          const monthlyPart = Math.floor(estimate / 2);
          const topupPart = estimate - monthlyPart;
          await attachHolds(ledgerId, [
            { lockId: `${lockId}-m`, estimatedCredits: monthlyPart },
            { lockId: `${lockId}-t`, estimatedCredits: topupPart },
          ]);
          openEntries.push({
            ledgerId,
            lockId: `${lockId}-m`,
            estimatedCredits: monthlyPart,
            createdAtMs: clock.now().getTime(),
          });
          history.push(`admit+split(${estimate})`);
        } else {
          await attachHolds(ledgerId, [{ lockId, estimatedCredits: estimate }]);
          openEntries.push({
            ledgerId,
            lockId,
            estimatedCredits: estimate,
            createdAtMs: clock.now().getTime(),
          });
          history.push(`admit(${estimate})`);
        }
      } catch {
        history.push(`admit_rejected(${estimate})`);
      }
    } else if (roll < 0.72) {
      const idx = pickInt(rng, 0, openEntries.length - 1);
      const entry = openEntries.splice(idx, 1)[0];
      if (entry?.lockId) {
        const actual = pickInt(rng, 1, entry.estimatedCredits);
        const landed = rng() < 0.75;
        await recordSettlement(entry.lockId, {
          costs: [{ costUsd: actual * 0.001 }],
          credits: actual,
          landed,
          error: landed ? undefined : new Error("simulated autumn outage"),
        });
        history.push(
          landed ? `settle(${actual})` : `settlement_failed(${actual})`,
        );
      }
    } else if (roll < 0.9) {
      const idx = pickInt(rng, 0, openEntries.length - 1);
      const entry = openEntries.splice(idx, 1)[0];
      if (entry) {
        await closeSpend(entry.ledgerId, "released");
        history.push(`release(${entry.estimatedCredits})`);
      }
    } else {
      // Jump clock past HOLD_TTL_MS to test expiry boundaries within the same month
      clock.advanceMs(HOLD_TTL_MS + 60_000);
      history.push("clock_jump_past_ttl");
    }

    const violation = await assertOrgInvariants(orgId, monthlyLimit);
    if (violation) {
      return {
        ok: false,
        seed,
        stepsExecuted: step + 1,
        history,
        violation,
      };
    }
  }

  return {
    ok: true,
    seed,
    stepsExecuted: steps,
    history,
  };
}
