import { describe, expect, it } from "vitest";
import {
  aiVisibilityPayloadSchema,
  localRankPayloadSchema,
  rankCheckPayloadSchema,
  seoCheckPayloadSchema,
  siteAuditPayloadSchema,
} from "./payloadSchemas";
import { parseRuntimeEnv } from "@/server/lib/runtime-env";

describe("Workflow payload schemas & runtime env validation", () => {
  const customer = {
    organizationId: "org-1",
    userId: "user-1",
    userEmail: "founder@example.com",
    projectId: "proj-1",
  };

  it("accepts valid payloads and preserves backward-compatible extra fields", () => {
    expect(
      localRankPayloadSchema.safeParse({
        checkId: "chk-1",
        customer,
        legacyField: true,
      }).success,
    ).toBe(true);

    expect(
      rankCheckPayloadSchema.safeParse({
        runId: "run-1",
        configId: "cfg-1",
        billingCustomer: customer,
        projectId: "proj-1",
        domain: "example.com",
        locationCode: 2840,
        languageCode: "en",
        devices: "both",
        serpDepth: 20,
        trigger: "manual",
      }).success,
    ).toBe(true);

    expect(
      siteAuditPayloadSchema.safeParse({
        auditId: "aud-1",
        billingCustomer: customer,
        projectId: "proj-1",
        startUrl: "https://example.com",
        config: { maxPages: 50 },
      }).success,
    ).toBe(true);

    expect(
      aiVisibilityPayloadSchema.safeParse({ runId: "ai-1", customer }).success,
    ).toBe(true);
    expect(
      aiVisibilityPayloadSchema.safeParse({
        setupProjectId: "proj-1",
        customer,
      }).success,
    ).toBe(true);
    expect(seoCheckPayloadSchema.safeParse({ runId: "seo-1" }).success).toBe(
      true,
    );
  });

  it("rejects malformed or missing required fields across all 5 Workflows", () => {
    expect(localRankPayloadSchema.safeParse({ checkId: "" }).success).toBe(
      false,
    );
    expect(
      rankCheckPayloadSchema.safeParse({ runId: "r1", serpDepth: -5 }).success,
    ).toBe(false);
    expect(siteAuditPayloadSchema.safeParse({ auditId: "a1" }).success).toBe(
      false,
    );
    expect(aiVisibilityPayloadSchema.safeParse({ customer }).success).toBe(
      false,
    );
    expect(seoCheckPayloadSchema.safeParse({}).success).toBe(false);
  });

  it("validates every canonical AUTH_MODE (including password) and DATABASE_PROVIDER in parseRuntimeEnv", () => {
    for (const mode of [
      "cloudflare_access",
      "local_noauth",
      "hosted",
      "password",
      "everyapp",
    ] as const) {
      expect(
        parseRuntimeEnv({ AUTH_MODE: mode, DATABASE_PROVIDER: "postgres" }),
      ).toEqual({ AUTH_MODE: mode, DATABASE_PROVIDER: "postgres" });
    }
    expect(() => parseRuntimeEnv({ AUTH_MODE: "invalid_mode" })).toThrow(
      /Invalid runtime environment configuration/,
    );
  });
});
