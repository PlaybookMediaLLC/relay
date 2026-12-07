import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parse as parseJsonc } from "jsonc-parser";
import { z } from "zod";
import type {
  GoldenPathRegistry,
  IncidentRegistry,
  InvariantRegistry,
} from "./schemas";

export interface IntegrityIssue {
  readonly code: string;
  readonly target: string;
  readonly reason: string;
}

const packageJsonScriptsSchema = z.object({
  scripts: z.record(z.string(), z.string()),
});

const oxlintConfigSchema = z.object({
  rules: z.record(z.string(), z.union([z.string(), z.array(z.unknown())])),
});

// Pre-existing generated or upstream files exempt from unreasoned-disable check.
// Do NOT add new files here; new disables must state their invariant after `--`.
const SUPPRESSION_SCAN_EXEMPTIONS = new Set<string>([
  "src/routeTree.gen.ts",
  "src/env.d.ts",
  "src/server/lib/just-bash-stub.ts",
  "src/server/workflows/siteAuditWorkflowPhases.ts",
  "src/server/features/ga4/services/ga4-test-fixtures.ts",
  "src/client/features/ai-search/components/BrandLookupFilterPanel.tsx",
  "src/client/features/ai-visibility/AiResearchSetupGate.tsx",
  "src/client/features/domain/components/DomainFilterPanel.tsx",
  "src/routes/connect.tsx",
  "src/server/mcp/tools/dataforseo-research-tools.ts",
  "src/server/mcp/tools/local-seo-tools.ts",
  "src/server/mcp/tools/search-console-tools.ts",
]);

function walkProdTsFiles(dir: string, rootDir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const abs = path.join(dir, entry);
    const st = statSync(abs);
    if (st.isDirectory()) {
      if (entry === "node_modules" || entry === "dist" || entry === "reports") {
        continue;
      }
      walkProdTsFiles(abs, rootDir, out);
    } else if (
      (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
      !entry.endsWith(".test.ts") &&
      !entry.endsWith(".test.tsx") &&
      !entry.endsWith(".spec.ts") &&
      !entry.endsWith(".d.ts")
    ) {
      out.push(path.relative(rootDir, abs).split(path.sep).join("/"));
    }
  }
}

export function verifyOxlintErrorRules(
  rootDir: string,
  requiredRules: readonly string[],
): readonly IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const raw = readFileSync(path.join(rootDir, ".oxlintrc.json"), "utf8");
  const parsed = oxlintConfigSchema.safeParse(parseJsonc(raw));
  if (!parsed.success) {
    return [
      {
        code: "OXLINT_CONFIG_INVALID",
        target: ".oxlintrc.json",
        reason: "Could not parse .oxlintrc.json rules object.",
      },
    ];
  }
  const rules = parsed.data.rules;
  for (const rule of requiredRules) {
    const value = rules[rule];
    const severity = Array.isArray(value) ? value[0] : value;
    if (value === undefined) {
      issues.push({
        code: "OXLINT_RULE_REMOVED",
        target: ".oxlintrc.json",
        reason: `Required oxlint error rule "${rule}" is missing from .oxlintrc.json.`,
      });
    } else if (severity !== "error") {
      issues.push({
        code: "OXLINT_RULE_WEAKENED",
        target: ".oxlintrc.json",
        reason: `Required oxlint rule "${rule}" was weakened from "error" to ${JSON.stringify(severity)}.`,
      });
    }
  }
  return issues;
}

export function verifyCiGateWiring(
  rootDir: string,
  requiredCiSteps: readonly string[],
): readonly IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const ciRaw = readFileSync(
    path.join(rootDir, ".github/workflows/ci.yml"),
    "utf8",
  );
  const pkgRaw = readFileSync(path.join(rootDir, "package.json"), "utf8");
  const pkgParsed = packageJsonScriptsSchema.safeParse(JSON.parse(pkgRaw));
  if (!pkgParsed.success) {
    return [
      {
        code: "PACKAGE_JSON_INVALID",
        target: "package.json",
        reason: "Could not parse package.json scripts object.",
      },
    ];
  }
  const scripts = pkgParsed.data.scripts;
  const ciCheckScript = scripts["ci:check"] ?? "";
  const verifyAllScript = scripts["verify:all"] ?? "";

  if (!/\bpnpm\s+(?:run\s+)?ci:check\b/.test(ciRaw)) {
    issues.push({
      code: "CI_CHECK_NOT_INVOKED",
      target: ".github/workflows/ci.yml",
      reason: "CI workflow does not invoke `pnpm run ci:check`.",
    });
  }
  if (!/\bpnpm\s+(?:run\s+)?verify:all\b/.test(ciCheckScript)) {
    issues.push({
      code: "CI_CHECK_BYPASS",
      target: "package.json",
      reason:
        'package.json script "ci:check" no longer invokes `pnpm verify:all`.',
    });
  }

  for (const step of requiredCiSteps) {
    if (step.startsWith("verify:") && step !== "verify:all") {
      if (!verifyAllScript.includes(step) && !ciCheckScript.includes(step)) {
        issues.push({
          code: "CI_STEP_REMOVED",
          target: "package.json",
          reason: `Required verification step "${step}" was removed from verify:all / ci:check.`,
        });
      }
      continue;
    }
    const inCiOrCheck =
      ciRaw.includes(step) ||
      ciCheckScript.includes(step) ||
      verifyAllScript.includes(step);
    if (!inCiOrCheck) {
      issues.push({
        code: "CI_STEP_REMOVED",
        target: ".github/workflows/ci.yml",
        reason: `Required CI verification step "${step}" was removed or bypassed.`,
      });
    }
  }
  return issues;
}

export function verifyProductionSuppressions(
  rootDir: string,
  checkFile: (filePath: string, content: string) => readonly IntegrityIssue[],
): readonly IntegrityIssue[] {
  const files: string[] = [];
  walkProdTsFiles(path.join(rootDir, "src"), rootDir, files);
  walkProdTsFiles(path.join(rootDir, "verification"), rootDir, files);

  const issues: IntegrityIssue[] = [];
  for (const file of files) {
    if (SUPPRESSION_SCAN_EXEMPTIONS.has(file)) continue;
    const content = readFileSync(path.join(rootDir, file), "utf8");
    issues.push(...checkFile(file, content));
  }
  return issues;
}

export function collectRegisteredVitestFiles(registries: {
  readonly goldenPaths: GoldenPathRegistry;
  readonly invariants: InvariantRegistry;
  readonly incidents: IncidentRegistry;
}): readonly string[] {
  const files = new Set<string>();
  for (const gp of registries.goldenPaths.goldenPaths) {
    for (const bucket of Object.values(gp.tests)) {
      for (const f of bucket) {
        if (f.endsWith(".test.ts") || f.endsWith(".test.tsx")) files.add(f);
      }
    }
  }
  for (const inv of registries.invariants.invariants) {
    for (const f of [...inv.positiveTests, ...inv.negativeTests]) {
      if (f.endsWith(".test.ts") || f.endsWith(".test.tsx")) files.add(f);
    }
  }
  for (const inc of registries.incidents.incidents) {
    if (
      inc.regressionTestFile.endsWith(".test.ts") ||
      inc.regressionTestFile.endsWith(".test.tsx")
    ) {
      files.add(inc.regressionTestFile);
    }
  }
  return [...files];
}
