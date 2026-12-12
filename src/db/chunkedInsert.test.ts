import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditAccessibilityTargets } from "@/db/accessibility.schema";
import { projects } from "@/db/app.schema";
import { audits } from "@/db/audit.schema";
import { organization, user } from "@/db/better-auth-schema";
import { createSqliteProxyTestDb } from "@/db/testDb";
import { AuditStatus } from "@/shared/audit-status";
import {
  chunkRowsForBindLimit,
  D1_MAX_BIND_PARAMS,
  insertChunked,
} from "./chunkedInsert";

describe("chunkedInsert (D1 100-bind-parameter safety)", () => {
  const harness = createSqliteProxyTestDb();
  const orgId = "org-chunk-test";
  const projectId = "proj-chunk-test";
  const userId = "user-chunk-test";
  const auditId = "audit-chunk-test";

  beforeAll(async () => {
    const now = new Date();
    await harness.db.insert(user).values({
      id: userId,
      name: "Chunk Tester",
      email: "chunk@example.com",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await harness.db.insert(organization).values({
      id: orgId,
      name: "Chunk Org",
      slug: orgId,
      createdAt: now,
    });
    await harness.db.insert(projects).values({
      id: projectId,
      organizationId: orgId,
      name: "Chunk Project",
      domain: "chunk.example.com",
    });
    await harness.db.insert(audits).values({
      id: auditId,
      projectId,
      startedByUserId: userId,
      startUrl: "https://chunk.example.com",
      status: AuditStatus.Running,
      config: "{}",
    });
  });

  afterAll(() => {
    harness.close();
  });

  it("splits rows so every chunk stays within D1_MAX_BIND_PARAMS", () => {
    const items = Array.from({ length: 65 }, (_, idx) => ({
      a: idx,
      b: idx,
      c: idx,
    }));
    const chunks = chunkRowsForBindLimit(items, 3);
    expect(chunks.length).toBe(2);
    for (const batch of chunks) {
      expect(batch.length * 3).toBeLessThanOrEqual(D1_MAX_BIND_PARAMS);
    }
    expect(chunks.flat()).toHaveLength(65);
    expect(chunkRowsForBindLimit([], 3)).toEqual([]);
  });

  it("inserts >100 bind parameters cleanly where an unchunked insert fails D1 limits", async () => {
    // 45 rows * 3 columns = 135 bind params (> D1's 100-parameter limit)
    const rows = Array.from({ length: 45 }, (_, idx) => ({
      id: `target-${idx}`,
      auditId,
      url: `https://chunk.example.com/page-${idx}`,
    }));

    // Unchunked insert MUST fail under D1's 100-bind-parameter enforcement
    await expect(
      harness.db.insert(auditAccessibilityTargets).values(rows),
    ).rejects.toThrow(/100-parameter budget/);

    // insertChunked succeeds across batches and persists all 45 rows
    const batchCount = await insertChunked(
      harness.db,
      auditAccessibilityTargets,
      rows,
    );
    expect(batchCount).toBe(2);

    const stored = await harness.db
      .select()
      .from(auditAccessibilityTargets)
      .where(eq(auditAccessibilityTargets.auditId, auditId));
    expect(stored).toHaveLength(45);
  });

  it("sizes batches by full table column count even when rows[0] omits optional columns", async () => {
    // audits has 18 columns -> max 5 rows/batch under D1_MAX_BIND_PARAMS=99
    // Even if row[0] only specifies required fields while later rows specify optional ones
    const auditRows = Array.from({ length: 7 }, (_, idx) => ({
      id: `hetero-audit-${idx}`,
      projectId,
      startedByUserId: userId,
      startUrl: `https://chunk.example.com/h-${idx}`,
      status: AuditStatus.Running,
      config: "{}",
      ...(idx > 0
        ? {
            workflowInstanceId: `wf-${idx}`,
            errorCode: null,
            errorDetail: `detail-${idx}`,
            failedPhase: "crawl",
          }
        : {}),
    }));

    const batchCount = await insertChunked(harness.db, audits, auditRows);
    expect(batchCount).toBe(2);
  });

  it("works cleanly with Postgres PgTable schemas (dialect-agnostic column counting)", async () => {
    const { auditAccessibilityTargets: pgTargets } =
      await import("@/db/pg/accessibility.schema");
    const batches: unknown[][] = [];
    const fakePgExecutor = {
      insert: () => ({
        values: async (rows: unknown[]) => {
          batches.push(rows);
        },
      }),
    };
    const rows = Array.from({ length: 40 }, (_, idx) => ({
      id: `pg-target-${idx}`,
      auditId,
      url: `https://chunk.example.com/pg-${idx}`,
    }));
    const batchCount = await insertChunked(fakePgExecutor, pgTargets, rows);
    expect(batchCount).toBe(2);
    expect(batches.map((b) => b.length)).toEqual([33, 7]);
  });
});
