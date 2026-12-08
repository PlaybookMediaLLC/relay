import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { createClient } from "@libsql/client";
import { drizzle as proxyDrizzle } from "drizzle-orm/sqlite-proxy";
import { z } from "zod";

const journalSchema = z.object({
  entries: z.array(z.object({ tag: z.string().min(1) })),
});

let cachedSqliteMigrations: readonly string[] | null = null;

/**
 * Loads all Drizzle SQLite migrations from `drizzle/sqlite/meta/_journal.json`
 * once per worker so integration tests replay the complete, canonical schema
 * instead of freezing at a hardcoded migration list.
 */
function loadAllSqliteMigrations(rootDir = process.cwd()): readonly string[] {
  if (cachedSqliteMigrations) return cachedSqliteMigrations;
  const dir = path.join(rootDir, "drizzle/sqlite");
  const journal = journalSchema.parse(
    JSON.parse(readFileSync(path.join(dir, "meta/_journal.json"), "utf8")),
  );
  cachedSqliteMigrations = journal.entries.map((entry) =>
    readFileSync(path.join(dir, `${entry.tag}.sql`), "utf8"),
  );
  return cachedSqliteMigrations;
}

const d1BudgetLogger = {
  logQuery(_query: string, params: unknown[]) {
    if (params.length >= 100) {
      throw new Error(
        `SQL query uses ${params.length} bind parameters, exceeding Cloudflare D1's 100-parameter budget.`,
      );
    }
  },
};

/**
 * Applies every Drizzle SQLite migration into a fresh in-memory libSQL client
 * with `PRAGMA foreign_keys = ON` and Cloudflare D1 parameter-budget checking.
 */
export async function applyAllSqliteMigrations(
  client: ReturnType<typeof createClient>,
): Promise<void> {
  await client.executeMultiple("PRAGMA foreign_keys = OFF;");
  for (const sqlText of loadAllSqliteMigrations()) {
    const statements = sqlText
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await client.executeMultiple(stmt);
    }
  }
  await client.executeMultiple("PRAGMA foreign_keys = ON;");
}

function initSqliteDb(database: DatabaseSync, ddlSql?: string): void {
  if (ddlSql) {
    database.exec("PRAGMA foreign_keys = ON;");
    database.exec(ddlSql);
  } else {
    database.exec("PRAGMA foreign_keys = OFF;");
    for (const sqlText of loadAllSqliteMigrations()) {
      const statements = sqlText
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const stmt of statements) {
        database.exec(stmt);
      }
    }
    database.exec("PRAGMA foreign_keys = ON;");
  }
}

/**
 * Creates a fast, synchronous in-memory SQLite database backed by `node:sqlite`
 * and `drizzle-orm/sqlite-proxy` for real-SQL evaluation in service tests
 * (replacing fragile Drizzle ORM builder-chain mocks).
 */
export function createSqliteProxyTestDb(ddlSql?: string) {
  let database = new DatabaseSync(":memory:");
  initSqliteDb(database, ddlSql);
  const db = proxyDrizzle(
    async (query, params, method) => {
      const stmt = database.prepare(query);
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
        if (v instanceof Date) return v.getTime();
        throw new Error(`Unexpected SQL parameter type: ${typeof v}`);
      });
      if (method === "run") {
        stmt.run(...values);
        return { rows: [] };
      }
      return {
        rows: stmt.all(...values).map((row) => Object.values(row)),
      };
    },
    { logger: d1BudgetLogger },
  );

  return {
    db,
    exec(sqlText: string) {
      database.exec(sqlText);
    },
    reset(nextDdl?: string) {
      database.close();
      database = new DatabaseSync(":memory:");
      initSqliteDb(database, nextDdl ?? ddlSql);
    },
    close() {
      database.close();
    },
  };
}
