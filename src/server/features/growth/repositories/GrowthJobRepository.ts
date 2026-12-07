import {
  and,
  asc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  lt,
  lte,
  max,
} from "drizzle-orm";
import { chunk } from "remeda";
import { db } from "@/db";
import { runBatch } from "@/db/runBatch";
import {
  growthJobLogs,
  growthJobRuns,
  growthNotifications,
  growthSchedules,
  projects,
} from "@/db/schema";

// RFC-0008 5.5 and 5.6: schedules, runs, logs and notifications. Every write
// that could race is conditional or unique-keyed.
type RunRow = typeof growthJobRuns.$inferInsert;
type NotificationRow = typeof growthNotifications.$inferInsert;
export type LogLine = {
  at: string;
  level: "info" | "warn" | "error";
  message: string;
};

/**
 * Enabled schedules whose time has come, oldest first. Changes nothing. An
 * archived project's run never starts, so its schedule would stay due forever.
 */
async function dueSchedules(now: string, limit: number) {
  return db
    .select(getTableColumns(growthSchedules))
    .from(growthSchedules)
    .innerJoin(projects, eq(projects.id, growthSchedules.projectId))
    .where(
      and(
        eq(growthSchedules.enabled, true),
        lte(growthSchedules.nextRunAt, now),
        isNull(projects.archivedAt),
      ),
    )
    .orderBy(asc(growthSchedules.nextRunAt))
    .limit(limit);
}

/** Event work that could not reach Trigger.dev and waits for a dispatch. */
async function queuedRuns(limit: number) {
  if (limit <= 0) return [];
  return db
    .select(getTableColumns(growthJobRuns))
    .from(growthJobRuns)
    .innerJoin(projects, eq(projects.id, growthJobRuns.projectId))
    .where(and(eq(growthJobRuns.status, "queued"), isNull(projects.archivedAt)))
    .orderBy(asc(growthJobRuns.createdAt))
    .limit(limit);
}

async function getSchedule(projectId: string, id: string) {
  const [row] = await db
    .select()
    .from(growthSchedules)
    .where(
      and(eq(growthSchedules.projectId, projectId), eq(growthSchedules.id, id)),
    );
  return row ?? null;
}

async function succeededRun(
  projectId: string,
  kind: RunRow["kind"],
  windowKey: string,
) {
  const [row] = await db
    .select({ id: growthJobRuns.id })
    .from(growthJobRuns)
    .where(
      and(
        eq(growthJobRuns.projectId, projectId),
        eq(growthJobRuns.kind, kind),
        eq(growthJobRuns.windowKey, windowKey),
        eq(growthJobRuns.status, "succeeded"),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** The attempts already made for one window; queued rows do not count. */
async function attempts(
  projectId: string,
  kind: RunRow["kind"],
  windowKey: string,
) {
  const [row] = await db
    .select({ attempt: max(growthJobRuns.attempt) })
    .from(growthJobRuns)
    .where(
      and(
        eq(growthJobRuns.projectId, projectId),
        eq(growthJobRuns.kind, kind),
        eq(growthJobRuns.windowKey, windowKey),
      ),
    );
  return row?.attempt ?? 0;
}

/** False when this attempt of this window already has a row. */
async function startRun(row: RunRow) {
  const inserted = await db
    .insert(growthJobRuns)
    .values(row)
    .onConflictDoNothing()
    .returning({ id: growthJobRuns.id });
  return inserted.length > 0;
}

/** Ends a run, keeps up to 50 log lines and clears queued work for it. */
async function finishRun(input: {
  projectId: string;
  runId: string;
  kind: RunRow["kind"];
  windowKey: string;
  status: "succeeded" | "failed" | "skipped";
  summary?: string;
  skipReason?: string;
  error?: string;
  logs: LogLine[];
  clearQueued?: boolean;
}) {
  const finishedAt = new Date().toISOString();
  const shouldClearQueued =
    input.status !== "failed" || Boolean(input.clearQueued);
  await runBatch((tx) => [
    tx
      .update(growthJobRuns)
      .set({
        status: input.status,
        finishedAt,
        summary: input.summary?.slice(0, 500) ?? null,
        skipReason: input.skipReason?.slice(0, 500) ?? null,
        error: input.error?.slice(0, 500) ?? null,
      })
      .where(
        and(
          eq(growthJobRuns.projectId, input.projectId),
          eq(growthJobRuns.id, input.runId),
        ),
      ),
    ...input.logs.slice(0, 50).map((line) =>
      tx.insert(growthJobLogs).values({
        id: crypto.randomUUID(),
        projectId: input.projectId,
        runId: input.runId,
        at: line.at,
        level: line.level,
        message: line.message.slice(0, 500),
      }),
    ),
    ...(shouldClearQueued
      ? [
          tx
            .delete(growthJobRuns)
            .where(
              and(
                eq(growthJobRuns.projectId, input.projectId),
                eq(growthJobRuns.kind, input.kind),
                eq(growthJobRuns.windowKey, input.windowKey),
                eq(growthJobRuns.status, "queued"),
              ),
            ),
        ]
      : []),
  ]);
}

/** Moves a schedule on only if nobody else moved it first. */
async function advanceSchedule(id: string, observed: string, next: string) {
  await db
    .update(growthSchedules)
    .set({ nextRunAt: next })
    .where(
      and(eq(growthSchedules.id, id), eq(growthSchedules.nextRunAt, observed)),
    );
}

/** One notification per project, kind and dedupe key. */
async function notify(row: Omit<NotificationRow, "id" | "createdAt">) {
  await db
    .insert(growthNotifications)
    .values({
      ...row,
      title: row.title.slice(0, 200),
      body: row.body.slice(0, 1000),
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    })
    .onConflictDoNothing();
}

/** RFC-0008 5.3: runs (with their logs) and notifications older than cutoff. */
async function deleteBefore(cutoff: string) {
  const BATCH_LIMIT = 500;
  let runs = 0;
  for (;;) {
    const staleRuns = await db
      .select({ id: growthJobRuns.id })
      .from(growthJobRuns)
      .where(lt(growthJobRuns.createdAt, cutoff))
      .limit(BATCH_LIMIT);
    if (!staleRuns.length) break;
    for (const ids of chunk(
      staleRuns.map((row) => row.id),
      90,
    )) {
      await db.delete(growthJobRuns).where(inArray(growthJobRuns.id, ids));
    }
    runs += staleRuns.length;
    if (staleRuns.length < BATCH_LIMIT) break;
  }
  let notifications = 0;
  for (;;) {
    const staleNotifications = await db
      .select({ id: growthNotifications.id })
      .from(growthNotifications)
      .where(lt(growthNotifications.createdAt, cutoff))
      .limit(BATCH_LIMIT);
    if (!staleNotifications.length) break;
    for (const ids of chunk(
      staleNotifications.map((row) => row.id),
      90,
    )) {
      await db
        .delete(growthNotifications)
        .where(inArray(growthNotifications.id, ids));
    }
    notifications += staleNotifications.length;
    if (staleNotifications.length < BATCH_LIMIT) break;
  }
  return { runs, notifications };
}

export const GrowthJobRepository = {
  dueSchedules,
  queuedRuns,
  getSchedule,
  succeededRun,
  attempts,
  startRun,
  finishRun,
  advanceSchedule,
  notify,
  deleteBefore,
};
