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

export const ondemandJobInputSchema = z.object({
  kind: z.enum([
    "run_performance_lab",
    "detect_opportunities",
    "index_docs",
    "process_support",
    "find_content_gaps",
  ]),
  projectId: z.string().min(1).max(100),
  organizationId: z.string().min(1).max(100),
  userId: z.string().min(1).max(100),
  userEmail: z.string().min(1).max(320),
  role: z.string().min(1).max(100),
  opportunityId: z.string().min(1).max(100).optional(),
  domains: z.array(z.string().min(1).max(255)).max(10).optional(),
  confirmedCredits: z.number().int().min(0).max(1_000_000).optional(),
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
