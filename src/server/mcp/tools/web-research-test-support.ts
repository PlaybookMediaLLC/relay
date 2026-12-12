import { beforeEach, vi } from "vitest";
import { makeToolContext } from "./tool-test-support";
const mocks = vi.hoisted(() => ({
  contextFetch: vi.fn<typeof fetch>(),
  getContextFetch: vi.fn(),
  isHosted: vi.fn(),
  authMode: vi.fn(),
  reserve: vi.fn(),
  settle: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: vi.fn() }));

vi.mock("@/server/features/projects/services/ProjectService", () => ({
  ProjectService: { getAccessibleProject: async () => ({ id: "project_1" }) },
}));

vi.mock("@/server/lib/provider-access", () => ({
  getContextFetch: mocks.getContextFetch,
}));

vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: mocks.isHosted,
  getOptionalEnvValue: mocks.authMode,
}));

vi.mock("@/server/billing/subscription", () => ({
  getOrCreateOrganizationCustomer: async () => ({ id: "org_123" }),
  settleUsageCredits: mocks.settle,
}));

vi.mock("@/server/billing/spendAdmission", () => ({
  reserveWithinLimits: mocks.reserve,
}));

export { mocks };
export const toolContext = makeToolContext();
export const hold = { lockId: "lock_1" };

export function contextResponse(body: Record<string, unknown>, status = 200) {
  return Response.json(
    { key_metadata: { credits_consumed: 1 }, ...body },
    { status },
  );
}

export function sentBody(): unknown {
  const body = mocks.contextFetch.mock.calls[0]?.[1]?.body;
  return typeof body === "string" ? JSON.parse(body) : body;
}

beforeEach(() => {
  mocks.getContextFetch.mockResolvedValue(mocks.contextFetch);
  mocks.isHosted.mockResolvedValue(true);
  mocks.authMode.mockResolvedValue(undefined);
  mocks.reserve.mockResolvedValue({ holds: [hold], refusedCalls: [] });
  mocks.settle.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
