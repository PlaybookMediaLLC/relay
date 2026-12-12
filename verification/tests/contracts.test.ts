import { describe, expect, it } from "vitest";
import { errorCodeSchema } from "@/shared/error-codes";
import {
  AUTUMN_MAX_PLAN_ID,
  AUTUMN_PAID_PLAN_ID,
  AUTUMN_PRO_PLAN_ID,
  AUTUMN_SEO_DATA_TOP_UP_PLAN_ID,
  autoReloadSettingsSchema,
  CHECKOUT_PLAN_IDS,
  STANDARD_HOLD_TTL_MS,
} from "@/shared/billing";
import { gateSummary, parseGateConfig } from "@/shared/releaseGate";
import { AUDIT_ACTIONS } from "@/shared/auditActions";
import { SPEND_STATUSES } from "@/db/spend.schema";
import { createProjectSchema } from "@/types/schemas/projects";
import {
  languageCodeSchema,
  locationCodeSchema,
  projectIdSchema,
} from "@/server/mcp/schemas";

describe("API, Billing, Release Gate & Audit wire contracts", () => {
  it("preserves stable ErrorCode contract required by client and MCP consumers", () => {
    const requiredCodes = [
      "UNAUTHENTICATED",
      "FORBIDDEN",
      "NOT_FOUND",
      "VALIDATION_ERROR",
      "CONFLICT",
      "RATE_LIMITED",
      "PAYMENT_REQUIRED",
      "INSUFFICIENT_CREDITS",
      "SPEND_LIMIT_REACHED",
      "UPSTREAM_UNAVAILABLE",
      "INTERNAL_ERROR",
    ] as const;

    const codeSet = new Set<string>(errorCodeSchema.options);
    for (const code of requiredCodes) {
      expect(codeSet.has(code), `Missing ErrorCode contract: ${code}`).toBe(
        true,
      );
    }
  });

  it("preserves stable billing plan IDs, hold TTL, and spend ledger status enum contract", () => {
    expect(CHECKOUT_PLAN_IDS).toContain(AUTUMN_PAID_PLAN_ID);
    expect(CHECKOUT_PLAN_IDS).toContain(AUTUMN_PRO_PLAN_ID);
    expect(CHECKOUT_PLAN_IDS).toContain(AUTUMN_MAX_PLAN_ID);
    expect(AUTUMN_SEO_DATA_TOP_UP_PLAN_ID).toBe("credit-top-up");
    expect(STANDARD_HOLD_TTL_MS).toBe(30 * 60_000);
    expect(SPEND_STATUSES).toEqual([
      "admitted",
      "settled",
      "released",
      "refused",
      "settle_failed",
    ]);
  });

  it("enforces createProject, autoReload, and MCP input schema contracts", () => {
    expect(
      createProjectSchema.safeParse({ name: "Acme", domain: "acme.com" })
        .success,
    ).toBe(true);
    expect(createProjectSchema.safeParse({ domain: "acme.com" }).success).toBe(
      false,
    );
    expect(createProjectSchema.safeParse({ name: "" }).success).toBe(false);

    expect(
      autoReloadSettingsSchema.safeParse({
        amountUsd: 20,
        monthlyLimitUsd: 100,
      }).success,
    ).toBe(true);
    expect(
      autoReloadSettingsSchema.safeParse({
        amountUsd: 50,
        monthlyLimitUsd: 20,
      }).success,
    ).toBe(false);

    expect(
      projectIdSchema.safeParse("550e8400-e29b-41d4-a716-446655440000").success,
    ).toBe(true);
    expect(projectIdSchema.safeParse("").success).toBe(false);
    expect(locationCodeSchema.safeParse(2840).success).toBe(true);
    expect(locationCodeSchema.safeParse(-1).success).toBe(false);
    expect(languageCodeSchema.safeParse("en").success).toBe(true);
  });

  it("enforces relay-gate.json contract and blocking summary calculation", () => {
    const valid = parseGateConfig(
      JSON.stringify({
        packs: { seo: true, links: true },
        ignore: [{ rule: "missing-h1", path: "/legacy/*" }],
      }),
    );
    expect("config" in valid).toBe(true);
    if ("config" in valid) {
      expect(valid.config.ignore).toHaveLength(1);
    }

    const invalidJson = parseGateConfig("{not valid json");
    expect("error" in invalidJson).toBe(true);

    const summary = gateSummary(
      [
        {
          pack: "seo",
          severity: "blocking",
          path: "/pricing",
          rule: "missing-title",
        },
        {
          pack: "links",
          severity: "warning",
          path: "/blog",
          rule: "slow-asset",
        },
      ],
      [{ rule: "missing-h1", path: "/legacy/*" }],
    );
    expect(summary).toContain("### SEO");
    expect(summary).toContain("missing-title");
    expect(summary).toContain("Ignored by relay-gate.json");
  });

  it("retains critical RFC-0009 audit action enum entries", () => {
    const actions = new Set<string>(AUDIT_ACTIONS);
    for (const required of [
      "opportunity.reviewed",
      "opportunity.approved",
      "proposal.prepared",
      "proposal.approved_and_executed",
      "experiment.deployment_confirmed",
      "spend_limit.changed",
    ]) {
      expect(actions.has(required), `Missing audit action: ${required}`).toBe(
        true,
      );
    }
  });
});
