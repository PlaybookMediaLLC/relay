import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { db } from "@/db";
import { growthJobRuns, projects, spendLedger } from "@/db/schema";

const state = vi.hoisted(() => ({
  database: null as DatabaseSync | null,
  finalizeMock: vi.fn(),
  trackMock: vi.fn(),
  activeLock: false,
  lockCollisions: 0,
  async runWithLock(message: string) {
    if (this.activeLock) {
      this.lockCollisions++;
      throw new Error("CONFLICT: publishing claim already held");
    }
    this.activeLock = true;
    await new Promise((resolve) => setTimeout(resolve, 15));
    this.activeLock = false;
    return { ok: true, message };
  },
}));

vi.mock("cloudflare:workers", () => ({ env: { DATABASE_PROVIDER: "d1" } }));
vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: async () => true,
  usesBetterAuthServer: async () => true,
}));
vi.mock("@/db/runBatch", () => ({
  runBatch: async (build: (tx: typeof db) => Promise<unknown>[]) => {
    if (!state.database) throw new Error("Database not initialized");
    state.database.exec("BEGIN");
    try {
      for (const stmt of build(db)) await stmt;
      state.database.exec("COMMIT");
    } catch (error) {
      state.database.exec("ROLLBACK");
      throw error;
    }
  },
}));
vi.mock("@/db", () => ({
  db: drizzle(async (query, params, method) => {
    if (!state.database) throw new Error("Database not initialized");
    const statement = state.database.prepare(query);
    const values = params.map((value: unknown): SQLInputValue => {
      if (
        value === null ||
        typeof value === "string" ||
        typeof value === "number" ||
        typeof value === "bigint"
      ) {
        return value;
      }
      if (typeof value === "boolean") return value ? 1 : 0;
      throw new Error(`Unexpected SQL parameter: ${typeof value}`);
    });
    if (method === "run") {
      statement.run(...values);
      return { rows: [] };
    }
    return { rows: statement.all(...values).map((row) => Object.values(row)) };
  }),
}));
vi.mock("@/server/billing/subscription", () => ({
  finalizeHold: state.finalizeMock,
  trackUsageCreditSpend: state.trackMock,
  getUsageCreditsRemaining: async () => ({
    monthlyRemaining: 100,
    topupRemaining: 0,
  }),
}));

// Exclusive lock simulator for INC-005 per-project serialization test
vi.mock("@/server/features/experiments/ExperimentService", () => ({
  ExperimentService: { refreshPull: () => state.runWithLock("refreshed") },
}));
vi.mock("@/server/features/experiments/DeploymentSignalService", () => ({
  DeploymentSignalService: {
    refresh: () => state.runWithLock("signals checked"),
  },
}));
vi.mock("@/server/features/experiments/MeasurementService", () => ({
  MeasurementService: { refresh: () => state.runWithLock("measured") },
}));
vi.mock("@/server/features/split-tests/splitTestRefresh", () => ({
  refreshProjectSplitTests: async () => "0 split tests",
}));
vi.mock(
  "@/server/features/experiments/repositories/ExperimentRepository",
  () => ({
    ExperimentRepository: {
      list: async () => ({
        items: ["a", "b", "c"].map((slug, idx) => ({
          id: `exp-${idx + 1}`,
          targetUrl: `https://example.com/${slug}`,
          pullRequestState: "open",
          deployedAt: null,
          latestRun: null,
          baselineStartDate: "2026-09-01",
          baselineEndDate: "2026-09-28",
          observationStartDate: "2026-10-01",
          observationEndDate: "2026-10-28",
        })),
      }),
      getPullState: async () => "merged",
      listSignals: async () => [],
      getLatestPrimaryRun: async () => null,
    },
  }),
);
vi.mock("@/server/features/experiments/measurementSchedule", () => ({
  measurementRefreshDue: () => true,
}));

import { ProjectRepository } from "@/server/features/projects/repositories/ProjectRepository";
import { TeamAccessRepository } from "@/server/auth/repositories/TeamAccessRepository";
import { GrowthJobRepository } from "@/server/features/growth/repositories/GrowthJobRepository";
import { reconcileSpend } from "@/server/billing/spendReconcile";
import { deploymentCheckJob } from "@/server/features/growth/jobs/deploymentCheck";
import { measurementRefreshJob } from "@/server/features/growth/jobs/measurementRefresh";

