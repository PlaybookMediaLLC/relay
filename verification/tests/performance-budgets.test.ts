import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { readFileSync } from "node:fs";
import path from "node:path";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { describe, expect, it, vi } from "vitest";
import { creditsForProviderUsd } from "@/shared/billing";
import { reportDocumentResponse } from "@/shared/report-sandbox";
import { gateSummary, parseGateConfig } from "@/shared/releaseGate";
import { runAllFormalModels } from "../formal/model-checker";
import { loadRegistries } from "../validate-registry";

import { db } from "@/db";

const queryCounter = vi.hoisted(() => ({
  db: null as DatabaseSync | null,
  count: 0,
}));

vi.mock("cloudflare:workers", () => ({ env: { DATABASE_PROVIDER: "d1" } }));
vi.mock("@/db/runBatch", () => ({
  runBatch: async (build: (tx: typeof db) => Promise<unknown>[]) => {
    if (!queryCounter.db) throw new Error("Perf DB not initialized");
    queryCounter.db.exec("BEGIN");
    try {
      for (const stmt of build(db)) await stmt;
      queryCounter.db.exec("COMMIT");
    } catch (error) {
      queryCounter.db.exec("ROLLBACK");
      throw error;
    }
  },
}));
vi.mock("@/db", () => ({
  db: drizzle(async (query, params, method) => {
    if (!queryCounter.db) throw new Error("Perf DB not initialized");
    queryCounter.count++;
    const statement = queryCounter.db.prepare(query);
    const values = params.map((value: unknown): SQLInputValue => {
      if (
        value === null ||
        typeof value === "string" ||
        typeof value === "number" ||
        typeof value === "bigint"
      ) {
        return value;
      }
      throw new Error("Unexpected SQL parameter");
    });
    if (method === "run") {
      statement.run(...values);
      return { rows: [] };
    }
    return { rows: statement.all(...values).map((row) => Object.values(row)) };
  }),
}));

import { ProjectRepository } from "@/server/features/projects/repositories/ProjectRepository";
import { admitSpend } from "@/server/billing/spendAdmission";

