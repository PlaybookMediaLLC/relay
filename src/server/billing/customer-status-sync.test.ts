import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/db";
import { billingCustomerStatus } from "@/db/schema";
import { setupRun } from "@/server/features/opportunities/repositories/opportunityRepositoryTestSupport";
import { syncAutumnCustomerStatus } from "./customer-status-sync";

const database = await vi.hoisted(async () => {
  const { createExperimentTestDatabase } =
    await import("@/server/features/experiments/repositories/experimentTestDb");
  return createExperimentTestDatabase();
});
const mocks = vi.hoisted(() => ({
  getOrCreate: vi.fn(),
  disableAutoReloadIfUnpaid: vi.fn(),
  syncLoops: vi.fn(),
  captureMetaPurchase: vi.fn(),
  captureServerError: vi.fn(),
}));
vi.mock("cloudflare:workers", () => ({
  env: { DATABASE_PROVIDER: database.isPostgres ? "postgres" : "d1" },
}));
vi.mock("@/db", () => ({ db: database.db }));
vi.mock("@/db/d1/client", () => ({ d1Db: database.db }));
vi.mock("@/db/pg/client", () => ({ pgDb: database.db }));
vi.mock("@/server/billing/autumn", () => ({
  autumn: { customers: { getOrCreate: mocks.getOrCreate } },
}));
vi.mock("@/server/billing/auto-reload", () => ({
  disableAutoReloadIfUnpaid: mocks.disableAutoReloadIfUnpaid,
}));
vi.mock("./loops-sync", () => ({
  syncBillingStatusToLoops: mocks.syncLoops,
}));
vi.mock("@/server/referrals/meta", () => ({
  captureMetaPurchase: mocks.captureMetaPurchase,
}));
vi.mock("@/server/lib/posthog", () => ({
  captureServerError: mocks.captureServerError,
}));

beforeAll(async () => {
  await database.prepare();
  if (!database.isPostgres) {
    await database.client.execute(`
      CREATE TABLE IF NOT EXISTS billing_customer_status (
        organization_id text PRIMARY KEY NOT NULL,
        is_paying integer DEFAULT 0 NOT NULL,
        paid_plan_id text,
        paid_plan_status text,
        customer_json text NOT NULL,
        synced_at text NOT NULL,
        created_at text DEFAULT (current_timestamp) NOT NULL,
        updated_at text DEFAULT (current_timestamp) NOT NULL
      )
    `);
  }
});
afterAll(() => database.close());
beforeEach(() => {
  mocks.disableAutoReloadIfUnpaid.mockResolvedValue(undefined);
  mocks.syncLoops.mockResolvedValue(undefined);
  mocks.captureMetaPurchase.mockResolvedValue(undefined);
  mocks.captureServerError.mockResolvedValue(undefined);
});

it("fails closed with UPSTREAM_UNAVAILABLE when Autumn returns an empty customer", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mocks.getOrCreate.mockResolvedValueOnce({ subscriptions: [], flags: {} });

  await expect(
    syncAutumnCustomerStatus("org_missing_id"),
  ).rejects.toMatchObject({
    code: "UPSTREAM_UNAVAILABLE",
  });
  expect(mocks.disableAutoReloadIfUnpaid).not.toHaveBeenCalled();
});

it("captures error and recovers cleanly when stored customerJson is corrupt", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { run } = await setupRun(database.client, database.slugPrefix);
  const orgId = run.projectId;
  await db.insert(billingCustomerStatus).values({
    organizationId: orgId,
    isPaying: false,
    paidPlanId: null,
    paidPlanStatus: null,
    customerJson: "{not-valid-json",
    syncedAt: new Date().toISOString(),
  });
  mocks.getOrCreate.mockResolvedValueOnce({
    id: orgId,
    subscriptions: [],
    flags: {},
  });

  const snapshot = await syncAutumnCustomerStatus(orgId);
  expect(snapshot.organizationId).toBe(orgId);
  expect(mocks.captureServerError).toHaveBeenCalledOnce();
  const [stored] = await db
    .select({ customerJson: billingCustomerStatus.customerJson })
    .from(billingCustomerStatus)
    .where(eq(billingCustomerStatus.organizationId, orgId));
  expect(JSON.parse(stored.customerJson)).toMatchObject({ id: orgId });
});
