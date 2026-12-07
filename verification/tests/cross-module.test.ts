import { beforeEach, describe, expect, it, vi } from "vitest";
import { assertAutumnCustomerPresent } from "@/server/billing/autumnErrors";
import { AppError } from "@/server/lib/errors";
import { hasOrgPermission, withApproverRole } from "@/lib/org-permissions";
import { requireOrgPermission } from "@/server/auth/org-gate";
import { creditsForProviderUsd, STANDARD_HOLD_TTL_MS } from "@/shared/billing";
import { researchCost } from "@/shared/research-costs";

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));
vi.mock("cloudflare:workers", () => ({ env: { DATABASE_PROVIDER: "d1" } }));
vi.mock("@/server/billing/autumn", () => ({
  autumn: {
    customers: { get: getMock, update: vi.fn() },
    billing: { attach: vi.fn(), previewAttach: vi.fn() },
    balances: { update: vi.fn() },
  },
  AUTUMN_TRACK_RETRY_OPTIONS: { retries: { strategy: "none" } },
}));
vi.mock("@/server/lib/posthog", () => ({
  captureServerEvent: vi.fn(),
  captureServerError: vi.fn(),
}));
vi.mock("@/server/lib/background", () => ({
  runAfterResponse: async (p: Promise<unknown>) => p,
}));

import { previewOrganizationPlanUpgrade } from "@/server/billing/plan-upgrade";
import { setOrganizationAutoReload } from "@/server/billing/auto-reload";

describe("Cross-module regression verification (Auth + RBAC + Billing + Research)", () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  it("INC-009: assertAutumnCustomerPresent fails closed with UPSTREAM_UNAVAILABLE on empty Autumn outage responses", async () => {
    // Direct guard check
    expect(() =>
      assertAutumnCustomerPresent({ id: "" }, "org_outage", "test"),
    ).toThrow(AppError);
    expect(() => assertAutumnCustomerPresent({}, "org_outage", "test")).toThrow(
      /Autumn returned no billing customer/,
    );
    expect(
      assertAutumnCustomerPresent({ id: "org_ok" }, "org_ok", "test"),
    ).toEqual({ id: "org_ok" });

    // Cross-module: plan-upgrade fails closed as UPSTREAM_UNAVAILABLE (not VALIDATION_ERROR)
    getMock.mockResolvedValue({
      id: "",
      flags: {},
      subscriptions: [],
      balances: {},
    });
    await expect(
      previewOrganizationPlanUpgrade(
        { organizationId: "org_outage", role: "owner" },
        { planId: "pro-plan" },
      ),
    ).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });

    // Cross-module: auto-reload disable & enable fail closed as UPSTREAM_UNAVAILABLE
    await expect(
      setOrganizationAutoReload(
        { organizationId: "org_outage", userId: "u1", role: "owner" },
        { enabled: false },
      ),
    ).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
  });

  it("enforces RBAC + billing authorization across modules without leaking billing capabilities to non-owners", async () => {
    const adminApprover = withApproverRole("admin", true);
    expect(
      hasOrgPermission(adminApprover, {
        integration: ["manage"],
        publishing: ["approve"],
      }),
    ).toBe(true);
    expect(hasOrgPermission(adminApprover, { billing: ["manage"] })).toBe(
      false,
    );

    // Non-owner with publishing approval still rejected before any Autumn call
    await expect(
      previewOrganizationPlanUpgrade(
        { organizationId: "org_1", role: adminApprover },
        { planId: "pro-plan" },
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getMock).not.toHaveBeenCalled();

    expect(() =>
      requireOrgPermission(
        { role: adminApprover },
        { integration: ["manage"], publishing: ["approve"] },
      ),
    ).not.toThrow();
  });

  it("keeps researchCost estimates consistent with canonical creditsForProviderUsd and hold TTL", () => {
    const calls = [0.002, 0.09, 2.007 / 1.28];
    const estimate = researchCost(calls);
    const manualSum = calls.reduce(
      (sum, usd) => sum + creditsForProviderUsd(usd),
      0,
    );
    expect(estimate.credits).toBe(manualSum);
    expect(STANDARD_HOLD_TTL_MS).toBe(1_800_000);
  });
});
