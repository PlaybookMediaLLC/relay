import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { extractImportSpecifiers } from "./dependency-graph";

/**
 * Executable architectural law enforcer implementing ADR-001, ADR-002,
 * ADR-006, ADR-007, and ADR-013.
 *
 * Every violation reports the violated ADR, rule ID, file + line number,
 * exact reason, and expected remediation.
 */

export interface ArchitectureViolation {
  readonly adr: string;
  readonly rule: string;
  readonly file: string;
  readonly line: number;
  readonly reason: string;
  readonly remediation: string;
}

export interface ArchitectureCheckResult {
  readonly ok: boolean;
  readonly filesScanned: number;
  readonly violations: readonly ArchitectureViolation[];
}

// Tracked legacy debt that CANNOT grow. Any new file violating these rules fails CI.
const LEGACY_DIRECT_DB_SERVER_FUNCTIONS = new Set([
  "src/serverFunctions/onboarding.ts",
]);

const LEGACY_DIRECT_OPENROUTER = new Set([
  "src/server/lib/openrouter.ts",
  "src/server/features/support/supportEmbeddings.ts",
]);

const MCP_NON_PROJECT_TOOLS = new Set([
  "src/server/mcp/tools/whoami.ts",
  "src/server/mcp/tools/list-projects.ts",
  "src/server/mcp/tools/create-project.ts",
  "src/server/mcp/tools/search-serp-locations.ts",
  "src/server/mcp/tools/local-seo-shared.ts",
  "src/server/mcp/tools/ai-visibility-output-schemas.ts",
  "src/server/mcp/tools/tool-test-support.ts",
]);

function walkProdFiles(dir: string, rootDir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist" || entry === ".output") {
      continue;
    }
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walkProdFiles(full, rootDir, out);
    } else if (
      (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
      !entry.endsWith(".test.ts") &&
      !entry.endsWith(".test.tsx") &&
      !entry.endsWith(".spec.ts") &&
      !entry.endsWith(".d.ts") &&
      entry !== "routeTree.gen.ts"
    ) {
      out.push(path.relative(rootDir, full).replaceAll("\\", "/"));
    }
  }
}

function lineOfIndex(content: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (content.charCodeAt(i) === 10) line++;
  }
  return line;
}

