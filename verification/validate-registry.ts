import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { sort } from "remeda";
import {
  goldenPathRegistrySchema,
  incidentRegistrySchema,
  invariantRegistrySchema,
  perfBudgetsFileSchema,
  specMappingsSchema,
  type GoldenPathRegistry,
  type IncidentRegistry,
  type InvariantRegistry,
  type PerfBudgetsFile,
  type SpecMappings,
} from "./lib/schemas";

export interface RegistryValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly stats: {
    readonly goldenPaths: number;
    readonly invariants: number;
    readonly specMappings: number;
    readonly incidents: number;
    readonly perfBudgets: number;
    readonly criticalFilesScanned: number;
    readonly unregisteredCriticalFiles: readonly string[];
  };
}

function readJson(filePath: string): unknown {
  return JSON.parse(readFileSync(filePath, "utf8")) as unknown;
}

function walkCriticalFiles(
  rootDir: string,
  dir: string,
  predicate: (relPath: string) => boolean,
  out: string[],
): void {
  const fullDir = path.join(rootDir, dir);
  if (!existsSync(fullDir)) return;
  for (const entry of readdirSync(fullDir)) {
    const full = path.join(fullDir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walkCriticalFiles(rootDir, path.posix.join(dir, entry), predicate, out);
    } else {
      const rel = path.posix.join(dir, entry);
      if (predicate(rel)) out.push(rel);
    }
  }
}

function isProdTs(p: string): boolean {
  return (
    (p.endsWith(".ts") || p.endsWith(".tsx")) &&
    !p.endsWith(".test.ts") &&
    !p.endsWith(".test.tsx") &&
    !p.endsWith(".spec.ts") &&
    !p.endsWith(".d.ts")
  );
}

export function discoverCriticalFiles(rootDir: string): readonly string[] {
  const found: string[] = [];

  walkCriticalFiles(rootDir, "src/serverFunctions", isProdTs, found);
  walkCriticalFiles(rootDir, "src/routes/api", isProdTs, found);
  walkCriticalFiles(
    rootDir,
    "src/server/workflows",
    (p) => isProdTs(p) && p.endsWith("Workflow.ts"),
    found,
  );
  walkCriticalFiles(rootDir, "src/server/billing", isProdTs, found);
  walkCriticalFiles(
    rootDir,
    "src/server/auth",
    (p) => isProdTs(p) && p.split("/").length === 4,
    found,
  );

  return sort(found, (a, b) => a.localeCompare(b));
}

function loadAdrIds(rootDir: string): ReadonlySet<string> {
  const adrDir = path.join(rootDir, "docs/maintainers/adrs");
  const ids = new Set<string>();
  if (!existsSync(adrDir)) return ids;
  for (const name of readdirSync(adrDir)) {
    const match = /^(ADR-\d{3})-/.exec(name);
    if (match?.[1]) ids.add(match[1]);
  }
  return ids;
}

export function loadRegistries(rootDir: string): {
  readonly goldenPaths: GoldenPathRegistry;
  readonly invariants: InvariantRegistry;
  readonly specMappings: SpecMappings;
  readonly incidents: IncidentRegistry;
  readonly perfBudgets: PerfBudgetsFile;
} {
  return {
    goldenPaths: goldenPathRegistrySchema.parse(
      readJson(path.join(rootDir, "verification/golden-paths.json")),
    ),
    invariants: invariantRegistrySchema.parse(
      readJson(path.join(rootDir, "verification/invariants.json")),
    ),
    specMappings: specMappingsSchema.parse(
      readJson(path.join(rootDir, "verification/spec-mappings.json")),
    ),
    incidents: incidentRegistrySchema.parse(
      readJson(path.join(rootDir, "verification/incidents.json")),
    ),
    perfBudgets: perfBudgetsFileSchema.parse(
      readJson(path.join(rootDir, "verification/perf-budgets.json")),
    ),
  };
}

