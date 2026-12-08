import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parse as babelParse } from "@babel/parser";

/**
 * Static TypeScript / JavaScript module dependency graph builder.
 *
 * Uses `@babel/parser` (real TypeScript/TSX AST) rather than regex matching,
 * so comments, string literals, dynamic imports, and `export ... from`
 * re-exports are parsed accurately without phantom edges.
 */

export interface DependencyGraph {
  readonly files: ReadonlySet<string>;
  readonly importsOf: ReadonlyMap<string, ReadonlySet<string>>;
  readonly reverseImportsOf: ReadonlyMap<string, ReadonlySet<string>>;
}

export interface AstImport {
  readonly spec: string;
  readonly line: number;
  readonly isTypeOnly: boolean;
  readonly kind: "import" | "export" | "dynamic";
}

export interface BabelNode {
  readonly type: string;
  readonly start?: number | null;
  readonly end?: number | null;
  readonly loc?: { readonly start?: { readonly line?: number } } | null;
  readonly [key: string]: unknown;
}

const SOURCE_ROOTS = ["src", "web/src", "trigger", "scripts"] as const;
const SOURCE_EXTS = [".ts", ".tsx", ".mjs", ".js"] as const;
const RESOLVE_CANDIDATES = [
  "",
  ".ts",
  ".tsx",
  ".mjs",
  ".js",
  "/index.ts",
  "/index.tsx",
  "/index.mjs",
  "/index.js",
] as const;

function walkFiles(dir: string, rootDir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (
      entry === "node_modules" ||
      entry === "dist" ||
      entry === ".output" ||
      entry === ".git"
    ) {
      continue;
    }
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walkFiles(full, rootDir, out);
    } else if (SOURCE_EXTS.some((ext) => entry.endsWith(ext))) {
      out.push(path.relative(rootDir, full).replaceAll("\\", "/"));
    }
  }
}

export function isBabelNode(value: unknown): value is BabelNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string"
  );
}

const SKIP_AST_KEYS = new Set([
  "type",
  "loc",
  "start",
  "end",
  "tokens",
  "comments",
  "extra",
  "leadingComments",
  "trailingComments",
  "innerComments",
]);

export function walkAst(
  node: BabelNode,
  visitor: (node: BabelNode, parents: readonly BabelNode[]) => void,
  parents: BabelNode[] = [],
): void {
  visitor(node, parents);
  parents.push(node);
  for (const key in node) {
    if (SKIP_AST_KEYS.has(key)) continue;
    const value = node[key];
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const item: unknown = value[i];
        if (isBabelNode(item)) walkAst(item, visitor, parents);
      }
    } else if (isBabelNode(value)) {
      walkAst(value, visitor, parents);
    }
  }
  parents.pop();
}

export function parseModuleAst(filePath: string, source: string): BabelNode {
  const isJsx =
    filePath.endsWith(".tsx") ||
    filePath.endsWith(".jsx") ||
    !filePath.endsWith(".ts");
  const parsed: unknown = babelParse(source, {
    sourceType: "unambiguous",
    errorRecovery: true,
    attachComment: false,
    plugins: isJsx ? ["typescript", "jsx"] : ["typescript"],
  });
  if (isBabelNode(parsed)) return parsed;
  return { type: "File" };
}

function isTypeOnlyImport(node: BabelNode): boolean {
  if (node.importKind === "type") return true;
  const specifiers = node.specifiers;
  if (Array.isArray(specifiers) && specifiers.length > 0) {
    return specifiers.every((s) => isBabelNode(s) && s.importKind === "type");
  }
  return false;
}

function isTypeOnlyExport(node: BabelNode): boolean {
  if (node.exportKind === "type") return true;
  const specifiers = node.specifiers;
  if (Array.isArray(specifiers) && specifiers.length > 0) {
    return specifiers.every((s) => isBabelNode(s) && s.exportKind === "type");
  }
  return false;
}

