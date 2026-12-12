import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as InternalAuth from "@/server/features/growth/internalAuth";

const mocks = vi.hoisted(() => ({
  readSignedBody: vi.fn(),
  reconcileSpend: vi.fn(),
}));

vi.mock("@/server/features/growth/internalAuth", async (actual) => ({
  ...(await actual<typeof InternalAuth>()),
  readSignedBody: mocks.readSignedBody,
}));
vi.mock("@/server/billing/spendReconcile", () => ({
  reconcileSpend: mocks.reconcileSpend,
}));

import { Route } from "./reconcile";

async function invokePost(request: Request): Promise<Response> {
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
    !("POST" in options.server.handlers) ||
    typeof options.server.handlers.POST !== "function"
  ) {
    throw new Error("/api/internal/billing/reconcile POST missing");
  }
  const result: unknown = await Reflect.apply(
    options.server.handlers.POST,
    undefined,
    [{ request }],
  );
  if (!(result instanceof Response)) {
    throw new Error("Expected Response from reconcile POST");
  }
  return result;
}

describe("POST /api/internal/billing/reconcile", () => {
  beforeEach(() => {
    mocks.readSignedBody.mockResolvedValue(null);
    mocks.reconcileSpend.mockResolvedValue({
      settled: 0,
      released: 0,
      stillFailed: 0,
    });
  });

  it("returns 404 without running reconcileSpend when HMAC signature is invalid", async () => {
    mocks.readSignedBody.mockResolvedValue(null);
    const req = new Request(
      "https://relay.example.com/api/internal/billing/reconcile",
      { method: "POST" },
    );

    const res = await invokePost(req);
    expect(res.status).toBe(404);
    expect(mocks.reconcileSpend).not.toHaveBeenCalled();
  });

  it("runs reconcileSpend and returns Cache-Control: no-store JSON for valid signed calls", async () => {
    mocks.readSignedBody.mockResolvedValue("");
    mocks.reconcileSpend.mockResolvedValue({
      settled: 2,
      released: 1,
      stillFailed: 0,
    });
    const req = new Request(
      "https://relay.example.com/api/internal/billing/reconcile",
      { method: "POST" },
    );

    const res = await invokePost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      settled: 2,
      released: 1,
      stillFailed: 0,
    });
  });
});
