import { beforeEach, expect, it, vi } from "vitest";
import type * as InternalAuth from "@/server/features/growth/internalAuth";
import { Route } from "./ondemand";

const mocks = vi.hoisted(() => ({
  member: vi.fn(),
  index: vi.fn(),
  signed: vi.fn(),
  paid: vi.fn(),
}));
vi.mock("@/server/features/growth/internalAuth", async (actual) => ({
  ...(await actual<typeof InternalAuth>()),
  readSignedBody: mocks.signed,
}));
vi.mock("@/server/auth/repositories/AuthRepository", () => ({
  AuthRepository: { getMembership: mocks.member },
}));
vi.mock("@/server/lib/runtime-env", () => ({
  usesBetterAuthServer: async () => true,
}));
vi.mock("@/server/features/docs/DocsSettingsService", () => ({
  DocsSettingsService: { indexNow: mocks.index },
}));
vi.mock("@/server/features/performance/PerformanceLabService", () => ({
  PerformanceLabService: { run: mocks.paid },
}));
vi.mock("@/server/features/support/SupportSourceService", () => ({
  SupportSourceService: { processNow: mocks.paid },
}));

async function dispatch(kind: string) {
  mocks.signed.mockResolvedValue({
    kind,
    projectId: "p",
    organizationId: "org",
    userId: "u",
    role: "admin",
    userEmail: "user@example.org",
    opportunityId: "o",
  });
  const handlers = Route.options.server?.handlers;
  if (!handlers || !("POST" in handlers) || typeof handlers.POST !== "function")
    throw new Error("Missing on-demand job handler");
  const response: unknown = await Reflect.apply(handlers.POST, undefined, [
    {
      request: new Request("https://example.org/api/internal/growth/ondemand", {
        method: "POST",
      }),
    },
  ]);
  if (!(response instanceof Response))
    throw new Error("Expected a job response");
  return response;
}

beforeEach(() => {
  mocks.index.mockResolvedValue({ summary: "Indexed" });
  mocks.paid.mockResolvedValue({ ok: true });
  mocks.member.mockResolvedValue({ role: "admin" });
});

it.each(["run_performance_lab", "process_support"])(
  "INC-026: refuses a replayed paid %s job",
  async (kind) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      expect((await dispatch(kind)).status).toBe(422);
    }
    expect(mocks.paid).not.toHaveBeenCalled();
  },
);

it("INC-027: rejects a removed member even if the queued role was admin", async () => {
  mocks.member.mockResolvedValue(null);
  expect((await dispatch("index_docs")).status).toBe(404);
  expect(mocks.index).not.toHaveBeenCalled();
});

it("INC-027: authorizes docs with the current membership instead of the queued admin role", async () => {
  mocks.member.mockResolvedValue({ role: "member" });
  await dispatch("index_docs");
  expect(mocks.member).toHaveBeenCalledWith("u", "org");
  expect(mocks.index).toHaveBeenCalledWith(
    expect.objectContaining({ role: "member" }),
    "p",
  );
});
