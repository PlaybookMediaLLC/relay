import { z } from "zod";

export const COMMIT_SHA_REGEX = /^[0-9a-f]{40}$/;
const SAFE_CUE_ID_REGEX = /^[a-zA-Z0-9._-]+$/;

export const ttsProviderSchema = z.enum(["kokoro", "openai", "espeak-ng"]);
export type TtsProvider = z.infer<typeof ttsProviderSchema>;

const narrationCueSchema = z.object({
  id: z.string().min(1).regex(SAFE_CUE_ID_REGEX),
  text: z.string().min(1),
  startSec: z.number().nonnegative(),
  endSec: z.number().positive(),
  durationSec: z.number().positive(),
  route: z.string().min(1).optional(),
  acceptanceCriterionId: z.string().min(1).optional(),
  highlightLabel: z.string().min(1).optional(),
});
export type NarrationCue = z.infer<typeof narrationCueSchema>;

const acceptanceCriterionSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  verified: z.boolean(),
  timestamp: z.string().min(1).optional(),
  cueIds: z.array(z.string().min(1)).optional(),
  evidence: z.string().min(1).optional(),
});
export type AcceptanceCriterion = z.infer<typeof acceptanceCriterionSchema>;

export const assertionResultSchema = z.object({
  name: z.string().min(1),
  command: z.string().min(1),
  status: z.enum(["passed", "failed", "skipped"]),
  passedCount: z.number().int().nonnegative().optional(),
  failedCount: z.number().int().nonnegative().optional(),
  notes: z.string().min(1).optional(),
});
export type AssertionResult = z.infer<typeof assertionResultSchema>;

const reviewFindingSummarySchema = z.object({
  id: z.string().min(1),
  reviewer: z.string().min(1),
  severity: z.enum(["P0", "P1", "P2", "P3"]),
  summary: z.string().min(1),
  status: z.enum(["resolved", "accepted", "open"]),
});

export const reviewSummarySchema = z.object({
  reviewers: z.array(z.string().min(1)).min(1),
  reviewerSources: z.array(z.string().min(1)).optional(),
  specialistRationale: z.string().min(1).optional(),
  blockingDefectsResolved: z.number().int().nonnegative(),
  unresolvedBlockers: z.number().int().nonnegative(),
  verdict: z.enum(["approved", "changes_requested", "pending"]),
  findings: z.array(reviewFindingSummarySchema).optional(),
  notes: z.string().min(1).optional(),
});
export type ReviewSummary = z.infer<typeof reviewSummarySchema>;

const httpsUrlSchema = z
  .string()
  .url()
  .refine((value) => value.startsWith("https://"), {
    message: "Video URL must use https://",
  });

const videoSpecSchema = z.object({
  path: z.string().min(1).optional(),
  url: httpsUrlSchema.optional(),
  codecVideo: z.literal("h264"),
  codecAudio: z.literal("aac"),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive(),
  durationSeconds: z.number().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export type VideoSpec = z.infer<typeof videoSpecSchema>;

const preservedArtifactsSchema = z.object({
  rawFootagePath: z.string().min(1).optional(),
  transcriptPath: z.string().min(1).optional(),
  captionsSrtPath: z.string().min(1).optional(),
  captionsVttPath: z.string().min(1).optional(),
  playwrightTracePath: z.string().min(1).optional(),
  keyframesDir: z.string().min(1).optional(),
});

export const addressedReviewCommentSchema = z.object({
  reference: z.string().min(1),
  status: z.enum(["addressed", "outstanding"]),
  resolution: z.string().min(1),
});

export const backendCommandBeatSchema = z.object({
  id: z.string().min(1).regex(SAFE_CUE_ID_REGEX),
  acceptanceCriterionId: z.string().min(1),
  criterionDescription: z.string().min(1),
  title: z.string().min(1),
  command: z.string().min(1),
  args: z.array(z.string()),
  highlightPattern: z.string().min(1).optional(),
  narration: z.string().min(1),
});
export type BackendCommandBeat = z.infer<typeof backendCommandBeatSchema>;

const baseEvidenceFields = {
  schemaVersion: z.literal(1),
  repository: z.string().min(1),
  branch: z.string().min(1),
  commitSha: z.string().regex(COMMIT_SHA_REGEX),
  prNumber: z.number().int().positive().nullable(),
  capturedAt: z.string().datetime(),
  testEnvironment: z.string().min(1),
  acceptanceCriteria: z.array(acceptanceCriterionSchema).min(1),
  assertions: z.array(assertionResultSchema).min(1),
  knownLimitations: z.array(z.string().min(1)),
  review: reviewSummarySchema,
  addressedReviewComments: z.array(addressedReviewCommentSchema).optional(),
};

const uiVideoEvidenceSchema = z.object({
  ...baseEvidenceFields,
  mode: z.literal("ui"),
  routes: z.array(z.string().min(1)).min(1),
  ttsProvider: ttsProviderSchema,
  ttsVoice: z.string().min(1),
  video: videoSpecSchema,
  cues: z.array(narrationCueSchema).min(1),
  artifacts: preservedArtifactsSchema,
});

const backendVideoEvidenceSchema = z.object({
  ...baseEvidenceFields,
  mode: z.literal("backend"),
  scope: z.array(z.string().min(1)).min(1),
  ttsProvider: ttsProviderSchema,
  ttsVoice: z.string().min(1),
  video: videoSpecSchema,
  cues: z.array(narrationCueSchema).min(1),
  artifacts: preservedArtifactsSchema,
});

const nonDemonstrableEvidenceSchema = z.object({
  ...baseEvidenceFields,
  mode: z.literal("non-demonstrable"),
  nonDemonstrableReason: z.string().trim().min(20),
  equivalentArtifacts: z.array(z.string().min(1)).min(1),
});

export const prVideoEvidenceSchema = z.discriminatedUnion("mode", [
  uiVideoEvidenceSchema,
  backendVideoEvidenceSchema,
  nonDemonstrableEvidenceSchema,
]);
export type PrVideoEvidence = z.infer<typeof prVideoEvidenceSchema>;

export function formatMmSs(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const SENSITIVE_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "GitHub classic token", pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
  {
    label: "GitHub fine-grained token",
    pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  },
  { label: "OpenAI/Stripe secret key", pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { label: "AWS access key ID", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  {
    label: "Private key block",
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  },
  {
    label: "Bearer token",
    pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{24,}(?=$|[\s"'`,;)\]}])/,
  },
  {
    label: "Basic auth header",
    pattern: /\bBasic\s+[A-Za-z0-9+/]{16,}={0,2}(?=$|[\s"'`,;)\]}])/,
  },
  {
    label: "Basic auth credential in URL",
    pattern: /https?:\/\/[^/\s:@]+:[^/\s@]{8,}@/,
  },
  {
    label: "Postgres connection string",
    pattern: /postgres(?:ql)?:\/\/[^/\s:@]+:[^/\s@]{4,}@/,
  },
];

/** Returns labels for any credential or secret patterns detected in text. */
export function findSensitiveDataLeaks(text: string): string[] {
  const leaks: string[] = [];
  for (const { label, pattern } of SENSITIVE_PATTERNS) {
    if (pattern.test(text)) {
      leaks.push(label);
    }
  }
  return leaks;
}
