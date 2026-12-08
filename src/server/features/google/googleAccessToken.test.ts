import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { account } from "@/db/schema";
import type { createSqliteProxyTestDb } from "@/db/testDb";

const ACCOUNT_DDL = `
  CREATE TABLE account (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    access_token TEXT,
    refresh_token TEXT,
    id_token TEXT,
    access_token_expires_at INTEGER,
    refresh_token_expires_at INTEGER,
    scope TEXT,
    password TEXT,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
`;

const testDb = vi.hoisted(() => ({
  handle: null as ReturnType<typeof createSqliteProxyTestDb> | null,
}));

const mocks = vi.hoisted(() => ({
  getGoogleOAuthClientConfig: vi.fn(),
  fetch: vi.fn<typeof fetch>(),
  getAuth: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: { DATABASE_PROVIDER: "d1" } }));
vi.mock("@/db", async () => {
  const { createSqliteProxyTestDb: makeDb } = await import("@/db/testDb");
  testDb.handle = makeDb();
  return { db: testDb.handle.db };
});
vi.mock("@/lib/auth", () => ({ getAuth: mocks.getAuth }));
vi.mock("./oauth-config", () => ({
  getGoogleOAuthClientConfig: mocks.getGoogleOAuthClientConfig,
}));

import { db } from "@/db";
import { getGoogleAccessToken } from "./googleOAuth";

describe("getGoogleAccessToken (real SQLite evaluation)", () => {
  const userId = "user-1";

  beforeEach(() => {
    testDb.handle?.reset(ACCOUNT_DDL);
    mocks.getGoogleOAuthClientConfig.mockResolvedValue({
      clientId: "google-client-id",
      clientSecret: "google-client-secret",
    });
    mocks.getAuth.mockReturnValue({
      $context: Promise.resolve({
        options: { account: { encryptOAuthTokens: false } },
        secretConfig: "secret",
      }),
    });
    vi.stubGlobal("fetch", mocks.fetch);
  });

  afterAll(() => {
    testDb.handle?.close();
  });

  it("returns the stored token while it is fresh and scopes by user/provider/accountId", async () => {
    await db.insert(account).values({
      id: "account-row",
      accountId: "google-account-1",
      providerId: "google-search-console",
      userId,
      accessToken: "stored-access",
      refreshToken: "stored-refresh",
      accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      getGoogleAccessToken({
        userId,
        providerId: "google-search-console",
        accountId: "google-account-1",
      }),
    ).resolves.toBe("stored-access");
    expect(mocks.fetch).not.toHaveBeenCalled();

    // Another user cannot read this user's grant
    await expect(
      getGoogleAccessToken({
        userId: "other-user",
        providerId: "google-search-console",
        accountId: "google-account-1",
      }),
    ).rejects.toThrow(/No google-search-console grant/);
  });

  it("refreshes an expiring token against Google and persists the updated token in SQL", async () => {
    await db.insert(account).values({
      id: "account-row",
      accountId: "google-account-1",
      providerId: "google-analytics",
      userId,
      accessToken: "expiring-access",
      refreshToken: "stored-refresh",
      accessTokenExpiresAt: new Date(Date.now() + 1_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mocks.fetch.mockResolvedValue(
      new Response(
        JSON.stringify({ access_token: "new-access", expires_in: 3600 }),
        { status: 200 },
      ),
    );

    await expect(
      getGoogleAccessToken({ userId, providerId: "google-analytics" }),
    ).resolves.toBe("new-access");
    const body = mocks.fetch.mock.calls[0]?.[1]?.body;
    if (!(body instanceof URLSearchParams)) throw new Error("form body");
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("stored-refresh");

    const [persisted] = await db
      .select({ accessToken: account.accessToken })
      .from(account)
      .where(eq(account.id, "account-row"));
    expect(persisted?.accessToken).toBe("new-access");
  });

  it("rejects an expired grant that has no refresh token", async () => {
    await db.insert(account).values({
      id: "account-row",
      accountId: "google-account-1",
      providerId: "google-search-console",
      userId,
      accessToken: "expired-access",
      refreshToken: null,
      accessTokenExpiresAt: new Date(Date.now() - 1_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      getGoogleAccessToken({ userId, providerId: "google-search-console" }),
    ).rejects.toThrow(/cannot be refreshed/);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("rejects when Google refuses the refresh and preserves the stored row", async () => {
    await db.insert(account).values({
      id: "account-row",
      accountId: "google-account-1",
      providerId: "google-analytics",
      userId,
      accessToken: "old-access",
      refreshToken: "stored-refresh",
      accessTokenExpiresAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mocks.fetch.mockResolvedValue(new Response("", { status: 400 }));

    await expect(
      getGoogleAccessToken({ userId, providerId: "google-analytics" }),
    ).rejects.toThrow(/refused to refresh/);

    const [stored] = await db
      .select({ accessToken: account.accessToken })
      .from(account)
      .where(eq(account.id, "account-row"));
    expect(stored?.accessToken).toBe("old-access");
  });
});
