import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { MigrationFinding } from "../check-migrations";

const REVIEW_MARKER =
  /--\s*(?:relay:\s*allow-destructive-migration\s+\S.{4,}|everyapp:\s*allow-cascading-drop)/i;

const journalSchema = z.object({
  entries: z.array(z.object({ tag: z.string().min(1) })),
});

const LEGACY_GA4_ANALYTICS_REVENUE_FILES = new Set([
  "measurement-ga4.schema.ts",
  "opportunities.schema.ts",
]);

export interface ParsedStatement {
  readonly rawWithComments: string;
  readonly sql: string;
  readonly hasReviewMarker: boolean;
}

function stripSqlComments(sqlText: string): string {
  return sqlText.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

/**
 * Quote-aware SQL statement splitter preserving leading comments per statement
 * so `-- relay: allow-destructive-migration <reason>` scopes ONLY to the
 * immediately following statement and `;` inside string literals never splits.
 */
export function splitSqlStatements(rawSql: string): readonly ParsedStatement[] {
  const statements: ParsedStatement[] = [];
  let buf = "";
  let inSingleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < rawSql.length; i++) {
    const ch = rawSql[i] ?? "";
    const next = rawSql[i + 1] ?? "";

    if (inLineComment) {
      buf += ch;
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      buf += ch;
      if (ch === "*" && next === "/") {
        buf += next;
        i++;
        inBlockComment = false;
      }
      continue;
    }
    if (inSingleQuote) {
      buf += ch;
      if (ch === "'" && next === "'") {
        buf += next;
        i++;
      } else if (ch === "'") {
        inSingleQuote = false;
      }
      continue;
    }

    if (ch === "-" && next === "-") {
      inLineComment = true;
      buf += ch + next;
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      buf += ch + next;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingleQuote = true;
      buf += ch;
      continue;
    }
    if (ch === ";") {
      const cleaned = stripSqlComments(buf).trim();
      if (cleaned) {
        statements.push({
          rawWithComments: buf,
          sql: cleaned,
          hasReviewMarker: REVIEW_MARKER.test(buf),
        });
      }
      buf = "";
      continue;
    }
    buf += ch;
  }

  const tail = stripSqlComments(buf).trim();
  if (tail) {
    statements.push({
      rawWithComments: buf,
      sql: tail,
      hasReviewMarker: REVIEW_MARKER.test(buf),
    });
  }
  return statements;
}

export function hasUnsafeNotNullAddColumn(stmt: string): boolean {
  if (!/\bALTER\s+TABLE\b/i.test(stmt)) return false;
  const clauses = stmt.split(/\bADD\s+(?:COLUMN\s+)?/i).slice(1);
  for (const clause of clauses) {
    const addPart =
      clause.split(/,\s*(?:DROP|ALTER|RENAME|SET)\b/i)[0] ?? clause;
    if (/\bNOT\s+NULL\b/i.test(addPart) && !/\bDEFAULT\b/i.test(addPart)) {
      return true;
    }
  }
  return false;
}

export function checkFloatMoneyColumns(
  dir: string,
  dialect: "sqlite" | "postgres",
): readonly MigrationFinding[] {
  const findings: MigrationFinding[] = [];
  if (!existsSync(dir)) return findings;
  const floatCall = /(?:real|doublePrecision)\(\s*["']([^"']+)["']/g;
  const moneyPattern =
    /(?:price|amount|credit|cent|balance|fee|budget|revenue)/i;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".schema.ts")) continue;
    const raw = readFileSync(path.join(dir, file), "utf8");
    for (const match of raw.matchAll(floatCall)) {
      const col = match[1] ?? "";
      if (col === "revenue" && LEGACY_GA4_ANALYTICS_REVENUE_FILES.has(file)) {
        continue;
      }
      if (moneyPattern.test(col) && !/cost_?usd|revenue_?usd/i.test(col)) {
        findings.push({
          file: dialect === "postgres" ? `src/db/pg/${file}` : `src/db/${file}`,
          dialect,
          rule: "ADR-009/no-float-money-column",
          detail: `Money column "${col}" uses floating-point storage instead of integer credits/cents (ADR-009).`,
        });
      }
    }
  }
  return findings;
}

export function checkJournalConsistency(
  dir: string,
  dialect: "sqlite" | "postgres",
  sqlFiles: readonly string[],
): readonly MigrationFinding[] {
  const journalPath = path.join(dir, "meta/_journal.json");
  if (!existsSync(journalPath)) return [];
  const parsed = journalSchema.safeParse(
    JSON.parse(readFileSync(journalPath, "utf8")) as unknown,
  );
  if (!parsed.success) {
    return [
      {
        file: `drizzle/${dialect === "postgres" ? "pg" : "sqlite"}/meta/_journal.json`,
        dialect,
        rule: "ADR-006/journal-consistency",
        detail: "Drizzle migration journal failed schema validation.",
      },
    ];
  }
  const findings: MigrationFinding[] = [];
  const journalTags = new Set(parsed.data.entries.map((e) => `${e.tag}.sql`));
  const diskFiles = new Set(sqlFiles);
  for (const f of diskFiles) {
    if (!journalTags.has(f)) {
      findings.push({
        file: f,
        dialect,
        rule: "ADR-006/journal-consistency",
        detail: `Migration file "${f}" exists on disk but is missing from meta/_journal.json.`,
      });
    }
  }
  for (const tagFile of journalTags) {
    if (!diskFiles.has(tagFile)) {
      findings.push({
        file: tagFile,
        dialect,
        rule: "ADR-006/journal-consistency",
        detail: `Journal entry "${tagFile}" is missing its .sql file on disk.`,
      });
    }
  }
  return findings;
}
