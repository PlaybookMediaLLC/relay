import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  database: null as DatabaseSync | null,
}));

vi.mock("cloudflare:workers", () => ({ env: { DATABASE_PROVIDER: "d1" } }));
vi.mock("@/db", () => ({
  db: drizzle(async (query, params, method) => {
    if (!state.database) throw new Error("DB not initialized");
    const stmt = state.database.prepare(query);
    const values = params.map((v: unknown): SQLInputValue => {
      if (
        v === null ||
        typeof v === "string" ||
        typeof v === "number" ||
        typeof v === "bigint"
      ) {
        return v;
      }
      if (typeof v === "boolean") return v ? 1 : 0;
      throw new Error(`Unexpected SQL param: ${typeof v}`);
    });
    if (method === "run") {
      stmt.run(...values);
      return { rows: [] };
    }
    return { rows: stmt.all(...values).map((r) => Object.values(r)) };
  }),
}));

import { checkRuntimeInvariants } from "./invariantHealth";

describe("checkRuntimeInvariants", () => {
  beforeEach(() => {
    state.database?.close();
    state.database = new DatabaseSync(":memory:");
    state.database.exec(`
      CREATE TABLE spend_ledger (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL DEFAULT 'dataforseo',
        feature TEXT,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE growth_job_runs (
        id TEXT PRIMARY KEY, status TEXT NOT NULL, started_at TEXT NOT NULL
      );
      CREATE TABLE audits (
        id TEXT PRIMARY KEY, status TEXT NOT NULL, started_at TEXT NOT NULL
      );
    `);
  });

  it("reports ok=true for healthy D1 timestamps and active long-lived rendering/ai_tracking holds", async () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    state.database?.exec(`
      INSERT INTO spend_ledger VALUES ('ok-short', 'dataforseo', 'keyword_research', 'admitted', 0, '2026-12-08T11:30:00.000Z');
      INSERT INTO spend_ledger VALUES ('ok-render', 'rendering', 'site_audit', 'admitted', 0, '2026-12-08T04:00:00.000Z');
      INSERT INTO spend_ledger VALUES ('ok-ai', 'dataforseo', 'ai_tracking', 'admitted', 0, '2026-12-08T04:00:00.000Z');
      INSERT INTO growth_job_runs VALUES ('g-1', 'running', '2026-12-08T11:45:00.000Z');
      INSERT INTO audits VALUES ('a-done', 'completed', '2026-12-08 01:00:00');
      INSERT INTO audits VALUES ('a-d1-fresh', 'running', '2026-12-08 11:55:00');
    `);

    const report = await checkRuntimeInvariants(now);
    expect(report.ok).toBe(true);
    expect(report.anomalies).toEqual({
      deadLetterSpendRows: 0,
      staleAdmittedHolds: 0,
      stuckGrowthRuns: 0,
      stuckAudits: 0,
    });
  });

  it("detects dead-lettered spend rows, stale holds, stuck growth runs, and stuck D1 audits", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const now = new Date("2026-12-08T12:00:00.000Z");
    state.database?.exec(`
      INSERT INTO spend_ledger VALUES ('dl-1', 'dataforseo', 'keyword_research', 'settle_failed', 10, '2026-12-08T08:00:00.000Z');
      INSERT INTO spend_ledger VALUES ('stale-1', 'dataforseo', 'keyword_research', 'admitted', 0, '2026-12-08T09:00:00.000Z');
      INSERT INTO growth_job_runs VALUES ('g-stuck', 'running', '2026-12-08T10:00:00.000Z');
      INSERT INTO audits VALUES ('a-stuck', 'running', '2026-12-08 08:30:00');
    `);

    const report = await checkRuntimeInvariants(now);
    expect(report.ok).toBe(false);
    expect(report.anomalies).toEqual({
      deadLetterSpendRows: 1,
      staleAdmittedHolds: 1,
      stuckGrowthRuns: 1,
      stuckAudits: 1,
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('"event":"health.invariants.anomaly_detected"'),
    );
    warnSpy.mockRestore();
  });
});
