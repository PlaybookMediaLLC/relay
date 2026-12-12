import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  sql,
  type SQL,
} from "drizzle-orm";
import { groupBy } from "remeda";
import { db } from "@/db";
import {
  ga4DateInTimeZone,
  shiftGa4Date,
} from "@/server/features/ga4/services/Ga4Dates";
import {
  growthExperiments,
  measurementRuns,
  measurementDays,
  opportunities,
  projects,
  proposalExecutions,
} from "@/db/schema";
import type {
  ExperimentDetail,
  ExperimentLabel,
  ExperimentListInput,
  ExperimentSummary,
  GrowthExperiment,
} from "@/types/schemas/experiments";
import type { ProposalWithHistory } from "@/types/schemas/publishing";
import { PublishingRepository } from "../../publishing/repositories/PublishingRepository";
import { MeasurementGa4Repository } from "./measurementGa4Rows";
import {
  experimentColumns,
  experimentScope,
  runColumns,
} from "./experimentSql";
import { listSignals } from "./deploymentSignals";

/** The newest COMPLETED run, so a later failed attempt never hides a result. */
const latestRun = (projectId: string | SQL) =>
  eq(
    measurementRuns.id,
    sql`(select latest.id from ${measurementRuns} latest where latest.project_id = ${projectId} and latest.experiment_id = ${growthExperiments.id} and latest.status = 'completed' and latest.measurement_window = 'primary' order by latest.started_at desc, latest.id desc limit 1)`,
  );
/** RFC-0006: the final label, or "measuring" until the window is complete. */
const label = sql<ExperimentLabel>`case when ${eq(measurementRuns.windowComplete, true)} then ${measurementRuns.outcome} else 'measuring' end`;

export async function list(input: ExperimentListInput): Promise<{
  items: ExperimentSummary[];
  total: number;
  summary: Record<ExperimentLabel, number>;
}> {
  const scope = and(
    eq(growthExperiments.projectId, input.projectId),
    input.label ? sql`${label} = ${input.label}` : undefined,
  );
  const [items, totals, labels] = await Promise.all([
    db
      .select({
        ...experimentColumns,
        opportunityTitle: opportunities.title,
        pullRequestUrl: proposalExecutions.pullRequestUrl,
        latestRun: runColumns,
      })
      .from(growthExperiments)
      .innerJoin(
        opportunities,
        and(
          eq(opportunities.id, growthExperiments.opportunityId),
          eq(opportunities.projectId, growthExperiments.projectId),
        ),
      )
      .innerJoin(
        proposalExecutions,
        and(
          eq(proposalExecutions.id, growthExperiments.executionId),
          eq(proposalExecutions.projectId, growthExperiments.projectId),
        ),
      )
      .leftJoin(measurementRuns, latestRun(input.projectId))
      .where(scope)
      .orderBy(desc(growthExperiments.createdAt), desc(growthExperiments.id))
      .limit(input.limit)
      .offset(input.offset),
    db
      .select({ total: count() })
      .from(growthExperiments)
      .leftJoin(measurementRuns, latestRun(input.projectId))
      .where(scope),
    // The strip counts the whole project, whatever the filter.
    // Grouped by the raw columns; Postgres cannot group a parameterized CASE.
    db
      .select({
        windowComplete: measurementRuns.windowComplete,
        outcome: measurementRuns.outcome,
        total: count(),
      })
      .from(growthExperiments)
      .leftJoin(measurementRuns, latestRun(input.projectId))
      .where(eq(growthExperiments.projectId, input.projectId))
      .groupBy(measurementRuns.windowComplete, measurementRuns.outcome),
  ]);
  return {
    items,
    total: totals[0]?.total ?? 0,
    summary: labelSummary(labels),
  };
}

