import { env } from "cloudflare:workers";

const TOKEN_TTL_SECONDS = 15 * 60;
const TOKEN_DOMAIN = "local-seo-map-tile:v1";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = value
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(value.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function getSecret(): string | null {
  const secret = env.BETTER_AUTH_SECRET;
  return typeof secret === "string" && secret.length >= 16 ? secret : null;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/**
 * Mints a short-lived HMAC token bound to `projectId` so leaflet tile requests
 * do not execute 2 DB auth queries per tile (30-80 hits per map pan).
 */
export async function signMapTileToken(
  projectId: string,
  nowMs = Date.now(),
): Promise<string | null> {
  const secret = getSecret();
  if (!secret) return null;
  const exp = Math.floor(nowMs / 1000) + TOKEN_TTL_SECONDS;
  const payload = `${TOKEN_DOMAIN}:${projectId}:${exp}`;
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return `${exp}.${toBase64Url(new Uint8Array(sig))}`;
}

/**
 * Verifies a project-scoped map tile token using constant-time Web Crypto HMAC
 * verification. Returns false for missing, expired, or mismatched tokens.
 */
export async function verifyMapTileToken(
  projectId: string,
  token: string | null | undefined,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!token) return false;
  const secret = getSecret();
  if (!secret) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const exp = Number(token.slice(0, dot));
  if (!Number.isInteger(exp) || exp <= Math.floor(nowMs / 1000)) return false;
  const sigBytes = fromBase64Url(token.slice(dot + 1));
  if (!sigBytes) return false;
  const payload = `${TOKEN_DOMAIN}:${projectId}:${exp}`;
  const key = await importHmacKey(secret);
  return crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    new TextEncoder().encode(payload),
  );
}
