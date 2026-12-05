import { KeywordResearchRepository } from "@/server/features/keywords/repositories/KeywordResearchRepository";
import { normalizeIntent } from "@/server/features/keywords/services/research/helpers";
import {
  createDataforseoClient,
  fetchKeywordMetricsForList,
} from "@/server/lib/dataforseo";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import type { RefreshSavedKeywordMetricsInput } from "@/types/schemas/keywords";

export async function refreshSavedKeywordMetrics(
  input: RefreshSavedKeywordMetricsInput,
  billingCustomer: BillingCustomerContext,
): Promise<{ updated: number }> {
  // playbook-seam: fetch only refresh columns (skip metrics join & tags) and batch upserts
  const rows = await KeywordResearchRepository.listSavedKeywordsForRefresh(
    input.projectId,
    input.savedKeywordIds,
  );

  if (rows.length === 0) return { updated: 0 };

  const client = createDataforseoClient(billingCustomer);
  let updated = 0;

  // Group by (locationCode, languageCode) so each provider call is homogeneous.
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = `${row.locationCode}:${row.languageCode}`;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  for (const groupRows of groups.values()) {
    const { locationCode, languageCode } = groupRows[0];
    const metrics = await fetchKeywordMetricsForList(client, {
      keywords: groupRows.map((r) => r.keyword),
      locationCode,
      languageCode,
      creditFeature: "keyword_research",
    });
    const byKeyword = new Map(
      metrics.map((metric) => [metric.keyword.toLowerCase(), metric]),
    );

    const toUpsert = [];
    for (const r of groupRows) {
      const metric = byKeyword.get(r.keyword.toLowerCase());
      if (!metric) continue;
      toUpsert.push({
        projectId: input.projectId,
        keyword: r.keyword,
        locationCode,
        languageCode,
        searchVolume: metric.searchVolume,
        cpc: metric.cpc,
        competition: metric.competition,
        keywordDifficulty: metric.keywordDifficulty,
        intent: normalizeIntent(metric.intent),
        monthlySearchesJson: JSON.stringify(metric.monthlySearches),
      });
    }
    await KeywordResearchRepository.upsertKeywordMetrics(toUpsert);

    updated += byKeyword.size;
  }

  return { updated };
}
