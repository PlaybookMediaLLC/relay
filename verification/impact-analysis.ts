import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { sort } from "remeda";
import {
  buildDependencyGraph,
  computeTransitiveDependents,
  type DependencyGraph,
} from "./dependency-graph";
import { loadRegistries } from "./validate-registry";

/**
 * Change-impact analysis engine mapping modified files (direct and transitive)
 * to affected golden paths, invariants, formal specs, verification tier (0-5),
 * and required tests/CI checks.
 *
 * Fail-closed guarantee: any unmapped or shared/infra file escalates to Tier 3
 * (full relevant regression suite) rather than silently skipping checks.
 */

export type VerificationTier = 0 | 1 | 2 | 3 | 4 | 5;

export interface ImpactReport {
  readonly changedFiles: readonly string[];
  readonly transitiveImpactFiles: readonly string[];
  readonly tier: VerificationTier;
  readonly failClosedReason: string | null;
  readonly affectedGoldenPaths: readonly string[];
  readonly affectedInvariants: readonly string[];
  readonly affectedSpecs: readonly string[];
  readonly requiredVitestSuites: readonly string[];
  readonly requiredE2eSuites: readonly string[];
  readonly runFormalCheck: boolean;
  readonly runMigrationCheck: boolean;
  readonly runMutationCheck: boolean;
  readonly runIntegrityCheck: boolean;
  readonly ciJobs: {
    readonly app: boolean;
    readonly website: boolean;
    readonly docker: boolean;
    readonly standalone_image: boolean;
  };
}

const DOCS_ONLY_PATTERNS: readonly RegExp[] = [
  /^docs\//,
  /^\.agents\//,
  /^\.claude\//,
  /^\.claude-plugin\//,
  /^\.cursor-plugin\//,
  /^plugins\//,
  /^(?!AGENTS\.md$)[^/]+\.md$/,
  /^\.github\/(ISSUE_TEMPLATE|PULL_REQUEST_TEMPLATE)\//,
];

const CRITICAL_INFRA_PATTERNS: readonly RegExp[] = [
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^pnpm-workspace\.yaml$/,
  /^tsconfig.*\.json$/,
  /^vite.*\.ts$/,
  /^wrangler.*\.(json|jsonc)$/,
  /^\.oxlintrc\.json$/,
  /^knip\.jsonc$/,
  /^\.github\/workflows\//,
  /^scripts\/ci-affected\.mjs$/,
  /^verification\//,
  /^AGENTS\.md$/,
  /^src\/db\//,
  /^src\/start\.ts$/,
  /^src\/server\.ts$/,
  /^src\/middleware\//,
];

const WEBSITE_PATTERNS: readonly RegExp[] = [
  /^web\//,
  /^content\//,
  /^src\/shared\//,
  /^src\/client\/features\/ai-mcp\//,
  /^\.github\/workflows\/ci\.yml$/,
];

const DOCKER_PATTERNS: readonly RegExp[] = [
  /^deploy\/docker\//,
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^pnpm-workspace\.yaml$/,
  /^patches\//,
  /^\.npmrc$/,
  /^\.nvmrc$/,
  /^\.github\/workflows\/ci\.yml$/,
];

const STANDALONE_PATTERNS: readonly RegExp[] = [
  /^deploy\/standalone\//,
  /^scripts\/celld\//,
  /^src\/standalone-server\.ts$/,
  /^wrangler\.standalone\.json$/,
  /^vite\.config\.ts$/,
  /^vite-plugin-lean-worker-bundle\.ts$/,
];

const matchesAny = (patterns: readonly RegExp[], file: string): boolean =>
  patterns.some((p) => p.test(file));

