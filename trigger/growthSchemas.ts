import { createHmac, randomUUID } from "node:crypto";
import { SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import { AbortTaskRunError } from "@trigger.dev/sdk";
import { z } from "zod";
import { injectTraceHeaders } from "./otel";

export const itemSchema = z.object({
  kind: z.string().min(1),
  projectId: z.string().min(1),
  scheduleId: z.string().nullable(),
  windowKey: z.string().min(1),
  skipOpportunityRefresh: z.boolean().optional(),
});
export type RunPayload = z.infer<typeof itemSchema>;

export const githubWebhookPayloadSchema = z.object({
  delivery: z.string().min(1),
  payload: z.unknown(),
});
export type GithubWebhookPayload = z.infer<typeof githubWebhookPayloadSchema>;

export const autumnWebhookPayloadSchema = z.object({
  customerId: z.string().min(1),
});
export type AutumnWebhookPayload = z.infer<typeof autumnWebhookPayloadSchema>;

// Only docs indexing can be retried. A paid action must not run both in a
// background retry and inline when the enqueue acknowledgement is lost.
export const onDemandPayloadSchema = z.object({
  kind: z.literal("index_docs"),
  projectId: z.string().min(1).max(100),
  organizationId: z.string().min(1).max(100),
  userId: z.string().min(1).max(100),
  role: z.string().min(1).max(100),
});
export type OnDemandPayload = z.infer<typeof onDemandPayloadSchema>;

export const dueItemsResponseSchema = z.object({
  items: z.array(itemSchema),
});

export const digestPageResponseSchema = z.object({
  sent: z.number().int().nonnegative(),
  hasMore: z.boolean(),
  nextCursor: z.string().nullable().optional(),
});

const triggerEnvSchema = z.object({
  GROWTH_JOBS_SECRET: z
    .string()
    .min(16, "GROWTH_JOBS_SECRET must be at least 16 characters"),
  RELAY_INTERNAL_URL: z
    .string()
    .url("RELAY_INTERNAL_URL must be a valid http(s) URL")
    .refine(
      (v) => v.startsWith("https://") || v.startsWith("http://"),
      "RELAY_INTERNAL_URL must use http(s)",
    ),
});

export function requireTriggerConfig(
  env: Record<string, string | undefined> = process.env,
): { readonly secret: string; readonly baseUrl: string } {
  const parsed = triggerEnvSchema.safeParse({
    GROWTH_JOBS_SECRET: env.GROWTH_JOBS_SECRET,
    RELAY_INTERNAL_URL: env.RELAY_INTERNAL_URL,
  });
  if (!parsed.success) {
    throw new AbortTaskRunError(
      `Invalid Trigger.dev configuration: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
    );
  }
  return {
    secret: parsed.data.GROWTH_JOBS_SECRET,
    baseUrl: parsed.data.RELAY_INTERNAL_URL.replace(/\/$/, ""),
  };
}

export function parsePayloadOrAbort<T>(
  schema: z.ZodType<T>,
  payload: unknown,
  taskId: string,
): T {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new AbortTaskRunError(
      `Invalid payload for ${taskId}: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
    );
  }
  return parsed.data;
}

export async function readJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { rawText: text.slice(0, 200) };
  }
}

/** Signs `{timestamp}.{body}` with validated GROWTH_JOBS_SECRET and posts it. */
export async function callWorker(
  path: string,
  body: object,
  timeoutMs = 110_000,
): Promise<Response> {
  const { secret, baseUrl } = requireTriggerConfig();
  const timestamp = String(Math.floor(Date.now() / 1000));
  const raw = JSON.stringify(body);
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${raw}`)
    .digest("hex");
  const requestId = randomUUID();
  const startedAt = Date.now();
  return trace.getTracer("relay-trigger").startActiveSpan(
    `relay.worker.callback ${path}`,
    {
      kind: SpanKind.CLIENT,
      attributes: {
        "http.request.method": "POST",
        "url.path": path,
        "http.request_id": requestId,
      },
    },
    async (span) => {
      try {
        const headers = injectTraceHeaders({
          "content-type": "application/json",
          "x-relay-timestamp": timestamp,
          "x-relay-signature": signature,
          "x-request-id": requestId,
        });
        const response = await fetch(`${baseUrl}${path}`, {
          method: "POST",
          headers,
          body: raw,
          signal: AbortSignal.timeout(timeoutMs),
        });
        span.setAttribute("http.response.status_code", response.status);
        span.setAttribute("relay.duration_ms", Date.now() - startedAt);
        if (!response.ok) {
          span.setStatus({
            code: SpanStatusCode.ERROR,
            message: `HTTP ${response.status}`,
          });
        }
        return response;
      } catch (error) {
        span.setAttribute("relay.duration_ms", Date.now() - startedAt);
        span.setAttribute(
          "error.type",
          error instanceof Error ? error.name : typeof error,
        );
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error instanceof Error ? error.name : "worker_call_failed",
        });
        throw error;
      } finally {
        span.end();
      }
    },
  );
}

export function workerTimeoutMs(maxDurationSeconds: number): number {
  return Math.max(30, Math.min(maxDurationSeconds - 10, 290)) * 1000;
}

export function isFatalClientError(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}