function validateSpecMappingsAndIncidents(ctx: {
  readonly rootDir: string;
  readonly specMappings: SpecMappings;
  readonly incidents: IncidentRegistry;
  readonly gpIds: ReadonlySet<string>;
  readonly invIds: ReadonlySet<string>;
  readonly checkFileExists: (relPath: string, owner: string) => void;
  readonly errors: string[];
}): void {
  const {
    rootDir,
    specMappings,
    incidents,
    gpIds,
    invIds,
    checkFileExists,
    errors,
  } = ctx;
  for (const mapping of specMappings.mappings) {
    checkFileExists(mapping.tlaSpec, `spec:${mapping.id}`);
    checkFileExists(mapping.validConfig, `spec:${mapping.id}`);
    checkFileExists(mapping.defectiveConfig, `spec:${mapping.id}`);
    checkFileExists(mapping.assumptionsDoc, `spec:${mapping.id}`);
    for (const f of mapping.protectedImplementationFiles) {
      checkFileExists(f, `spec:${mapping.id}.impl`);
    }
    for (const f of mapping.conformanceTests) {
      checkFileExists(f, `spec:${mapping.id}.tests`);
    }
    for (const gp of mapping.goldenPaths) {
      if (!gpIds.has(gp)) {
        errors.push(
          `[missing-gp] spec:${mapping.id} references unknown golden path: ${gp}`,
        );
      }
    }
    for (const inv of mapping.invariants) {
      if (!invIds.has(inv)) {
        errors.push(
          `[missing-invariant] spec:${mapping.id} references unknown invariant: ${inv}`,
        );
      }
    }
  }

  for (const inc of incidents.incidents) {
    for (const f of inc.fixedFiles) checkFileExists(f, `${inc.id}.fixedFiles`);
    checkFileExists(inc.regressionTestFile, `${inc.id}.regressionTestFile`);
    if (existsSync(path.join(rootDir, inc.regressionTestFile))) {
      const content = readFileSync(
        path.join(rootDir, inc.regressionTestFile),
        "utf8",
      );
      if (!content.includes(inc.regressionTestName)) {
        errors.push(
          `[missing-regression-test] ${inc.id} test "${inc.regressionTestName}" not found in ${inc.regressionTestFile}`,
        );
      }
    }
    for (const gp of inc.goldenPaths) {
      if (!gpIds.has(gp)) {
        errors.push(
          `[missing-gp] ${inc.id} references unknown golden path: ${gp}`,
        );
      }
    }
    for (const inv of inc.invariants) {
      if (!invIds.has(inv)) {
        errors.push(
          `[missing-invariant] ${inc.id} references unknown invariant: ${inv}`,
        );
      }
    }
  }
}

