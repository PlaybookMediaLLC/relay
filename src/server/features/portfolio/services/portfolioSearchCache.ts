import { z } from "zod";
import { DashboardCacheService } from "@/server/features/dashboard/services/DashboardCacheService";
import {
  GscConnectionRepository,
  type GscConnection,
} from "@/server/features/gsc/repositories/GscConnectionRepository";

const keywordSummarySchema = z.object({
  connected: z.boolean(),
  clicks: z.number(),
  impressions: z.number(),
  startDate: z.string(),
  endDate: z.string(),
});

const legacyKeywordRowSchema = z.object({
  query: z.string(),
  clicks: z.number(),
  impressions: z.number(),
  position: z.number(),
});

export type CachedKeywordTotalsEntry =
  | { connected: false; cached: null }
  | {
      connected: true;
      cached: {
        fetchedAt: string;
        value: z.infer<typeof keywordSummarySchema>;
      } | null;
    };

function summaryCacheDescriptor(
  projectId: string,
  organizationId: string,
  connection: GscConnection,
) {
  return {
    namespace: DashboardCacheService.gscNamespace(
      projectId,
      "keywords-summary",
    ),
    organizationId,
    params: {
      projectId,
      siteUrl: connection.siteUrl,
      accountId: connection.gscAccountId,
      updatedAt: connection.updatedAt,
    },
    schema: keywordSummarySchema,
  };
}

function legacyKeywordsDescriptor(
  projectId: string,
  organizationId: string,
  connection: GscConnection,
) {
  return {
    namespace: DashboardCacheService.gscNamespace(projectId, "keywords"),
    organizationId,
    params: {
      projectId,
      siteUrl: connection.siteUrl,
      accountId: connection.gscAccountId,
      updatedAt: connection.updatedAt,
    },
    schema: z.object({
      connected: z.boolean(),
      rows: z.array(legacyKeywordRowSchema),
      startDate: z.string(),
      endDate: z.string(),
    }),
  };
}

/** Writes compact 28-day search totals alongside the full dashboard keywords cache. */
export async function writeKeywordTotalsSummary(input: {
  projectId: string;
  organizationId: string;
  connection: GscConnection;
  rows: readonly { clicks: number; impressions: number }[];
  startDate: string;
  endDate: string;
  fetchedAt?: string;
}): Promise<void> {
  await DashboardCacheService.writeCached({
    ...summaryCacheDescriptor(
      input.projectId,
      input.organizationId,
      input.connection,
    ),
    value: {
      connected: true,
      clicks: input.rows.reduce((sum, row) => sum + row.clicks, 0),
      impressions: input.rows.reduce((sum, row) => sum + row.impressions, 0),
      startDate: input.startDate,
      endDate: input.endDate,
    },
    fetchedAt: input.fetchedAt ?? new Date().toISOString(),
  });
}

/**
 * RFC-0007 6.2: reads compact stored 28-day search totals for a batch of
 * projects without downloading 25k-row blobs or making N connection queries.
 * Falls back once to the legacy full cache entry and backfills the summary.
 */
export async function getCachedKeywordTotals(
  projectIds: readonly string[],
  organizationId: string,
): Promise<Map<string, CachedKeywordTotalsEntry>> {
  const connections =
    await GscConnectionRepository.listByProjectIds(projectIds);
  const results = new Map<string, CachedKeywordTotalsEntry>();
  await Promise.all(
    projectIds.map(async (projectId) => {
      const connection = connections.get(projectId);
      if (!connection) {
        results.set(projectId, { connected: false, cached: null });
        return;
      }
      const summary = await DashboardCacheService.readCached(
        summaryCacheDescriptor(projectId, organizationId, connection),
      );
      if (summary) {
        results.set(projectId, { connected: true, cached: summary });
        return;
      }
      const legacy = await DashboardCacheService.readCached(
        legacyKeywordsDescriptor(projectId, organizationId, connection),
      );
      if (!legacy?.value.connected) {
        results.set(projectId, { connected: true, cached: null });
        return;
      }
      const value = {
        connected: true,
        clicks: legacy.value.rows.reduce((sum, row) => sum + row.clicks, 0),
        impressions: legacy.value.rows.reduce(
          (sum, row) => sum + row.impressions,
          0,
        ),
        startDate: legacy.value.startDate,
        endDate: legacy.value.endDate,
      };
      await DashboardCacheService.writeCached({
        ...summaryCacheDescriptor(projectId, organizationId, connection),
        value,
        fetchedAt: legacy.fetchedAt,
      });
      results.set(projectId, {
        connected: true,
        cached: { value, fetchedAt: legacy.fetchedAt },
      });
    }),
  );
  return results;
}
