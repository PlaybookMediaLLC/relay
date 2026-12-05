import { getOptionalEnvValue } from "@/server/lib/runtime-env";

const encoder = new TextEncoder();

async function pingbackSecret(): Promise<string | null> {
  return (
    (await getOptionalEnvValue("DATAFORSEO_PINGBACK_SECRET")) ||
    (await getOptionalEnvValue("BETTER_AUTH_SECRET")) ||
    null
  );
}

async function sign(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function hexBytes(hex: string) {
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) =>
    Number.parseInt(pair, 16),
  );
}

export type DataforseoPingbackKind = "rank-check" | "ai-visibility";

/**
 * Builds a signed DataForSEO `pingback_url` when the app has a public HTTPS
 * origin and HMAC secret configured. DataForSEO replaces `$id` with the task
 * id and hits `/api/webhooks/dataforseo` to wake the waiting Workflow early.
 */
export async function buildDataforseoPingbackUrl(
  kind: DataforseoPingbackKind,
  instanceId: string,
): Promise<string | undefined> {
  const [origin, secret] = await Promise.all([
    getOptionalEnvValue("BETTER_AUTH_URL"),
    pingbackSecret(),
  ]);
  if (!origin || !secret || !origin.startsWith("https://")) return undefined;
  const sig = await sign(secret, `${kind}:${instanceId}`);
  const base = origin.replace(/\/$/, "");
  const params = new URLSearchParams({ kind, id: instanceId, sig });
  return `${base}/api/webhooks/dataforseo?${params.toString()}&task=$id`;
}

/** Constant-time HMAC verification for DataForSEO pingback callbacks. */
export async function verifyDataforseoPingback(
  kind: DataforseoPingbackKind,
  instanceId: string,
  sig: string,
): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(sig)) return false;
  const secret = await pingbackSecret();
  if (!secret) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    hexBytes(sig),
    encoder.encode(`${kind}:${instanceId}`),
  );
}
