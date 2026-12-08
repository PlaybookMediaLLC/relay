import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/server/lib/errors";

vi.mock("@/middleware/ensureUser", () => ({
  ensureUserMiddleware: {},
}));
vi.mock("@/middleware/errorHandling", () => ({
  errorHandlingMiddleware: {},
}));

import {
  requireAuthenticatedContext,
  requireProjectContext,
} from "./middleware";

type MiddlewareServerFn = (args: {
  context: unknown;
  next: (opts: { context: unknown }) => Promise<unknown>;
}) => Promise<unknown>;

function getServerHandler(chain: readonly unknown[]): MiddlewareServerFn {
  const first = chain[0];
  if (
    typeof first !== "object" ||
    first === null ||
    !("options" in first) ||
    typeof first.options !== "object" ||
    first.options === null ||
    !("server" in first.options) ||
    typeof first.options.server !== "function"
  ) {
    throw new Error("Middleware server handler missing");
  }
  const server = first.options.server;
  return async (args) => {
    const out: unknown = await Reflect.apply(server, undefined, [args]);
    return out;
  };
}

const VALID_PROJECT = {
  id: "proj-1",
  organizationId: "org-1",
  name: "Primary",
  brandName: null,
  domain: "example.com",
  locationCode: 2840,
  languageCode: "en",
  createdAt: "2026-01-01T00:00:00.000Z",
  archivedAt: null,
  aiResearchKeywords: null,
  indexnowKey: null,
};

const VALID_USER_CONTEXT = {
  userId: "user-1",
  userEmail: "founder@example.com",
  emailVerified: true,
  organizationId: "org-1",
  role: "owner",
};

describe("serverFunctions/middleware", () => {
  it("requireAuthenticatedContext rejects missing or malformed context", async () => {
    const server = getServerHandler(requireAuthenticatedContext);
    const next = vi.fn(async ({ context }: { context: unknown }) => context);

    await expect(server({ context: undefined, next })).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
    });
    await expect(
      server({ context: { userId: "", organizationId: "org-1" }, next }),
    ).rejects.toBeInstanceOf(AppError);
    expect(next).not.toHaveBeenCalled();
  });

  it("requireAuthenticatedContext rejects malformed project payloads (no z.any bypass)", async () => {
    const server = getServerHandler(requireAuthenticatedContext);
    const next = vi.fn(async ({ context }: { context: unknown }) => context);

    await expect(
      server({
        context: {
          ...VALID_USER_CONTEXT,
          project: { id: 12345, broken: true },
        },
        next,
      }),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
    expect(next).not.toHaveBeenCalled();
  });

  it("requireAuthenticatedContext forwards valid context without project", async () => {
    const server = getServerHandler(requireAuthenticatedContext);
    const next = vi.fn(async ({ context }: { context: unknown }) => context);

    const out = await server({ context: VALID_USER_CONTEXT, next });
    expect(next).toHaveBeenCalledTimes(1);
    expect(out).toEqual(VALID_USER_CONTEXT);
  });

  it("requireProjectContext fails closed when project is absent and injects projectId when present", async () => {
    const server = getServerHandler(requireProjectContext);
    const next = vi.fn(async ({ context }: { context: unknown }) => context);

    await expect(
      server({ context: VALID_USER_CONTEXT, next }),
    ).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
    });
    expect(next).not.toHaveBeenCalled();

    const out = await server({
      context: { ...VALID_USER_CONTEXT, project: VALID_PROJECT },
      next,
    });
    expect(out).toMatchObject({
      userId: "user-1",
      organizationId: "org-1",
      projectId: "proj-1",
      project: VALID_PROJECT,
    });
  });
});