export async function listForOpportunity(
  projectId: string,
  opportunityId: string,
): Promise<ExperimentSummary[]> {
  return db
    .select({
      ...experimentColumns,
      opportunityTitle: opportunities.title,
      pullRequestUrl: proposalExecutions.pullRequestUrl,
      latestRun: runColumns,
    })
    .from(growthExperiments)
    .innerJoin(
      opportunities,
      and(
        eq(opportunities.id, growthExperiments.opportunityId),
        eq(opportunities.projectId, growthExperiments.projectId),
      ),
    )
    .innerJoin(
      proposalExecutions,
      and(
        eq(proposalExecutions.id, growthExperiments.executionId),
        eq(proposalExecutions.projectId, growthExperiments.projectId),
      ),
    )
    .leftJoin(measurementRuns, latestRun(projectId))
    .where(
      and(
        eq(growthExperiments.projectId, projectId),
        eq(growthExperiments.opportunityId, opportunityId),
      ),
    )
    .orderBy(desc(growthExperiments.createdAt), desc(growthExperiments.id));
}

function labelSummary(
  rows: readonly {
    windowComplete: boolean | null;
    outcome: ExperimentLabel | null;
    total: number;
  }[],
): Record<ExperimentLabel, number> {
  const counted = (name: ExperimentLabel) =>
    rows
      .filter(
        (row) => (row.windowComplete ? row.outcome : "measuring") === name,
      )
      .reduce((sum, row) => sum + Number(row.total), 0);
  return {
    encouraging: counted("encouraging"),
    inconclusive: counted("inconclusive"),
    negative: counted("negative"),
    measuring: counted("measuring"),
  };
}

/** RFC-0007 6.1: each active project's experiments by label, in one query. */
export async function labelCountsForOrganization(
  organizationId: string,
): Promise<Map<string, Record<ExperimentLabel, number>>> {
  const rows = await db
    .select({
      projectId: growthExperiments.projectId,
      windowComplete: measurementRuns.windowComplete,
      outcome: measurementRuns.outcome,
      total: count(),
    })
    .from(growthExperiments)
    .innerJoin(projects, eq(projects.id, growthExperiments.projectId))
    .leftJoin(measurementRuns, latestRun(sql`${growthExperiments.projectId}`))
    .where(
      and(
        eq(projects.organizationId, organizationId),
        isNull(projects.archivedAt),
      ),
    )
    .groupBy(
      growthExperiments.projectId,
      measurementRuns.windowComplete,
      measurementRuns.outcome,
    );
  return new Map(
    Object.entries(groupBy(rows, (row) => row.projectId)).map(
      ([projectId, group]) => [projectId, labelSummary(group)],
    ),
  );
}

export async function get(
  projectId: string,
  experimentId: string,
): Promise<ExperimentDetail | null> {
  const [experiment] = await db
    .select(experimentColumns)
    .from(growthExperiments)
    .where(experimentScope(projectId, experimentId));
  if (!experiment) return null;
  const runScope = and(
    eq(measurementRuns.projectId, projectId),
    eq(measurementRuns.experimentId, experimentId),
  );
  // Stage 1: fetch all independent experiment relations in one parallel wave.
  const [
    publishing,
    runs,
    completed,
    longTermRuns,
    signals,
    keyEvents,
    conversionEvent,
  ] = await Promise.all([
    PublishingRepository.getProposal(projectId, experiment.proposalId),
    db
      .select(runColumns)
      .from(measurementRuns)
      .where(runScope)
      .orderBy(desc(measurementRuns.startedAt), desc(measurementRuns.id))
      .limit(20),
    db
      .select(runColumns)
      .from(measurementRuns)
      .where(
        and(
          runScope,
          eq(measurementRuns.status, "completed"),
          eq(measurementRuns.window, "primary"),
        ),
      )
      .orderBy(desc(measurementRuns.startedAt), desc(measurementRuns.id))
      .limit(1),
    // RFC-0006 5.4: the newest long-term check, shown beside the primary result.
    db
      .select(runColumns)
      .from(measurementRuns)
      .where(
        and(
          runScope,
          eq(measurementRuns.status, "completed"),
          eq(measurementRuns.window, "long_term"),
        ),
      )
      .orderBy(desc(measurementRuns.startedAt), desc(measurementRuns.id))
      .limit(1),
    listSignals(projectId, experimentId),
    MeasurementGa4Repository.keyEvents(projectId, experimentId),
    MeasurementGa4Repository.conversionEvent(projectId),
  ]);
  if (!publishing) return null;
  const latestPrimaryRun = completed[0] ?? null;
  const longTermRun = longTermRuns[0] ?? null;
  const dayRunIds = [
    ...new Set(
      [experiment.baselineRunId, latestPrimaryRun?.id, longTermRun?.id].filter(
        (id): id is string => Boolean(id),
      ),
    ),
  ];
  // Stage 2: batch all measurementDays across baseline/observation/long-term
  // runs in 1 query alongside the latest primary run's GA4 rows.
  const [allDays, ga4] = await Promise.all([
    dayRunIds.length
      ? db
          .select()
          .from(measurementDays)
          .where(
            and(
              eq(measurementDays.projectId, projectId),
              eq(measurementDays.experimentId, experimentId),
              inArray(measurementDays.runId, dayRunIds),
            ),
          )
          .orderBy(asc(measurementDays.date))
      : [],
    latestPrimaryRun
      ? MeasurementGa4Repository.forRun(projectId, latestPrimaryRun.id)
      : { days: [], eventTotals: [] },
  ]);
  const baselineDays = experiment.baselineRunId
    ? allDays
        .filter(
          (day) =>
            day.runId === experiment.baselineRunId && day.period === "baseline",
        )
        .slice(0, 28)
    : [];
  const observationDays = latestPrimaryRun
    ? allDays
        .filter(
          (day) =>
            day.runId === latestPrimaryRun.id && day.period === "observation",
        )
        .slice(0, 28)
    : [];
  const longTermDays = longTermRun
    ? allDays.filter((day) => day.runId === longTermRun.id).slice(0, 28)
    : [];
  // latestRun is the newest completed snapshot so its flags always describe observationDays.
  return {
    longTermRun,
    longTermDays,
    keyEvents,
    conversionEvent,
    ga4Days: ga4.days,
    ga4EventTotals: ga4.eventTotals,
    experiment,
    publishing,
    signals,
    runs,
    baselineDays,
    observationDays,
    latestRun: latestPrimaryRun,
  };
}

