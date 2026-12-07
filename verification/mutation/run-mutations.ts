import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";

const mutantSpecSchema = z.object({
  id: z.string().min(3),
  category: z.string().min(3),
  goldenPath: z.string().regex(/^GP-\d{2}$/),
  file: z.string().min(1),
  description: z.string().min(5),
  find: z.string().min(1),
  replace: z.string().min(1),
  testFiles: z.array(z.string().min(1)).min(1),
});

const targetsFileSchema = z.object({
  schemaVersion: z.literal(1),
  mutants: z.array(mutantSpecSchema).min(1),
});

const baselineFileSchema = z.object({
  schemaVersion: z.literal(1),
  minKillRatePercent: z.number().min(0).max(100),
  equivalentMutants: z.array(z.string()),
  notes: z.string(),
});

export interface MutantOutcome {
  readonly id: string;
  readonly category: string;
  readonly goldenPath: string;
  readonly file: string;
  readonly description: string;
  readonly status: "killed" | "survived" | "invalid_target";
  readonly durationMs: number;
}

export interface MutationReport {
  readonly generatedAt: string;
  readonly total: number;
  readonly killed: number;
  readonly survived: number;
  readonly invalid: number;
  readonly killRatePercent: number;
  readonly minKillRatePercent: number;
  readonly passed: boolean;
  readonly outcomes: readonly MutantOutcome[];
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function runVitestOn(rootDir: string, testFiles: readonly string[]): boolean {
  try {
    execFileSync("pnpm", ["vitest", "run", ...testFiles], {
      cwd: rootDir,
      stdio: "pipe",
      timeout: 90_000,
    });
    return true; // tests PASSED -> mutant SURVIVED
  } catch {
    return false; // tests FAILED -> mutant KILLED
  }
}

export function runMutationSuite(
  rootDir: string,
  filterIds?: ReadonlySet<string>,
): MutationReport {
  const targets = targetsFileSchema.parse(
    JSON.parse(
      readFileSync(
        path.join(rootDir, "verification/mutation/targets.json"),
        "utf8",
      ),
    ) as unknown,
  );
  const baseline = baselineFileSchema.parse(
    JSON.parse(
      readFileSync(
        path.join(rootDir, "verification/mutation/baseline.json"),
        "utf8",
      ),
    ) as unknown,
  );

  const selected = filterIds
    ? targets.mutants.filter((m) => filterIds.has(m.id))
    : targets.mutants;

  const outcomes: MutantOutcome[] = [];

  for (const mutant of selected) {
    const absFile = path.join(rootDir, mutant.file);
    const original = readFileSync(absFile, "utf8");
    const originalHash = sha256(original);
    const started = Date.now();

    if (!original.includes(mutant.find)) {
      outcomes.push({
        id: mutant.id,
        category: mutant.category,
        goldenPath: mutant.goldenPath,
        file: mutant.file,
        description: mutant.description,
        status: "invalid_target",
        durationMs: Date.now() - started,
      });
      continue;
    }

    const mutated = original.replace(mutant.find, mutant.replace);
    let testsPassed = false;
    let restoreMismatch = false;
    try {
      writeFileSync(absFile, mutated, "utf8");
      testsPassed = runVitestOn(rootDir, mutant.testFiles);
    } finally {
      writeFileSync(absFile, original, "utf8");
      const restoredHash = sha256(readFileSync(absFile, "utf8"));
      if (restoredHash !== originalHash) {
        restoreMismatch = true;
      }
    }
    if (restoreMismatch) {
      throw new Error(
        `CRITICAL: failed to restore ${mutant.file} after mutant ${mutant.id}`,
      );
    }

    outcomes.push({
      id: mutant.id,
      category: mutant.category,
      goldenPath: mutant.goldenPath,
      file: mutant.file,
      description: mutant.description,
      status: testsPassed ? "survived" : "killed",
      durationMs: Date.now() - started,
    });
  }

  const killed = outcomes.filter((o) => o.status === "killed").length;
  const survived = outcomes.filter((o) => o.status === "survived").length;
  const invalid = outcomes.filter((o) => o.status === "invalid_target").length;
  const total = outcomes.length;
  const killRatePercent =
    total === 0 ? 100 : Math.round((killed / total) * 1000) / 10;

  return {
    generatedAt: new Date().toISOString(),
    total,
    killed,
    survived,
    invalid,
    killRatePercent,
    minKillRatePercent: baseline.minKillRatePercent,
    passed: invalid === 0 && killRatePercent >= baseline.minKillRatePercent,
    outcomes,
  };
}

function main(): void {
  const rootDir = process.cwd();
  const args = process.argv.slice(2);
  const filter = args.length > 0 ? new Set(args) : undefined;
  const report = runMutationSuite(rootDir, filter);

  const reportDir = path.join(rootDir, "verification/reports");
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(
    path.join(reportDir, "mutation-report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8",
  );

  for (const o of report.outcomes) {
    console.log(
      `  [${o.status.toUpperCase().padEnd(8)}] ${o.id} (${o.goldenPath}, ${o.category}): ${o.description} (${o.durationMs}ms)`,
    );
  }
  console.log(
    `Mutation score: ${report.killed}/${report.total} killed (${report.killRatePercent}%, min required ${report.minKillRatePercent}%).`,
  );
  if (!report.passed) {
    console.error("Mutation testing FAILED.");
    process.exit(1);
  }
  console.log("Mutation testing PASSED.");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
