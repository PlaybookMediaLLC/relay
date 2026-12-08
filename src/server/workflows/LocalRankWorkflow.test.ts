import type { WorkflowStep } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/server/lib/errors";

const mocks = vi.hoisted(() => ({
  prepareLocalCheck: vi.fn(),
  searchLocalPoints: vi.fn(),
  failLocalPoints: vi.fn(),
  finalizeLocalCheck: vi.fn(),
  captureServerError: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({
  WorkflowEntrypoint: vi.fn(),
  waitUntil: (p: Promise<unknown>) => p,
}));
vi.mock("@/server/lib/posthog", () => ({
  captureServerError: mocks.captureServerError,
}));
vi.mock("@/server/workflows/pgStep", () => ({
  pgStep: async (
    _step: unknown,
    _name: string,
    _config: unknown,
    fn: () => unknown,
  ) => fn(),
}));
vi.mock("@/server/workflows/yieldingStep", () => ({
  yieldingStep: (step: unknown) => step,
}));
vi.mock("@/server/features/local-seo/services/localSeoCollection", () => ({
  prepareLocalCheck: mocks.prepareLocalCheck,
  searchLocalPoints: mocks.searchLocalPoints,
  failLocalPoints: mocks.failLocalPoints,
  finalizeLocalCheck: mocks.finalizeLocalCheck,
}));

import { LocalRankWorkflow } from "./LocalRankWorkflow";

const validPayload = {
  checkId: "check-1",
  customer: {
    organizationId: "org-1",
    projectId: "proj-1",
    userId: "user-1",
    userEmail: "founder@example.com",
  },
};

const fakeStep: WorkflowStep = {
  do: vi.fn(),
  sleep: vi.fn(),
  sleepUntil: vi.fn(),
  waitForEvent: vi.fn(),
};

function runLocalRank(
  event: Parameters<LocalRankWorkflow["run"]>[0],
): Promise<void> {
  return LocalRankWorkflow.prototype.run.call({}, event, fakeStep);
}

describe("LocalRankWorkflow", () => {
  beforeEach(() => {
    mocks.prepareLocalCheck.mockResolvedValue([]);
    mocks.searchLocalPoints.mockResolvedValue(undefined);
    mocks.failLocalPoints.mockResolvedValue(undefined);
    mocks.finalizeLocalCheck.mockResolvedValue(undefined);
    mocks.captureServerError.mockResolvedValue(undefined);
  });

  it("rejects malformed workflow payloads before running any DB step", async () => {
    const badEvent = {
      instanceId: "inst-bad",
      payload: {
        checkId: "",
        customer: {
          organizationId: "",
          projectId: "",
          userId: "",
          userEmail: "",
        },
      },
      timestamp: new Date(),
    };

    await expect(runLocalRank(badEvent)).rejects.toBeInstanceOf(AppError);
    expect(mocks.prepareLocalCheck).not.toHaveBeenCalled();
  });

  it("isolates individual grid wave failures via failLocalPoints and completes remaining points", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const pointsA = [{ id: "p1" }, { id: "p2" }];
    const pointsB = [{ id: "p3" }];
    mocks.prepareLocalCheck.mockResolvedValue([
      { scanId: "scan-1", points: pointsA },
      { scanId: "scan-2", points: pointsB },
    ]);
    mocks.searchLocalPoints
      .mockRejectedValueOnce(new Error("transient provider timeout"))
      .mockResolvedValueOnce(undefined);
    mocks.failLocalPoints.mockResolvedValue(undefined);
    mocks.finalizeLocalCheck.mockResolvedValue(undefined);

    await runLocalRank({
      instanceId: "inst-partial",
      payload: validPayload,
      timestamp: new Date(),
    });

    expect(mocks.failLocalPoints).toHaveBeenCalledWith(pointsA);
    expect(mocks.finalizeLocalCheck).toHaveBeenCalledWith("proj-1", "check-1");
    errorSpy.mockRestore();
  });

  it("finalizes DB error state AND rethrows fatal errors so Cloudflare marks the run errored", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.prepareLocalCheck.mockRejectedValue(new Error("D1 connection reset"));
    mocks.finalizeLocalCheck.mockResolvedValue(undefined);

    await expect(
      runLocalRank({
        instanceId: "inst-fatal",
        payload: validPayload,
        timestamp: new Date(),
      }),
    ).rejects.toThrow("D1 connection reset");

    expect(mocks.finalizeLocalCheck).toHaveBeenCalledWith(
      "proj-1",
      "check-1",
      expect.stringContaining("could not finish"),
    );
    expect(mocks.captureServerError).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });
});
