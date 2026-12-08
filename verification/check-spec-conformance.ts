import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  runAllFormalModels,
  type ModelCheckResult,
} from "./formal/model-checker";
import { runRealTlcVerification, type TlcSuiteReport } from "./formal/run-tlc";
import { loadRegistries } from "./validate-registry";

export interface FormalVerificationReport {
  readonly ok: boolean;
  readonly results: readonly ModelCheckResult[];
  readonly tlc: TlcSuiteReport;
  readonly errors: readonly string[];
}

export function verifyFormalSpecifications(
  rootDir: string,
): FormalVerificationReport {
  const errors: string[] = [];
  const { specMappings } = loadRegistries(rootDir);
  const results = runAllFormalModels();

  const byId = new Map(results.map((r) => [r.modelId, r]));

  for (const mapping of specMappings.mappings) {
    for (const file of [
      mapping.tlaSpec,
      mapping.validConfig,
      mapping.defectiveConfig,
      mapping.assumptionsDoc,
    ]) {
      if (!existsSync(path.join(rootDir, file))) {
        errors.push(`Missing formal artifact for ${mapping.id}: ${file}`);
      }
    }

    // Verify valid model passes with 0 invariant violations
    const valid = byId.get(mapping.id);
    if (!valid) {
      errors.push(`No executable model checker found for spec ${mapping.id}`);
    } else if (!valid.passed) {
      errors.push(
        `Valid model ${mapping.id} FAILED invariant ${valid.violatedInvariant} via trace ${valid.counterexampleTrace.join(" -> ")}`,
      );
    }

    // Verify deliberately defective model FAILS with expected counterexample invariant
    const defectiveName = path.basename(mapping.defectiveConfig, ".cfg");
    const defective = byId.get(defectiveName);
    if (!defective) {
      errors.push(
        `No deliberately defective model checker found for ${defectiveName}`,
      );
    } else if (defective.passed) {
      errors.push(
        `Deliberately defective model ${defectiveName} unexpectedly PASSED (must violate ${mapping.expectedDefectiveInvariant})`,
      );
    } else if (
      defective.violatedInvariant !== mapping.expectedDefectiveInvariant
    ) {
      errors.push(
        `Defective model ${defectiveName} violated ${defective.violatedInvariant} instead of expected ${mapping.expectedDefectiveInvariant}`,
      );
    }

    // Confirm TLA+ spec contains MODULE header and Safety invariant
    const tlaFull = path.join(rootDir, mapping.tlaSpec);
    if (existsSync(tlaFull)) {
      const content = readFileSync(tlaFull, "utf8");
      if (!content.includes(`MODULE ${mapping.id}`)) {
        errors.push(
          `${mapping.tlaSpec} is missing expected "MODULE ${mapping.id}" header`,
        );
      }
      if (!content.includes("Safety ==")) {
        errors.push(`${mapping.tlaSpec} is missing "Safety ==" invariant`);
      }
    }
  }

  const tlc = runRealTlcVerification(rootDir);
  if (!tlc.ok) {
    for (const err of tlc.errors) {
      errors.push(`TLC: ${err}`);
    }
  }

  return {
    ok: errors.length === 0,
    results,
    tlc,
    errors,
  };
}

function main(): void {
  const report = verifyFormalSpecifications(process.cwd());
  for (const r of report.results) {
    if (r.defective) {
      const status = !r.passed ? "DETECTED (expected)" : "ESCAPED (ERROR)";
      console.log(
        `  [defective] ${r.modelId}: ${status} — violated=${r.violatedInvariant ?? "none"} trace=${r.counterexampleTrace.join(" -> ")} (${r.statesExplored} states)`,
      );
    } else {
      const status = r.passed ? "VERIFIED" : "FAILED";
      console.log(
        `  [valid]     ${r.modelId}: ${status} — ${r.statesExplored} reachable states, ${r.transitionsExplored} transitions checked`,
      );
    }
  }
  if (report.tlc.available) {
    for (const o of report.tlc.outcomes) {
      const tag = o.defective ? "[TLC defective]" : "[TLC valid]    ";
      console.log(`  ${tag} ${o.configFile}: ${o.detail}`);
    }
  }
  if (!report.ok) {
    console.error(
      `Formal specification verification FAILED (${report.errors.length} error(s)):`,
    );
    for (const err of report.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log("Formal specification verification PASSED.");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