function findRuntimeImportSpecifiers(content: string): readonly {
  readonly spec: string;
  readonly line: number;
}[] {
  const out: Array<{ spec: string; line: number }> = [];
  const regex = /^import\s+(?!type\b)(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/gm;
  for (const match of content.matchAll(regex)) {
    const spec = match[1];
    if (spec && match.index !== undefined) {
      out.push({ spec, line: lineOfIndex(content, match.index) });
    }
  }
  return out;
}

function checkLayerBoundaries(
  file: string,
  allSpecs: readonly string[],
  runtimeImports: readonly { spec: string; line: number }[],
): ArchitectureViolation[] {
  const violations: ArchitectureViolation[] = [];

  // ADR-002: src/shared/** MUST NOT import @/db, @/server, @/serverFunctions, @/client, or web/
  if (file.startsWith("src/shared/")) {
    for (const spec of allSpecs) {
      if (
        spec.startsWith("@/db") ||
        spec.startsWith("@/server") ||
        spec.startsWith("@/serverFunctions") ||
        spec.startsWith("@/client") ||
        spec.includes("/web/") ||
        spec.startsWith("web/")
      ) {
        violations.push({
          adr: "ADR-002",
          rule: "ADR-002/shared-purity",
          file,
          line: 1,
          reason: `src/shared module imports forbidden layer "${spec}"`,
          remediation:
            "Keep src/shared/ pure (Zod schemas, constants, pure logic only). Move server/client-dependent code to its owning layer.",
        });
      }
    }
  }

  // ADR-002: src/server/** MUST NOT import @/client/**
  if (file.startsWith("src/server/")) {
    for (const spec of allSpecs) {
      if (spec.startsWith("@/client")) {
        violations.push({
          adr: "ADR-002",
          rule: "ADR-002/server-no-client",
          file,
          line: 1,
          reason: `Server module imports client module "${spec}"`,
          remediation:
            "Extract shared pure helpers to src/shared/ and import from @/shared/.",
        });
      }
    }
  }

  // ADR-002: src/client/** MUST NOT runtime-import @/server/** or @/db/**
  if (file.startsWith("src/client/")) {
    for (const imp of runtimeImports) {
      if (
        imp.spec.startsWith("@/server/") ||
        imp.spec === "@/db" ||
        imp.spec.startsWith("@/db/")
      ) {
        violations.push({
          adr: "ADR-002",
          rule: "ADR-002/client-no-server-runtime",
          file,
          line: imp.line,
          reason: `Client module performs runtime import of server/db module "${imp.spec}"`,
          remediation:
            "Move shared schemas/constants to src/shared/ or use `import type` for pure types.",
        });
      }
    }
  }

  // ADR-002: src/** MUST NOT import from web/
  if (file.startsWith("src/")) {
    for (const spec of allSpecs) {
      if (spec.startsWith("web/") || spec.includes("/web/src")) {
        violations.push({
          adr: "ADR-002",
          rule: "ADR-002/src-no-web",
          file,
          line: 1,
          reason: `App source imports separate website workspace "${spec}"`,
          remediation:
            "Move code shared between app and web/ into src/shared/.",
        });
      }
    }
  }

  // ADR-002: New server functions MUST NOT import @/db directly
  if (
    file.startsWith("src/serverFunctions/") &&
    !LEGACY_DIRECT_DB_SERVER_FUNCTIONS.has(file)
  ) {
    for (const imp of runtimeImports) {
      if (imp.spec === "@/db" || imp.spec.startsWith("@/db/")) {
        violations.push({
          adr: "ADR-002",
          rule: "ADR-002/server-functions-no-direct-db",
          file,
          line: imp.line,
          reason: `Server function imports "${imp.spec}" directly, bypassing service -> repository layering`,
          remediation:
            "Delegate database access to a service and repository under src/server/features/<feature>/.",
        });
      }
    }
  }

  return violations;
}

function checkCanonicalAndSecurityPatterns(
  file: string,
  content: string,
): ArchitectureViolation[] {
  const violations: ArchitectureViolation[] = [];

  // ADR-001: No duplicate hexBytes definition outside src/server/lib/cryptoHex.ts
  if (file !== "src/server/lib/cryptoHex.ts") {
    const hexMatch =
      /\b(?:function\s+hexBytes\s*\(|(?:const|let|var)\s+hexBytes\s*=)/.exec(
        content,
      );
    if (hexMatch && hexMatch.index !== undefined) {
      violations.push({
        adr: "ADR-001",
        rule: "ADR-001/no-duplicate-hex-bytes",
        file,
        line: lineOfIndex(content, hexMatch.index),
        reason: "Duplicate local hexBytes helper detected",
        remediation:
          'Import canonical `hexBytes` from "@/server/lib/cryptoHex".',
      });
    }
  }

  // ADR-001: No duplicate inline workflow-active status arrays outside startWorkflow.ts
  if (file !== "src/server/lib/startWorkflow.ts") {
    const wfMatch =
      /\[\s*"queued"\s*,\s*"running"\s*,\s*"paused"\s*,\s*"waiting"\s*,\s*"waitingForPause"\s*\]/.exec(
        content,
      );
    if (wfMatch && wfMatch.index !== undefined) {
      violations.push({
        adr: "ADR-001",
        rule: "ADR-001/no-duplicate-workflow-active",
        file,
        line: lineOfIndex(content, wfMatch.index),
        reason: "Duplicate active Cloudflare Workflow status list detected",
        remediation:
          'Import canonical `isWorkflowActive` from "@/server/lib/startWorkflow".',
      });
    }
  }

  // ADR-001: No duplicate selectedValues SQL helper outside publishingSql.ts
  if (file !== "src/server/features/publishing/repositories/publishingSql.ts") {
    const selMatch =
      /\b(?:function\s+selectedValues\s*\(|(?:const|let|var)\s+selectedValues\s*=)/.exec(
        content,
      );
    if (selMatch && selMatch.index !== undefined) {
      violations.push({
        adr: "ADR-001",
        rule: "ADR-001/no-duplicate-selected-values",
        file,
        line: lineOfIndex(content, selMatch.index),
        reason: "Duplicate local selectedValues SQL helper detected",
        remediation:
          'Import canonical `selectedValues` from "@/server/features/publishing/repositories/publishingSql".',
      });
    }
  }

  // ADR-001 / ADR-009: No duplicate creditsForProviderUsd formula outside src/shared/billing.ts
  if (file !== "src/shared/billing.ts") {
    const creditMatch =
      /\b(?:function\s+creditsForProviderUsd\s*\(|(?:const|let|var)\s+creditsForProviderUsd\s*=)/.exec(
        content,
      );
    if (creditMatch && creditMatch.index !== undefined) {
      violations.push({
        adr: "ADR-001",
        rule: "ADR-001/no-duplicate-credit-formula",
        file,
        line: lineOfIndex(content, creditMatch.index),
        reason: "Duplicate creditsForProviderUsd billing formula detected",
        remediation:
          'Import canonical `creditsForProviderUsd` from "@/shared/billing".',
      });
    }
  }

  // ADR-001 / ADR-009: No direct createOpenRouter calls outside src/server/lib/openrouter.ts
  if (!LEGACY_DIRECT_OPENROUTER.has(file)) {
    const orMatch = /\bcreateOpenRouter\s*\(/.exec(content);
    if (orMatch && orMatch.index !== undefined) {
      violations.push({
        adr: "ADR-009",
        rule: "ADR-009/no-direct-openrouter",
        file,
        line: lineOfIndex(content, orMatch.index),
        reason:
          "Direct createOpenRouter instantiation bypasses canonical provider access and metering seam",
        remediation:
          'Use `requireOpenRouterAccess` / canonical OpenRouter helper from "@/server/lib/openrouter".',
      });
    }
  }

  // ADR-006: No direct .batch( outside src/db/runBatch.ts
  if (file !== "src/db/runBatch.ts") {
    const batchMatch = /\b(?:db|d1Db|pgDb|env\.DB)\.batch\s*\(/.exec(content);
    if (batchMatch && batchMatch.index !== undefined) {
      violations.push({
        adr: "ADR-006",
        rule: "ADR-006/no-raw-db-batch",
        file,
        line: lineOfIndex(content, batchMatch.index),
        reason: "Direct database .batch() call bypasses dual-dialect runBatch",
        remediation:
          'Use `runBatch` or `executeInBatches` from "@/db/runBatch".',
      });
    }
  }

  // ADR-006: No raw step.do( inside Cloudflare Workflows outside pgStep.ts / yieldingStep.ts
  if (
    file.startsWith("src/server/workflows/") &&
    file !== "src/server/workflows/pgStep.ts" &&
    file !== "src/server/workflows/yieldingStep.ts"
  ) {
    const stepDoMatch = /\bstep\.do\s*(?:<[^>]+>)?\s*\(/.exec(content);
    if (stepDoMatch && stepDoMatch.index !== undefined) {
      violations.push({
        adr: "ADR-006",
        rule: "ADR-006/no-raw-step-do",
        file,
        line: lineOfIndex(content, stepDoMatch.index),
        reason:
          "Raw Workflow step.do() bypasses pgStep Postgres client scoping",
        remediation:
          'Execute Workflow steps through `pgStep` from "@/server/workflows/pgStep".',
      });
    }
  }

  // ADR-007: Project-scoped MCP tool files MUST use withMcpProjectAuth
  if (
    file.startsWith("src/server/mcp/tools/") &&
    !MCP_NON_PROJECT_TOOLS.has(file) &&
    /\bprojectId\b/.test(content) &&
    !/\b(?:withMcpProjectAuth|defineAiTool|createAnalyticsReportHandler)\b/.test(
      content,
    )
  ) {
    violations.push({
      adr: "ADR-007",
      rule: "ADR-007/mcp-project-auth",
      file,
      line: 1,
      reason:
        "Project-scoped MCP tool file does not wrap its handler with withMcpProjectAuth",
      remediation:
        'Wrap the tool handler in `withMcpProjectAuth` from "@/server/mcp/project-auth".',
    });
  }

  // ADR-013: Forbid prefix-matched origin checks (`resolved.startsWith(origin)`)
  const prefixOriginMatch = /\.startsWith\(\s*origin\s*\)/.exec(content);
  if (prefixOriginMatch && prefixOriginMatch.index !== undefined) {
    violations.push({
      adr: "ADR-013",
      rule: "ADR-013/no-prefix-origin-check",
      file,
      line: lineOfIndex(content, prefixOriginMatch.index),
      reason:
        "Origin check uses .startsWith(origin), which is vulnerable to host-prefix confusion (https://example.com.evil.com)",
      remediation:
        "Parse with `new URL(...)` and compare `parsed.origin === origin` or use `isSameOrigin`.",
    });
  }

  return violations;
}

export function checkSourceFile(
  file: string,
  content: string,
): readonly ArchitectureViolation[] {
  const allSpecs = extractImportSpecifiers(content);
  const runtimeImports = findRuntimeImportSpecifiers(content);
  return [
    ...checkLayerBoundaries(file, allSpecs, runtimeImports),
    ...checkCanonicalAndSecurityPatterns(file, content),
  ];
}

export function enforceArchitecture(rootDir: string): ArchitectureCheckResult {
  const files: string[] = [];
  walkProdFiles(path.join(rootDir, "src"), rootDir, files);

  const violations: ArchitectureViolation[] = [];
  for (const file of files) {
    const content = readFileSync(path.join(rootDir, file), "utf8");
    violations.push(...checkSourceFile(file, content));
  }

  return {
    ok: violations.length === 0,
    filesScanned: files.length,
    violations,
  };
}

function main(): void {
  const result = enforceArchitecture(process.cwd());
  console.log(
    `Architectural enforcement scanned ${result.filesScanned} production files.`,
  );
  if (!result.ok) {
    console.error(
      `Architectural enforcement FAILED (${result.violations.length} violation(s)):`,
    );
    for (const v of result.violations) {
      console.error(
        `  - [${v.adr}] ${v.rule} at ${v.file}:${v.line}\n    Reason: ${v.reason}\n    Fix: ${v.remediation}`,
      );
    }
    process.exit(1);
  }
  console.log("Architectural enforcement PASSED.");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
