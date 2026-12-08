import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { sort } from "remeda";
import { describe, expect, it } from "vitest";
import { analyzeMigrationSql, checkAllMigrations } from "../check-migrations";

function applySqliteMigration(db: DatabaseSync, sqlText: string): void {
  const statements = sqlText
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const stmt of statements) {
    db.exec(stmt);
  }
}

describe("Database & migration integrity protection (ADR-006)", () => {
  it("passes static safety checks across all 115 SQLite and 93 Postgres migrations", () => {
    const result = checkAllMigrations(process.cwd());
    expect(result.sqliteCount).toBeGreaterThanOrEqual(115);
    expect(result.pgCount).toBeGreaterThanOrEqual(93);
    expect(result.findings).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("rejects unreviewed destructive DDL in new SQLite and Postgres migrations", () => {
    const dropTable = analyzeMigrationSql(
      "0200_bad_drop.sql",
      "sqlite",
      "DROP TABLE projects;",
    );
    expect(dropTable.map((f) => f.rule)).toContain(
      "ADR-006/no-unreviewed-drop-table",
    );

    const dropCol = analyzeMigrationSql(
      "0200_bad_drop_col.sql",
      "postgres",
      "ALTER TABLE projects DROP COLUMN domain;",
    );
    expect(dropCol.map((f) => f.rule)).toContain(
      "ADR-006/no-unreviewed-drop-column",
    );

    const alterType = analyzeMigrationSql(
      "0200_bad_type.sql",
      "postgres",
      "ALTER TABLE spend_ledger ALTER COLUMN actual_credits TYPE bigint;",
    );
    expect(alterType.map((f) => f.rule)).toContain(
      "ADR-006/no-blocking-alter-column-type",
    );

    const notNullNoDefault = analyzeMigrationSql(
      "0200_bad_notnull.sql",
      "sqlite",
      "ALTER TABLE projects ADD COLUMN required_flag integer NOT NULL;",
    );
    expect(notNullNoDefault.map((f) => f.rule)).toContain(
      "ADR-006/no-not-null-without-default",
    );

    // Reviewed annotation explicitly authorizes ONLY the immediately following statement
    const reviewed = analyzeMigrationSql(
      "0200_reviewed_drop.sql",
      "postgres",
      "-- relay: allow-destructive-migration table retired in ADR-006 review\nDROP TABLE legacy_tmp;",
    );
    expect(reviewed).toEqual([]);

    // A second unreviewed destructive statement in the same file must still be blocked
    const secondUnreviewed = analyzeMigrationSql(
      "0200_sneaky_drop.sql",
      "postgres",
      "-- relay: allow-destructive-migration first drop only\nDROP TABLE legacy_tmp;\nDROP TABLE projects;",
    );
    expect(secondUnreviewed.map((f) => f.rule)).toContain(
      "ADR-006/no-unreviewed-drop-table",
    );

    // Multi-clause Postgres ALTER TABLE where only first column has DEFAULT must fail
    const multiClause = analyzeMigrationSql(
      "0200_multi_add.sql",
      "postgres",
      "ALTER TABLE projects ADD COLUMN a text DEFAULT 'x', ADD COLUMN b text NOT NULL;",
    );
    expect(multiClause.map((f) => f.rule)).toContain(
      "ADR-006/no-not-null-without-default",
    );
  });

  it("preserves representative historical records and foreign-key integrity across real SQLite migration upgrades", () => {
    const dir = path.join(process.cwd(), "drizzle/sqlite");
    const files = sort(
      readdirSync(dir).filter((f) => f.endsWith(".sql")),
      (a, b) => a.localeCompare(b),
    );
    const db = new DatabaseSync(":memory:");
    try {
      // Apply historical baseline up to migration 0055
      const splitIndex = files.findIndex((f) => f.startsWith("0056_"));
      expect(splitIndex).toBeGreaterThan(50);

      for (const file of files.slice(0, splitIndex)) {
        applySqliteMigration(db, readFileSync(path.join(dir, file), "utf8"));
      }

      // Seed representative historical production rows at checkpoint 0055
      db.exec(`
        PRAGMA foreign_keys = ON;
        INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
        VALUES ('hist-user-1', 'Founder One', 'founder@example.com', 1, 1700000000000, 1700000000000);
        INSERT INTO organization (id, name, slug, created_at)
        VALUES ('hist-org-1', 'Acme SaaS', 'acme-saas', 1700000000000);
        INSERT INTO member (id, organization_id, user_id, role, created_at)
        VALUES ('hist-member-1', 'hist-org-1', 'hist-user-1', 'owner', 1700000000000);
        INSERT INTO projects (id, organization_id, name, domain, created_at)
        VALUES ('hist-proj-1', 'hist-org-1', 'Acme Main', 'acme.example.com', '2026-01-01T00:00:00.000Z');
      `);

      // Replay all subsequent migrations 0056..latest on top of seeded data
      for (const file of files.slice(splitIndex)) {
        applySqliteMigration(db, readFileSync(path.join(dir, file), "utf8"));
      }

      // Verify zero foreign-key violations across entire upgraded database
      const fkViolations = db.prepare("PRAGMA foreign_key_check").all();
      expect(fkViolations).toEqual([]);

      // Verify seeded rows survived intact with expected defaults
      const project = db
        .prepare(
          "SELECT id, name, domain, organization_id, archived_at FROM projects WHERE id = 'hist-proj-1'",
        )
        .get() as Record<string, unknown> | undefined;
      expect(project).toBeDefined();
      expect(project?.name).toBe("Acme Main");
      expect(project?.domain).toBe("acme.example.com");
      expect(project?.organization_id).toBe("hist-org-1");
      expect(project?.archived_at).toBeNull();
    } finally {
      db.close();
    }
  });
});
