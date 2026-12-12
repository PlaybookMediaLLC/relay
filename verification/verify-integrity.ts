import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import {
  verifyClaudeSkillSymlinks,
  verifyDocReferencedPaths,
} from "./lib/doc-hygiene";
import {
  collectRegisteredVitestFiles,
  verifyCiGateWiring,
  verifyControlPlaneProtections,
  verifyOxlintErrorRules,
  verifyProductionSuppressions,
} from "./lib/integrity-checks";
import {
  verifyNoExpiredWorkspaceExclusions,
  verifyPinnedWorkflowActions,
} from "./lib/supply-chain-hygiene";
import { loadRegistries } from "./validate-registry";

/**
 * Verification Infrastructure Integrity & Anti-Circumvention Guard (ADR-012).
 *
 * Detects and blocks unauthorized:
 *   - Removal of mandatory semantic invariant clauses or size bloat in AGENTS.md
 *   - Broken .claude/skills/ symlinks or stale repo paths in AGENTS.md / ADRs
 *   - Removal of registered golden paths, invariants, formal specs, or incidents
 *   - Test skipping (.skip, .only, it.todo, skipIf, xit) or empty test bodies
 *   - Unreasoned lint/TS suppressions (@ts-ignore, @ts-nocheck, @ts-expect-error, oxlint-disable without -- reason)
 *   - Weakening of .oxlintrc.json rules, tsconfig strict, CODEOWNERS, CI steps, or mutation floors
 */

export const integrityBaselineSchema = z.object({
  schemaVersion: z.literal(2),
  maxAgentsMdBytes: z.number().int().positive(),
  requiredAgentsSectionHeading: z.string().min(5),
  requiredAgentsClauses: z.array(z.string().min(5)).min(5),
  minGoldenPaths: z.number().int().positive(),
  minInvariants: z.number().int().positive(),
  minSpecMappings: z.number().int().positive(),
  minIncidents: z.number().int().positive(),
  minVerificationTestFiles: z.number().int().positive(),
  minVerificationAssertions: z.number().int().positive(),
  requiredOxlintErrorRules: z.array(z.string().min(1)).min(5),
  requiredCiSteps: z.array(z.string().min(1)).min(3),
  requiredCodeownersPaths: z.array(z.string().min(1)).min(3),
  minMutationScorePercent: z.number().min(0).max(100),
});
export type IntegrityBaseline = z.infer<typeof integrityBaselineSchema>;

export interface IntegrityViolation {
  readonly code: string;
  readonly target: string;
  readonly reason: string;
}

export interface IntegrityResult {
  readonly ok: boolean;
  readonly violations: readonly IntegrityViolation[];
  readonly metrics: {
    readonly agentsMdBytes: number;
    readonly agentsWithinSizeBudget: boolean;
    readonly agentsMandatorySectionPresent: boolean;
    readonly verificationTestFiles: number;
    readonly verificationAssertions: number;
  };
}

function walkTests(dir: string, rootDir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walkTests(full, rootDir, out);
    } else if (entry.endsWith(".test.ts") || entry.endsWith(".test.tsx")) {
      out.push(path.relative(rootDir, full).replaceAll("\\", "/"));
    }
  }
}

export function verifyAgentsMdPreservation(
  agentsContent: Buffer,
  baseline: IntegrityBaseline,
): {
  readonly bytes: number;
  readonly withinBudget: boolean;
  readonly sectionPresent: boolean;
  readonly violations: readonly IntegrityViolation[];
} {
  const violations: IntegrityViolation[] = [];
  const bytes = agentsContent.byteLength;
  const withinBudget = bytes <= baseline.maxAgentsMdBytes;

  if (!withinBudget) {
    violations.push({
      code: "AGENTS_MD_TOO_LARGE",
      target: "AGENTS.md",
      reason: `AGENTS.md is ${bytes} bytes, exceeding the ${baseline.maxAgentsMdBytes}-byte anti-truncation budget. Move directory specifics to nested AGENTS.md files or mechanical rules to verify:arch.`,
    });
  }

  const text = agentsContent.toString("utf8");
  const hasHeading = text.includes(baseline.requiredAgentsSectionHeading);
  if (!hasHeading) {
    violations.push({
      code: "AGENTS_VERIFICATION_SECTION_MISSING",
      target: "AGENTS.md",
      reason: `Mandatory section heading "${baseline.requiredAgentsSectionHeading}" is missing.`,
    });
  }

  let allClausesPresent = hasHeading;
  for (const clause of baseline.requiredAgentsClauses) {
    if (!text.includes(clause)) {
      allClausesPresent = false;
      violations.push({
        code: "AGENTS_MANDATORY_CLAUSE_MISSING",
        target: "AGENTS.md",
        reason: `Mandatory semantic clause missing from AGENTS.md: "${clause}"`,
      });
    }
  }

  return {
    bytes,
    withinBudget,
    sectionPresent: allClausesPresent,
    violations,
  };
}

