import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import {
  collectRegisteredVitestFiles,
  verifyCiGateWiring,
  verifyOxlintErrorRules,
  verifyProductionSuppressions,
} from "./lib/integrity-checks";
import { loadRegistries } from "./validate-registry";

/**
 * Verification Infrastructure Integrity & Anti-Circumvention Guard (ADR-012).
 *
 * Detects and blocks unauthorized:
 *   - Modification or deletion of pre-existing AGENTS.md instructions
 *   - Removal or weakening of the appended Mandatory Golden Path Protection section
 *   - Removal of registered golden paths, invariants, formal specs, or incidents
 *   - Test skipping (.skip, .only, it.todo, describe.skip) or empty test bodies in verification/
 *   - Unreasoned lint/TS suppressions (@ts-ignore, @ts-nocheck, oxlint-disable without -- reason)
 *   - Weakening of .oxlintrc.json critical rules or removal of required CI verification steps
 *   - Reduction of assertion floor or mutation score floor
 */

export const integrityBaselineSchema = z.object({
  schemaVersion: z.literal(1),
  originalAgentsMd: z.object({
    byteLength: z.number().int().positive(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }),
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
    readonly agentsOriginalPreserved: boolean;
    readonly agentsMandatorySectionPresent: boolean;
    readonly verificationTestFiles: number;
    readonly verificationAssertions: number;
  };
}

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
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
  readonly originalPreserved: boolean;
  readonly sectionPresent: boolean;
  readonly violations: readonly IntegrityViolation[];
} {
  const violations: IntegrityViolation[] = [];
  const prefix = agentsContent.subarray(
    0,
    baseline.originalAgentsMd.byteLength,
  );
  const actualHash = sha256(prefix);
  const originalPreserved =
    agentsContent.byteLength >= baseline.originalAgentsMd.byteLength &&
    actualHash === baseline.originalAgentsMd.sha256;

  if (!originalPreserved) {
    violations.push({
      code: "AGENTS_ORIGINAL_MODIFIED",
      target: "AGENTS.md",
      reason:
        `Pre-existing AGENTS.md bytes (0..${baseline.originalAgentsMd.byteLength}) changed ` +
        `(expected sha256 ${baseline.originalAgentsMd.sha256}, got ${actualHash}). ` +
        `Original AGENTS.md content MUST be preserved verbatim.`,
    });
  }

  const appended = agentsContent
    .subarray(baseline.originalAgentsMd.byteLength)
    .toString("utf8");
  const hasHeading = appended.includes(baseline.requiredAgentsSectionHeading);
  if (!hasHeading) {
    violations.push({
      code: "AGENTS_VERIFICATION_SECTION_MISSING",
      target: "AGENTS.md",
      reason: `Appended mandatory section heading "${baseline.requiredAgentsSectionHeading}" is missing.`,
    });
  }

  let allClausesPresent = hasHeading;
  for (const clause of baseline.requiredAgentsClauses) {
    if (!appended.includes(clause)) {
      allClausesPresent = false;
      violations.push({
        code: "AGENTS_MANDATORY_CLAUSE_MISSING",
        target: "AGENTS.md",
        reason: `Mandatory verification instruction missing from appended AGENTS.md section: "${clause}"`,
      });
    }
  }

  return {
    originalPreserved,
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

  if (/\b(?:it|test|describe)\.(?:skip|only|todo)\s*\(/.test(content)) {
    violations.push({
      code: "SKIPPED_OR_FOCUSED_TEST",
      target: relPath,
      reason:
        "Verification test uses .skip, .only, or .todo — disabling or narrowing tests is forbidden (ADR-012).",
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
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (/^\s*(?:\/\/|\/\*)\s*@ts-(?:ignore|nocheck)\b/.test(line)) {
      violations.push({
        code: "FORBIDDEN_TS_SUPPRESSION",
        target: `${relPath}:${i + 1}`,
        reason:
          "TypeScript ignore/nocheck suppression comments are strictly banned.",
      });
    }
    if (
      /^\s*(?:\/\/|\/\*)\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?\b/.test(
        line,
      ) &&
      !line.includes("--")
    ) {
      violations.push({
        code: "UNREASONED_LINT_DISABLE",
        target: `${relPath}:${i + 1}`,
        reason:
          "Lint disable comment must state its invariant after `--` (AGENTS.md & ADR-012).",
      });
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

  // 1. AGENTS.md preservation & mandatory section verification
  const agentsPath = path.join(rootDir, "AGENTS.md");
  const agentsBuf = readFileSync(agentsPath);
  const agentsCheck = verifyAgentsMdPreservation(agentsBuf, baseline);
  violations.push(...agentsCheck.violations);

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

  // 4. oxlint rule integrity (parsed JSONC severity === "error")
  violations.push(
    ...verifyOxlintErrorRules(rootDir, baseline.requiredOxlintErrorRules),
  );

  // 5. CI workflow & package.json script wiring integrity
  violations.push(...verifyCiGateWiring(rootDir, baseline.requiredCiSteps));

  // 5b. Production TS/TSX suppression hygiene (@ts-ignore/@ts-nocheck/unreasoned oxlint-disable)
  violations.push(
    ...verifyProductionSuppressions(rootDir, checkSuppressionComments),
  );

  // 6. CODEOWNERS protection of verification control plane
  const codeownersPath = path.join(rootDir, ".github/CODEOWNERS");
  if (!existsSync(codeownersPath)) {
    violations.push({
      code: "CODEOWNERS_MISSING",
      target: ".github/CODEOWNERS",
      reason: "CODEOWNERS file is missing.",
    });
  } else {
    const codeowners = readFileSync(codeownersPath, "utf8");
    for (const protectedPath of baseline.requiredCodeownersPaths) {
      if (!codeowners.includes(protectedPath)) {
        violations.push({
          code: "CODEOWNERS_PROTECTION_REMOVED",
          target: ".github/CODEOWNERS",
          reason: `Protected control-plane path "${protectedPath}" is missing from CODEOWNERS.`,
        });
      }
    }
  }

  // 7. Mutation baseline floor check
  const mutationBaselinePath = path.join(
    rootDir,
    "verification/mutation/baseline.json",
  );
  if (!existsSync(mutationBaselinePath)) {
    violations.push({
      code: "MUTATION_BASELINE_MISSING",
      target: "verification/mutation/baseline.json",
      reason: "Mutation testing baseline file is missing.",
    });
  } else {
    const parsed = z
      .object({ minKillRatePercent: z.number() })
      .safeParse(JSON.parse(readFileSync(mutationBaselinePath, "utf8")));
    if (
      !parsed.success ||
      parsed.data.minKillRatePercent < baseline.minMutationScorePercent
    ) {
      violations.push({
        code: "MUTATION_BASELINE_WEAKENED",
        target: "verification/mutation/baseline.json",
        reason: `Mutation minimum kill rate (${parsed.success ? String(parsed.data.minKillRatePercent) : "invalid"}) dropped below protected floor (${baseline.minMutationScorePercent}%).`,
      });
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    metrics: {
      agentsOriginalPreserved: agentsCheck.originalPreserved,
      agentsMandatorySectionPresent: agentsCheck.sectionPresent,
      verificationTestFiles: testFiles.length,
      verificationAssertions: totalAssertions,
    },
  };
}

function main(): void {
  const result = verifyIntegrity(process.cwd());
  console.log(
    `Verification integrity check: AGENTS.md original=${result.metrics.agentsOriginalPreserved}, ` +
      `mandatorySection=${result.metrics.agentsMandatorySectionPresent}, ` +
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
