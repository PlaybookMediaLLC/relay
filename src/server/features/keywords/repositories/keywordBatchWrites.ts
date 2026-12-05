import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { chunk } from "remeda";
import { db } from "@/db";
import { runBatch } from "@/db/runBatch";
import {
  keywordMetrics,
  savedKeywordTagAssignments,
  savedKeywordTags,
  savedKeywords,
} from "@/db/schema";

export type UpsertKeywordMetricInput = {
  projectId: string;
  keyword: string;
  locationCode: number;
  languageCode: string;
  searchVolume: number | null;
  cpc: number | null;
  competition: number | null;
  keywordDifficulty: number | null;
  intent: string | null;
  monthlySearchesJson: string;
};

export type SavedKeywordRefreshRow = {
  id: string;
  keyword: string;
  locationCode: number;
  languageCode: string;
};

// D1 caps bound parameters at 100 per statement:
// keywordMetrics has 11 columns -> 8 rows = 88 params.
// savedKeywords insert specifies 5 columns -> 18 rows = 90 params.
const METRIC_UPSERT_CHUNK_SIZE = 8;
const SAVED_KEYWORD_INSERT_CHUNK_SIZE = 18;
const QUERY_CHUNK_SIZE = 80;

/**
 * Multi-row chunked upsert for keyword metrics so bulk refreshes and saves
 * avoid 500–25,000 sequential single-row round trips.
 */
export async function upsertKeywordMetrics(
  items: readonly UpsertKeywordMetricInput[],
): Promise<void> {
  if (items.length === 0) return;
  const fetchedAt = new Date().toISOString();
  // Deduplicate by composite key so Postgres ON CONFLICT DO UPDATE never sees
  // the same target row twice in a single multi-row VALUES statement.
  const deduped = new Map<string, UpsertKeywordMetricInput>();
  for (const item of items) {
    deduped.set(
      `${item.projectId}\0${item.keyword}\0${item.locationCode}\0${item.languageCode}`,
      item,
    );
  }
  const rows = [...deduped.values()].map((item) => ({
    projectId: item.projectId,
    keyword: item.keyword,
    locationCode: item.locationCode,
    languageCode: item.languageCode,
    searchVolume: item.searchVolume,
    cpc: item.cpc,
    competition: item.competition,
    keywordDifficulty: item.keywordDifficulty,
    intent: item.intent,
    monthlySearches: item.monthlySearchesJson,
    fetchedAt,
  }));

  await runBatch((tx) =>
    chunk(rows, METRIC_UPSERT_CHUNK_SIZE).map((batch) =>
      tx
        .insert(keywordMetrics)
        .values(batch)
        .onConflictDoUpdate({
          target: [
            keywordMetrics.projectId,
            keywordMetrics.keyword,
            keywordMetrics.locationCode,
            keywordMetrics.languageCode,
          ],
          set: {
            searchVolume: sql`excluded.search_volume`,
            cpc: sql`excluded.cpc`,
            competition: sql`excluded.competition`,
            keywordDifficulty: sql`excluded.keyword_difficulty`,
            intent: sql`excluded.intent`,
            monthlySearches: sql`excluded.monthly_searches`,
            fetchedAt: sql`excluded.fetched_at`,
          },
        }),
    ),
  );
}

/** Multi-row chunked insert for saving keywords into a project. */
export async function insertSavedKeywordsBatch(params: {
  projectId: string;
  keywords: readonly string[];
  locationCode: number;
  languageCode: string;
}): Promise<void> {
  if (params.keywords.length === 0) return;
  const rows = params.keywords.map((keyword) => ({
    id: crypto.randomUUID(),
    projectId: params.projectId,
    keyword,
    locationCode: params.locationCode,
    languageCode: params.languageCode,
  }));
  await runBatch((tx) =>
    chunk(rows, SAVED_KEYWORD_INSERT_CHUNK_SIZE).map((batch) =>
      tx.insert(savedKeywords).values(batch).onConflictDoNothing(),
    ),
  );
}

/**
 * Slim read for metric refresh: skips metrics joins, tag counts, and tag
 * assignments, and pushes optional `savedKeywordIds` into SQL.
 */
export async function listSavedKeywordsForRefresh(
  projectId: string,
  savedKeywordIds?: readonly string[],
): Promise<SavedKeywordRefreshRow[]> {
  if (!savedKeywordIds) {
    return db
      .select({
        id: savedKeywords.id,
        keyword: savedKeywords.keyword,
        locationCode: savedKeywords.locationCode,
        languageCode: savedKeywords.languageCode,
      })
      .from(savedKeywords)
      .where(eq(savedKeywords.projectId, projectId));
  }
  if (savedKeywordIds.length === 0) return [];
  const rows: SavedKeywordRefreshRow[] = [];
  for (const ids of chunk([...savedKeywordIds], QUERY_CHUNK_SIZE)) {
    rows.push(
      ...(await db
        .select({
          id: savedKeywords.id,
          keyword: savedKeywords.keyword,
          locationCode: savedKeywords.locationCode,
          languageCode: savedKeywords.languageCode,
        })
        .from(savedKeywords)
        .where(
          and(
            eq(savedKeywords.projectId, projectId),
            inArray(savedKeywords.id, ids),
          ),
        )),
    );
  }
  return rows;
}

/**
 * Loads all tag assignments for a project in 1 query and indexes the subset
 * belonging to `savedKeywordIds`, avoiding hundreds of chunked IN queries on
 * large keyword exports.
 */
export async function listProjectTagsBySavedKeywordIds(
  projectId: string,
  savedKeywordIds: readonly string[],
): Promise<Map<string, (typeof savedKeywordTags.$inferSelect)[]>> {
  const tagsByKeywordId = new Map<
    string,
    (typeof savedKeywordTags.$inferSelect)[]
  >();
  const allowedIds = new Set(savedKeywordIds);
  const rows = await db
    .select({
      savedKeywordId: savedKeywordTagAssignments.savedKeywordId,
      tag: savedKeywordTags,
    })
    .from(savedKeywordTagAssignments)
    .innerJoin(
      savedKeywordTags,
      eq(savedKeywordTags.id, savedKeywordTagAssignments.tagId),
    )
    .where(eq(savedKeywordTags.projectId, projectId))
    .orderBy(asc(savedKeywordTags.normalizedName));

  for (const { savedKeywordId, tag } of rows) {
    if (!allowedIds.has(savedKeywordId)) continue;
    const tags = tagsByKeywordId.get(savedKeywordId) ?? [];
    tags.push(tag);
    tagsByKeywordId.set(savedKeywordId, tags);
  }
  return tagsByKeywordId;
}