describe("Performance budgets & N+1 query regression protection", () => {
  const { perfBudgets } = loadRegistries(process.cwd());
  const budgetOf = (id: string) => {
    const found = perfBudgets.budgets.find((b) => b.id === id);
    if (!found) throw new Error(`Missing perf budget ${id}`);
    return found.maxAllowed;
  };

  it("PERF-01: 10,000 credit billing calculations stay within latency budget", () => {
    const start = performance.now();
    let total = 0;
    for (let i = 1; i <= 10_000; i++) {
      total += creditsForProviderUsd(i / 1280);
    }
    const elapsedMs = performance.now() - start;
    expect(total).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThanOrEqual(budgetOf("PERF-01"));
  });

  it("PERF-02: report sandbox CSP wrapping on 200 KB report stays within latency budget", () => {
    const largeHtml = `<!doctype html><html><body>${"<p>Relay organic search report paragraph.</p>".repeat(5000)}</body></html>`;
    // Warm up JIT once, then measure median of 3 runs to avoid cold-start noise
    reportDocumentResponse(largeHtml, { cacheControl: "private, no-store" });
    const samples: number[] = [];
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      const res = reportDocumentResponse(largeHtml, {
        cacheControl: "private, no-store",
      });
      samples.push(performance.now() - start);
      expect(res.status).toBe(200);
    }
    samples.sort((a, b) => a - b);
    expect(samples[1] ?? 0).toBeLessThanOrEqual(budgetOf("PERF-02"));
  });

  it("PERF-03: release gate config parsing and 200-finding summary stay within latency budget", () => {
    const configJson = JSON.stringify({
      packs: {
        seo: true,
        links: true,
        securityHeaders: true,
        accessibility: true,
      },
      ignore: [{ rule: "missing-h1", path: "/legacy/*" }],
    });
    const findings: Parameters<typeof gateSummary>[0] = Array.from(
      { length: 200 },
      (_, i) => ({
        pack:
          (
            [
              "seo",
              "links",
              "security",
              "accessibility",
              "performance",
            ] as const
          )[i % 5] ?? "seo",
        severity: i % 3 === 0 ? "blocking" : "warning",
        path: `/page-${i}`,
        rule: `rule-${i % 10}`,
      }),
    );

    const start = performance.now();
    const parsed = parseGateConfig(configJson);
    const md = gateSummary(findings, [
      { rule: "missing-h1", path: "/legacy/*" },
    ]);
    const elapsedMs = performance.now() - start;
    expect("config" in parsed).toBe(true);
    expect(md.length).toBeGreaterThan(100);
    expect(elapsedMs).toBeLessThanOrEqual(budgetOf("PERF-03"));
  });

  it("PERF-04: ProjectRepository.listProjectsForMember executes bounded queries (no N+1) for 50 projects", async () => {
    queryCounter.db?.close();
    queryCounter.db = new DatabaseSync(":memory:");
    queryCounter.db.exec(`
      CREATE TABLE projects (
        id text PRIMARY KEY,
        organization_id text NOT NULL,
        name text NOT NULL,
        brand_name text,
        domain text,
        location_code integer NOT NULL DEFAULT 2840,
        language_code text NOT NULL DEFAULT 'en',
        created_at text NOT NULL DEFAULT '2026-01-01',
        archived_at text,
        ai_research_keywords text,
        indexnow_key text
      );
      CREATE TABLE member (
        id text PRIMARY KEY,
        organization_id text NOT NULL,
        user_id text NOT NULL,
        role text NOT NULL
      );
      CREATE TABLE member_projects (
        member_id text NOT NULL,
        project_id text NOT NULL,
        PRIMARY KEY (member_id, project_id)
      );
      INSERT INTO member VALUES ('m-1', 'org-1', 'u-1', 'member');
    `);
    for (let i = 0; i < 50; i++) {
      queryCounter.db
        .prepare(
          "INSERT INTO projects (id, organization_id, name) VALUES (?, 'org-1', ?)",
        )
        .run(`p-${i}`, `Project ${i}`);
      queryCounter.db
        .prepare(
          "INSERT INTO member_projects (member_id, project_id) VALUES ('m-1', ?)",
        )
        .run(`p-${i}`);
    }

    queryCounter.count = 0;
    const rows = await ProjectRepository.listProjectsForMember("org-1", "u-1");
    expect(rows).toHaveLength(50);
    expect(queryCounter.count).toBeLessThanOrEqual(budgetOf("PERF-04"));
    queryCounter.db.close();
    queryCounter.db = null;
  });

  it("PERF-05: admitSpend executes bounded SQL statements independent of historical spend ledger volume", async () => {
    queryCounter.db?.close();
    queryCounter.db = new DatabaseSync(":memory:");
    queryCounter.db.exec(`
      CREATE TABLE spend_limits (
        id text PRIMARY KEY,
        organization_id text NOT NULL,
        project_id text,
        monthly_limit_credits integer NOT NULL,
        updated_by text NOT NULL,
        updated_at text NOT NULL
      );
      CREATE TABLE spend_ledger (
        id text PRIMARY KEY,
        organization_id text NOT NULL,
        project_id text,
        feature text,
        provider text NOT NULL,
        actor text NOT NULL,
        period_month text NOT NULL,
        estimated_credits integer NOT NULL,
        actual_credits integer,
        cost_usd real,
        hold_lock_id text,
        status text NOT NULL,
        idempotency_key text NOT NULL UNIQUE,
        attempts integer NOT NULL DEFAULT 0,
        last_error text,
        created_at text NOT NULL,
        settled_at text
      );
      CREATE TABLE growth_notifications (
        id text PRIMARY KEY,
        organization_id text NOT NULL,
        project_id text,
        kind text NOT NULL,
        dedupe_key text,
        title text NOT NULL,
        body text NOT NULL,
        read_at text,
        created_at text NOT NULL
      );
      INSERT INTO spend_limits VALUES ('lim-1', 'org-1', NULL, 100000, 'u-1', '2026-12-01');
    `);
    for (let i = 0; i < 50; i++) {
      queryCounter.db
        .prepare(
          "INSERT INTO spend_ledger (id, organization_id, project_id, feature, provider, actor, period_month, estimated_credits, actual_credits, status, idempotency_key, attempts, created_at) VALUES (?, 'org-1', 'p-1', 'keyword_research', 'dataforseo', 'u-1', '2026-12', 10, 10, 'settled', ?, 1, '2026-12-01')",
        )
        .run(`hist-${i}`, `hist-${i}`);
    }

    queryCounter.count = 0;
    const admitted = await admitSpend({
      customer: {
        organizationId: "org-1",
        projectId: "p-1",
        userId: "u-1",
        userEmail: "founder@example.com",
      },
      feature: "keyword_research",
      provider: "dataforseo",
      estimatedCredits: 25,
      now: new Date("2026-12-06T12:00:00Z"),
    });
    expect(admitted).toBeTruthy();
    expect(queryCounter.count).toBeLessThanOrEqual(budgetOf("PERF-05"));
    queryCounter.db.close();
    queryCounter.db = null;
  });

  it("PERF-06: exhaustive formal model checking across all 8 models stays sub-second", () => {
    const start = performance.now();
    const results = runAllFormalModels();
    const elapsedMs = performance.now() - start;
    expect(results).toHaveLength(8);
    expect(elapsedMs).toBeLessThanOrEqual(budgetOf("PERF-06"));
  });

  it("PERF-07: eager Worker startup bundle denylist guard remains active", () => {
    const pluginSource = readFileSync(
      path.join(process.cwd(), "vite-plugin-lean-worker-bundle.ts"),
      "utf8",
    );
    expect(pluginSource).toContain("autumn-js");
    expect(pluginSource).toContain("cheerio");
  });
});
