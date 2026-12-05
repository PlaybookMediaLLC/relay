import {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  gte,
  isNotNull,
  isNull,
  lte,
  max,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import { runBatch } from "@/db/runBatch";
import { completeRun } from "./opportunityCompletion";
import { ContentGapRepository } from "./contentGapRepository";
import { OpportunitySignalRepository } from "./opportunitySignals";
import { review } from "./opportunityReview";
import {
  keywordMetrics,
  opportunities,
  opportunityDecisions,
  opportunityEvidence,
  opportunityGa4Evidence,
  opportunityRuns,
  opportunityUrls,
} from "@/db/schema";
import type {
  Opportunity,
  OpportunityDetail,
  OpportunityListInput,
  OpportunityRun,
  OpportunityStatus,
} from "@/types/schemas/opportunities";

const { lastDecisionId: _lastDecisionId, ...opportunityColumns } =
  getTableColumns(opportunities);
const { completionToken: _completionToken, ...runColumns } =
  getTableColumns(opportunityRuns);
const { projectId: _evidenceProjectId, ...evidenceColumns } =
  getTableColumns(opportunityEvidence);
const { projectId: _decisionProjectId, ...decisionColumns } =
  getTableColumns(opportunityDecisions);
const { projectId: _urlProjectId, ...urlColumns } =
  getTableColumns(opportunityUrls);
const { projectId: _ga4ProjectId, ...ga4Columns } = getTableColumns(
  opportunityGa4Evidence,
);
/**
 * RFC-0003 5.3: an item is stale when the latest completed run of the same
 * kind, for the same property, started after the item was last found.
 * Built from pre-fetched per-(siteUrl, kind) max(started_at) values (1–4 rows)
 * joined against evidence_run_id instead of a doubly-correlated subquery.
 */
function buildStaleExpression(
  latestRuns: readonly {
    siteUrl: string;
    kind: string;
    latestStartedAt: string | null;
  }[],
): SQL<boolean> {
  const whenClauses = latestRuns
    .filter(
      (
        row,
      ): row is { siteUrl: string; kind: string; latestStartedAt: string } =>
        Boolean(row.latestStartedAt),
    )
    .map(
      (row) =>
        sql`when ${opportunities.siteUrl} = ${row.siteUrl} and ${opportunityRuns.kind} = ${row.kind} then ${row.latestStartedAt}`,
    );
  if (!whenClauses.length) return sql<boolean>`false`;
  return sql<boolean>`(${opportunities.lastDetectedAt} < coalesce(case ${sql.join(whenClauses, sql` `)} else '' end, ''))`;
}

/** A case-insensitive substring pattern; %, _ and \ match literally. */
function containsPattern(text: string) {
  return `%${text.toLowerCase().replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function listFilter(
  input: OpportunityListInput,
  withStatus: boolean,
  staleExpr: SQL<boolean>,
) {
  const pattern = input.q ? containsPattern(input.q) : null;
  return and(
    eq(opportunities.projectId, input.projectId),
    withStatus && input.status
      ? eq(opportunities.status, input.status)
      : undefined,
    input.type ? eq(opportunities.type, input.type) : undefined,
    gte(opportunities.priority, input.minPriority),
    input.includeDeferred
      ? undefined
      : or(
          isNull(opportunities.deferredUntil),
          lte(opportunities.deferredUntil, new Date().toISOString()),
        ),
    // The service resolves "me" to the user id before this call.
    input.owner === "unassigned"
      ? isNull(opportunities.ownerUserId)
      : input.owner
        ? eq(opportunities.ownerUserId, input.owner)
        : undefined,
    pattern
      ? sql`(lower(${opportunities.url}) like ${pattern} escape '\\' or lower(coalesce(${opportunities.query}, '')) like ${pattern} escape '\\')`
      : undefined,
    input.freshness === "all"
      ? undefined
      : input.freshness === "stale"
        ? sql`${staleExpr}`
        : sql`not ${staleExpr}`,
  );
}

async function list(input: OpportunityListInput): Promise<{
  rows: Opportunity[];
  total: number;
  statusCounts: Partial<Record<OpportunityStatus, number>>;
}> {
  const latestRuns = await db
    .select({
      siteUrl: opportunityRuns.siteUrl,
      kind: opportunityRuns.kind,
      latestStartedAt: max(opportunityRuns.startedAt),
    })
    .from(opportunityRuns)
    .where(
      and(
        eq(opportunityRuns.projectId, input.projectId),
        eq(opportunityRuns.status, "completed"),
      ),
    )
    .groupBy(opportunityRuns.siteUrl, opportunityRuns.kind);
  const staleExpr = buildStaleExpression(latestRuns);
  const listColumns = {
    ...opportunityColumns,
    stale: staleExpr.mapWith(Boolean),
  };
  const where = listFilter(input, true, staleExpr);
  const statusWhere = listFilter(input, false, staleExpr);
  const [rows, totals, counts] = await Promise.all([
    db
      .select(listColumns)
      .from(opportunities)
      .innerJoin(
        opportunityRuns,
        eq(opportunityRuns.id, opportunities.evidenceRunId),
      )
      .where(where)
      .orderBy(
        ...(input.sort === "priority" ? [desc(opportunities.priority)] : []),
        desc(opportunities.firstDetectedAt),
        desc(opportunities.id),
      )
      .limit(input.limit)
      .offset(input.offset),
    db
      .select({ total: count() })
      .from(opportunities)
      .innerJoin(
        opportunityRuns,
        eq(opportunityRuns.id, opportunities.evidenceRunId),
      )
      .where(where),
    // One grouped query, with every filter except status, so a status count
    // equals the list total when that status is picked.
    db
      .select({ status: opportunities.status, total: count() })
      .from(opportunities)
      .innerJoin(
        opportunityRuns,
        eq(opportunityRuns.id, opportunities.evidenceRunId),
      )
      .where(statusWhere)
      .groupBy(opportunities.status),
  ]);
  return {
    rows,
    total: totals[0]?.total ?? 0,
    statusCounts: Object.fromEntries(
      counts.map((row) => [row.status, Number(row.total)]),
    ),
  };
}

async function getDetail(
  projectId: string,
  id: string,
): Promise<OpportunityDetail | null> {
  const [row] = await db
    .select({
      ...opportunityColumns,
      evidenceRunKind: opportunityRuns.kind,
    })
    .from(opportunities)
    .innerJoin(
      opportunityRuns,
      eq(opportunityRuns.id, opportunities.evidenceRunId),
    )
    .where(
      and(eq(opportunities.projectId, projectId), eq(opportunities.id, id)),
    );
  if (!row) return null;
  const { evidenceRunKind, ...opportunityBase } = row;
  const [latestRunRow, evidence, urls, ga4Evidence, decisions, signals, paid] =
    await Promise.all([
      db
        .select({ latestStartedAt: max(opportunityRuns.startedAt) })
        .from(opportunityRuns)
        .where(
          and(
            eq(opportunityRuns.projectId, projectId),
            eq(opportunityRuns.siteUrl, opportunityBase.siteUrl),
            eq(opportunityRuns.status, "completed"),
            eq(opportunityRuns.kind, evidenceRunKind),
          ),
        ),
      db
        .select(evidenceColumns)
        .from(opportunityEvidence)
        .where(
          and(
            eq(opportunityEvidence.projectId, projectId),
            eq(opportunityEvidence.opportunityId, id),
          ),
        )
        .orderBy(
          desc(opportunityEvidence.endDate),
          desc(opportunityEvidence.id),
        ),
      db
        .select(urlColumns)
        .from(opportunityUrls)
        .where(
          and(
            eq(opportunityUrls.projectId, projectId),
            eq(opportunityUrls.opportunityId, id),
          ),
        )
        .orderBy(opportunityUrls.role, opportunityUrls.url),
      db
        .select(ga4Columns)
        .from(opportunityGa4Evidence)
        .where(
          and(
            eq(opportunityGa4Evidence.projectId, projectId),
            eq(opportunityGa4Evidence.opportunityId, id),
          ),
        )
        .orderBy(
          desc(opportunityGa4Evidence.runId),
          opportunityGa4Evidence.period,
        ),
      db
        .select(decisionColumns)
        .from(opportunityDecisions)
        .where(
          and(
            eq(opportunityDecisions.projectId, projectId),
            eq(opportunityDecisions.opportunityId, id),
          ),
        )
        .orderBy(
          desc(opportunityDecisions.createdAt),
          desc(opportunityDecisions.id),
        ),
      OpportunitySignalRepository.evidenceFor(projectId, id),
      ContentGapRepository.evidenceFor(projectId, id),
    ]);
  const latestStartedAt = latestRunRow[0]?.latestStartedAt ?? "";
  const opportunity: Opportunity = {
    ...opportunityBase,
    stale: opportunityBase.lastDetectedAt < latestStartedAt,
  };
  return {
    opportunity,
    evidence,
    urls,
    ga4Evidence,
    ...signals,
    ...paid,
    decisions,
  };
}

async function latestRun(
  projectId: string,
  siteUrl?: string,
  kind?: OpportunityRun["kind"],
): Promise<OpportunityRun | null> {
  const [row] = await db
    .select(runColumns)
    .from(opportunityRuns)
    .where(
      and(
        eq(opportunityRuns.projectId, projectId),
        siteUrl === undefined
          ? undefined
          : eq(opportunityRuns.siteUrl, siteUrl),
        kind === undefined ? undefined : eq(opportunityRuns.kind, kind),
      ),
    )
    .orderBy(desc(opportunityRuns.startedAt), desc(opportunityRuns.id))
    .limit(1);
  return row ?? null;
}

async function listRuns(projectId: string): Promise<OpportunityRun[]> {
  return db
    .select(runColumns)
    .from(opportunityRuns)
    .where(eq(opportunityRuns.projectId, projectId))
    .orderBy(desc(opportunityRuns.startedAt), desc(opportunityRuns.id))
    .limit(20);
}

async function startRun(run: OpportunityRun): Promise<void> {
  // The service owns the refresh claim before calling this. Retire abandoned
  // runs and insert their successor atomically, without touching other projects.
  await runBatch((tx) => [
    tx
      .update(opportunityRuns)
      .set({
        status: "failed",
        error: "Superseded by a new detection run.",
        finishedAt: run.startedAt,
      })
      .where(
        and(
          eq(opportunityRuns.projectId, run.projectId),
          eq(opportunityRuns.status, "running"),
          // Content-gap and Search Console runs hold separate claims.
          eq(opportunityRuns.kind, run.kind),
        ),
      ),
    tx.insert(opportunityRuns).values(run),
  ]);
}

/** Saves the reserved requests before network work, so a failed run counts. */
async function setRequestCount(
  projectId: string,
  runId: string,
  requestCount: number,
  inspectionRequests = 0,
): Promise<void> {
  await db
    .update(opportunityRuns)
    .set({ requestCount, inspectionRequests })
    .where(
      and(
        eq(opportunityRuns.projectId, projectId),
        eq(opportunityRuns.id, runId),
        eq(opportunityRuns.status, "running"),
      ),
    );
}

async function failRun(
  projectId: string,
  runId: string,
  error: string,
): Promise<void> {
  await db
    .update(opportunityRuns)
    .set({ status: "failed", error, finishedAt: new Date().toISOString() })
    .where(
      and(
        eq(opportunityRuns.projectId, projectId),
        eq(opportunityRuns.id, runId),
        eq(opportunityRuns.status, "running"),
      ),
    );
}

/** Lowercase keyword to cached difficulty. Reads only; it buys nothing. */
async function cachedKeywordDifficulty(input: {
  projectId: string;
  locationCode: number;
  languageCode: string;
  since: string;
}): Promise<Map<string, number>> {
  const rows = await db
    .select({
      keyword: keywordMetrics.keyword,
      difficulty: keywordMetrics.keywordDifficulty,
    })
    .from(keywordMetrics)
    .where(
      and(
        eq(keywordMetrics.projectId, input.projectId),
        eq(keywordMetrics.locationCode, input.locationCode),
        eq(keywordMetrics.languageCode, input.languageCode),
        isNotNull(keywordMetrics.keywordDifficulty),
        gte(keywordMetrics.fetchedAt, input.since),
      ),
    );
  return new Map(
    rows.map((row) => [row.keyword.toLowerCase(), row.difficulty ?? 0]),
  );
}

export const OpportunityRepository = {
  cachedKeywordDifficulty,
  list,
  getDetail,
  latestRun,
  listRuns,
  startRun,
  setRequestCount,
  failRun,
  completeRun,
  review,
};
