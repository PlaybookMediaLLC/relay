import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/server/lib/errors";

const mocks = vi.hoisted(() => ({
  captureServerError: vi.fn(),
  waitUntil: vi.fn((promise: Promise<unknown>) => promise),
}));

vi.mock("cloudflare:workers", () => ({
  waitUntil: mocks.waitUntil,
}));
vi.mock("@/server/lib/posthog", () => ({
  captureServerError: mocks.captureServerError,
}));

import {
  withApiErrorBoundary,
  withWorkflowErrorBoundary,
} from "./errorBoundary";

describe("API and Workflow error boundaries", () => {
  beforeEach(() => {
    mocks.captureServerError.mockResolvedValue(undefined);
  });

  it("captures unexpected API route exceptions, emits structured JSON log, and returns 500 JSON", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const req = new Request("https://relay.example.com/api/webhooks/test", {
      method: "POST",
    });

    const res = await withApiErrorBoundary(req, async () => {
      throw new Error("database socket closed");
    });

    expect(res.status).toBe(500);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("INTERNAL_ERROR");
    expect(mocks.captureServerError).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('"event":"api.route.error"'),
    );
    errorSpy.mockRestore();
  });

  it("maps typed AppError status codes without reporting client validation errors", async () => {
    const req = new Request("https://relay.example.com/api/ci/v1/checks", {
      method: "POST",
    });
    const res = await withApiErrorBoundary(req, async () => {
      throw new AppError("VALIDATION_ERROR", "Missing field");
    });

    expect(res.status).toBe(400);
    expect(mocks.captureServerError).not.toHaveBeenCalled();
  });

  it("captures and rethrows fatal Workflow errors so Cloudflare marks the run errored", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      withWorkflowErrorBoundary(
        "LocalRankWorkflow",
        "inst-123",
        async () => {
          throw new Error("boom");
        },
        { organizationId: "org-1", projectId: "proj-1" },
      ),
    ).rejects.toThrow("boom");

    expect(mocks.captureServerError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        source: "workflow",
        workflow: "LocalRankWorkflow",
        instanceId: "inst-123",
        organizationId: "org-1",
        projectId: "proj-1",
      }),
    );
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('"event":"workflow.run.error"'),
    );
    errorSpy.mockRestore();
  });
});
