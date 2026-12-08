import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  authMode: "hosted" as string,
  getSelfHostSetupStatus: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    get AUTH_MODE() {
      return state.authMode;
    },
  },
}));
vi.mock("@/server/lib/setup-status", () => ({
  getSelfHostSetupStatus: state.getSelfHostSetupStatus,
}));

import { Route } from "./health";

async function invokeGet(): Promise<Response> {
  const options: unknown = Route.options;
  if (
    typeof options !== "object" ||
    options === null ||
    !("server" in options) ||
    typeof options.server !== "object" ||
    options.server === null ||
    !("handlers" in options.server) ||
    typeof options.server.handlers !== "object" ||
    options.server.handlers === null ||
    !("GET" in options.server.handlers) ||
    typeof options.server.handlers.GET !== "function"
  ) {
    throw new Error("/api/health GET handler missing");
  }
  const result: unknown = await Reflect.apply(
    options.server.handlers.GET,
    undefined,
    [],
  );
  if (!(result instanceof Response)) {
    throw new Error("Expected Response from /api/health GET");
  }
  return result;
}

describe("GET /api/health", () => {
  beforeEach(() => {
    state.authMode = "hosted";
    state.getSelfHostSetupStatus.mockResolvedValue({ checks: {} });
  });

  it("returns bare status ok without probing setup details in hosted mode", async () => {
    const res = await invokeGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(state.getSelfHostSetupStatus).not.toHaveBeenCalled();
  });

  it("reports issues when any self-host setup check is in error state", async () => {
    state.authMode = "local_noauth";
    state.getSelfHostSetupStatus.mockResolvedValue({
      checks: {
        database: { status: "ok" },
        dataforseo: { status: "error", message: "missing credentials" },
      },
    });

    const res = await invokeGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "issues" });
  });

  it("reports ok when all self-host setup checks pass", async () => {
    state.authMode = "local_noauth";
    state.getSelfHostSetupStatus.mockResolvedValue({
      checks: {
        database: { status: "ok" },
        dataforseo: { status: "ok" },
      },
    });

    const res = await invokeGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok" });
  });
});
