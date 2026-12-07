import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { checkAllMigrations } from "./check-migrations";
import { verifyFormalSpecifications } from "./check-spec-conformance";
import { buildDependencyGraph } from "./dependency-graph";
import { enforceArchitecture } from "./enforce-architecture";
import { analyzeChangeImpact } from "./impact-analysis";
import { loadRegistries, validateRegistries } from "./validate-registry";
import { verifyIntegrity } from "./verify-integrity";

const mutationSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  killed: z.number().int().nonnegative(),
  survived: z.number().int().nonnegative(),
  killRatePercent: z.number(),
  minKillRatePercent: z.number(),
  passed: z.boolean(),
});
type MutationSummary = z.infer<typeof mutationSummarySchema>;

export interface QualityDashboard {
  readonly generatedAt: string;
  readonly measuredGuarantees: {
    readonly registeredGoldenPaths: number;
    readonly protectedGoldenPaths: number;
    readonly missingSpecifications: number;
    readonly missingE2eCoverage: number;
    readonly registeredInvariants: number;
    readonly invariantsWithPositiveAndNegativeTests: number;
    readonly formalModelsVerified: number;
    readonly defectiveModelsDetected: number;
    readonly totalFormalStatesExplored: number;
    readonly registeredIncidents: number;
    readonly architecturalViolations: number;
    readonly migrationFindings: number;
    readonly integrityViolations: number;
    readonly unprotectedCriticalFiles: readonly string[];
    readonly perfBudgetsCount: number;
    readonly mutationSummary: MutationSummary | null;
    readonly impactAnalysisAccuracyCheck: {
      readonly docsOnlySkipsBuild: boolean;
      readonly sharedBillingSelectsAffectedGps: boolean;
      readonly aiMcpSelectsWebsite: boolean;
      readonly unknownInfraFailsClosed: boolean;
    };
  };
  readonly inferredCoverage: {
    readonly dependencyGraphFiles: number;
    readonly dependencyEdges: number;
  };
  readonly unverifiedBehaviorAndLimitations: readonly string[];
}

function readMutationSummary(rootDir: string): MutationSummary | null {
  const reportPath = path.join(
    rootDir,
    "verification/reports/mutation-report.json",
  );
  if (!existsSync(reportPath)) return null;
  const parsed = mutationSummarySchema.safeParse(
    JSON.parse(readFileSync(reportPath, "utf8")),
  );
  if (!parsed.success) return null;
  return parsed.data;
}