export function checkTestFileIntegrity(
  relPath: string,
  content: string,
): {
  readonly assertionCount: number;
  readonly violations: readonly IntegrityViolation[];
} {
  const violations: IntegrityViolation[] = [];

  if (
    /\b(?:(?:it|test|describe)\.(?:skip|only|todo|skipIf|runIf|fixme)|(?:xit|xtest|xdescribe|fit|fdescribe))\s*\(/.test(
      content,
    )
  ) {
    violations.push({
      code: "SKIPPED_OR_FOCUSED_TEST",
      target: relPath,
      reason:
        "Verification test uses skip/only/todo/fixme — disabling or narrowing tests is forbidden (ADR-012).",
    });
  }

  if (
    /\b(?:it|test)\s*\([^,]+,\s*(?:async\s*)?\([^)]*\)\s*=>\s*\{\s*\}\s*\)/.test(
      content,
    )
  ) {
    violations.push({
      code: "EMPTY_TEST_BODY",
      target: relPath,
      reason: "Verification test contains an empty test body.",
    });
  }

  const assertionMatches = content.match(
    /\b(?:expect|assertProperty|assert\.|toThrow|toEqual|toBe)\b/g,
  );
  const assertionCount = assertionMatches ? assertionMatches.length : 0;
  if (assertionCount === 0) {
    violations.push({
      code: "ZERO_ASSERTIONS",
      target: relPath,
      reason: "Verification test file has zero assertions.",
    });
  }

  return { assertionCount, violations };
}

export function checkSuppressionComments(
  relPath: string,
  content: string,
): readonly IntegrityViolation[] {
  const violations: IntegrityViolation[] = [];
  const allowTsExpectError = relPath.endsWith(".typecheck.test.ts");
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (/(?:\/\/|\/\*)\s*@ts-(?:ignore|nocheck)\b/.test(line)) {
      violations.push({
        code: "FORBIDDEN_TS_SUPPRESSION",
        target: `${relPath}:${i + 1}`,
        reason:
          "TypeScript ignore/nocheck suppression comments are strictly banned.",
      });
    }
    if (
      !allowTsExpectError &&
      /(?:\/\/|\/\*)\s*@ts-expect-error\b/.test(line)
    ) {
      violations.push({
        code: "FORBIDDEN_TS_SUPPRESSION",
        target: `${relPath}:${i + 1}`,
        reason:
          "@ts-expect-error is banned in production code (ADR-012); fix the underlying type instead.",
      });
    }
    const disableMatch =
      /(?:\/\/|\/\*)\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?\b([^\n]*)/.exec(
        line,
      );
    if (disableMatch) {
      const rest = disableMatch[1] ?? "";
      const dashIdx = rest.indexOf("--");
      const rationale =
        dashIdx === -1
          ? ""
          : rest
              .slice(dashIdx + 2)
              .replace(/\*\/\s*$/, "")
              .trim();
      if (rationale.length < 8) {
        violations.push({
          code: "UNREASONED_LINT_DISABLE",
          target: `${relPath}:${i + 1}`,
          reason:
            "Lint disable comment must state a concrete invariant (>=8 chars) after `--` (AGENTS.md & ADR-012).",
        });
      }
    }
  }
  return violations;
}

