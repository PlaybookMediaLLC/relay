import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { chunk } from "remeda";
import { db } from "@/db";
import {
  growthExperiments,
  measurementGa4Days,
  measurementRuns,
} from "@/db/schema";
import type {
  ExperimentDetail,
  GrowthExperiment,
} from "@/types/schemas/experiments";
import { MeasurementGa4Repository } from "./measurementGa4Rows";
import {
  experimentColumns,
  experimentScope,
  runColumns,
} from "./experimentSql";

/** Slim pull-request state lookup for background jobs avoiding full ExperimentDetail hydration. */
export async function getPullState(
  projectId: string,
  experimentId: string,
): Promise<GrowthExperiment["pullRequestState"] | null> {
  const [row] = await db
    .select({ pullRequestState: growthExperiments.pullRequestState })
    .from(growthExperiments)
    .where(experimentScope(projectId, experimentId))
    .limit(1);
  return row?.pullRequestState ?? null;
}

/** Slim newest completed primary measurement run for background refresh jobs. */
export async function getLatestPrimaryRun(
  projectId: string,
  experimentId: string,
): Promise<ExperimentDetail["latestRun"]> {
  const [row] = await db
    .select(runColumns)
    .from(measurementRuns)
    .where(
      and(
        eq(measurementRuns.projectId, projectId),
        eq(measurementRuns.experimentId, experimentId),
        eq(measurementRuns.status, "completed"),
        eq(measurementRuns.window, "primary"),
      ),
    )
    .orderBy(desc(measurementRuns.startedAt), desc(measurementRuns.id))
    .limit(1);
  return row ?? null;
}

/** Batched experiment + GA4 day lookup for monthly work reports (avoids N×16 queries). */
export async function getMonthlyReportDetails(
  projectId: string,
  experimentIds: readonly string[],
  runIds: readonly string[],
): Promise<{
  experimentsById: Map<string, GrowthExperiment>;
  conversionEvent: string | null;
  ga4DaysByRunId: Map<string, (typeof measurementGa4Days.$inferSelect)[]>;
}> {
  const uniqueExperimentIds = [...new Set(experimentIds)];
  const uniqueRunIds = [...new Set(runIds)];
  const [conversionEvent, experimentRows, ga4DayRows] = await Promise.all([
    MeasurementGa4Repository.conversionEvent(projectId),
    uniqueExperimentIds.length
      ? Promise.all(
          chunk(uniqueExperimentIds, 90).map((ids) =>
            db
              .select(experimentColumns)
              .from(growthExperiments)
              .where(
                and(
                  eq(growthExperiments.projectId, projectId),
                  inArray(growthExperiments.id, ids),
                ),
              ),
          ),
        ).then((batches) => batches.flat())
      : [],
    uniqueRunIds.length
      ? Promise.all(
          chunk(uniqueRunIds, 90).map((ids) =>
            db
              .select()
              .from(measurementGa4Days)
              .where(
                and(
                  eq(measurementGa4Days.projectId, projectId),
                  inArray(measurementGa4Days.runId, ids),
                ),
              )
              .orderBy(asc(measurementGa4Days.date)),
          ),
        ).then((batches) => batches.flat())
      : [],
  ]);
  const ga4DaysByRunId = new Map<
    string,
    (typeof measurementGa4Days.$inferSelect)[]
  >();
  for (const day of ga4DayRows) {
    const days = ga4DaysByRunId.get(day.runId);
    if (days) days.push(day);
    else ga4DaysByRunId.set(day.runId, [day]);
  }
  return {
    experimentsById: new Map(experimentRows.map((row) => [row.id, row])),
    conversionEvent,
    ga4DaysByRunId,
  };
}
