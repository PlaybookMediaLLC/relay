import { beforeEach, expect, it, vi } from "vitest";
import type { z } from "zod";
import { runPerformanceLab } from "./performance";
import { processSupportNow } from "./support";

const mocks = vi.hoisted(() => ({
  lab: vi.fn(),
  support: vi.fn(),
  enqueue: vi.fn(),
}));
vi.mock("@/serverFunctions/middleware", () => ({ requireProjectContext: [] }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: () => ({
      validator: (schema: z.ZodType) => ({
        handler:
          (
            fn: (args: {
              context: { projectId: string };
              data: unknown;
            }) => unknown,
          ) =>
          ({ data }: { data: unknown }) =>
            fn({
              context: { projectId: "authorized" },
              data: schema.parse(data),
            }),
      }),
    }),
  }),
}));
vi.mock("@/server/features/performance/PerformanceLabService", () => ({
  PerformanceLabService: { run: mocks.lab },
}));
vi.mock("@/server/features/performance/PerformanceFixService", () => ({
  PerformanceFixService: {},
}));
vi.mock("@/server/features/performance/PerformanceVitalsService", () => ({
  PerformanceVitalsService: {},
}));
vi.mock("@/server/features/performance/PerformanceResultService", () => ({
  PerformanceResultService: {},
}));
vi.mock("@/server/features/support/SupportSourceService", () => ({
  SupportSourceService: { processNow: mocks.support },
}));
vi.mock("@/server/features/growth/triggerClient", () => ({
  triggerRealtimeTask: mocks.enqueue,
}));
vi.mock("@/server/features/publishing/publishingAccess", () => ({
  authorizePublishing: async () => {},
}));

beforeEach(() => {
  // Simulate a job accepted remotely whose acknowledgement was lost.
  mocks.enqueue.mockImplementation(
    async (_id: string, payload: { kind: string }) => {
      if (payload.kind === "run_performance_lab") await mocks.lab();
      else await mocks.support();
      return null;
    },
  );
  mocks.lab.mockResolvedValue({ ok: false, message: "No credits left" });
  mocks.support.mockResolvedValue({ processed: 1 });
});

it("INC-026: a lost queue acknowledgement cannot duplicate a paid lab check", async () => {
  const result = await runPerformanceLab({
    data: { projectId: "authorized", opportunityId: "item" },
  });
  expect(mocks.lab).toHaveBeenCalledTimes(1);
  expect(result).toMatchObject({ ok: false, message: "No credits left" });
});

it("INC-026: a lost queue acknowledgement cannot duplicate support processing", async () => {
  await processSupportNow({ data: { projectId: "authorized" } });
  expect(mocks.support).toHaveBeenCalledTimes(1);
});