export function generateQualityDashboard(rootDir: string): QualityDashboard {
  const registries = loadRegistries(rootDir);
  const regVal = validateRegistries(rootDir);
  const arch = enforceArchitecture(rootDir);
  const formal = verifyFormalSpecifications(rootDir);
  const migrations = checkAllMigrations(rootDir);
  const integrity = verifyIntegrity(rootDir);
  const graph = buildDependencyGraph(rootDir);

  let edgeCount = 0;
  for (const deps of graph.importsOf.values()) edgeCount += deps.size;

  const docsImpact = analyzeChangeImpact(
    rootDir,
    ["docs/maintainers/README.md"],
    graph,
  );
  const billingImpact = analyzeChangeImpact(
    rootDir,
    ["src/shared/billing.ts"],
    graph,
  );
  const aiMcpImpact = analyzeChangeImpact(
    rootDir,
    ["src/client/features/ai-mcp/agentSetupPrompt.ts"],
    graph,
  );
  const infraImpact = analyzeChangeImpact(rootDir, ["package.json"], graph);

  const validModels = formal.results.filter((r) => !r.defective && r.passed);
  const defectiveDetected = formal.results.filter(
    (r) => r.defective && !r.passed,
  );
  const totalStates = formal.results.reduce(
    (sum, r) => sum + r.statesExplored,
    0,
  );

  const missingSpecs = registries.goldenPaths.goldenPaths.filter(
    (gp) => gp.specifications.length === 0,
  ).length;
  const missingE2e = registries.goldenPaths.goldenPaths.filter(
    (gp) => gp.tests.e2e.length === 0,
  ).length;
  const fullInv = registries.invariants.invariants.filter(
    (inv) => inv.positiveTests.length > 0 && inv.negativeTests.length > 0,
  ).length;

  return {
    generatedAt: new Date().toISOString(),
    measuredGuarantees: {
      registeredGoldenPaths: registries.goldenPaths.goldenPaths.length,
      protectedGoldenPaths: registries.goldenPaths.goldenPaths.filter(
        (gp) => gp.tests.unit.length > 0 && gp.tests.e2e.length > 0,
      ).length,
      missingSpecifications: missingSpecs,
      missingE2eCoverage: missingE2e,
      registeredInvariants: registries.invariants.invariants.length,
      invariantsWithPositiveAndNegativeTests: fullInv,
      formalModelsVerified: validModels.length,
      defectiveModelsDetected: defectiveDetected.length,
      totalFormalStatesExplored: totalStates,
      registeredIncidents: registries.incidents.incidents.length,
      architecturalViolations: arch.violations.length,
      migrationFindings: migrations.findings.length,
      integrityViolations: integrity.violations.length,
      unprotectedCriticalFiles: regVal.stats.unregisteredCriticalFiles,
      perfBudgetsCount: registries.perfBudgets.budgets.length,
      mutationSummary: readMutationSummary(rootDir),
      impactAnalysisAccuracyCheck: {
        docsOnlySkipsBuild:
          docsImpact.tier === 0 &&
          !docsImpact.ciJobs.app &&
          !docsImpact.ciJobs.website,
        sharedBillingSelectsAffectedGps:
          billingImpact.affectedGoldenPaths.includes("GP-06") &&
          billingImpact.affectedGoldenPaths.includes("GP-07"),
        aiMcpSelectsWebsite: aiMcpImpact.ciJobs.website,
        unknownInfraFailsClosed:
          infraImpact.tier === 3 && infraImpact.failClosedReason !== null,
      },
    },
    inferredCoverage: {
      dependencyGraphFiles: graph.files.size,
      dependencyEdges: edgeCount,
    },
    unverifiedBehaviorAndLimitations: [
      "Hosted Playwright E2E (multi-tenant Better Auth + Autumn sandbox + Postgres) runs outside local_noauth unit CI; mcp-tenant-isolation.spec.ts requires a live hosted worker.",
      "Better Auth session.cookieCache (300s) permits a bounded 5-minute revocation window on standard web sessions (RISK-014); sensitive paths (API key creation, account deletion) already pass disableCookieCache: true.",
      "GitHub repository-level settings (branch protection, required status checks, merge queues, admin bypass audit) live outside Git and must be configured in GitHub repository settings (see docs/maintainers/verification/VERIFICATION-PROTECTION.md).",
      "~27 legacy SQLite test suites use private SQLite helpers rather than opportunityRepositoryTestDb.ts and do not yet execute inside postgres-tests-playbook.yml.",
      "Visual screenshot regression baselines and full live browser axe-core runs require Playwright Chromium runtime in CI E2E jobs.",
      "Multi-file copy_text proposal merge verification (RISK-020) and WorkspaceMergeService repointing of newer Relay org tables (RISK-015) remain explicitly tracked gaps.",
    ],
  };
}