export async function getForExecution(
  projectId: string,
  executionId: string,
): Promise<GrowthExperiment | null> {
  const [row] = await db
    .select(experimentColumns)
    .from(growthExperiments)
    .where(
      and(
        eq(growthExperiments.projectId, projectId),
        eq(growthExperiments.executionId, executionId),
      ),
    );
  return row ?? null;
}

export async function getExecutionHistory(
  projectId: string,
  executionId: string,
): Promise<ProposalWithHistory | null> {
  const [row] = await db
    .select({ proposalId: proposalExecutions.proposalId })
    .from(proposalExecutions)
    .where(
      and(
        eq(proposalExecutions.projectId, projectId),
        eq(proposalExecutions.id, executionId),
      ),
    );
  return row
    ? PublishingRepository.getProposal(projectId, row.proposalId)
    : null;
}

export async function hasOverlappingChanges(
  projectId: string,
  experimentId: string,
): Promise<boolean> {
  const [experiment] = await db
    .select(experimentColumns)
    .from(growthExperiments)
    .where(experimentScope(projectId, experimentId));
  if (!experiment?.baselineStart || !experiment.observationEnd) return false;
  // deployedAt is a UTC instant while windows are Pacific dates. Prefilter one
  // day wider in SQL, then compare the exact Pacific deployment date.
  const candidates = await db
    .select({ deployedAt: growthExperiments.deployedAt })
    .from(growthExperiments)
    .where(
      and(
        eq(growthExperiments.projectId, projectId),
        ne(growthExperiments.id, experimentId),
        eq(growthExperiments.targetUrl, experiment.targetUrl),
        isNotNull(growthExperiments.deployedAt),
        sql`substr(${growthExperiments.deployedAt}, 1, 10) >= ${shiftGa4Date(experiment.baselineStart, -1)}`,
        sql`substr(${growthExperiments.deployedAt}, 1, 10) <= ${shiftGa4Date(experiment.observationEnd, 1)}`,
      ),
    )
    .limit(20);
  const { baselineStart, observationEnd } = experiment;
  return candidates.some(({ deployedAt }) => {
    if (!deployedAt) return false;
    const day = ga4DateInTimeZone(new Date(deployedAt), "America/Los_Angeles");
    return day >= baselineStart && day <= observationEnd;
  });
}
