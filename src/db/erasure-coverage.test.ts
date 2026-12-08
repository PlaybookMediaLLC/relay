import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import * as d1Schema from "./d1/schema";

/**
 * Ensures every Drizzle table declaring a non-FK user-identifying column is
 * explicitly handled in `relayErasure.ts` / `AccountDeletionRepository.ts`,
 * or explicitly justified below. Prevents silent GDPR erasure drift whenever
 * an agent adds a new table (historical regression H5).
 */
const USER_COLUMN_PATTERN =
  /^(user_id|created_by|updated_by|owner_user_id|actor_user_id|actor_id|actor|requested_by|checked_by|ran_by|added_by|removed_by|changed_by|granted_by_user_id|reviewer_user_id|deployment_confirmed_by|requested_by_user_id|accepted_by_user_id|ended_by_user_id|updated_by_user_id|created_by_user_id)$/;

const ERASURE_EXEMPT_TABLES: Readonly<Record<string, string>> = {
  opportunity_proposals:
    "created_by is bound into proposalFingerprint change hash (see relayErasure.ts comment).",
  guest_accounts:
    "Handled separately via GuestAccountRepository in AccountDeletionService.ts.",
  project_competitors:
    "Upstream OpenSEO project-context table; cascades on solo org delete and stores actor labels.",
  project_context_sections:
    "Upstream OpenSEO project-context table; cascades on solo org delete and stores actor labels.",
  project_key_pages:
    "Upstream OpenSEO project-context table; cascades on solo org delete and stores actor labels.",
  project_research_log:
    "Upstream OpenSEO project-context table; cascades on solo org delete and stores actor labels.",
  project_brand_terms:
    "Upstream OpenSEO project-context table; cascades on solo org delete and stores actor labels.",
};

describe("GDPR account erasure schema coverage", () => {
  it("accounts for every Drizzle table with non-FK user-identifying columns", () => {
    const root = process.cwd();
    const erasureSource =
      readFileSync(
        path.join(root, "src/server/account-deletion/relayErasure.ts"),
        "utf8",
      ) +
      "\n" +
      readFileSync(
        path.join(
          root,
          "src/server/account-deletion/AccountDeletionRepository.ts",
        ),
        "utf8",
      );

    const uncovered: string[] = [];
    for (const [exportName, value] of Object.entries(d1Schema)) {
      if (!(value instanceof SQLiteTable)) continue;
      const cfg = getTableConfig(value);
      const fkCols = new Set(
        cfg.foreignKeys.flatMap((fk) =>
          fk.reference().columns.map((c) => c.name),
        ),
      );
      const userCols = cfg.columns
        .filter((c) => USER_COLUMN_PATTERN.test(c.name) && !fkCols.has(c.name))
        .map((c) => c.name);
      if (userCols.length === 0) continue;
      if (cfg.name in ERASURE_EXEMPT_TABLES) continue;
      if (!erasureSource.includes(exportName)) {
        uncovered.push(`${cfg.name} (${exportName}): [${userCols.join(", ")}]`);
      }
    }

    expect(uncovered).toEqual([]);
  });
});