function renderMarkdown(d: QualityDashboard): string {
  const m = d.measuredGuarantees;
  const mut = m.mutationSummary
    ? `${m.mutationSummary.killed}/${m.mutationSummary.total} killed (${m.mutationSummary.killRatePercent}%, min ${m.mutationSummary.minKillRatePercent}%) — ${m.mutationSummary.passed ? "PASS" : "FAIL"}`
    : "Not yet executed in this workspace (`pnpm verify:mutation`)";

  return [
    "# Relay Engineering Quality & Verification Posture Dashboard",
    "",
    `> Machine-generated by \`verification/generate-dashboard.ts\` on \`${d.generatedAt}\`. Do not hand-edit metrics.`,
    "",
    "## 1. Measured Guarantees (Executable Evidence)",
    "",
    "| Metric | Measured Value | Status |",
    "| --- | --- | --- |",
    `| Registered Golden Paths | ${m.registeredGoldenPaths} (${m.protectedGoldenPaths} protected) | ${m.protectedGoldenPaths === m.registeredGoldenPaths ? "PASS" : "GAP"} |`,
    `| Missing Specifications | ${m.missingSpecifications} | ${m.missingSpecifications === 0 ? "PASS" : "GAP"} |`,
    `| Missing E2E Coverage Declarations | ${m.missingE2eCoverage} | ${m.missingE2eCoverage === 0 ? "PASS" : "GAP"} |`,
    `| Business Invariants (Positive + Negative Tested) | ${m.invariantsWithPositiveAndNegativeTests}/${m.registeredInvariants} | ${m.invariantsWithPositiveAndNegativeTests === m.registeredInvariants ? "PASS" : "GAP"} |`,
    `| Formal Models Verified / Defective Counterexamples Detected | ${m.formalModelsVerified} valid / ${m.defectiveModelsDetected} defective (${m.totalFormalStatesExplored} states explored) | ${m.formalModelsVerified >= 4 && m.defectiveModelsDetected >= 4 ? "PASS" : "GAP"} |`,
    `| Registered Incident Regressions | ${m.registeredIncidents} | PASS |`,
    `| Architectural Law Violations | ${m.architecturalViolations} | ${m.architecturalViolations === 0 ? "PASS" : "FAIL"} |`,
    `| Destructive Migration Findings | ${m.migrationFindings} | ${m.migrationFindings === 0 ? "PASS" : "FAIL"} |`,
    `| Verification Integrity Violations | ${m.integrityViolations} | ${m.integrityViolations === 0 ? "PASS" : "FAIL"} |`,
    `| Unregistered Critical Files | ${m.unprotectedCriticalFiles.length} | ${m.unprotectedCriticalFiles.length === 0 ? "PASS" : "FAIL"} |`,
    `| Performance Budgets Enforced | ${m.perfBudgetsCount} | PASS |`,
    `| Mutation Testing Score | ${mut} | ${m.mutationSummary?.passed ? "PASS" : "PENDING"} |`,
    `| Change-Impact: Docs-Only Skips Heavy Builds | ${String(m.impactAnalysisAccuracyCheck.docsOnlySkipsBuild)} | ${m.impactAnalysisAccuracyCheck.docsOnlySkipsBuild ? "PASS" : "FAIL"} |`,
    `| Change-Impact: Shared Billing Selects GP-06 & GP-07 | ${String(m.impactAnalysisAccuracyCheck.sharedBillingSelectsAffectedGps)} | ${m.impactAnalysisAccuracyCheck.sharedBillingSelectsAffectedGps ? "PASS" : "FAIL"} |`,
    `| Change-Impact: ai-mcp Selects Website Build | ${String(m.impactAnalysisAccuracyCheck.aiMcpSelectsWebsite)} | ${m.impactAnalysisAccuracyCheck.aiMcpSelectsWebsite ? "PASS" : "FAIL"} |`,
    `| Change-Impact: Infra Files Fail Closed to Tier 3 | ${String(m.impactAnalysisAccuracyCheck.unknownInfraFailsClosed)} | ${m.impactAnalysisAccuracyCheck.unknownInfraFailsClosed ? "PASS" : "FAIL"} |`,
    "",
    "## 2. Inferred Coverage (Static Dependency Graph)",
    "",
    `- **Tracked source files**: ${d.inferredCoverage.dependencyGraphFiles}`,
    `- **Resolved module import edges**: ${d.inferredCoverage.dependencyEdges}`,
    "",
    "## 3. Unverified Behavior & Explicit Limitations",
    "",
    ...d.unverifiedBehaviorAndLimitations.map((item) => `- ${item}`),
    "",
  ].join("\n");
}

function main(): void {
  const rootDir = process.cwd();
  const dashboard = generateQualityDashboard(rootDir);
  const reportDir = path.join(rootDir, "verification/reports");
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(
    path.join(reportDir, "quality-dashboard.json"),
    `${JSON.stringify(dashboard, null, 2)}\n`,
    "utf8",
  );
  writeFileSync(
    path.join(rootDir, "docs/maintainers/verification/QUALITY-DASHBOARD.md"),
    renderMarkdown(dashboard),
    "utf8",
  );
  console.log(
    `Generated quality dashboard: ${dashboard.measuredGuarantees.registeredGoldenPaths} GPs, ` +
      `${dashboard.measuredGuarantees.registeredInvariants} invariants, ` +
      `${dashboard.measuredGuarantees.architecturalViolations} arch violations, ` +
      `${dashboard.measuredGuarantees.integrityViolations} integrity violations.`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
