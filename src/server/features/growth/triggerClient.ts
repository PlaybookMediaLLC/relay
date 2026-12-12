import { z } from "zod";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import { growthJobsMode } from "./internalAuth";

const DEFAULT_TRIGGER_API_URL = "https://api.trigger.dev";

const triggerResponseSchema = z.object({
  id: z.string().min(1),
});

const publicTokenResponseSchema = z.object({
  token: z.string().min(1),
});

export type TriggerTaskOptions = {
  concurrencyKey?: string;
  idempotencyKey?: string;
  idempotencyKeyTTL?: string;
  tags?: string[];
  debounce?: {
    key: string;
    delay: string;
    mode?: "leading" | "trailing";
    maxDelay?: string;
  };
};

export type RealtimeRunHandle = {
  runId: string;
  publicAccessToken: string | null;
};

async function triggerApiConfig(): Promise<{
  apiUrl: string;
  secretKey: string;
} | null> {
  if ((await growthJobsMode()) !== "trigger") return null;
  const secretKey = await getOptionalEnvValue("TRIGGER_SECRET_KEY");
  if (!secretKey) return null;
  const apiUrl =
    (await getOptionalEnvValue("TRIGGER_API_URL"))?.replace(/\/$/, "") ||
    DEFAULT_TRIGGER_API_URL;
  return { apiUrl, secretKey };
}

/**
 * Triggers a Trigger.dev v4 task over REST without bundling `@trigger.dev/sdk`
 * into the Cloudflare Worker. Returns `null` when Trigger.dev is disabled or
 * temporarily unreachable so callers can fall back cleanly.
 */
export async function triggerTask(
  taskId: string,
  payload: unknown,
  options?: TriggerTaskOptions,
): Promise<{ runId: string } | null> {
  const config = await triggerApiConfig();
  if (!config) return null;
  const response = await fetch(
    `${config.apiUrl}/api/v1/tasks/${encodeURIComponent(taskId)}/trigger`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.secretKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        payload,
        ...(options ? { options } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    },
  ).catch(() => null);
  if (!response?.ok) {
    await response?.body?.cancel();
    return null;
  }
  const parsed = triggerResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  return parsed.success ? { runId: parsed.data.id } : null;
}

async function createRunPublicToken(
  config: { apiUrl: string; secretKey: string },
  runId: string,
  expirationTime = "30m",
): Promise<string | null> {
  const response = await fetch(`${config.apiUrl}/api/v1/auth/public-tokens`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.secretKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      scopes: [`read:runs:${runId}`],
      expirationTime,
    }),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null);
  if (!response?.ok) {
    await response?.body?.cancel();
    return null;
  }
  const parsed = publicTokenResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  return parsed.success ? parsed.data.token : null;
}

/**
 * Triggers a task and mints a short-lived read-only Realtime token scoped to
 * that single run. Returns `null` when Trigger.dev is not active.
 */
export async function triggerRealtimeTask(
  taskId: string,
  payload: unknown,
  options?: TriggerTaskOptions,
): Promise<RealtimeRunHandle | null> {
  const config = await triggerApiConfig();
  if (!config) return null;
  const triggered = await triggerTask(taskId, payload, options);
  if (!triggered) return null;
  // The browser polls only the standard API. Never send another issuer's token there.
  const publicAccessToken =
    config.apiUrl === DEFAULT_TRIGGER_API_URL
      ? await createRunPublicToken(config, triggered.runId)
      : null;
  return { runId: triggered.runId, publicAccessToken };
}