export function analyzeChangeImpact(
  rootDir: string,
  changedFiles: readonly string[],
  existingGraph?: DependencyGraph,
): ImpactReport {
  const registries = loadRegistries(rootDir);
  const { goldenPaths, specMappings } = registries;

  if (changedFiles.length === 0) {
    return buildFullRegressionReport(
      changedFiles,
      [],
      goldenPaths.goldenPaths,
      specMappings.mappings,
      "No changed files resolved — failing closed to Tier 3 full regression.",
    );
  }

  const allDocsOnly = changedFiles.every((f) =>
    matchesAny(DOCS_ONLY_PATTERNS, f),
  );
  if (allDocsOnly) {
    return {
      changedFiles,
      transitiveImpactFiles: [...changedFiles],
      tier: 0,
      failClosedReason: null,
      affectedGoldenPaths: [],
      affectedInvariants: [],
      affectedSpecs: [],
      requiredVitestSuites: [],
      requiredE2eSuites: [],
      runFormalCheck: false,
      runMigrationCheck: false,
      runMutationCheck: false,
      runIntegrityCheck: true,
      ciJobs: {
        app: false,
        website: false,
        docker: false,
        standalone_image: false,
      },
    };
  }

  const graph = existingGraph ?? buildDependencyGraph(rootDir);
  const impacted = computeTransitiveDependents(graph, changedFiles);

  const hitsCriticalInfra = changedFiles.some((f) =>
    matchesAny(CRITICAL_INFRA_PATTERNS, f),
  );
  const hitsMigrations = changedFiles.some(
    (f) => f.startsWith("drizzle/") || f.startsWith("src/db/"),
  );

  const affectedGpIds = new Set<string>();
  const affectedInvIds = new Set<string>();
  const affectedSpecIds = new Set<string>();
  const vitestSuites = new Set<string>();
  const e2eSuites = new Set<string>();

  for (const gp of goldenPaths.goldenPaths) {
    const ownedFiles = new Set([
      gp.ownerModule,
      ...gp.entryPoints,
      ...gp.canonicalImplementation,
      ...gp.protectedFiles,
      ...gp.transitiveDependencies,
    ]);
    let touched = false;
    for (const file of impacted) {
      if (ownedFiles.has(file)) {
        touched = true;
        break;
      }
    }
    if (touched) {
      affectedGpIds.add(gp.id);
      for (const inv of gp.invariants) affectedInvIds.add(inv);
      for (const t of [
        ...gp.tests.unit,
        ...gp.tests.integration,
        ...gp.tests.property,
        ...gp.tests.contract,
        ...gp.tests.stateMachine,
        ...gp.tests.security,
        ...gp.tests.concurrency,
        ...gp.tests.performance,
      ]) {
        if (!t.endsWith(".e2e.ts") && !t.endsWith(".spec.ts")) {
          vitestSuites.add(t);
        }
      }
      for (const e2e of gp.tests.e2e) e2eSuites.add(e2e);
    }
  }

  for (const spec of specMappings.mappings) {
    const specFiles = new Set([
      spec.tlaSpec,
      spec.validConfig,
      spec.defectiveConfig,
      ...spec.protectedImplementationFiles,
    ]);
    for (const file of impacted) {
      if (specFiles.has(file)) {
        affectedSpecIds.add(spec.id);
        for (const t of spec.conformanceTests) vitestSuites.add(t);
        break;
      }
    }
  }

  // Fail closed if shared/critical infra changed or if non-doc code file had zero golden-path mapping
  const nonDocCodeFiles = changedFiles.filter(
    (f) => !matchesAny(DOCS_ONLY_PATTERNS, f),
  );
  const onlyWebOrTestChange = nonDocCodeFiles.every(
    (f) =>
      f.startsWith("web/") ||
      f.startsWith("content/") ||
      f.endsWith(".test.ts") ||
      f.endsWith(".test.tsx") ||
      f.endsWith(".spec.ts") ||
      f.endsWith(".e2e.ts"),
  );

  if (hitsCriticalInfra) {
    return buildFullRegressionReport(
      changedFiles,
      sort([...impacted], (a, b) => a.localeCompare(b)),
      goldenPaths.goldenPaths,
      specMappings.mappings,
      "Shared/critical infrastructure or verification control-plane modified — escalating to Tier 3.",
    );
  }

  if (affectedGpIds.size === 0 && !onlyWebOrTestChange) {
    // Check if every changed file is an explicitly excluded non-critical file
    const exclusions = new Set(
      goldenPaths.nonCriticalExclusions.map((e) => e.path),
    );
    const allExcluded = nonDocCodeFiles.every((f) => exclusions.has(f));
    if (!allExcluded) {
      return buildFullRegressionReport(
        changedFiles,
        sort([...impacted], (a, b) => a.localeCompare(b)),
        goldenPaths.goldenPaths,
        specMappings.mappings,
        "Unmapped production file changed — failing closed to Tier 3.",
      );
    }
  }

  const websiteImpacted = [...impacted].some(
    (f) => matchesAny(WEBSITE_PATTERNS, f) || f.startsWith("web/"),
  );
  const dockerImpacted = changedFiles.some((f) =>
    matchesAny(DOCKER_PATTERNS, f),
  );
  const standaloneImpacted =
    dockerImpacted ||
    changedFiles.some((f) => matchesAny(STANDALONE_PATTERNS, f));

  const tier: VerificationTier =
    affectedGpIds.size > 0 ? 2 : nonDocCodeFiles.length > 0 ? 1 : 0;

  return {
    changedFiles,
    transitiveImpactFiles: sort([...impacted], (a, b) => a.localeCompare(b)),
    tier,
    failClosedReason: null,
    affectedGoldenPaths: sort([...affectedGpIds], (a, b) => a.localeCompare(b)),
    affectedInvariants: sort([...affectedInvIds], (a, b) => a.localeCompare(b)),
    affectedSpecs: sort([...affectedSpecIds], (a, b) => a.localeCompare(b)),
    requiredVitestSuites: sort([...vitestSuites], (a, b) => a.localeCompare(b)),
    requiredE2eSuites: sort([...e2eSuites], (a, b) => a.localeCompare(b)),
    runFormalCheck: affectedSpecIds.size > 0 || affectedGpIds.size > 0,
    runMigrationCheck: hitsMigrations || affectedGpIds.has("GP-14"),
    runMutationCheck: affectedGpIds.size > 0,
    runIntegrityCheck: true,
    ciJobs: {
      app: nonDocCodeFiles.some(
        (f) => !f.startsWith("web/") && !f.startsWith("content/"),
      ),
      website: websiteImpacted,
      docker: dockerImpacted,
      standalone_image: standaloneImpacted,
    },
  };
}

