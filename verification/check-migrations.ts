import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { sort } from "remeda";
import {
  checkFloatMoneyColumns,
  checkJournalConsistency,
  hasUnsafeNotNullAddColumn,
  splitSqlStatements,
} from "./lib/migration-helpers";

/**
 * Static migration safety analyzer for both SQLite (drizzle/sqlite/) and
 * Postgres (drizzle/pg/) migrations (ADR-006, ADR-009).
 *
 * Detects destructive or lock-hazardous DDL:
 *   - DROP TABLE / DROP COLUMN / TRUNCATE TABLE
 *   - ALTER COLUMN ... TYPE (Postgres table rewrite)
 *   - Per-clause ADD COLUMN ... NOT NULL without DEFAULT
 *   - Postgres CREATE [UNIQUE] INDEX without CONCURRENTLY (for new migrations)
 *   - SQLite/Postgres migration count, Drizzle schema table, & journal parity
 *   - Float money columns (`real`/`doublePrecision`) outside `cost_usd`
 *
 * Destructive annotations (`-- relay: allow-destructive-migration <reason>`)
 * apply ONLY to the immediately following SQL statement (never the whole file).
 */

export interface MigrationFinding {
  readonly file: string;
  readonly dialect: "sqlite" | "postgres";
  readonly rule: string;
  readonly detail: string;
}

export interface MigrationCheckResult {
  readonly ok: boolean;
  readonly sqliteCount: number;
  readonly pgCount: number;
  readonly findings: readonly MigrationFinding[];
}

const GRANDFATHERED_DESTRUCTIVE_SQLITE = new Set([
  "0002_fair_toad_men.sql",
  "0003_light_sage.sql",
  "0004_faithful_sunset_bain.sql",
  "0005_low_red_hulk.sql",
  "0006_magical_alex_wilder.sql",
  "0011_colorful_dark_beast.sql",
  "0015_huge_celestials.sql",
  "0020_drop_delegated_users.sql",
  "0025_loving_mojo.sql",
  "0038_happy_steel_serpent.sql",
  "0040_drop_reddit_attributions.sql",
  "0042_project_memory.sql",
  "0055_chief_centennial.sql",
]);

const GRANDFATHERED_DESTRUCTIVE_PG = new Set([
  "0015_sticky_dagger.sql",
  "0016_panoramic_blob.sql",
  "0018_drop_reddit_attributions.sql",
  "0020_project_memory.sql",
  "0033_lively_killer_shrike.sql",
]);

const HIGHEST_GRANDFATHERED_NOT_NULL_SQLITE = 114;
const HIGHEST_GRANDFATHERED_NOT_NULL_PG = 92;

function migrationSequenceNumber(filename: string): number {
  const match = /^(\d+)_/.exec(filename);
  return match?.[1] ? Number.parseInt(match[1], 10) : 999999;
}

export function analyzeMigrationSql(
  filename: string,
  dialect: "sqlite" | "postgres",
  rawSql: string,
): readonly MigrationFinding[] {
  const findings: MigrationFinding[] = [];
  const grandfatheredDestructive =
    dialect === "sqlite"
      ? GRANDFATHERED_DESTRUCTIVE_SQLITE
      : GRANDFATHERED_DESTRUCTIVE_PG;

  const seq = migrationSequenceNumber(filename);
  const highestLegacyNotNull =
    dialect === "sqlite"
      ? HIGHEST_GRANDFATHERED_NOT_NULL_SQLITE
      : HIGHEST_GRANDFATHERED_NOT_NULL_PG;

  const statements = splitSqlStatements(rawSql);

  for (const { sql: stmt, hasReviewMarker } of statements) {
    if (hasReviewMarker) continue;

    if (!grandfatheredDestructive.has(filename)) {
      if (/\bDROP\s+TABLE\b/i.test(stmt)) {
        findings.push({
          file: filename,
          dialect,
          rule: "ADR-006/no-unreviewed-drop-table",
          detail:
            "DROP TABLE destroys existing table data and cascades foreign keys. Add `-- relay: allow-destructive-migration <reason>` directly above this statement after verifying data preservation.",
        });
      }
      if (/\bDROP\s+COLUMN\b/i.test(stmt)) {
        findings.push({
          file: filename,
          dialect,
          rule: "ADR-006/no-unreviewed-drop-column",
          detail:
            "DROP COLUMN permanently erases column data and breaks rolling deployments. Add `-- relay: allow-destructive-migration <reason>` directly above this statement after expand/contract review.",
        });
      }
      if (/\bTRUNCATE\s+TABLE\b/i.test(stmt)) {
        findings.push({
          file: filename,
          dialect,
          rule: "ADR-006/no-truncate",
          detail: "TRUNCATE TABLE wipes production data.",
        });
      }
      if (
        dialect === "postgres" &&
        /\bALTER\s+COLUMN\b[\s\S]{0,80}\bTYPE\b/i.test(stmt)
      ) {
        findings.push({
          file: filename,
          dialect,
          rule: "ADR-006/no-blocking-alter-column-type",
          detail:
            "ALTER COLUMN ... TYPE acquires ACCESS EXCLUSIVE lock and rewrites the table in Postgres.",
        });
      }
    }

    if (seq > highestLegacyNotNull) {
      if (hasUnsafeNotNullAddColumn(stmt)) {
        findings.push({
          file: filename,
          dialect,
          rule: "ADR-006/no-not-null-without-default",
          detail:
            "ADD COLUMN ... NOT NULL without DEFAULT fails on populated production tables.",
        });
      }
      if (
        dialect === "postgres" &&
        /\bCREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(stmt) &&
        !/\bCONCURRENTLY\b/i.test(stmt)
      ) {
        findings.push({
          file: filename,
          dialect,
          rule: "ADR-006/pg-index-concurrently",
          detail:
            "Postgres CREATE INDEX without CONCURRENTLY blocks writes on populated tables. Use CONCURRENTLY or document `-- relay: allow-destructive-migration <reason>` directly above the statement for new empty tables.",
        });
      }
    }
  }

  return findings;
}