export function validateRegistries(rootDir: string): RegistryValidationResult {
  const errors: string[] = [];
  const registries = loadRegistries(rootDir);
  const { goldenPaths, invariants, specMappings, incidents, perfBudgets } =
    registries;

  const adrIds = loadAdrIds(rootDir);
  const gpIds = new Set<string>();
  const invIds = new Set<string>();
  const budgetIds = new Set<string>();
  const canonicalOwners = new Map<string, string>();
  const registeredPaths = new Set<string>();

  const checkFileExists = (relPath: string, owner: string) => {
    if (!existsSync(path.join(rootDir, relPath))) {
      errors.push(
        `[missing-file] ${owner} references missing file: ${relPath}`,
      );
    }
  };

  for (const inv of invariants.invariants) {
    if (invIds.has(inv.id)) {
      errors.push(`[duplicate-id] Duplicate invariant ID: ${inv.id}`);
    }
    invIds.add(inv.id);
    for (const f of inv.enforcingFiles) checkFileExists(f, inv.id);
    for (const f of inv.positiveTests)
      checkFileExists(f, `${inv.id}.positiveTests`);
    for (const f of inv.negativeTests)
      checkFileExists(f, `${inv.id}.negativeTests`);
    for (const adr of inv.adrs) {
      if (!adrIds.has(adr))
        errors.push(`[missing-adr] ${inv.id} references unknown ADR: ${adr}`);
    }
  }

  for (const budget of perfBudgets.budgets) {
    if (budgetIds.has(budget.id)) {
      errors.push(`[duplicate-id] Duplicate perf budget ID: ${budget.id}`);
    }
    budgetIds.add(budget.id);
    checkFileExists(budget.testFile, budget.id);
  }

  for (const gp of goldenPaths.goldenPaths) {
    if (gpIds.has(gp.id)) {
      errors.push(`[duplicate-id] Duplicate golden path ID: ${gp.id}`);
    }
    gpIds.add(gp.id);
    checkFileExists(gp.ownerModule, `${gp.id}.ownerModule`);

    for (const f of gp.entryPoints) {
      checkFileExists(f, `${gp.id}.entryPoints`);
      registeredPaths.add(f);
    }
    for (const f of gp.canonicalImplementation) {
      checkFileExists(f, `${gp.id}.canonicalImplementation`);
      registeredPaths.add(f);
      const prevOwner = canonicalOwners.get(f);
      if (prevOwner && prevOwner !== gp.id) {
        errors.push(
          `[duplicate-ownership] ${f} is declared canonicalImplementation in both ${prevOwner} and ${gp.id}`,
        );
      }
      canonicalOwners.set(f, gp.id);
    }
    for (const f of gp.protectedFiles) {
      checkFileExists(f, `${gp.id}.protectedFiles`);
      registeredPaths.add(f);
    }
    for (const f of gp.transitiveDependencies) {
      checkFileExists(f, `${gp.id}.transitiveDependencies`);
    }
    for (const f of gp.specifications) {
      checkFileExists(f, `${gp.id}.specifications`);
    }
    for (const inv of gp.invariants) {
      if (!invIds.has(inv)) {
        errors.push(
          `[missing-invariant] ${gp.id} references unknown invariant: ${inv}`,
        );
      }
    }
    for (const adr of gp.adrs) {
      if (!adrIds.has(adr)) {
        errors.push(`[missing-adr] ${gp.id} references unknown ADR: ${adr}`);
      }
    }
    for (const b of gp.performanceBudgets) {
      if (!budgetIds.has(b)) {
        errors.push(
          `[missing-budget] ${gp.id} references unknown perf budget: ${b}`,
        );
      }
    }
    for (const [layer, files] of Object.entries(gp.tests)) {
      for (const f of files) checkFileExists(f, `${gp.id}.tests.${layer}`);
    }
    if (gp.tests.e2e.length === 0) {
      errors.push(`[missing-e2e] ${gp.id} must declare at least one E2E test`);
    }
  }

  for (const inv of invariants.invariants) {
    for (const gp of inv.applicableGoldenPaths) {
      if (!gpIds.has(gp)) {
        errors.push(
          `[missing-gp] ${inv.id} references unknown golden path: ${gp}`,
        );
      }
    }
  }

  for (const excl of goldenPaths.nonCriticalExclusions) {
    checkFileExists(excl.path, "nonCriticalExclusions");
    if (registeredPaths.has(excl.path)) {
      errors.push(
        `[conflict-exclusion] ${excl.path} is in both goldenPaths and nonCriticalExclusions`,
      );
    }
    registeredPaths.add(excl.path);
  }

  validateSpecMappingsAndIncidents({
    rootDir,
    specMappings,
    incidents,
    gpIds,
    invIds,
    checkFileExists,
    errors,
  });

  const criticalFiles = discoverCriticalFiles(rootDir);
  const unregisteredCriticalFiles = criticalFiles.filter(
    (f) => !registeredPaths.has(f),
  );
  for (const file of unregisteredCriticalFiles) {
    errors.push(
      `[unregistered-critical-path] ADR-004 violation: ${file} is not registered in verification/golden-paths.json (add to a golden path or justify in nonCriticalExclusions)`,
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    stats: {
      goldenPaths: goldenPaths.goldenPaths.length,
      invariants: invariants.invariants.length,
      specMappings: specMappings.mappings.length,
      incidents: incidents.incidents.length,
      perfBudgets: perfBudgets.budgets.length,
      criticalFilesScanned: criticalFiles.length,
      unregisteredCriticalFiles,
    },
  };
}

function main(): void {
  const rootDir = process.cwd();
  const result = validateRegistries(rootDir);
  console.log(
    `Registry validation: ${result.stats.goldenPaths} golden paths, ` +
      `${result.stats.invariants} invariants, ${result.stats.specMappings} formal spec mappings, ` +
      `${result.stats.incidents} incident regressions, ${result.stats.perfBudgets} perf budgets, ` +
      `${result.stats.criticalFilesScanned} critical files scanned.`,
  );
  if (!result.ok) {
    console.error(
      `Registry validation FAILED (${result.errors.length} errors):`,
    );
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log("Registry validation PASSED.");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
