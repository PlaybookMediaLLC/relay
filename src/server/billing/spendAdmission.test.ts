import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/db";
import { growthNotifications, spendLedger, spendLimits } from "@/db/schema";
import { setupRun } from "@/server/features/opportunities/repositories/opportunityRepositoryTestSupport";
import { AppError } from "@/server/lib/errors";
import { creditsForProviderUsd } from "@/shared/billing";
import { admitSpend, reserveWithinLimits } from "./spendAdmission";
import {
  closeSpend,
  recordChargedSpend,
  recordSettlement,
} from "./spendLedger";

const database = await vi.hoisted(async () => {
  const { createExperimentTestDatabase } =
    await import("@/server/features/experiments/repositories/experimentTestDb");
  return createExperimentTestDatabase();
});
const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  limit: vi.fn(),
  hosted: false,
  hasLimiter: true,
}));
vi.mock("cloudflare:workers", () => ({
  env: {
    DATABASE_PROVIDER: database.isPostgres ? "postgres" : "d1",
    get PAID_ACTION_RATE_LIMIT() {
      return mocks.hasLimiter ? { limit: mocks.limit } : undefined;
    },
  },
}));
vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: async () => mocks.hosted,
}));
vi.mock("@/db", () => ({ db: database.db }));
vi.mock("@/db/d1/client", () => ({ d1Db: database.db }));
vi.mock("@/db/pg/client", () => ({ pgDb: database.db }));
vi.mock("./subscription", () => ({ reserveUsageCredits: mocks.reserve }));
beforeAll(() => database.prepare());
beforeEach(() => {
  mocks.limit.mockResolvedValue({ success: true });
  mocks.hosted = false;
  mocks.hasLimiter = true;
});
afterAll(() => database.close());

async function customer(limits: { organization?: number; project?: number }) {
  const { run } = await setupRun(database.client, database.slugPrefix);
  const organizationId = run.projectId;
  for (const [projectId, monthlyLimitCredits] of [
    [null, limits.organization],
    [run.projectId, limits.project],
  ] as const)
    if (monthlyLimitCredits !== undefined)
      await db.insert(spendLimits).values({
        id: crypto.randomUUID(),
        organizationId,
        projectId,
        monthlyLimitCredits,
        updatedBy: "owner",
        updatedAt: new Date().toISOString(),
      });
  return {
    organizationId,
    projectId: run.projectId,
    userId: "member",
    userEmail: "member@example.com",
  };
}
const ledger = (organizationId: string) =>
  db
    .select({
      status: spendLedger.status,
      estimated: spendLedger.estimatedCredits,
      actual: spendLedger.actualCredits,
      lockId: spendLedger.holdLockId,
    })
    .from(spendLedger)
    .where(eq(spendLedger.organizationId, organizationId))
    .orderBy(asc(spendLedger.estimatedCredits));

it("admits only what fits when requests race near the limit", async () => {
  const buyer = await customer({ organization: 100 });
  await Promise.allSettled(
    Array.from({ length: 8 }, () =>
      admitSpend({
        customer: buyer,
        provider: "dataforseo",
        estimatedCredits: 30,
      }),
    ),
  );
  const statuses = (await ledger(buyer.organizationId)).map(
    (row) => row.status,
  );
  expect(statuses.filter((status) => status === "admitted")).toHaveLength(3);
  expect(statuses).toHaveLength(8);
});

it("applies only the Autumn balance when no limit is set", async () => {
  const buyer = await customer({});
  await admitSpend({
    customer: buyer,
    provider: "openrouter",
    estimatedCredits: 1_000_000,
  });
  expect(await ledger(buyer.organizationId)).toMatchObject([
    { status: "admitted" },
  ]);
});

it("refuses over the project limit before any Autumn hold", async () => {
  const buyer = await customer({ organization: 1_000, project: 50 });
  await admitSpend({
    customer: buyer,
    provider: "dataforseo",
    estimatedCredits: 40,
  });
  const refusal = reserveWithinLimits({
    customer: buyer,
    customerId: buyer.organizationId,
    callCredits: [20],
  });
  await expect(refusal).rejects.toMatchObject({
    code: "SPEND_LIMIT_REACHED",
    message:
      "This project reached its monthly limit of 50 credits. An owner can change it in Billing.",
  });
  expect(mocks.reserve).not.toHaveBeenCalled();
});

