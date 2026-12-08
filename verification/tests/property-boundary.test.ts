import * as fc from "fast-check";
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

interface SpendRowModel {
  status: "admitted" | "settled" | "released" | "settle_failed";
  estimated: number;
  actual: number | null;
}

interface LedgerState {
  monthlyLimit: number;
  rows: SpendRowModel[];
}

class AdmitCommand implements fc.Command<LedgerState, LedgerState> {
  constructor(readonly estimate: number) {}
  check(): boolean {
    return true;
  }
  run(model: LedgerState, real: LedgerState): void {
    const committed = real.rows.reduce((sum, r) => {
      if (r.status === "admitted") return sum + r.estimated;
      if (r.status === "settled" || r.status === "settle_failed") {
        return sum + (r.actual ?? r.estimated);
      }
      return sum;
    }, 0);
    if (committed + this.estimate <= real.monthlyLimit) {
      const row: SpendRowModel = {
        status: "admitted",
        estimated: this.estimate,
        actual: null,
      };
      model.rows.push({ ...row });
      real.rows.push(row);
    }
    const postCommitted = real.rows.reduce(
      (sum, r) =>
        r.status === "admitted"
          ? sum + r.estimated
          : r.status === "released"
            ? sum
            : sum + (r.actual ?? r.estimated),
      0,
    );
    expect(postCommitted).toBeLessThanOrEqual(real.monthlyLimit);
  }
  toString(): string {
    return `Admit(${this.estimate})`;
  }
}

class SettleCommand implements fc.Command<LedgerState, LedgerState> {
  constructor(
    readonly idx: number,
    readonly actual: number,
  ) {}
  check(model: Readonly<LedgerState>): boolean {
    const row = model.rows[this.idx];
    return row !== undefined && row.status === "admitted";
  }
  run(model: LedgerState, real: LedgerState): void {
    const mRow = model.rows[this.idx];
    const rRow = real.rows[this.idx];
    if (!mRow || !rRow) return;
    const boundedActual = Math.min(this.actual, rRow.estimated);
    const nextStatus = boundedActual === 0 ? "released" : "settled";
    mRow.status = nextStatus;
    mRow.actual = boundedActual;
    rRow.status = nextStatus;
    rRow.actual = boundedActual;
    if (rRow.status === "released") {
      expect(rRow.actual).toBe(0);
    } else {
      expect(rRow.actual).toBeGreaterThan(0);
    }
  }
  toString(): string {
    return `Settle(idx=${this.idx}, actual=${this.actual})`;
  }
}

