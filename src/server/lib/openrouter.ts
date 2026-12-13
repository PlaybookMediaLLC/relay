import { ConfigurationError, createGatewayFetch } from "@every-app/sdk/server";
import {
  createOpenRouter,
  type LanguageModelV3,
} from "@openrouter/ai-sdk-provider";
import { isEveryAppAuthMode } from "@/lib/auth-mode";
import { gatewayCallFor } from "@/server/lib/gateway-attribution";
import { getEnvValueSync, getWorkersEnv } from "@/server/lib/runtime-env";
import { withSpan } from "@/server/lib/tracing";

/**
 * How a deployment reaches OpenRouter: with its own key, or behind an Every
 * App gateway (AUTH_MODE=everyapp) through the gateway's AI proxy, which
 * holds the key. The proxy's host is a placeholder the binding never
 * resolves.
 */
export type OpenRouterAccess =
  | { apiKey: string; baseURL?: string }
  | { gatewayFetch: typeof fetch };

const GATEWAY_BASE_URL =
  "https://every-app-gateway.invalid/api/ai/openrouter/api/v1";

function isBehindEveryAppGateway(env: object): boolean {
  return isEveryAppAuthMode(getEnvValueSync(env, "AUTH_MODE"));
}

/** The gateway's AI proxy fetch (whose call it is: gateway-attribution.ts). */
function gatewayOpenRouterFetch(env: object): typeof fetch {
  return createGatewayFetch({
    env,
    for: gatewayCallFor(),
  });
}

/**
 * This deployment's OpenRouter access, or null without one. Sync for
 * samAccess.
 */
export function getOpenRouterAccess(env: object): OpenRouterAccess | null {
  if (isBehindEveryAppGateway(env)) {
    try {
      return { gatewayFetch: gatewayOpenRouterFetch(env) };
    } catch (error) {
      // No gateway binding (and no local key in dev). A call that says
      // nobody's (AttributionError) is a bug, so it is thrown.
      if (error instanceof ConfigurationError) return null;
      throw error;
    }
  }
  const apiKey = getEnvValueSync(env, "OPENROUTER_API_KEY");
  // Any OpenAI-compatible endpoint that speaks OpenRouter's chat API; unset
  // means OpenRouter itself.
  const baseURL = getEnvValueSync(env, "OPENROUTER_BASE_URL");
  return apiKey ? { apiKey, baseURL } : null;
}

export type OpenRouterReasoningEffort = "max" | "high" | "medium" | "low";

function resolveSamReasoningEffort(env: object): OpenRouterReasoningEffort {
  const configured = getEnvValueSync(env, "OPENROUTER_SAM_REASONING_EFFORT");
  if (
    configured === "max" ||
    configured === "high" ||
    configured === "medium" ||
    configured === "low"
  ) {
    return configured;
  }
  return "medium";
}

/** SAM's model, from its Durable Object env. Sync: Think's getModel() is. */
export function buildSamChatModel(
  env: object,
  reasoningEffort?: OpenRouterReasoningEffort,
  // playbook-seam: sticky prompt_cache_key + optional fast-tier routing
  options?: { promptCacheKey?: string; fast?: boolean },
): LanguageModelV3 {
  const access = getOpenRouterAccess(env);
  if (!access) {
    throw new Error("OPENROUTER_API_KEY is required for the Sam agent");
  }
  const modelId = options?.fast
    ? (getEnvValueSync(env, "OPENROUTER_FAST_MODEL") ??
      getEnvValueSync(env, "OPENROUTER_MODEL"))
    : getEnvValueSync(env, "OPENROUTER_MODEL");
  return buildChatAgentModel(
    access,
    modelId,
    reasoningEffort ?? resolveSamReasoningEffort(env),
    options?.promptCacheKey,
  );
}

/** For server code: the access, or the error a missing key always threw. */
export async function requireOpenRouterAccess(): Promise<OpenRouterAccess> {
  const access = getOpenRouterAccess((await getWorkersEnv()) ?? {});
  if (!access) {
    throw new Error(
      "Missing required environment variable: OPENROUTER_API_KEY",
    );
  }
  return access;
}

// OpenRouter model slug used for the Sam in-app chat agent. Override with
// OPENROUTER_MODEL to swap models without a code change.
const DEFAULT_CHAT_AGENT_MODEL = "openai/gpt-5.6-luna";

/**
 * Returns the AI SDK LanguageModel for the chat agent. `usage: { include: true }`
 * turns on OpenRouter usage accounting so each response carries its real USD
 * cost (providerMetadata.openrouter.usage.cost) — which we meter against the
 * shared usage-credit pool.
 *
 * Default model: GPT-5.6 Luna at `reasoning.effort: "max"` — "max" is valid at
 * the OpenRouter API for GPT-5.x but missing from the SDK's effort union, so
 * the reasoning config rides in `extraBody`. Reasoning tokens stream on the
 * separate reasoning channel and are billed as output tokens, which the usage
 * accounting above captures.
 *
 * Sync on purpose: Think's `getModel()` hook is sync and runs on every turn,
 * so the Sam agent reads its access/model from its DO env and builds here.
 */
function tracedOpenRouterFetch(opts: {
  baseFetch: typeof fetch;
  model: string;
  reasoningEffort: OpenRouterReasoningEffort;
  accessMode: "gateway" | "direct";
}): typeof fetch {
  return (async (input, init) =>
    withSpan(
      "gen_ai.chat",
      {
        "gen_ai.system": "openrouter",
        "gen_ai.request.model": opts.model,
        "gen_ai.request.reasoning_effort": opts.reasoningEffort,
        "openrouter.access_mode": opts.accessMode,
      },
      async (span) => {
        const startedAt = Date.now();
        try {
          const response = await opts.baseFetch(input, init);
          span?.setAttribute("http.response.status_code", response.status);
          return response;
        } finally {
          span?.setAttribute("openrouter.duration_ms", Date.now() - startedAt);
        }
      },
    )) as typeof fetch;
}

export function buildChatAgentModel(
  access: OpenRouterAccess,
  modelId?: string,
  reasoningEffort: OpenRouterReasoningEffort = "medium",
  promptCacheKey?: string,
): LanguageModelV3 {
  const model = modelId ?? DEFAULT_CHAT_AGENT_MODEL;
  const openrouter =
    "apiKey" in access
      ? createOpenRouter({
          apiKey: access.apiKey,
          baseURL: access.baseURL,
          fetch: tracedOpenRouterFetch({
            baseFetch: fetch,
            model,
            reasoningEffort,
            accessMode: "direct",
          }),
        })
      : createOpenRouter({
          apiKey: "gateway-managed",
          baseURL: GATEWAY_BASE_URL,
          fetch: tracedOpenRouterFetch({
            baseFetch: access.gatewayFetch,
            model,
            reasoningEffort,
            accessMode: "gateway",
          }),
        });
  return openrouter(model, {
    usage: { include: true },
    extraBody: {
      reasoning: { effort: reasoningEffort },
      // playbook-seam: sticky cache routing across multi-step SAM & report turns
      ...(promptCacheKey ? { prompt_cache_key: promptCacheKey } : {}),
    },
  });
}
