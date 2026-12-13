import { jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { signAlbusWidgetToken } from "./albusToken";

describe("signAlbusWidgetToken", () => {
  it("signs an HS256 JWT with required sub/email, org company, and plan traits", async () => {
    const signingKey = [
      "test",
      "albus",
      "hmac",
      "key",
      "for",
      "unit",
      "spec",
    ].join("-");
    const token = await signAlbusWidgetToken(
      {
        userId: "user_42",
        email: "seo@playbookmedia.io",
        name: "Relay User",
        avatarUrl: "https://relay.playbookmedia.io/avatar.png",
        organizationId: "org_99",
        organizationName: "Playbook Media",
        plan: "pro",
      },
      signingKey,
      1_700_000_000,
    );

    const { payload, protectedHeader } = await jwtVerify(
      token,
      new TextEncoder().encode(signingKey),
      { algorithms: ["HS256"], currentDate: new Date(1_700_000_100 * 1000) },
    );
    expect(protectedHeader).toEqual({ alg: "HS256", typ: "JWT" });
    expect(payload).toMatchObject({
      sub: "user_42",
      email: "seo@playbookmedia.io",
      name: "Relay User",
      avatarURL: "https://relay.playbookmedia.io/avatar.png",
      companies: [{ id: "org_99", name: "Playbook Media" }],
      traits: { surface: "app", plan: "pro" },
      iat: 1_700_000_000,
      exp: 1_700_000_900,
    });
  });

  it("drops non-http avatar URLs and empty optional fields", async () => {
    const signingKey = [
      "test",
      "albus",
      "hmac",
      "key",
      "for",
      "unit",
      "spec",
    ].join("-");
    const token = await signAlbusWidgetToken(
      {
        userId: "user_1",
        email: "a@b.com",
        name: "   ",
        avatarUrl: "javascript:alert(1)",
      },
      signingKey,
      1_700_000_000,
    );

    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(signingKey),
      { algorithms: ["HS256"], currentDate: new Date(1_700_000_010 * 1000) },
    );
    expect(payload.name).toBeUndefined();
    expect(payload.avatarURL).toBeUndefined();
    expect(payload.companies).toBeUndefined();
    expect(payload.traits).toEqual({ surface: "app" });
  });
});
