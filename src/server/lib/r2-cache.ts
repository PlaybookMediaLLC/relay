import { env } from "cloudflare:workers";
import { sortBy } from "remeda";
import { describeError } from "@/server/lib/errors";

/**
 * Cache TTL constants in seconds.
 */
export const CACHE_TTL = {
  /** Related keyword research results */
  researchResult: 86400,
} as const;

const CACHE_PREFIX = "dataforseo-cache/";
const EDGE_CACHE_MAX_TTL_SECONDS = 300;
const EDGE_CACHE_ORIGIN = "https://r2-cache.internal/";

export const AI_SEARCH_PROMPT_CACHE_NAMESPACE = "ai-search:prompt-response";

// playbook-seam: front non-GSC R2 cache reads with Cloudflare's per-PoP
// caches.default (5-min ceiling). GSC keys stay R2-only so deleteGscCache
// immediately removes Google user data across every PoP.
function getEdgeCache(): Cache | null {
  if (typeof caches === "undefined") return null;
  const cacheStorage = caches as CacheStorage & { default?: Cache };
  return cacheStorage.default ?? null;
}

function isEdgeCacheableKey(key: string): boolean {
  return !key.startsWith("dashboard:gsc:");
}

function edgeCacheUrl(key: string): string {
  return `${EDGE_CACHE_ORIGIN}${encodeURIComponent(key)}`;
}

/** Full R2 object-key prefix for a cache namespace, for prefix listing. */
export function cacheObjectPrefix(namespace: string): string {
  return `${CACHE_PREFIX}${namespace}:`;
}

/**
 * Build a deterministic cache key from an endpoint slug and input params.
 * Uses a SHA-256 digest for stability across runtimes.
 */
export async function buildCacheKey(
  prefix: string,
  params: Record<string, unknown>,
): Promise<string> {
  const raw = JSON.stringify(
    Object.fromEntries(sortBy(Object.entries(params), ([key]) => key)),
  );

  return `${prefix}:${await sha256Hex(raw)}`;
}

/**
 * Get a cached JSON value from R2. Returns null on miss or expiry, and when R2
 * is failing, so the caller fetches live instead of failing the user's action.
 * Callers should validate the shape with Zod before trusting it — schema
 * drift between writes and reads is otherwise silent.
 */
export async function getCached(key: string): Promise<unknown> {
  try {
    return await getCachedStrict(key);
  } catch (error) {
    console.error(`r2-cache.read failed (${key}): ${describeError(error)}`);
    return null;
  }
}

/**
 * getCached for entries whose miss would buy paid work again (read receipts)
 * or tell the caller something false (a saved result "expired"): an R2
 * failure throws instead of reading as a miss.
 */
export async function getCachedStrict(key: string): Promise<unknown> {
  const edgeCache = isEdgeCacheableKey(key) ? getEdgeCache() : null;
  if (edgeCache) {
    try {
      const hit = await edgeCache.match(edgeCacheUrl(key));
      if (hit) return await hit.json();
    } catch {
      // Fall through to R2 on edge cache miss/error.
    }
  }

  const obj = await env.R2.get(`${CACHE_PREFIX}${key}`);
  if (!obj) return null;

  const expiresAt = obj.customMetadata?.expiresAt;
  const remainingMs = expiresAt ? Date.parse(expiresAt) - Date.now() : null;
  if (remainingMs !== null && remainingMs < 0) return null;

  const body = await obj.text();
  try {
    const parsed: unknown = JSON.parse(body);
    if (edgeCache && (remainingMs === null || remainingMs > 5_000)) {
      const edgeTtl = Math.min(
        EDGE_CACHE_MAX_TTL_SECONDS,
        remainingMs === null
          ? EDGE_CACHE_MAX_TTL_SECONDS
          : Math.floor(remainingMs / 1000),
      );
      if (edgeTtl > 0) {
        void edgeCache
          .put(
            edgeCacheUrl(key),
            new Response(body, {
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": `public, max-age=${edgeTtl}`,
              },
            }),
          )
          .catch(() => {});
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Store a JSON value in R2 with a soft TTL via custom metadata.
 */
export async function setCached<T>(
  key: string,
  data: T,
  ttlSeconds: number,
  metadata: Record<string, string> = {},
): Promise<void> {
  const body = JSON.stringify(data);
  await env.R2.put(`${CACHE_PREFIX}${key}`, body, {
    httpMetadata: { contentType: "application/json" },
    customMetadata: {
      ...metadata,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    },
  });
  const edgeCache = isEdgeCacheableKey(key) ? getEdgeCache() : null;
  if (edgeCache && ttlSeconds > 0) {
    const edgeTtl = Math.min(
      EDGE_CACHE_MAX_TTL_SECONDS,
      Math.floor(ttlSeconds),
    );
    if (edgeTtl > 0) {
      void edgeCache
        .put(
          edgeCacheUrl(key),
          new Response(body, {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": `public, max-age=${edgeTtl}`,
            },
          }),
        )
        .catch(() => {});
    }
  }
}

/**
 * Compute a deterministic SHA-256 digest for cache keys.
 */
async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
