import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { drizzle } from "drizzle-orm/libsql";
import { createClient, type Client } from "@libsql/client";
import { createHmac } from "node:crypto";
import { expect, vi } from "vitest";

// Plays Stripe's side of the provisioning protocol against the handler.
export const SECRET = "whsec_test_secret";

export function sign(body: string, secret = SECRET) {
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

// The handler is passed lazily: the test imports it after its mocks exist.
export function stripeCaller(
  handler: () => (request: Request) => Promise<Response>,
) {
  function call(
    path: string,
    options: {
      method?: string;
      body?: string;
      bearer?: string;
      signature?: string | null;
      form?: boolean;
      headers?: Record<string, string>;
    } = {},
  ) {
    const method =
      options.method ?? (options.body === undefined ? "GET" : "POST");
    const body = options.body ?? "";
    const headers = new Headers({
      ...options.headers,
      "api-version": "0.1d",
      "content-type": options.form
        ? "application/x-www-form-urlencoded"
        : "application/json",
    });
    const signature =
      options.signature === undefined ? sign(body) : options.signature;
    if (signature) headers.set("stripe-signature", signature);
    if (options.bearer)
      headers.set("authorization", `Bearer ${options.bearer}`);
    return handler()(
      new Request(`https://app.openseo.so/api/stripe-projects/${path}`, {
        method,
        headers,
        body: method === "GET" ? undefined : body,
      }),
    );
  }

  function accountRequest(overrides: Record<string, unknown> = {}) {
    return call("provisioning/account_requests", {
      body: JSON.stringify({
        email: "Dev@Example.com",
        orchestrator: { type: "stripe", stripe: { account: "acct_1" } },
        kyc: { verified_fields: ["email"] },
        ...overrides,
      }),
    });
  }

  async function codeFor(overrides: Record<string, unknown> = {}) {
    const response = await accountRequest(overrides);
    expect(response.status).toBe(200);
    const json: { oauth: { code: string } } = await response.json();
    return json.oauth.code;
  }

  function exchange(form: Record<string, string>, signed = true) {
    const body = new URLSearchParams(form).toString();
    return call("oauth/token", {
      body,
      form: true,
      signature: signed ? undefined : null,
    });
  }

  async function accessToken(overrides: Record<string, unknown> = {}) {
    const response = await exchange({
      grant_type: "authorization_code",
      code: await codeFor(overrides),
    });
    const tokens: { access_token: string; refresh_token: string } =
      await response.json();
    return tokens;
  }
  return { call, accountRequest, codeFor, exchange, accessToken };
}

async function setupStripeTables(client: Client) {
  // playbook-seam: the fork appends upstream's migrations as one file, so
  // keep only its Stripe Projects statements.
  const migration = readFileSync(
    new URL(
      "../../../drizzle/sqlite/0111_upstream_20261117.sql",
      import.meta.url,
    ),
    "utf8",
  )
    .split("--> statement-breakpoint")
    .filter((statement) => statement.includes("stripe_projects"))
    .join("--> statement-breakpoint");
  await client.executeMultiple(
    `CREATE TABLE user (id TEXT PRIMARY KEY);
     CREATE TABLE organization (id TEXT PRIMARY KEY);
     INSERT INTO user VALUES ('user-1'), ('user-2');
     INSERT INTO organization VALUES ('org-1');
     CREATE TABLE verification (id TEXT PRIMARY KEY, identifier TEXT, value TEXT, expires_at INTEGER, created_at INTEGER, updated_at INTEGER);
     CREATE TABLE apikey (id TEXT PRIMARY KEY, reference_id TEXT NOT NULL);
     ${migration.replaceAll("--> statement-breakpoint", "")}`,
  );
}
export async function stripeTestSigner(
  call: ReturnType<typeof stripeCaller>["call"],
) {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const fetchKeys = vi.fn(async () =>
    Response.json({
      public_keys: [{ ...(await exportJWK(publicKey)), kid: "key_1" }],
    }),
  );
  vi.stubGlobal("fetch", fetchKeys);

  const jwt = (path: string, method = "GET", body = "") =>
    new SignJWT({
      htu: `https://app.openseo.so/api/stripe-projects/${path}`,
      htm: method,
      digest: createHash("sha256").update(body).digest("base64url"),
      version: 1,
      jti: crypto.randomUUID(),
    })
      .setProtectedHeader({ alg: "EdDSA", typ: "JWT", kid: "key_1" })
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);

  const health = (token: string) =>
    call("provisioning/health", {
      signature: null,
      headers: { "stripe-signature-v2": token },
    });

  const tokenCall = async (signedBody: string) =>
    call("oauth/token", {
      body: "grant_type=none",
      form: true,
      signature: null,
      headers: {
        "stripe-signature-v2": await jwt("oauth/token", "POST", signedBody),
      },
    });
  return { jwt, health, tokenCall };
}

export async function stripeDatabase() {
  const client = createClient({ url: "file::memory:" });
  const testDb = drizzle(client);
  // testDb only exists at runtime, so the module under test must load after
  // these mocks (the sanctioned doMock + dynamic import pattern).
  vi.doMock("@/db", () => ({ db: testDb }));
  vi.doMock("@/db/d1/client", () => ({ d1Db: testDb }));
  vi.doMock("@/db/pg/client", () => ({ pgDb: null }));

  await setupStripeTables(client);
  return client;
}

export type MintKey = (args: {
  body: { userId: string };
}) => Promise<{ id: string; key: string }>;
export async function raceRotations(
  createApiKey: ReturnType<typeof vi.fn<MintKey>>,
  rotate: () => Promise<Response>,
) {
  const mint = createApiKey.getMockImplementation();
  if (!mint) throw new Error("Missing key factory");
  let notify!: () => void;
  let resume!: () => void;
  const firstStarted = new Promise<void>((resolve) => {
    notify = resolve;
  });
  const resumed = new Promise<void>((resolve) => {
    resume = resolve;
  });
  createApiKey.mockImplementationOnce(async (args) => {
    notify();
    await resumed;
    return mint(args);
  });
  const pending = rotate();
  await firstStarted;
  const winner = await rotate();
  resume();
  const stale = await pending;
  return { winner, stale };
}
