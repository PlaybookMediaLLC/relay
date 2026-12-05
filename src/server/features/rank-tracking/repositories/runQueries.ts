import {
  and,
  countDistinct,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  sql,
} from "drizzle-orm";
import type { InferInsertModel } from "drizzle-orm";
import { chunk } from "remeda"; // playbook-seam
import { db } from "@/db";
import { rankCheckRuns, rankSnapshots, rankTrackingConfigs } from "@/db/schema";
import { toRankTrackingTimestamp } from "@/server/features/rank-tracking/rankTrackingTimestamps";
import { devicesCount } from "@/shared/rank-tracking";
import { executeInBatches } from "@/db/runBatch";

// ---------------------------------------------------------------------------
// Run CRUD
// ---------------------------------------------------------------------------

/**
 * Try to insert a new pending run. Returns true when inserted, or false if blocked
 * by the partial unique index on (config_id) WHERE status IN ('pending',
 * 'running') — i.e. another active run exists for this config.
 *
 * This is how duplicate-trigger protection is enforced: the DB rejects the
 * second insert rather than a separate lock table.
 */
export async function tryCreateRun(data: {
  id: string;
  configId: string;
  projectId: string;
  keywordsTotal: number;
  isSubsetRun?: boolean;
}) {
  const inserted = await db
    .insert(rankCheckRuns)
    .values({ ...data, status: "pending" })
    .onConflictDoNothing()
    .returning({ id: rankCheckRuns.id });
  return Boolean(inserted[0]);
}

/**
 * Updates a run that is still pending or running, and reports whether it did.
 * A completed or failed run is final: the stale-run cleanup and the workflow
 * can race, and the loser must not bring a finished run back to life.
 */
export async function updateRun(
  runId: string,
  data: Partial<InferInsertModel<typeof rankCheckRuns>>,
) {
  const updated = await db
    .update(rankCheckRuns)
    .set(data)
    .where(
      and(
        eq(rankCheckRuns.id, runId),
        inArray(rankCheckRuns.status, ["pending", "running"]),
      ),
    )
    .returning({ id: rankCheckRuns.id });
  return updated.length > 0;
}