function buildFullRegressionReport(
  changedFiles: readonly string[],
  impacted: readonly string[],
  allGps: ReturnType<typeof loadRegistries>["goldenPaths"]["goldenPaths"],
  allSpecs: ReturnType<typeof loadRegistries>["specMappings"]["mappings"],
  reason: string,
): ImpactReport {
  const vitestSuites = new Set<string>();
  const e2eSuites = new Set<string>();
  const invIds = new Set<string>();
  for (const gp of allGps) {
    for (const inv of gp.invariants) invIds.add(inv);
    for (const t of [
      ...gp.tests.unit,
      ...gp.tests.integration,
      ...gp.tests.property,
      ...gp.tests.contract,
      ...gp.tests.stateMachine,
      ...gp.tests.security,
      ...gp.tests.concurrency,
      ...gp.tests.performance,
    ]) {
      if (!t.endsWith(".e2e.ts") && !t.endsWith(".spec.ts")) {
        vitestSuites.add(t);
      }
    }
    for (const e2e of gp.tests.e2e) e2eSuites.add(e2e);
  }
  const website =
    changedFiles.length === 0 ||
    changedFiles.some((f) => matchesAny(WEBSITE_PATTERNS, f)) ||
    impacted.some((f) => f.startsWith("web/"));
  const docker =
    changedFiles.length === 0 ||
    changedFiles.some((f) => matchesAny(DOCKER_PATTERNS, f));
  const standalone =
    docker || changedFiles.some((f) => matchesAny(STANDALONE_PATTERNS, f));

  return {
    changedFiles,
    transitiveImpactFiles: impacted,
    tier: 3,
    failClosedReason: reason,
    affectedGoldenPaths: sort(
      allGps.map((g) => g.id),
      (a, b) => a.localeCompare(b),
    ),
    affectedInvariants: sort([...invIds], (a, b) => a.localeCompare(b)),
    affectedSpecs: sort(
      allSpecs.map((s) => s.id),
      (a, b) => a.localeCompare(b),
    ),
    requiredVitestSuites: sort([...vitestSuites], (a, b) => a.localeCompare(b)),
    requiredE2eSuites: sort([...e2eSuites], (a, b) => a.localeCompare(b)),
    runFormalCheck: true,
    runMigrationCheck: true,
    runMutationCheck: true,
    runIntegrityCheck: true,
    ciJobs: {
      app: true,
      website,
      docker,
      standalone_image: standalone,
    },
  };
}