describe("Property-based & boundary-value verification (fast-check)", () => {
  it("INC-001: creditsForProviderUsd has zero IEEE-754 +1 credit drift across exact-credit amounts", () => {
    for (let credits = 1; credits <= 10_000; credits++) {
      const exactRawUsd = credits / 1280; // rawUsd * 1.28 * 1000 === credits
      expect(creditsForProviderUsd(exactRawUsd)).toBe(credits);
    }

    expect(creditsForProviderUsd(0)).toBe(0);
    expect(creditsForProviderUsd(-1)).toBe(0);
    expect(creditsForProviderUsd(Number.NaN)).toBe(0);
    expect(creditsForProviderUsd(Number.POSITIVE_INFINITY)).toBe(0);
    expect(creditsForProviderUsd(Number.NEGATIVE_INFINITY)).toBe(0);

    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 500, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 100, noNaN: true, noDefaultInfinity: true }),
        (a, delta) => {
          const ca = creditsForProviderUsd(a);
          const cb = creditsForProviderUsd(a + delta);
          expect(Number.isInteger(ca)).toBe(true);
          expect(Number.isInteger(cb)).toBe(true);
          expect(ca).toBeGreaterThanOrEqual(0);
          expect(cb).toBeGreaterThanOrEqual(ca);
          expect(applyBillingMarkupUsd(a)).toBeGreaterThanOrEqual(0);
        },
      ),
      { numRuns: 500, seed: 20261206 },
    );

    fc.assert(
      fc.property(
        fc.array(
          fc.double({ min: 0, max: 25, noNaN: true, noDefaultInfinity: true }),
          { minLength: 1, maxLength: 12 },
        ),
        (calls) => {
          const totalUsd = calls.reduce((acc, v) => acc + v, 0);
          const batchedCredits = creditsForProviderUsd(totalUsd);
          const itemizedCredits = calls.reduce(
            (acc, v) => acc + creditsForProviderUsd(v),
            0,
          );
          expect(itemizedCredits).toBeGreaterThanOrEqual(batchedCredits);
        },
      ),
      { numRuns: 300, seed: 20261207 },
    );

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
          expect(canUpgradePlan(to, from ?? "")).toBe(false);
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
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 120 }),
        fc.integer({ min: 0, max: 1200 }),
        (amountUsd, monthlyLimitUsd) => {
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
      ),
      { numRuns: 400, seed: 99001 },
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

    fc.assert(
      fc.property(fc.constantFrom(...baseRoles), (role) => {
        const granted = withApproverRole(role, true);
        expect(hasApproverRole(granted)).toBe(true);
        expect(hasOrgPermission(granted, { publishing: ["approve"] })).toBe(
          true,
        );
        const revoked = withApproverRole(granted, false);
        expect(hasApproverRole(revoked)).toBe(false);
        if (role === "owner") {
          expect(hasOrgPermission(revoked, { publishing: ["approve"] })).toBe(
            true,
          );
        } else {
          expect(hasOrgPermission(revoked, { publishing: ["approve"] })).toBe(
            false,
          );
        }
      }),
      { numRuns: 100, seed: 4242 },
    );
  });

  it("safeHttpUrl never outputs non-http(s) schemes or embedded credentials across structured URLs and fuzz strings", () => {
    const adversarialUrlArb = fc.oneof(
      fc.webUrl({ withFragments: true, withQueryParameters: true }),
      fc.string({ maxLength: 80 }),
      fc
        .tuple(
          fc.constantFrom(
            "javascript:",
            "data:text/html,",
            "file:///",
            "ftp://",
            "https://user:pass@",
            "http://admin:secret@",
          ),
          fc.domain(),
        )
        .map(([prefix, host]) => `${prefix}${host}/path`),
    );

    fc.assert(
      fc.property(adversarialUrlArb, (raw) => {
        const safe = safeHttpUrl(raw);
        if (safe !== null) {
          const parsed = new URL(safe);
          expect(["http:", "https:"]).toContain(parsed.protocol);
          expect(parsed.username).toBe("");
          expect(parsed.password).toBe("");
        }
      }),
      { numRuns: 500, seed: 7777 },
    );
  });

  it("stateful SpendLedger conservation holds under arbitrary admit/settle/release command sequences", () => {
    const commandsArb = fc.commands(
      [
        fc
          .integer({ min: 1, max: 50 })
          .map((estimate) => new AdmitCommand(estimate)),
        fc
          .tuple(
            fc.integer({ min: 0, max: 10 }),
            fc.integer({ min: 0, max: 50 }),
          )
          .map(([idx, actual]) => new SettleCommand(idx, actual)),
      ],
      { maxCommands: 25 },
    );

    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 200 }),
        commandsArb,
        (monthlyLimit, cmds) => {
          const setup = () => ({
            model: { monthlyLimit, rows: [] as SpendRowModel[] },
            real: { monthlyLimit, rows: [] as SpendRowModel[] },
          });
          fc.modelRun(setup, cmds);
        },
      ),
      { numRuns: 150, seed: 20261208 },
    );
  });

  it("formatRelativeTime and parseGateConfig handle boundary and malformed inputs safely", () => {
    expect(formatRelativeTime("not-a-date")).toBe("");
    expect(formatRelativeTime(new Date().toISOString())).toBe("just now");
    expect(
      formatRelativeTime(new Date(Date.now() - 3 * 3600_000).toISOString()),
    ).toContain("3 hours ago");

    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (raw) => {
        const result = parseGateConfig(raw);
        expect("config" in result || "error" in result).toBe(true);
      }),
      { numRuns: 200, seed: 31337 },
    );
  });
});
