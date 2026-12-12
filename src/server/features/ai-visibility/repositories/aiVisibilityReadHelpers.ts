import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { chunk } from "remeda";
import { db } from "@/db";
import { runBatch } from "@/db/runBatch";
import { aiMatches, aiObservations, aiPrompts, aiSources } from "@/db/schema";
import type { ObservationRow } from "./aiVisibilityConfigurationRepository";

const IN_CHUNK_SIZE = 80;
const FAIL_CHUNK_SIZE = 90;

/** Fails the given answers (chunked for D1's 100-param cap), or all pending. */
export async function failPendingObservationsChunked(
  runId: string,
  error: string,
  ids?: string[],
): Promise<void> {
  if (!ids) {
    await db
      .update(aiObservations)
      .set({ status: "failed", error })
      .where(
        and(
          eq(aiObservations.runId, runId),
          eq(aiObservations.status, "pending"),
        ),
      );
    return;
  }
  if (!ids.length) return;
  await runBatch((tx) =>
    chunk(ids, FAIL_CHUNK_SIZE).map((batch) =>
      tx
        .update(aiObservations)
        .set({ status: "failed", error })
        .where(
          and(
            eq(aiObservations.runId, runId),
            eq(aiObservations.status, "pending"),
            inArray(aiObservations.id, batch),
          ),
        ),
    ),
  );
}

const observationSummaryColumns = {
  id: aiObservations.id,
  runId: aiObservations.runId,
  promptId: aiObservations.promptId,
  engine: aiObservations.engine,
  branded: aiObservations.branded,
  status: aiObservations.status,
  collectedAt: aiObservations.collectedAt,
  hasAnswer:
    sql<number>`CASE WHEN ${aiObservations.answerMarkdown} IS NOT NULL AND ${aiObservations.answerMarkdown} <> '' THEN 1 ELSE 0 END`.mapWith(
      Number,
    ),
  error: aiObservations.error,
  prompt: aiPrompts.text,
  topic: aiPrompts.topic,
};

export type ObservationSummaryWithPrompt = Omit<
  ObservationRow,
  "answerMarkdown"
> & {
  hasAnswer: number;
  prompt: string;
  topic: string;
};

/**
 * Slim observation listing without `answerMarkdown` blobs, used by list,
 * summary, source aggregation, and billing settlement reads.
 */
export async function getObservationSummaries(
  runIds: string[],
  promptId?: string,
): Promise<ObservationSummaryWithPrompt[]> {
  if (!runIds.length) return [];
  const rows: ObservationSummaryWithPrompt[] = [];
  for (const ids of chunk(runIds, IN_CHUNK_SIZE)) {
    rows.push(
      ...(await db
        .select(observationSummaryColumns)
        .from(aiObservations)
        .innerJoin(aiPrompts, eq(aiPrompts.id, aiObservations.promptId))
        .where(
          and(
            inArray(aiObservations.runId, ids),
            promptId ? eq(aiObservations.promptId, promptId) : undefined,
          ),
        )
        .orderBy(
          asc(aiPrompts.topic),
          asc(aiPrompts.text),
          asc(aiObservations.engine),
        )),
    );
  }
  return rows;
}

/**
 * Loads sources and matches for entire runs in 2 queries per 80-run chunk
 * instead of dozens of sequential 80-observation IN queries.
 */
export async function getEvidenceForRuns(runIds: string[]): Promise<{
  sources: (typeof aiSources.$inferSelect)[];
  matches: (typeof aiMatches.$inferSelect)[];
}> {
  if (!runIds.length) return { sources: [], matches: [] };
  const sources: (typeof aiSources.$inferSelect)[] = [];
  const matches: (typeof aiMatches.$inferSelect)[] = [];
  for (const ids of chunk(runIds, IN_CHUNK_SIZE)) {
    const [sourceRows, matchRows] = await Promise.all([
      db
        .select({ source: aiSources })
        .from(aiSources)
        .innerJoin(
          aiObservations,
          eq(aiObservations.id, aiSources.observationId),
        )
        .where(inArray(aiObservations.runId, ids))
        .orderBy(asc(aiSources.position)),
      db
        .select({ match: aiMatches })
        .from(aiMatches)
        .innerJoin(
          aiObservations,
          eq(aiObservations.id, aiMatches.observationId),
        )
        .where(inArray(aiObservations.runId, ids)),
    ]);
    for (const row of sourceRows) sources.push(row.source);
    for (const row of matchRows) matches.push(row.match);
  }
  return { sources, matches };
}

export async function loadEvidenceForScope(
  runIds: string[],
  scopedIds: readonly string[],
  getEvidence: (ids: string[]) => Promise<{
    sources: (typeof aiSources.$inferSelect)[];
    matches: (typeof aiMatches.$inferSelect)[];
  }>,
): Promise<{
  sources: (typeof aiSources.$inferSelect)[];
  matches: (typeof aiMatches.$inferSelect)[];
}> {
  if (scopedIds.length === 0) return { sources: [], matches: [] };
  if (scopedIds.length <= IN_CHUNK_SIZE) return getEvidence([...scopedIds]);
  const allowed = new Set(scopedIds);
  const all = await getEvidenceForRuns(runIds);
  return {
    sources: all.sources.filter((s) => allowed.has(s.observationId)),
    matches: all.matches.filter((m) => allowed.has(m.observationId)),
  };
}
