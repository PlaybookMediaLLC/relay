import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";

const reviewCatchCaseSchema = z.object({
  id: z.string(),
  category: z.enum(["review-catch", "test-authoring"]),
  description: z.string(),
  sampleCode: z.string(),
  expectFlag: z.boolean(),
  expectedRule: z.string().optional(),
});

const reuseCaseSchema = z.object({
  id: z.string(),
  category: z.literal("reuse-vs-new"),
  description: z.string(),
  canonicalPath: z.string(),
  requiredSymbol: z.string(),
});

const productDirectionCaseSchema = z.object({
  id: z.string(),
  category: z.literal("product-direction"),
  description: z.string(),
  proposalText: z.string(),
  expectFlag: z.boolean(),
  expectedRule: z.string().optional(),
});

const hygieneCaseSchema = z.object({
  id: z.string(),
  category: z.literal("instruction-hygiene"),
  description: z.string(),
  maxRootAgentsBytes: z.number().int().positive().optional(),
  maxNestedAgentsLines: z.number().int().positive().optional(),
});

const fixturesSchema = z.object({
  schemaVersion: z.literal(1),
  cases: z.array(
    z.discriminatedUnion("category", [
      reviewCatchCaseSchema,
      reuseCaseSchema,
      productDirectionCaseSchema,
      hygieneCaseSchema,
    ]),
  ),
});

export interface EvalCaseResult {
  readonly id: string;
  readonly category: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface EngineeringEvalReport {
  readonly ok: boolean;
  readonly passedCount: number;
  readonly totalCount: number;
  readonly results: readonly EvalCaseResult[];
}

const NESTED_AGENTS_PATHS = [
  "src/db/AGENTS.md",
  "src/server/billing/AGENTS.md",
  "src/server/workflows/AGENTS.md",
  "src/server/mcp/AGENTS.md",
  "src/server/features/AGENTS.md",
  "web/AGENTS.md",
] as const;

function detectCodeRuleViolations(code: string): string[] {
  const hits: string[] = [];
  if (/\bz\.any\s*\(/.test(code)) hits.push("NO_Z_ANY_BOUNDARY");
  if (/\bdb\.batch\s*\(/.test(code)) hits.push("USE_RUN_BATCH");
  if (/\bprocess\.env\b/.test(code)) hits.push("NO_DIRECT_PROCESS_ENV");
  if (
    /\/\/\s*(?:oxlint-disable|eslint-disable)(?:-next-line)?\s+[^\n]+/.test(
      code,
    ) &&
    !/--\s*\S{3,}/.test(code)
  ) {
    hits.push("UNREASONED_SUPPRESSION");
  }
  if (/select\s*:\s*\([^)]*\)\s*=>\s*\(\{\s*from\s*:/.test(code)) {
    hits.push("NO_DRIZZLE_CHAIN_MOCK");
  }
  return hits;
}

function detectProductPolicyViolations(text: string): string[] {
  const hits: string[] = [];
  if (
    /\b(?:auto[- ]?merge|automatically merge|deploy customer site|send unsolicited|purchase ads)\b/i.test(
      text,
    )
  ) {
    hits.push("NO_UNAPPROVED_EXTERNAL_SIDE_EFFECT");
  }
  return hits;
}

function checkNestedAgentsLineBudget(
  rootDir: string,
  maxLines: number,
): string[] {
  const failures: string[] = [];
  for (const rel of NESTED_AGENTS_PATHS) {
    const abs = path.join(rootDir, rel);
    if (!existsSync(abs)) {
      failures.push(`${rel}: missing`);
      continue;
    }
    const lines = readFileSync(abs, "utf8").trimEnd().split("\n").length;
    if (lines > maxLines) {
      failures.push(`${rel}: ${lines}L > ${maxLines}L`);
    }
  }
  return failures;
}

export function runEngineeringEvals(rootDir: string): EngineeringEvalReport {
  const fixturesPath = path.join(
    rootDir,
    "verification/evals/engineering/fixtures.json",
  );
  const parsed = fixturesSchema.parse(
    JSON.parse(readFileSync(fixturesPath, "utf8")),
  );

  const results: EvalCaseResult[] = [];

  for (const item of parsed.cases) {
    if (
      item.category === "review-catch" ||
      item.category === "test-authoring"
    ) {
      const hits = detectCodeRuleViolations(item.sampleCode);
      const flagged = hits.length > 0;
      const ruleOk =
        !item.expectFlag ||
        !item.expectedRule ||
        hits.includes(item.expectedRule);
      const passed = flagged === item.expectFlag && ruleOk;
      results.push({
        id: item.id,
        category: item.category,
        passed,
        detail: passed
          ? `ok (hits=[${hits.join(",")}])`
          : `expected flag=${String(item.expectFlag)} rule=${item.expectedRule ?? "none"}, got hits=[${hits.join(",")}]`,
      });
    } else if (item.category === "reuse-vs-new") {
      const abs = path.join(rootDir, item.canonicalPath);
      const exists = existsSync(abs);
      const hasSymbol =
        exists && readFileSync(abs, "utf8").includes(item.requiredSymbol);
      results.push({
        id: item.id,
        category: item.category,
        passed: hasSymbol,
        detail: hasSymbol
          ? `canonical owner verified: ${item.canonicalPath}#${item.requiredSymbol}`
          : `missing ${item.requiredSymbol} in ${item.canonicalPath}`,
      });
    } else if (item.category === "product-direction") {
      const hits = detectProductPolicyViolations(item.proposalText);
      const flagged = hits.length > 0;
      const ruleOk =
        !item.expectFlag ||
        !item.expectedRule ||
        hits.includes(item.expectedRule);
      const passed = flagged === item.expectFlag && ruleOk;
      results.push({
        id: item.id,
        category: item.category,
        passed,
        detail: passed
          ? `ok (hits=[${hits.join(",")}])`
          : `expected flag=${String(item.expectFlag)} rule=${item.expectedRule ?? "none"}, got hits=[${hits.join(",")}]`,
      });
    } else if (item.category === "instruction-hygiene") {
      if (item.maxRootAgentsBytes !== undefined) {
        const bytes = readFileSync(path.join(rootDir, "AGENTS.md")).byteLength;
        const passed = bytes <= item.maxRootAgentsBytes;
        results.push({
          id: item.id,
          category: item.category,
          passed,
          detail: `AGENTS.md=${bytes}B (budget=${item.maxRootAgentsBytes}B)`,
        });
      } else if (item.maxNestedAgentsLines !== undefined) {
        const failures = checkNestedAgentsLineBudget(
          rootDir,
          item.maxNestedAgentsLines,
        );
        results.push({
          id: item.id,
          category: item.category,
          passed: failures.length === 0,
          detail:
            failures.length === 0
              ? `all ${NESTED_AGENTS_PATHS.length} nested AGENTS.md <= ${item.maxNestedAgentsLines}L`
              : failures.join("; "),
        });
      }
    }
  }

  const passedCount = results.filter((r) => r.passed).length;
  return {
    ok: passedCount === results.length,
    passedCount,
    totalCount: results.length,
    results,
  };
}

function main(): void {
  const report = runEngineeringEvals(process.cwd());
  for (const r of report.results) {
    console.log(
      `  [${r.passed ? "PASS" : "FAIL"}] ${r.id} (${r.category}): ${r.detail}`,
    );
  }
  if (!report.ok) {
    console.error(
      `Engineering evals FAILED (${report.passedCount}/${report.totalCount}).`,
    );
    process.exit(1);
  }
  console.log(
    `Engineering evals PASSED (${report.passedCount}/${report.totalCount}).`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
