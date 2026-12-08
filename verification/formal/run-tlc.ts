import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadRegistries } from "../validate-registry";

export const PINNED_TLC_SHA256 =
  "28db9aefb82351b746c3d87cfab58a9c82ae704ebcc9ee7544b79e68462d6f1b";

export interface TlcModelOutcome {
  readonly specId: string;
  readonly configFile: string;
  readonly defective: boolean;
  readonly ok: boolean;
  readonly distinctStates: number;
  readonly detail: string;
}

export interface TlcSuiteReport {
  readonly available: boolean;
  readonly ok: boolean;
  readonly jarPath: string | null;
  readonly outcomes: readonly TlcModelOutcome[];
  readonly errors: readonly string[];
}

export function resolveTlcJar(rootDir: string): string | null {
  const candidates = [
    process.env.TLA2TOOLS_JAR,
    path.join(rootDir, ".cache/tla/tla2tools.jar"),
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      const digest = createHash("sha256")
        .update(readFileSync(candidate))
        .digest("hex");
      if (digest !== PINNED_TLC_SHA256) {
        throw new Error(
          `tla2tools.jar SHA-256 mismatch at ${candidate}: expected ${PINNED_TLC_SHA256}, got ${digest}`,
        );
      }
      return candidate;
    }
  }
  return null;
}

function hasJavaRuntime(): boolean {
  const probe = spawnSync("java", ["-version"], { encoding: "utf8" });
  return probe.status === 0;
}

interface RunSingleTlcOptions {
  jarPath: string;
  tlaFile: string;
  cfgFile: string;
  specId: string;
  defective: boolean;
  expectedDefectiveInvariant?: string;
}

function runSingleTlc({
  jarPath,
  tlaFile,
  cfgFile,
  specId,
  defective,
  expectedDefectiveInvariant,
}: RunSingleTlcOptions): TlcModelOutcome {
  const metaDir = mkdtempSync(path.join(tmpdir(), "relay-tlc-"));
  try {
    const tmpTla = path.join(metaDir, path.basename(tlaFile));
    const tmpCfg = path.join(metaDir, path.basename(cfgFile));
    copyFileSync(tlaFile, tmpTla);
    copyFileSync(cfgFile, tmpCfg);
    const proc = spawnSync(
      "java",
      [
        "-XX:+UseParallelGC",
        "-cp",
        jarPath,
        "tlc2.TLC",
        "-deadlock",
        "-cleanup",
        "-workers",
        "1",
        "-metadir",
        metaDir,
        "-config",
        tmpCfg,
        tmpTla,
      ],
      { encoding: "utf8", timeout: 60_000, cwd: metaDir },
    );
    const out = `${proc.stdout ?? ""}\n${proc.stderr ?? ""}`;
    const statesMatch = /(\d+)\s+distinct states found/.exec(out);
    const distinctStates = statesMatch?.[1]
      ? Number.parseInt(statesMatch[1], 10)
      : 0;
    const violatedMatch = /Invariant\s+(\w+)\s+is violated/.exec(out);
    const violatedInvariant = violatedMatch?.[1] ?? null;
    const completedOk = proc.status === 0 && violatedInvariant === null;

    if (defective) {
      const exactMatch =
        violatedInvariant !== null &&
        (!expectedDefectiveInvariant ||
          violatedInvariant === expectedDefectiveInvariant ||
          violatedInvariant === "Safety");
      const ok = !completedOk && exactMatch;
      return {
        specId,
        configFile: path.basename(cfgFile),
        defective: true,
        ok,
        distinctStates,
        detail: ok
          ? `TLC caught expected invariant violation (${violatedInvariant}, ${distinctStates} distinct states)`
          : `TLC did NOT detect expected violation ${expectedDefectiveInvariant ?? "(any)"} (got=${violatedInvariant ?? "none"}, exit=${String(proc.status)}): ${out.slice(-400)}`,
      };
    }

    return {
      specId,
      configFile: path.basename(cfgFile),
      defective: false,
      ok: completedOk,
      distinctStates,
      detail: completedOk
        ? `TLC verified ${distinctStates} distinct states with 0 violations`
        : `TLC FAILED (exit=${String(proc.status)}): ${out.slice(-400)}`,
    };
  } finally {
    rmSync(metaDir, { recursive: true, force: true });
  }
}

export function runRealTlcVerification(rootDir: string): TlcSuiteReport {
  const jarPath = resolveTlcJar(rootDir);
  if (!jarPath || !hasJavaRuntime()) {
    const required = process.env.TLC_REQUIRED === "1";
    return {
      available: false,
      ok: !required,
      jarPath,
      outcomes: [],
      errors: required
        ? [
            "TLC_REQUIRED=1 but Java or pinned .cache/tla/tla2tools.jar is unavailable.",
          ]
        : [],
    };
  }

  const { specMappings } = loadRegistries(rootDir);
  const outcomes: TlcModelOutcome[] = [];
  const errors: string[] = [];

  const targets = [
    ...specMappings.mappings.map((m) => ({
      id: m.id,
      tlaSpec: m.tlaSpec,
      validConfig: m.validConfig,
      defectiveConfig: m.defectiveConfig,
      expectedDefectiveInvariant: m.expectedDefectiveInvariant,
    })),
    {
      id: "SpendLedgerCrash",
      tlaSpec: "verification/formal/SpendLedgerCrash.tla",
      validConfig: "verification/formal/SpendLedgerCrash.cfg",
      defectiveConfig:
        "verification/formal/SpendLedgerCrash_BuggyDoubleTrack.cfg",
      expectedDefectiveInvariant: "NoDoubleChargeOnCrash",
    },
  ];

  for (const mapping of targets) {
    const tlaAbs = path.join(rootDir, mapping.tlaSpec);
    const validRes = runSingleTlc({
      jarPath,
      tlaFile: tlaAbs,
      cfgFile: path.join(rootDir, mapping.validConfig),
      specId: mapping.id,
      defective: false,
    });
    outcomes.push(validRes);
    if (!validRes.ok) errors.push(`${mapping.id} (valid): ${validRes.detail}`);

    const defRes = runSingleTlc({
      jarPath,
      tlaFile: tlaAbs,
      cfgFile: path.join(rootDir, mapping.defectiveConfig),
      specId: mapping.id,
      defective: true,
      expectedDefectiveInvariant: mapping.expectedDefectiveInvariant,
    });
    outcomes.push(defRes);
    if (!defRes.ok) errors.push(`${mapping.id} (defective): ${defRes.detail}`);
  }

  return {
    available: true,
    ok: errors.length === 0,
    jarPath,
    outcomes,
    errors,
  };
}

function main(): void {
  const report = runRealTlcVerification(process.cwd());
  if (!report.available) {
    const msg =
      "Real TLC skipped (Java or .cache/tla/tla2tools.jar not present).";
    if (!report.ok) {
      console.error(report.errors.join("\n"));
      process.exit(1);
    }
    console.log(msg);
    return;
  }
  for (const o of report.outcomes) {
    const tag = o.defective ? "[TLC defective]" : "[TLC valid]    ";
    console.log(`  ${tag} ${o.configFile}: ${o.detail}`);
  }
  if (!report.ok) {
    console.error(`Real TLC verification FAILED (${report.errors.length}):`);
    for (const err of report.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log("Real TLC verification PASSED.");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