it("closes the row as refused when Autumn has too few credits", async () => {
  const buyer = await customer({});
  mocks.reserve.mockRejectedValueOnce(new AppError("INSUFFICIENT_CREDITS"));
  await expect(
    reserveWithinLimits({
      customer: buyer,
      customerId: buyer.organizationId,
      callCredits: [5],
    }),
  ).rejects.toMatchObject({ code: "INSUFFICIENT_CREDITS" });
  expect(await ledger(buyer.organizationId)).toMatchObject([
    { status: "refused" },
  ]);
});

function hold(lockId: string, estimatedCredits: number) {
  return {
    lockId,
    featureId: "usage_credits",
    estimatedCredits,
    callIndexes: [],
  };
}

it("keeps one row per credit hold and records each settlement", async () => {
  const buyer = await customer({});
  const monthly = hold(`monthly-${buyer.organizationId}`, 3);
  const topup = hold(`topup-${buyer.organizationId}`, 7);
  mocks.reserve.mockResolvedValueOnce({
    holds: [monthly, topup],
    refusedCalls: [],
  });
  await reserveWithinLimits({
    customer: buyer,
    customerId: buyer.organizationId,
    callCredits: [3, 7],
  });
  await recordSettlement(monthly.lockId, {
    costs: [{ costUsd: 0.002 }],
    landed: true,
  });
  await recordSettlement(topup.lockId, {
    costs: [{ costUsd: 0.005 }],
    landed: false,
    error: new Error("timeout"),
  });
  expect(await ledger(buyer.organizationId)).toEqual([
    {
      status: "settled",
      estimated: 3,
      actual: creditsForProviderUsd(0.002),
      lockId: monthly.lockId,
    },
    {
      status: "settle_failed",
      estimated: 7,
      actual: creditsForProviderUsd(0.005),
      lockId: topup.lockId,
    },
  ]);
});

it("notifies once when a project passes 80% of its limit", async () => {
  const buyer = await customer({ project: 100 });
  for (const estimatedCredits of [50, 35, 5])
    await admitSpend({
      customer: buyer,
      provider: "dataforseo",
      estimatedCredits,
    });
  expect(
    await db
      .select({
        title: growthNotifications.title,
        linkPath: growthNotifications.linkPath,
      })
      .from(growthNotifications)
      .where(eq(growthNotifications.projectId, buyer.projectId)),
  ).toEqual([
    {
      title: "This project used 85% of its monthly credit limit",
      linkPath: `/p/${buyer.projectId}/settings/spending`,
    },
  ]);
});

it("refuses the 31st paid action in a minute before the ledger", async () => {
  const buyer = await customer({});
  mocks.limit.mockResolvedValueOnce({ success: false });
  await expect(
    admitSpend({
      customer: buyer,
      feature: "keyword_research",
      provider: "dataforseo",
      estimatedCredits: 5,
    }),
  ).rejects.toMatchObject({ code: "RATE_LIMITED" });
  expect(mocks.limit).toHaveBeenCalledWith({
    key: `${buyer.organizationId}:member:keyword_research`,
  });
  expect(await ledger(buyer.organizationId)).toEqual([]);
});