export async function getRunById(runId: string) {
  const rows = await db
    .select()
    .from(rankCheckRuns)
    .where(eq(rankCheckRuns.id, runId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getLatestRunForConfig(configId: string) {
  const rows = await db
    .select()
    .from(rankCheckRuns)
    .where(eq(rankCheckRuns.configId, configId))
    .orderBy(desc(rankCheckRuns.startedAt))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Returns the currently active (pending or running) run for a config, if any.
 * At most one such row exists, enforced by the partial unique index.
 */
export async function getActiveRunForConfig(configId: string) {
  const rows = await db
    .select()
    .from(rankCheckRuns)
    .where(
      and(
        eq(rankCheckRuns.configId, configId),
        inArray(rankCheckRuns.status, ["pending", "running"]),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Task units (keywords × devices) of every check still pending or running,
 * across all organizations. Runs started before `since` are left out: a stuck
 * run stays "running" until its tracker is checked again.
 */
export async function getTaskUnitsInFlight(since: Date) {
  const runs = await db
    .select({
      keywordsTotal: rankCheckRuns.keywordsTotal,
      devices: rankTrackingConfigs.devices,
    })
    .from(rankCheckRuns)
    .innerJoin(
      rankTrackingConfigs,
      eq(rankCheckRuns.configId, rankTrackingConfigs.id),
    )
    .where(
      and(
        inArray(rankCheckRuns.status, ["pending", "running"]),
        gte(rankCheckRuns.startedAt, toRankTrackingTimestamp(since)),
      ),
    );
  return runs.reduce(
    (units, run) => units + run.keywordsTotal * devicesCount(run.devices),
    0,
  );
}

// ---------------------------------------------------------------------------
// Snapshots
// ---------------------------------------------------------------------------

// playbook-seam: 7 insert columns per rankSnapshot -> 12 rows = 84 params (< D1 100 cap).
const SNAPSHOT_INSERT_CHUNK_SIZE = 12;

export async function insertSnapshots(
  snapshots: Array<
    Omit<InferInsertModel<typeof rankSnapshots>, "id" | "checkedAt">
  >,
) {
  if (snapshots.length === 0) return;
  // Target the (run, keyword, device) unique index explicitly. An UNtargeted
  // ON CONFLICT DO NOTHING also swallows a primary-key collision, which would
  // silently drop every row if the `id` serial sequence ever drifts behind
  // max(id) (e.g. after a data import that copied explicit ids). Scoping the
  // clause to the intended dedupe index keeps re-runs idempotent while letting
  // a pk collision surface as a loud duplicate-key error instead of data loss.
  await executeInBatches(
    chunk(snapshots, SNAPSHOT_INSERT_CHUNK_SIZE),
    (tx, batch) =>
      tx
        .insert(rankSnapshots)
        .values(batch)
        .onConflictDoNothing({
          target: [
            rankSnapshots.runId,
            rankSnapshots.trackingKeywordId,
            rankSnapshots.device,
          ],
        }),
  );
}

/** Insert snapshots, replacing the result of any already saved for the pair. */
export async function upsertSnapshots(
  snapshots: Array<
    Omit<InferInsertModel<typeof rankSnapshots>, "id" | "checkedAt">
  >,
) {
  if (snapshots.length === 0) return;
  // Deduplicate by unique key so Postgres ON CONFLICT DO UPDATE never sees
  // duplicate target keys within a single multi-row VALUES statement.
  const deduped = new Map<
    string,
    Omit<InferInsertModel<typeof rankSnapshots>, "id" | "checkedAt">
  >();
  for (const snapshot of snapshots) {
    deduped.set(
      `${snapshot.runId}\0${snapshot.trackingKeywordId}\0${snapshot.device}`,
      snapshot,
    );
  }
  await executeInBatches(
    chunk([...deduped.values()], SNAPSHOT_INSERT_CHUNK_SIZE),
    (tx, batch) =>
      tx
        .insert(rankSnapshots)
        .values(batch)
        .onConflictDoUpdate({
          target: [
            rankSnapshots.runId,
            rankSnapshots.trackingKeywordId,
            rankSnapshots.device,
          ],
          set: {
            position: sql`excluded.position`,
            url: sql`excluded.url`,
            serpFeatures: sql`excluded.serp_features`,
          },
        }),
  );
}

/** Replace the ranking URL of saved snapshots. */
export async function updateSnapshotUrls(
  updates: Array<{ id: number; url: string }>,
) {
  await executeInBatches(updates, (tx, { id, url }) =>
    tx.update(rankSnapshots).set({ url }).where(eq(rankSnapshots.id, id)),
  );
}

/**
 * Delete "not found" snapshots, matched by run/keyword/device. A row that holds
 * a position is left alone.
 */
export async function deleteNotFoundSnapshots(
  keys: Array<{
    runId: string;
    trackingKeywordId: string;
    device: "desktop" | "mobile";
  }>,
) {
  await executeInBatches(keys, (tx, key) =>
    tx
      .delete(rankSnapshots)
      .where(
        and(
          eq(rankSnapshots.runId, key.runId),
          eq(rankSnapshots.trackingKeywordId, key.trackingKeywordId),
          eq(rankSnapshots.device, key.device),
          isNull(rankSnapshots.position),
        ),
      ),
  );
}

export async function getSnapshotsForRun(runId: string) {
  return db.select().from(rankSnapshots).where(eq(rankSnapshots.runId, runId));
}

// playbook-seam: count distinct keywords in SQL instead of loading all snapshots into Worker heap
export async function countDistinctKeywordsForRun(
  runId: string,
): Promise<number> {
  const [row] = await db
    .select({ total: countDistinct(rankSnapshots.trackingKeywordId) })
    .from(rankSnapshots)
    .where(eq(rankSnapshots.runId, runId));
  return Number(row?.total ?? 0);
}