describe("Concurrency, atomicity & distributed resilience verification", () => {
  beforeEach(() => {
    state.database?.close();
    state.database = new DatabaseSync(":memory:");
    state.activeLock = false;
    state.lockCollisions = 0;
    state.finalizeMock.mockResolvedValue({ landed: true });
    state.trackMock.mockResolvedValue({ monthlyCredits: 5, topupCredits: 0 });

    state.database.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE user (id text PRIMARY KEY);
      CREATE TABLE organization (id text PRIMARY KEY, name text NOT NULL, slug text);
      CREATE TABLE projects (
        id text PRIMARY KEY, organization_id text NOT NULL, name text NOT NULL,
        brand_name text, domain text, location_code integer NOT NULL DEFAULT 2840,
        language_code text NOT NULL DEFAULT 'en', created_at text NOT NULL DEFAULT '2026-01-01',
        archived_at text, ai_research_keywords text, indexnow_key text
      );
      CREATE TABLE member (id text PRIMARY KEY, organization_id text NOT NULL, user_id text NOT NULL, role text NOT NULL);
      CREATE TABLE invitation (id text PRIMARY KEY, organization_id text NOT NULL, role text);
      CREATE TABLE spend_ledger (
        id text PRIMARY KEY, organization_id text NOT NULL, project_id text, feature text,
        provider text NOT NULL, actor text NOT NULL, period_month text NOT NULL,
        estimated_credits integer NOT NULL, actual_credits integer, cost_usd real,
        hold_lock_id text, status text NOT NULL, idempotency_key text NOT NULL UNIQUE,
        attempts integer NOT NULL DEFAULT 0, last_error text, created_at text NOT NULL, settled_at text
      );
      CREATE TABLE growth_job_runs (
        id text PRIMARY KEY, project_id text NOT NULL, schedule_id text, kind text NOT NULL,
        window_key text NOT NULL, attempt integer NOT NULL, status text NOT NULL,
        trigger_run_id text, started_at text NOT NULL, finished_at text,
        summary text, skip_reason text, error text, created_at text
      );
      CREATE TABLE growth_job_logs (
        id text PRIMARY KEY, project_id text NOT NULL, run_id text NOT NULL,
        at text NOT NULL, level text NOT NULL, message text NOT NULL
      );
      INSERT INTO organization VALUES ('org-1', 'Acme', 'acme');
      INSERT INTO projects (id, organization_id, name) VALUES ('p1', 'org-1', 'Project One'), ('p2', 'org-1', 'Project Two');
      INSERT INTO member VALUES ('m-owner', 'org-1', 'u-owner', 'owner'), ('m-pat', 'org-1', 'u-pat', 'member');
    `);
    state.database.exec(
      readFileSync("drizzle/sqlite/0112_upstream_20261204.sql", "utf8"),
    );
  });

  it("INV-04: concurrent ProjectRepository.archiveProject on last 2 projects preserves >= 1 active project", async () => {
    const outcomes = await Promise.allSettled([
      ProjectRepository.archiveProject("p1", "org-1"),
      ProjectRepository.archiveProject("p2", "org-1"),
    ]);

    const succeeded = outcomes.filter((o) => o.status === "fulfilled");
    const rejected = outcomes.filter((o) => o.status === "rejected");
    expect(succeeded).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const remainingActive = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.organizationId, "org-1"));
    expect(remainingActive).toHaveLength(2);
    const activeCount = z
      .object({ c: z.number() })
      .parse(
        state.database
          ?.prepare(
            "SELECT count(*) as c FROM projects WHERE organization_id = 'org-1' AND archived_at IS NULL",
          )
          .get(),
      );
    expect(activeCount.c).toBe(1);
  });

  it("INC-005: deploymentCheckJob and measurementRefreshJob serialize per-project refreshes without claim collisions", async () => {
    const baseCtx = {
      projectId: "p1",
      windowKey: "2026-12-06",
      organizationId: "org-1",
      actor: {
        organizationId: "org-1",
        userId: "u-owner",
        role: "owner",
        scheduled: true as const,
      },
      now: new Date("2026-12-06T12:00:00Z"),
      log: () => {},
    };

    // Each job runs 3 experiments internally: if the job used Promise.all across
    // experiments instead of sequential iteration, state.runWithLock would throw
    // CONFLICT and increment state.lockCollisions.
    await deploymentCheckJob(baseCtx);
    expect(state.lockCollisions).toBe(0);

    await measurementRefreshJob(baseCtx);
    expect(state.lockCollisions).toBe(0);

    // Negative control: running two unsynchronized callers concurrently against
    // the same project lock DOES collide, proving the lock detector is active.
    const outcomes = await Promise.allSettled([
      state.runWithLock("caller-1"),
      state.runWithLock("caller-2"),
    ]);
    expect(outcomes.some((o) => o.status === "rejected")).toBe(true);
    expect(state.lockCollisions).toBeGreaterThan(0);
  });

  it("INC-006: TeamAccessRepository.setMemberAccess updates role and picked projects atomically and rejects stale expectedRole", async () => {
    const ok = await TeamAccessRepository.setMemberAccess(
      "org-1",
      "m-pat",
      "member",
      "member,approver",
      ["p1"],
    );
    expect(ok).toBe(true);

    // Concurrent stale writer expecting "member" must be rejected without clobbering picks
    const stale = await TeamAccessRepository.setMemberAccess(
      "org-1",
      "m-pat",
      "member",
      "admin",
      ["p2"],
    );
    expect(stale).toBe(false);

    const picks = await TeamAccessRepository.listOrganizationPicks("org-1");
    expect(picks.memberPicks).toEqual([{ id: "m-pat", projectId: "p1" }]);

    // Owner role can never be mutated via setMemberAccess
    const ownerAttempt = await TeamAccessRepository.setMemberAccess(
      "org-1",
      "m-owner",
      "owner",
      "member",
      [],
    );
    expect(ownerAttempt).toBe(false);
  });

  it("INC-007: GrowthJobRepository.finishRun clears queued rows when final attempt fails", async () => {
    await db.insert(growthJobRuns).values([
      {
        id: "queued-row",
        projectId: "p1",
        kind: "audit_followup",
        windowKey: "audit-1",
        attempt: 0,
        status: "queued",
        triggerRunId: null,
        startedAt: "2026-12-06T10:00:00.000Z",
        createdAt: "2026-12-06T10:00:00.000Z",
      },
      {
        id: "attempt-1",
        projectId: "p1",
        kind: "audit_followup",
        windowKey: "audit-1",
        attempt: 1,
        status: "running",
        triggerRunId: null,
        startedAt: "2026-12-06T10:01:00.000Z",
        createdAt: "2026-12-06T10:01:00.000Z",
      },
    ]);

    // Non-final retry failure preserves queued row for next attempt
    await GrowthJobRepository.finishRun({
      projectId: "p1",
      runId: "attempt-1",
      kind: "audit_followup",
      windowKey: "audit-1",
      status: "failed",
      error: "transient",
      logs: [],
      clearQueued: false,
    });
    let queuedRows = await db
      .select()
      .from(growthJobRuns)
      .where(eq(growthJobRuns.status, "queued"));
    expect(queuedRows).toHaveLength(1);

    // Final failure clears queued row so it cannot loop forever
    await GrowthJobRepository.finishRun({
      projectId: "p1",
      runId: "attempt-1",
      kind: "audit_followup",
      windowKey: "audit-1",
      status: "failed",
      error: "exhausted",
      logs: [],
      clearQueued: true,
    });
    queuedRows = await db
      .select()
      .from(growthJobRuns)
      .where(eq(growthJobRuns.status, "queued"));
    expect(queuedRows).toHaveLength(0);
  });

  it("INC-008: reconcileSpend transitions zero-credit settle_failed rows to released rather than settled", async () => {
    const now = new Date("2026-12-06T12:00:00.000Z");
    await db.insert(spendLedger).values({
      id: "zero-release-row",
      organizationId: "org-1",
      projectId: "p1",
      feature: "backlinks",
      provider: "dataforseo",
      actor: "u-owner",
      periodMonth: "2026-12",
      estimatedCredits: 25,
      actualCredits: 0,
      costUsd: 0,
      holdLockId: "lock-zero-1",
      status: "settle_failed",
      idempotencyKey: "idem-zero-1",
      attempts: 1,
      lastError: "Finalize failed",
      createdAt: "2026-12-06T11:55:00.000Z",
      settledAt: null,
    });

    const counts = await reconcileSpend(now);
    expect(counts.released).toBe(1);
    expect(counts.settled).toBe(0);

    const [row] = await db
      .select()
      .from(spendLedger)
      .where(eq(spendLedger.id, "zero-release-row"));
    expect(row?.status).toBe("released");
  });
});