it("INC-010: recordSettlement refuses to overwrite terminal settled or released ledger rows", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const buyer = await customer({});
  const lockId = `terminal-lock-${buyer.organizationId}`;
  mocks.reserve.mockResolvedValueOnce({
    holds: [hold(lockId, 10)],
    refusedCalls: [],
  });
  await reserveWithinLimits({
    customer: buyer,
    customerId: buyer.organizationId,
    callCredits: [10],
  });
  await recordSettlement(lockId, {
    costs: [{ costUsd: 0.002 }],
    landed: true,
  });
  const settledBefore = await ledger(buyer.organizationId);
  expect(settledBefore).toMatchObject([
    { status: "settled", actual: creditsForProviderUsd(0.002) },
  ]);

  // Late duplicate settlement with a different cost must not mutate terminal state.
  await recordSettlement(lockId, {
    costs: [{ costUsd: 0.5 }],
    landed: true,
  });
  expect(await ledger(buyer.organizationId)).toEqual(settledBefore);

  // Also check a row closed to `released` is never overwritten by a late settlement.
  const releasedLockId = `released-lock-${buyer.organizationId}`;
  const releasedId = await admitSpend({
    customer: buyer,
    provider: "dataforseo",
    estimatedCredits: 6,
  });
  await db
    .update(spendLedger)
    .set({ holdLockId: releasedLockId })
    .where(eq(spendLedger.id, releasedId));
  await closeSpend(releasedId, "released");
  await recordSettlement(releasedLockId, {
    costs: [{ costUsd: 0.01 }],
    landed: true,
  });
  const [releasedRow] = await db
    .select({ status: spendLedger.status, actual: spendLedger.actualCredits })
    .from(spendLedger)
    .where(eq(spendLedger.id, releasedId));
  expect(releasedRow).toEqual({ status: "released", actual: null });
});

it("INC-011: admitSpend validates positive integer estimatedCredits and deduplicates retries by idempotencyKey", async () => {
  const buyer = await customer({});
  for (const bad of [0, -10, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    await expect(
      admitSpend({
        customer: buyer,
        provider: "dataforseo",
        estimatedCredits: bad,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  }
  const key = `wf-retry:${buyer.organizationId}`;
  const firstId = await admitSpend({
    customer: buyer,
    provider: "dataforseo",
    estimatedCredits: 12,
    idempotencyKey: key,
  });
  const secondId = await admitSpend({
    customer: buyer,
    provider: "dataforseo",
    estimatedCredits: 12,
    idempotencyKey: key,
  });
  expect(secondId).toBe(firstId);
  expect(await ledger(buyer.organizationId)).toHaveLength(1);

  const chargeKey = `charge-retry:${buyer.organizationId}`;
  await recordChargedSpend({
    organizationId: buyer.organizationId,
    projectId: buyer.projectId,
    actor: buyer.userId,
    feature: "agent",
    provider: "openrouter",
    credits: 4,
    costUsd: 0.003,
    idempotencyKey: chargeKey,
  });
  await recordChargedSpend({
    organizationId: buyer.organizationId,
    projectId: buyer.projectId,
    actor: buyer.userId,
    feature: "agent",
    provider: "openrouter",
    credits: 4,
    costUsd: 0.003,
    idempotencyKey: chargeKey,
  });
  expect(await ledger(buyer.organizationId)).toHaveLength(2);
});

it("INC-012: admitSpend fails closed in hosted mode when PAID_ACTION_RATE_LIMIT binding is absent", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const buyer = await customer({});
  mocks.hosted = true;
  mocks.hasLimiter = false;
  await expect(
    admitSpend({
      customer: buyer,
      feature: "keyword_research",
      provider: "dataforseo",
      estimatedCredits: 5,
    }),
  ).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
  expect(await ledger(buyer.organizationId)).toEqual([]);
});

it("scopes idempotencyKey per organization and deduplicates concurrent retries under spend limits", async () => {
  const orgA = await customer({});
  const orgB = await customer({});
  const sharedKey = "shared-workflow-step-1";

  const idA = await admitSpend({
    customer: orgA,
    provider: "dataforseo",
    estimatedCredits: 10,
    idempotencyKey: sharedKey,
  });
  const idB = await admitSpend({
    customer: orgB,
    provider: "dataforseo",
    estimatedCredits: 10,
    idempotencyKey: sharedKey,
  });
  expect(idB).not.toBe(idA);
  expect(await ledger(orgA.organizationId)).toHaveLength(1);
  expect(await ledger(orgB.organizationId)).toHaveLength(1);

  const limited = await customer({ organization: 50 });
  const ids = await Promise.all(
    Array.from({ length: 4 }, () =>
      admitSpend({
        customer: limited,
        provider: "dataforseo",
        estimatedCredits: 25,
        idempotencyKey: "concurrent-retry-key",
      }),
    ),
  );
  expect(new Set(ids).size).toBe(1);
  expect(await ledger(limited.organizationId)).toHaveLength(1);
});