function collectDrizzleTableNames(
  dir: string,
  fnName: "sqliteTable" | "pgTable",
): ReadonlySet<string> {
  const tables = new Set<string>();
  if (!existsSync(dir)) return tables;
  const pattern =
    fnName === "sqliteTable"
      ? /sqliteTable\(\s*["']([^"']+)["']/g
      : /pgTable\(\s*["']([^"']+)["']/g;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".ts")) continue;
    const raw = readFileSync(path.join(dir, file), "utf8");
    for (const m of raw.matchAll(pattern)) {
      if (m[1]) tables.add(m[1]);
    }
  }
  return tables;
}

function checkDialectParity(
  rootDir: string,
  sqliteFiles: readonly string[],
  pgFiles: readonly string[],
): readonly MigrationFinding[] {
  const findings: MigrationFinding[] = [];

  const newSqlite = sqliteFiles.filter(
    (f) => migrationSequenceNumber(f) > HIGHEST_GRANDFATHERED_NOT_NULL_SQLITE,
  );
  const newPg = pgFiles.filter(
    (f) => migrationSequenceNumber(f) > HIGHEST_GRANDFATHERED_NOT_NULL_PG,
  );
  if (newSqlite.length !== newPg.length) {
    findings.push({
      file: newSqlite.at(-1) ?? newPg.at(-1) ?? "drizzle/",
      dialect: newSqlite.length > newPg.length ? "sqlite" : "postgres",
      rule: "ADR-006/dialect-migration-parity",
      detail: `SQLite/Postgres migration drift: ${newSqlite.length} new SQLite migration(s) vs ${newPg.length} new Postgres migration(s). Keep both dialects in sync.`,
    });
  }

  const sqliteTables = collectDrizzleTableNames(
    path.join(rootDir, "src/db"),
    "sqliteTable",
  );
  const pgTables = collectDrizzleTableNames(
    path.join(rootDir, "src/db/pg"),
    "pgTable",
  );
  if (sqliteTables.size > 0 && pgTables.size > 0) {
    for (const t of sqliteTables) {
      if (!pgTables.has(t)) {
        findings.push({
          file: "src/db/pg/",
          dialect: "postgres",
          rule: "ADR-006/dialect-schema-parity",
          detail: `SQLite table "${t}" is missing a matching pgTable definition in src/db/pg/.`,
        });
      }
    }
    for (const t of pgTables) {
      if (!sqliteTables.has(t)) {
        findings.push({
          file: "src/db/",
          dialect: "sqlite",
          rule: "ADR-006/dialect-schema-parity",
          detail: `Postgres table "${t}" is missing a matching sqliteTable definition in src/db/.`,
        });
      }
    }
  }

  findings.push(
    ...checkFloatMoneyColumns(path.join(rootDir, "src/db"), "sqlite"),
    ...checkFloatMoneyColumns(path.join(rootDir, "src/db/pg"), "postgres"),
  );

  return findings;
}

export function checkAllMigrations(rootDir: string): MigrationCheckResult {
  const findings: MigrationFinding[] = [];
  const sqliteDir = path.join(rootDir, "drizzle/sqlite");
  const pgDir = path.join(rootDir, "drizzle/pg");

  const sqliteFiles = existsSync(sqliteDir)
    ? sort(
        readdirSync(sqliteDir).filter((f) => f.endsWith(".sql")),
        (a, b) => a.localeCompare(b),
      )
    : [];
  const pgFiles = existsSync(pgDir)
    ? sort(
        readdirSync(pgDir).filter((f) => f.endsWith(".sql")),
        (a, b) => a.localeCompare(b),
      )
    : [];

  for (const file of sqliteFiles) {
    const raw = readFileSync(path.join(sqliteDir, file), "utf8");
    findings.push(...analyzeMigrationSql(file, "sqlite", raw));
  }
  for (const file of pgFiles) {
    const raw = readFileSync(path.join(pgDir, file), "utf8");
    findings.push(...analyzeMigrationSql(file, "postgres", raw));
  }
  findings.push(
    ...checkJournalConsistency(sqliteDir, "sqlite", sqliteFiles),
    ...checkJournalConsistency(pgDir, "postgres", pgFiles),
    ...checkDialectParity(rootDir, sqliteFiles, pgFiles),
  );

  return {
    ok: findings.length === 0,
    sqliteCount: sqliteFiles.length,
    pgCount: pgFiles.length,
    findings,
  };
}

function main(): void {
  const result = checkAllMigrations(process.cwd());
  console.log(
    `Migration safety check scanned ${result.sqliteCount} SQLite and ${result.pgCount} Postgres migrations.`,
  );
  if (!result.ok) {
    console.error(
      `Migration safety check FAILED (${result.findings.length} finding(s)):`,
    );
    for (const f of result.findings) {
      console.error(`  - [${f.dialect}] ${f.file} (${f.rule}): ${f.detail}`);
    }
    process.exit(1);
  }
  console.log("Migration safety check PASSED.");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
