import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  extractAstImportsFromNode,
  isBabelNode,
  parseModuleAst,
  walkAst,
  type BabelNode,
} from "./dependency-graph";
import { checkAstLayerBoundaries } from "./lib/arch-ast-layers";
import { checkAstSemanticRules } from "./lib/arch-ast-semantic";

/**
 * Executable AST-based architectural law enforcer implementing ADR-001,
 * ADR-002, ADR-006, ADR-007, ADR-009, and ADR-013.
 *
 * Uses `@babel/parser` AST traversal so comments, strings, relative paths,
 * dynamic `import()`, re-exports, and local import aliases cannot bypass
 * architectural invariants.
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

const MCP_NON_PROJECT_TOOLS = new Set([
  "src/server/mcp/tools/whoami.ts",
  "src/server/mcp/tools/list-projects.ts",
  "src/server/mcp/tools/create-project.ts",
  "src/server/mcp/tools/search-serp-locations.ts",
  "src/server/mcp/tools/local-seo-shared.ts",
  "src/server/mcp/tools/ai-visibility-output-schemas.ts",
  "src/server/mcp/tools/tool-test-support.ts",
]);

const MCP_PROJECT_AUTH_WRAPPERS = new Set([
  "withMcpProjectAuth",
  "defineAiTool",
  "createAnalyticsReportHandler",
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

function nodeReferencesIdentifier(
  root: BabelNode,
  names: ReadonlySet<string>,
): boolean {
  let found = false;
  walkAst(root, (n) => {
    if (found) return;
    if (
      n.type === "Identifier" &&
      typeof n.name === "string" &&
      names.has(n.name)
    ) {
      found = true;
    }
  });
  return found;
}

/**
 * ADR-007: Inspects EVERY exported MCP tool handler in project-scoped tool
 * files individually via AST (instead of checking whether `withMcpProjectAuth`
 * appears once anywhere in the file).
 */
function checkMcpProjectAuthPerTool(
  file: string,
  ast: BabelNode,
): ArchitectureViolation[] {
  if (
    !file.startsWith("src/server/mcp/tools/") ||
    MCP_NON_PROJECT_TOOLS.has(file)
  ) {
    return [];
  }
  const violations: ArchitectureViolation[] = [];
  if (!nodeReferencesIdentifier(ast, new Set(["projectId"]))) return [];

  let checkedIndividualHandler = false;

  walkAst(ast, (node) => {
    if (
      node.type === "ObjectProperty" &&
      isBabelNode(node.key) &&
      node.key.type === "Identifier" &&
      node.key.name === "handler" &&
      isBabelNode(node.value)
    ) {
      checkedIndividualHandler = true;
      const usesProject = nodeReferencesIdentifier(
        node.value,
        new Set(["projectId"]),
      );
      const usesWrapper = nodeReferencesIdentifier(
        node.value,
        MCP_PROJECT_AUTH_WRAPPERS,
      );
      if (usesProject && !usesWrapper) {
        violations.push({
          adr: "ADR-007",
          rule: "ADR-007/mcp-project-auth",
          file,
          line: node.loc?.start?.line ?? 1,
          reason:
            "Project-scoped MCP tool handler does not wrap execution with withMcpProjectAuth",
          remediation:
            'Wrap this tool handler in `withMcpProjectAuth` from "@/server/mcp/project-auth".',
        });
      }
    }
  });

  if (
    !checkedIndividualHandler &&
    !nodeReferencesIdentifier(ast, MCP_PROJECT_AUTH_WRAPPERS)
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

  return violations;
}

export function checkSourceFile(
  file: string,
  content: string,
): readonly ArchitectureViolation[] {
  const ast = parseModuleAst(file, content);
  const imports = extractAstImportsFromNode(ast, content);
  return [
    ...checkAstLayerBoundaries(file, imports),
    ...checkAstSemanticRules(file, ast, content),
    ...checkMcpProjectAuthPerTool(file, ast),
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