export function extractAstImportsFromNode(
  root: BabelNode,
  source?: string,
): readonly AstImport[] {
  const imports: AstImport[] = [];
  const visitNode = (node: BabelNode): void => {
    const line = node.loc?.start?.line ?? 1;
    if (
      node.type === "ImportDeclaration" &&
      isBabelNode(node.source) &&
      typeof node.source.value === "string"
    ) {
      imports.push({
        spec: node.source.value,
        line,
        isTypeOnly: isTypeOnlyImport(node),
        kind: "import",
      });
    } else if (
      (node.type === "ExportNamedDeclaration" ||
        node.type === "ExportAllDeclaration") &&
      isBabelNode(node.source) &&
      typeof node.source.value === "string"
    ) {
      imports.push({
        spec: node.source.value,
        line,
        isTypeOnly: isTypeOnlyExport(node),
        kind: "export",
      });
    } else if (
      node.type === "CallExpression" &&
      isBabelNode(node.callee) &&
      node.callee.type === "Import" &&
      Array.isArray(node.arguments) &&
      node.arguments.length >= 1
    ) {
      const first: unknown = node.arguments[0];
      if (
        isBabelNode(first) &&
        first.type === "StringLiteral" &&
        typeof first.value === "string"
      ) {
        imports.push({
          spec: first.value,
          line,
          isTypeOnly: false,
          kind: "dynamic",
        });
      }
    }
  };

  if (source !== undefined && !source.includes("import(")) {
    const program = isBabelNode(root.program) ? root.program : root;
    const body = Array.isArray(program.body) ? program.body : [];
    for (const stmt of body) {
      if (isBabelNode(stmt)) visitNode(stmt);
    }
    return imports;
  }

  walkAst(root, visitNode);
  return imports;
}

export function extractImportSpecifiers(
  source: string,
  filePath = "module.tsx",
): readonly string[] {
  const ast = parseModuleAst(filePath, source);
  return extractAstImportsFromNode(ast, source).map((item) => item.spec);
}

export function resolveImportTarget(
  fromFile: string,
  specifier: string,
  rootDir: string,
): string | null {
  let basePath: string | null = null;
  if (specifier.startsWith("@/")) {
    const isWeb = fromFile.startsWith("web/");
    basePath = path.join(
      rootDir,
      isWeb ? "web/src" : "src",
      specifier.slice(2),
    );
  } else if (specifier.startsWith(".")) {
    basePath = path.resolve(
      path.dirname(path.join(rootDir, fromFile)),
      specifier,
    );
  } else {
    return null;
  }

  for (const suffix of RESOLVE_CANDIDATES) {
    const candidate = `${basePath}${suffix}`;
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      const rel = path.relative(rootDir, candidate).replaceAll("\\", "/");
      if (!rel.startsWith("..")) return rel;
    }
  }
  return null;
}

export function buildDependencyGraph(rootDir: string): DependencyGraph {
  const allFiles: string[] = [];
  for (const root of SOURCE_ROOTS) {
    walkFiles(path.join(rootDir, root), rootDir, allFiles);
  }

  const files = new Set(allFiles);
  const importsOf = new Map<string, Set<string>>();
  const reverseImportsOf = new Map<string, Set<string>>();

  for (const file of files) {
    importsOf.set(file, new Set());
    reverseImportsOf.set(file, new Set());
  }

  for (const file of files) {
    const content = readFileSync(path.join(rootDir, file), "utf8");
    const specs = extractImportSpecifiers(content, file);
    const forward = importsOf.get(file);
    if (!forward) continue;
    for (const spec of specs) {
      const target = resolveImportTarget(file, spec, rootDir);
      if (target && files.has(target) && target !== file) {
        forward.add(target);
        const rev = reverseImportsOf.get(target);
        if (rev) rev.add(file);
      }
    }
  }

  return { files, importsOf, reverseImportsOf };
}

export function computeTransitiveImports(
  graph: DependencyGraph,
  startFiles: readonly string[],
): ReadonlySet<string> {
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const file of startFiles) {
    if (!visited.has(file)) {
      visited.add(file);
      queue.push(file);
    }
  }
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    const deps = graph.importsOf.get(current);
    if (!deps) continue;
    for (const dep of deps) {
      if (!visited.has(dep)) {
        visited.add(dep);
        queue.push(dep);
      }
    }
  }
  for (const start of startFiles) visited.delete(start);
  return visited;
}

export function computeTransitiveDependents(
  graph: DependencyGraph,
  changedFiles: readonly string[],
): ReadonlySet<string> {
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const file of changedFiles) {
    if (!visited.has(file)) {
      visited.add(file);
      queue.push(file);
    }
  }
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    const dependents = graph.reverseImportsOf.get(current);
    if (!dependents) continue;
    for (const dep of dependents) {
      if (!visited.has(dep)) {
        visited.add(dep);
        queue.push(dep);
      }
    }
  }
  return visited;
}
