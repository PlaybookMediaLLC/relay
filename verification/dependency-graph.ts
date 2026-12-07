import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Static TypeScript / JavaScript module dependency graph builder.
 *
 * Scans `src/`, `web/src/`, `trigger/`, and `scripts/` to build both forward
 * dependencies (`importsOf`) and reverse transitive dependents (`dependentsOf`).
 * Used by the golden path registry validator, change-impact analysis engine,
 * architectural enforcer, and quality dashboard.
 */

export interface DependencyGraph {
  readonly files: ReadonlySet<string>;
  readonly importsOf: ReadonlyMap<string, ReadonlySet<string>>;
  readonly reverseImportsOf: ReadonlyMap<string, ReadonlySet<string>>;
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

const IMPORT_PATTERN =
  /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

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

export function extractImportSpecifiers(source: string): readonly string[] {
  const specs: string[] = [];
  for (const match of source.matchAll(IMPORT_PATTERN)) {
    const spec = match[1] ?? match[2];
    if (spec) specs.push(spec);
  }
  return specs;
}

function resolveImportTarget(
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
    const specs = extractImportSpecifiers(content);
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
