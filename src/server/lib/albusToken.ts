import { SignJWT } from "jose";

const TOKEN_TTL_SECONDS = 900;

export type AlbusIdentityClaimsInput = {
  readonly userId: string;
  readonly email: string;
  readonly name?: string | null;
  readonly avatarUrl?: string | null;
  readonly organizationId?: string | null;
  readonly organizationName?: string | null;
  readonly plan?: string | null;
};

export async function signAlbusWidgetToken(
  input: AlbusIdentityClaimsInput,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string> {
  const payload: Record<string, unknown> = {
    sub: input.userId,
    email: input.email,
  };
  const trimmedName = input.name?.trim();
  if (trimmedName) payload.name = trimmedName;
  const trimmedAvatar = input.avatarUrl?.trim();
  if (trimmedAvatar && /^https?:\/\//i.test(trimmedAvatar)) {
    payload.avatarURL = trimmedAvatar;
  }
  if (input.organizationId && input.organizationName) {
    payload.companies = [
      { id: input.organizationId, name: input.organizationName },
    ];
  }
  const traits: Record<string, string> = { surface: "app" };
  if (input.plan) {
    traits.plan = input.plan;
  }
  payload.traits = traits;

  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + TOKEN_TTL_SECONDS)
    .sign(new TextEncoder().encode(secret));
}
