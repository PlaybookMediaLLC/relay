import { describe, expect, it } from "vitest";
import {
  applyBillingMarkupUsd,
  autoReloadSettingsSchema,
  canUpgradePlan,
  CHECKOUT_PLAN_IDS,
  creditsForProviderUsd,
  isAutoReloadBudgetSpent,
  LOCAL_VOLUME_COST_USD,
} from "@/shared/billing";
import { GOOGLE_ADS_LIVE_TASK_USD } from "@/shared/research-costs";
import {
  hasApproverRole,
  hasOrgPermission,
  withApproverRole,
} from "@/lib/org-permissions";
import { safeHttpUrl } from "@/shared/safe-url";
import { formatRelativeTime } from "@/shared/relative-time";
import { parseGateConfig } from "@/shared/releaseGate";
import {
  arbArray,
  arbFloat,
  arbInt,
  arbOneOf,
  arbPair,
  arbString,
  assertProperty,
} from "../../verification/lib/pbt";

describe("Property-based & boundary-value verification", () => {
  it("INC-001: creditsForProviderUsd has zero IEEE-754 +1 credit drift across exact-credit amounts", () => {
    // Previously, 731 exact-credit marked-up amounts (e.g. 2.007 USD = 2007 credits)
    // drifted upward by +1 credit due to float division/multiplication noise.
    for (let credits = 1; credits <= 10_000; credits++) {
      const exactRawUsd = credits / 1280; // rawUsd * 1.28 * 1000 === credits
      expect(creditsForProviderUsd(exactRawUsd)).toBe(credits);
    }

    // Boundary & invalid inputs
    expect(creditsForProviderUsd(0)).toBe(0);
    expect(creditsForProviderUsd(-1)).toBe(0);
    expect(creditsForProviderUsd(Number.NaN)).toBe(0);
    expect(creditsForProviderUsd(Number.POSITIVE_INFINITY)).toBe(0);
    expect(creditsForProviderUsd(Number.NEGATIVE_INFINITY)).toBe(0);

    // Property: always integer, non-negative, monotonic in rawUsd
    assertProperty(
      "creditsForProviderUsd monotonicity and integrality",
      arbPair(arbFloat(0, 500), arbFloat(0, 100)),
      ([a, delta]) => {
        const ca = creditsForProviderUsd(a);
        const cb = creditsForProviderUsd(a + delta);
        expect(Number.isInteger(ca)).toBe(true);
        expect(Number.isInteger(cb)).toBe(true);
        expect(ca).toBeGreaterThanOrEqual(0);
        expect(cb).toBeGreaterThanOrEqual(ca);
        expect(applyBillingMarkupUsd(a)).toBeGreaterThanOrEqual(0);
      },
      { runs: 500, seed: 20261206 },
    );

    // Property: ceiling rounding is sub-additive across arbitrary call batches
    assertProperty(
      "creditsForProviderUsd batch sub-additivity",
      arbArray(arbFloat(0, 25), 12),
      (calls) => {
        const totalUsd = calls.reduce((acc, v) => acc + v, 0);
        const batchedCredits = creditsForProviderUsd(totalUsd);
        const itemizedCredits = calls.reduce(
          (acc, v) => acc + creditsForProviderUsd(v),
          0,
        );
        expect(itemizedCredits).toBeGreaterThanOrEqual(batchedCredits);
      },
      { runs: 300, seed: 20261207 },
    );

    // Canonical constant equivalence (ADR-001)
    expect(GOOGLE_ADS_LIVE_TASK_USD).toBe(LOCAL_VOLUME_COST_USD);
  });

  it("canUpgradePlan is strictly irreflexive, asymmetric, and monthly-only", () => {
    const allPlans: readonly (string | null)[] = [
      null,
      "free",
      ...CHECKOUT_PLAN_IDS,
      "unknown-plan",
    ];
    for (const from of allPlans) {
      expect(canUpgradePlan(from, from ?? "base-plan")).toBe(false);
      for (const to of allPlans) {
        if (!to) continue;
        if (canUpgradePlan(from, to)) {
          // Asymmetric: cannot upgrade backwards
          expect(canUpgradePlan(to, from ?? "")).toBe(false);
          // Annual plans are never self-serve upgrade targets
          expect(to.endsWith("-annual")).toBe(false);
        }
      }
    }
    expect(canUpgradePlan("base-plan", "pro-plan")).toBe(true);
    expect(canUpgradePlan("base-plan", "agency-plan")).toBe(true);
    expect(canUpgradePlan("pro-plan", "agency-plan")).toBe(true);
    expect(canUpgradePlan("agency-plan", "pro-plan")).toBe(false);
    expect(canUpgradePlan("base-plan-annual", "pro-plan")).toBe(false);
  });

  it("autoReloadSettingsSchema and budget boundary enforcement", () => {
    assertProperty(
      "autoReloadSettingsSchema boundary consistency",
      arbPair(arbInt(0, 120), arbInt(0, 1200)),
      ([amountUsd, monthlyLimitUsd]) => {
        const parsed = autoReloadSettingsSchema.safeParse({
          amountUsd,
          monthlyLimitUsd,
        });
        const expectedValid =
          amountUsd >= 10 &&
          amountUsd <= 99 &&
          monthlyLimitUsd >= 10 &&
          monthlyLimitUsd <= 1000 &&
          monthlyLimitUsd >= amountUsd;
        expect(parsed.success).toBe(expectedValid);
      },
      { runs: 400, seed: 99001 },
    );

    expect(isAutoReloadBudgetSpent(95, 100)).toBe(false);
    expect(isAutoReloadBudgetSpent(95.01, 100)).toBe(true);
    expect(isAutoReloadBudgetSpent(100, 100)).toBe(true);
  });

  it("withApproverRole / hasApproverRole round-trip and composite RBAC monotonicity", () => {
    const baseRoles = [
      "owner",
      "admin",
      "member",
      "admin,approver",
      "member,approver",
    ] as const;
    assertProperty(
      "withApproverRole idempotence and preservation",
      arbOneOf(baseRoles),
      (role) => {
        const granted = withApproverRole(role, true);
        expect(hasApproverRole(granted)).toBe(true);
        expect(hasOrgPermission(granted, { publishing: ["approve"] })).toBe(
          true,
        );
        // Removing approver never leaves "approver" token
        const revoked = withApproverRole(granted, false);
        expect(hasApproverRole(revoked)).toBe(false);
        // Owner retains publishing:approve even without explicit approver token
        if (role === "owner") {
          expect(hasOrgPermission(revoked, { publishing: ["approve"] })).toBe(
            true,
          );
        } else {
          expect(hasOrgPermission(revoked, { publishing: ["approve"] })).toBe(
            false,
          );
        }
      },
      { runs: 100, seed: 4242 },
    );
  });

  it("safeHttpUrl never outputs non-http(s) schemes or embedded credentials across fuzzed strings", () => {
    assertProperty(
      "safeHttpUrl scheme and credential safety",
      arbString(80),
      (raw) => {
        const safe = safeHttpUrl(raw);
        if (safe !== null) {
          const parsed = new URL(safe);
          expect(["http:", "https:"]).toContain(parsed.protocol);
          expect(parsed.username).toBe("");
          expect(parsed.password).toBe("");
        }
      },
      { runs: 500, seed: 7777 },
    );
  });

  it("formatRelativeTime and parseGateConfig handle boundary and malformed inputs safely", () => {
    expect(formatRelativeTime("not-a-date")).toBe("");
    expect(formatRelativeTime(new Date().toISOString())).toBe("just now");
    expect(
      formatRelativeTime(new Date(Date.now() - 3 * 3600_000).toISOString()),
    ).toContain("3 hours ago");

    assertProperty(
      "parseGateConfig never throws on arbitrary malformed strings",
      arbString(60),
      (raw) => {
        const result = parseGateConfig(raw);
        expect("config" in result || "error" in result).toBe(true);
      },
      { runs: 200, seed: 31337 },
    );
  });
});
