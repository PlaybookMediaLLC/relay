import { z } from "zod";
import { GROWTH_JOB_KINDS } from "@/db/growth-jobs.schema";

// RFC-0008 5.4: the body of a signed run request from a Trigger.dev task.
export const growthRunInputSchema = z.object({
  kind: z.enum([...GROWTH_JOB_KINDS, "audit_followup"]),
  projectId: z.string().min(1).max(100),
  scheduleId: z.string().min(1).max(100).nullish(),
  windowKey: z.string().min(1).max(100),
  triggerRunId: z.string().min(1).max(100).nullish(),
  skipOpportunityRefresh: z.boolean().optional(),
  attempt: z.number().int().min(1).max(20),
  maxAttempts: z.number().int().min(1).max(20),
});
export type GrowthRunInput = z.infer<typeof growthRunInputSchema>;
export type GrowthJobKind = GrowthRunInput["kind"];

export const growthDigestInputSchema = z.object({
  afterId: z.string().min(1).max(100).optional(),
});

export const githubAppWebhookInternalSchema = z.object({
  delivery: z.string().min(1).max(200),
  payload: z.unknown(),
});

export const autumnWebhookInternalSchema = z.object({
  customerId: z.string().min(1).max(200),
});

// Only docs indexing can be retried. A paid action must not run both in a
// background retry and inline when the enqueue acknowledgement is lost.
export const ondemandJobInputSchema = z.object({
  kind: z.literal("index_docs"),
  projectId: z.string().min(1).max(100),
  organizationId: z.string().min(1).max(100),
  userId: z.string().min(1).max(100),
  role: z.string().min(1).max(100),
});
// RFC-0008 5.10: one row of the Automation tab.
export const saveScheduleInputSchema = z.object({
  projectId: z.string().min(1),
  kind: z.enum(GROWTH_JOB_KINDS),
  enabled: z.boolean(),
  interval: z.enum(["daily", "weekly"]),
  hourUtc: z.number().int().min(0).max(23),
});
export type SaveScheduleInput = z.infer<typeof saveScheduleInputSchema>;
export const automationProjectInputSchema = z.object({
  projectId: z.string().min(1),
});
export const runLogsInputSchema = automationProjectInputSchema.extend({
  runId: z.string().min(1),
});