function resolveGitChangedFiles(
  baseRef: string,
  headRef: string,
): readonly string[] {
  const out = execFileSync(
    "git",
    ["diff", "--name-only", `${baseRef}...${headRef}`],
    { encoding: "utf8" },
  );
  return out.split("\n").filter(Boolean);
}

function main(): void {
  const args = process.argv.slice(2);
  let files: readonly string[];
  const jsonMode = args.includes("--json");
  const filtered = args.filter((a) => a !== "--json");

  if (filtered[0] === "--git" && filtered[1] && filtered[2]) {
    files = resolveGitChangedFiles(filtered[1], filtered[2]);
  } else if (filtered[0] === "--files") {
    files = filtered.slice(1);
    if (files.length === 0) {
      console.error("Usage: impact-analysis.ts [--json] [--files <path...>]");
      process.exit(1);
    }
  } else if (filtered.some((arg) => arg.startsWith("--"))) {
    const unknown = filtered.find((arg) => arg.startsWith("--"));
    console.error(
      `Unknown option "${unknown}". Usage: impact-analysis.ts [--json] [--git <base> <head> | --files <path...> | <path...>]`,
    );
    process.exit(1);
  } else if (filtered.length > 0) {
    files = filtered;
  } else {
    const out = execFileSync("git", ["status", "--porcelain"], {
      encoding: "utf8",
    });
    files = out
      .split("\n")
      .filter(Boolean)
      .map((line) => line.slice(3).trim());
  }

  const report = analyzeChangeImpact(process.cwd(), files);
  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  const lines = [
    `Change-Impact Analysis (Tier ${report.tier}):`,
    ...(report.failClosedReason
      ? [`  Fail-closed: ${report.failClosedReason}`]
      : []),
    `  Changed files (${report.changedFiles.length}): ${report.changedFiles.join(", ") || "(none)"}`,
    `  Affected golden paths (${report.affectedGoldenPaths.length}): ${report.affectedGoldenPaths.join(", ") || "(none)"}`,
    `  Affected invariants (${report.affectedInvariants.length}): ${report.affectedInvariants.join(", ") || "(none)"}`,
    `  Affected formal specs (${report.affectedSpecs.length}): ${report.affectedSpecs.join(", ") || "(none)"}`,
    `  Required Vitest suites: ${report.requiredVitestSuites.length}`,
    `  Required E2E suites: ${report.requiredE2eSuites.join(", ") || "(none)"}`,
    `  CI jobs: app=${report.ciJobs.app} website=${report.ciJobs.website} docker=${report.ciJobs.docker} standalone_image=${report.ciJobs.standalone_image}`,
  ];
  console.log(lines.join("\n"));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
