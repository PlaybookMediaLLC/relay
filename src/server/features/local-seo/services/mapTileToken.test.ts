import { beforeEach, describe, expect, it, vi } from "vitest";
import { signMapTileToken, verifyMapTileToken } from "./mapTileToken";

const mockEnv = vi.hoisted(() => ({
  BETTER_AUTH_SECRET: "test-secret-key-at-least-32-characters-long" as
    | string
    | undefined,
}));

vi.mock("cloudflare:workers", () => ({ env: mockEnv }));

describe("mapTileToken", () => {
  beforeEach(() => {
    mockEnv.BETTER_AUTH_SECRET = "test-secret-key-at-least-32-characters-long";
  });

  it("verifies a token for the matching project within TTL", async () => {
    const now = 1_700_000_000_000;
    const token = await signMapTileToken("proj-1", now);
    expect(token).toBeTruthy();
    expect(await verifyMapTileToken("proj-1", token, now + 60_000)).toBe(true);
  });

  it("rejects tokens for another project, expired tokens, and tampered signatures", async () => {
    const now = 1_700_000_000_000;
    const token = await signMapTileToken("proj-1", now);
    expect(token).toBeTruthy();

    expect(await verifyMapTileToken("proj-2", token, now + 1_000)).toBe(false);
    expect(await verifyMapTileToken("proj-1", token, now + 16 * 60_000)).toBe(
      false,
    );
    expect(
      await verifyMapTileToken("proj-1", `${token?.slice(0, -2)}AA`, now),
    ).toBe(false);
  });

  it("returns null/false when BETTER_AUTH_SECRET is absent", async () => {
    mockEnv.BETTER_AUTH_SECRET = undefined;
    expect(await signMapTileToken("proj-1")).toBeNull();
    expect(await verifyMapTileToken("proj-1", "9999999999.abc")).toBe(false);
  });
});