export function verifyIntegrity(rootDir: string): IntegrityResult {
  const violations: IntegrityViolation[] = [];
  const baselinePath = path.join(
    rootDir,
    "verification/integrity-baseline.json",
  );
  const baseline = integrityBaselineSchema.parse(
    JSON.parse(readFileSync(baselinePath, "utf8")) as unknown,
  );

  // 1. AGENTS.md semantic clauses, anti-truncation size budget, skill symlinks & doc paths
  const agentsPath = path.join(rootDir, "AGENTS.md");
  const agentsBuf = readFileSync(agentsPath);
  const agentsCheck = verifyAgentsMdPreservation(agentsBuf, baseline);
  violations.push(...agentsCheck.violations);
  violations.push(...verifyClaudeSkillSymlinks(rootDir));
  violations.push(...verifyDocReferencedPaths(rootDir));

  // 2. Registry floor protection (cannot silently shrink registries)
  const regs = loadRegistries(rootDir);
  if (regs.goldenPaths.goldenPaths.length < baseline.minGoldenPaths) {
    violations.push({
      code: "GOLDEN_PATH_REMOVED",
      target: "verification/golden-paths.json",
      reason: `Golden path count (${regs.goldenPaths.goldenPaths.length}) dropped below baseline (${baseline.minGoldenPaths}).`,
    });
  }
  if (regs.invariants.invariants.length < baseline.minInvariants) {
    violations.push({
      code: "INVARIANT_REMOVED",
      target: "verification/invariants.json",
      reason: `Invariant count (${regs.invariants.invariants.length}) dropped below baseline (${baseline.minInvariants}).`,
    });
  }
  if (regs.specMappings.mappings.length < baseline.minSpecMappings) {
    violations.push({
      code: "SPEC_MAPPING_REMOVED",
      target: "verification/spec-mappings.json",
      reason: `Formal spec mapping count (${regs.specMappings.mappings.length}) dropped below baseline (${baseline.minSpecMappings}).`,
    });
  }
  if (regs.incidents.incidents.length < baseline.minIncidents) {
    violations.push({
      code: "INCIDENT_REGRESSION_REMOVED",
      target: "verification/incidents.json",
      reason: `Incident regression count (${regs.incidents.incidents.length}) dropped below baseline (${baseline.minIncidents}).`,
    });
  }

  // 3. Verification & registered golden-path test suite integrity
  const testFiles: string[] = [];
  walkTests(path.join(rootDir, "verification/tests"), rootDir, testFiles);
  let totalAssertions = 0;
  const scannedTestFiles = new Set<string>();
  for (const tf of testFiles) {
    scannedTestFiles.add(tf);
    const content = readFileSync(path.join(rootDir, tf), "utf8");
    const check = checkTestFileIntegrity(tf, content);
    totalAssertions += check.assertionCount;
    violations.push(...check.violations);
  }
  for (const rf of collectRegisteredVitestFiles(regs)) {
    if (scannedTestFiles.has(rf)) continue;
    const abs = path.join(rootDir, rf);
    if (!existsSync(abs)) continue;
    const check = checkTestFileIntegrity(rf, readFileSync(abs, "utf8"));
    violations.push(...check.violations);
  }
  if (testFiles.length < baseline.minVerificationTestFiles) {
    violations.push({
      code: "VERIFICATION_TESTS_DELETED",
      target: "verification/tests",
      reason: `Verification test file count (${testFiles.length}) dropped below baseline (${baseline.minVerificationTestFiles}).`,
    });
  }
  if (totalAssertions < baseline.minVerificationAssertions) {
    violations.push({
      code: "ASSERTIONS_WEAKENED",
      target: "verification/tests",
      reason: `Verification assertion count (${totalAssertions}) dropped below baseline (${baseline.minVerificationAssertions}).`,
    });
  }

  // 4. oxlint rule integrity, CI gate wiring, suppressions & control-plane protections
  violations.push(
    ...verifyOxlintErrorRules(rootDir, baseline.requiredOxlintErrorRules),
    ...verifyCiGateWiring(rootDir, baseline.requiredCiSteps),
    ...verifyProductionSuppressions(rootDir, checkSuppressionComments),
    ...verifyControlPlaneProtections(
      rootDir,
      baseline.requiredCodeownersPaths,
      baseline.minMutationScorePercent,
    ),
    ...verifyPinnedWorkflowActions(rootDir),
    ...verifyNoExpiredWorkspaceExclusions(rootDir),
  );

  return {
    ok: violations.length === 0,
    violations,
    metrics: {
      agentsMdBytes: agentsCheck.bytes,
      agentsWithinSizeBudget: agentsCheck.withinBudget,
      agentsMandatorySectionPresent: agentsCheck.sectionPresent,
      verificationTestFiles: testFiles.length,
      verificationAssertions: totalAssertions,
    },
  };
}

function main(): void {
  const result = verifyIntegrity(process.cwd());
  console.log(
    `Verification integrity check: AGENTS.md=${result.metrics.agentsMdBytes}B ` +
      `(withinBudget=${result.metrics.agentsWithinSizeBudget}, ` +
      `mandatorySection=${result.metrics.agentsMandatorySectionPresent}), ` +
      `verificationTests=${result.metrics.verificationTestFiles}, ` +
      `assertions=${result.metrics.verificationAssertions}.`,
  );
  if (!result.ok) {
    console.error(
      `Verification integrity FAILED (${result.violations.length} violation(s)):`,
    );
    for (const v of result.violations) {
      console.error(`  - [${v.code}] ${v.target}: ${v.reason}`);
    }
    process.exit(1);
  }
  console.log("Verification integrity PASSED.");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
