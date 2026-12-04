import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordTurnSpend, releaseTurn } from "./assistantSpend";

const mocks = vi.hoisted(() => ({
  inPgScope: false,
  recordChargedSpend: vi.fn(),
  closeSpend: vi.fn(),
  withPgClient: vi.fn(async <T>(fn: () => Promise<T>): Promise<T> => {
    mocks.inPgScope = true;
    try {
      return await fn();
    } finally {
      mocks.inPgScope = false;
    }
  }),
}));

vi.mock("@/db", () => ({ withPgClient: mocks.withPgClient }));
vi.mock("./spendAdmission", () => ({ admitSpend: vi.fn() }));
vi.mock("./spendLedger", () => ({
  recordChargedSpend: mocks.recordChargedSpend,
  closeSpend: mocks.closeSpend,
}));

const samCustomer = {
  row: { userId: "user-1" },
  userEmail: "user@example.com",
  project: { id: "project-1", organizationId: "org-1" },
};

beforeEach(() => {
  mocks.inPgScope = false;
  mocks.recordChargedSpend.mockImplementation(async () => {
    if (!mocks.inPgScope) throw new Error("missing withPgClient scope");
  });
  mocks.closeSpend.mockImplementation(async () => {
    if (!mocks.inPgScope) throw new Error("missing withPgClient scope");
  });
});

describe("assistantSpend", () => {
  it("runs recordTurnSpend inside withPgClient for positive credits", async () => {
    await recordTurnSpend(samCustomer, 0, 0);
    expect(mocks.withPgClient).not.toHaveBeenCalled();

    await recordTurnSpend(samCustomer, 12, 0.01);
    expect(mocks.withPgClient).toHaveBeenCalledTimes(1);
    expect(mocks.recordChargedSpend).toHaveBeenCalledWith({
      organizationId: "org-1",
      projectId: "project-1",
      actor: "user-1",
      feature: "agent",
      provider: "openrouter",
      credits: 12,
      costUsd: 0.01,
    });
  });

  it("awaits billing before opening withPgClient in releaseTurn, even when billing rejects", async () => {
    const events: string[] = [];
    mocks.withPgClient.mockImplementationOnce(async (fn) => {
      events.push("withPgClient:enter");
      mocks.inPgScope = true;
      try {
        return await fn();
      } finally {
        mocks.inPgScope = false;
      }
    });
    const billing = Promise.resolve().then(() => {
      events.push("billing:settled");
      throw new Error("autumn unavailable");
    });

    await releaseTurn("spend-1", billing);

    expect(events).toEqual(["billing:settled", "withPgClient:enter"]);
    expect(mocks.closeSpend).toHaveBeenCalledWith("spend-1", "released");
  });
});
