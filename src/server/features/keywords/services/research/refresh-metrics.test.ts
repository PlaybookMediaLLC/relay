import { beforeEach, describe, expect, it, vi } from "vitest";
import { refreshSavedKeywordMetrics } from "./refresh-metrics";

const mocks = vi.hoisted(() => ({
  listSavedKeywordsForRefresh: vi.fn(),
  upsertKeywordMetrics: vi.fn(),
  fetchKeywordMetricsForList: vi.fn(),
}));

vi.mock(
  "@/server/features/keywords/repositories/KeywordResearchRepository",
  () => ({
    KeywordResearchRepository: {
      listSavedKeywordsForRefresh: mocks.listSavedKeywordsForRefresh,
      upsertKeywordMetrics: mocks.upsertKeywordMetrics,
    },
  }),
);
vi.mock("@/server/lib/dataforseo", () => ({
  createDataforseoClient: vi.fn(),
  fetchKeywordMetricsForList: mocks.fetchKeywordMetricsForList,
}));

const customer = { organizationId: "org", userId: "user", userEmail: "u@x" };

function savedRow(id: string, keyword: string) {
  return { id, keyword, locationCode: 2840, languageCode: "en" };
}

describe("refreshSavedKeywordMetrics", () => {
  beforeEach(() => {
    mocks.listSavedKeywordsForRefresh.mockResolvedValue([
      savedRow("b", "imported keyword"),
    ]);
    mocks.fetchKeywordMetricsForList.mockResolvedValue([]);
    mocks.upsertKeywordMetrics.mockResolvedValue(undefined);
  });

  it("fetches, and bills, only the given saved keywords", async () => {
    await refreshSavedKeywordMetrics(
      { projectId: "p", savedKeywordIds: ["b", "not-in-project"] },
      customer,
    );

    expect(mocks.listSavedKeywordsForRefresh).toHaveBeenCalledWith("p", [
      "b",
      "not-in-project",
    ]);
    expect(mocks.fetchKeywordMetricsForList).toHaveBeenCalledTimes(1);
    expect(mocks.fetchKeywordMetricsForList).toHaveBeenCalledWith(
      undefined,
      expect.objectContaining({ keywords: ["imported keyword"] }),
    );
  });
});
