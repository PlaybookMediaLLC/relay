import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { runRealTlcVerification } from "../formal/run-tlc";
import {
  createSeededRng,
  runSpendLedgerSimulation,
} from "../simulation/simHarness";

const database = await vi.hoisted(async () => {
  const { createExperimentTestDatabase } =
    await import("@/server/features/experiments/repositories/experimentTestDb");
  return createExperimentTestDatabase();
});

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  limit: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    DATABASE_PROVIDER: database.isPostgres ? "postgres" : "d1",
    PAID_ACTION_RATE_LIMIT: { limit: mocks.limit },
  },
}));
vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: async () => false,
}));
vi.mock("@/db", () => ({ db: database.db }));
vi.mock("@/db/d1/client", () => ({ d1Db: database.db }));
vi.mock("@/db/pg/client", () => ({ pgDb: database.db }));
vi.mock("@/server/billing/subscription", () => ({
  reserveUsageCredits: mocks.reserve,
}));

beforeAll(() => database.prepare());
afterAll(() => database.close());

beforeEach(() => {
  mocks.limit.mockResolvedValue({ success: true });
  mocks.reserve.mockResolvedValue({ ok: true });
});

describe("Deterministic Simulation Testing (DST) & Crash-Fault TLA+", () => {
  it("produces bit-identical PRNG sequences for identical seeds", () => {
    const a = createSeededRng(42);
    const b = createSeededRng(42);
    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it("preserves SpendLedger safety invariants across 50 seeded real-SQLite interleavings with split holds, settlement failures, releases, and clock jumps", async () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const result = await runSpendLedgerSimulation(seed, 18);
      expect(
        result.ok,
        `DST seed=${result.seed} failed at step=${result.stepsExecuted}: ${result.violation ?? ""} history=[${result.history.join(", ")}]`,
      ).toBe(true);
    }
  }, 30_000);

  it("verifies SpendLedgerCrash.tla valid and defective double-track counterexample via real TLC when available", () => {
    const report = runRealTlcVerification(process.cwd());
    if (!report.available) return;
    expect(report.ok).toBe(true);
    const crashValid = report.outcomes.find(
      (o) => o.specId === "SpendLedgerCrash" && !o.defective,
    );
    const crashDefective = report.outcomes.find(
      (o) => o.specId === "SpendLedgerCrash" && o.defective,
    );
    expect(crashValid?.ok).toBe(true);
    expect(crashValid?.distinctStates).toBeGreaterThan(5);
    expect(crashDefective?.ok).toBe(true);
  }, 60_000);
});
