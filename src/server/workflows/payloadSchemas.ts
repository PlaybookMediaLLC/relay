import { z } from "zod";

/**
 * Backward-compatible Zod payload schemas for all 5 Cloudflare Workflows.
 *
 * In-flight Workflow instances resume on newly deployed code with previously
 * persisted params (AGENTS.md), so schemas validate core required fields and
 * allow forward/backward-compatible optional fields via `.passthrough()`.
 */
export const billingCustomerContextSchema = z
  .object({
    organizationId: z.string().min(1),
    userEmail: z.string(),
    userId: z.string().min(1),
    projectId: z.string().min(1).optional(),
  })
  .passthrough();

export const localRankPayloadSchema = z
  .object({
    checkId: z.string().min(1),
    customer: billingCustomerContextSchema,
  })
  .passthrough();

export const rankCheckPayloadSchema = z
  .object({
    runId: z.string().min(1),
    configId: z.string().min(1),
    billingCustomer: billingCustomerContextSchema,
    projectId: z.string().min(1),
    domain: z.string().min(1),
    locationCode: z.number().int(),
    languageCode: z.string().min(1),
    locationName: z.string().optional(),
    devices: z.enum(["both", "desktop", "mobile"]),
    serpDepth: z.number().int().positive(),
    trigger: z.enum(["manual", "scheduled"]),
    keywordIds: z.array(z.string().min(1)).optional(),
    maxCostCredits: z.number().int().nonnegative().optional(),
  })
  .passthrough();

export const siteAuditPayloadSchema = z
  .object({
    auditId: z.string().min(1),
    billingCustomer: billingCustomerContextSchema,
    projectId: z.string().min(1),
    startUrl: z.string().min(1),
    config: z.record(z.string(), z.unknown()),
    access: z.unknown().optional(),
    renderLocks: z.array(z.unknown()).optional(),
  })
  .passthrough();

export const aiVisibilityPayloadSchema = z.union([
  z
    .object({
      runId: z.string().min(1),
      customer: billingCustomerContextSchema,
    })
    .passthrough(),
  z
    .object({
      setupProjectId: z.string().min(1),
      runSeededTracking: z.boolean().optional(),
      customer: billingCustomerContextSchema,
    })
    .passthrough(),
]);

export const seoCheckPayloadSchema = z
  .object({
    runId: z.string().min(1),
  })
  .passthrough();
