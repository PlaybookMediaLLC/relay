import { isBabelNode, walkAst, type BabelNode } from "../dependency-graph";

export function nodeLine(node: BabelNode): number {
  return node.loc?.start?.line ?? 1;
}

export function sliceText(source: string, node: BabelNode): string {
  if (typeof node.start === "number" && typeof node.end === "number") {
    return source.slice(node.start, node.end);
  }
  return "";
}

export function identName(node: unknown): string | null {
  if (
    isBabelNode(node) &&
    node.type === "Identifier" &&
    typeof node.name === "string"
  ) {
    return node.name;
  }
  return null;
}

export function collectLocalAliases(
  ast: BabelNode,
  originalNames: readonly string[],
): Set<string> {
  const wanted = new Set(originalNames);
  const aliases = new Set<string>(originalNames);
  const program = isBabelNode(ast.program) ? ast.program : ast;
  const body = Array.isArray(program.body) ? program.body : [];
  for (const stmt of body) {
    if (!isBabelNode(stmt) || stmt.type !== "ImportDeclaration") continue;
    if (!Array.isArray(stmt.specifiers)) continue;
    for (const spec of stmt.specifiers) {
      if (!isBabelNode(spec) || spec.type !== "ImportSpecifier") continue;
      const imported = identName(spec.imported);
      const local = identName(spec.local);
      if (imported && wanted.has(imported) && local) aliases.add(local);
    }
  }
  return aliases;
}

export function containsOriginIdent(node: BabelNode): boolean {
  let found = false;
  walkAst(node, (n) => {
    if (found) return;
    if (
      n.type === "Identifier" &&
      typeof n.name === "string" &&
      /origin/i.test(n.name)
    ) {
      found = true;
    }
  });
  return found;
}

export function outermostCallChainText(
  parents: readonly BabelNode[],
  node: BabelNode,
  source: string,
): string {
  let top = node;
  for (let i = parents.length - 1; i >= 0; i--) {
    const p = parents[i];
    if (!p) break;
    if (p.type === "MemberExpression" || p.type === "CallExpression") {
      top = p;
    } else {
      break;
    }
  }
  return sliceText(source, top);
}

const FN_NODE_TYPES = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  "ObjectMethod",
  "ClassMethod",
]);

export function enclosingFunctionSource(
  parents: readonly BabelNode[],
  source: string,
): string {
  for (let i = parents.length - 1; i >= 0; i -= 1) {
    const parent = parents[i];
    if (!parent || !FN_NODE_TYPES.has(parent.type)) continue;
    const grand = parents[i - 1];
    if (
      (parent.type === "ArrowFunctionExpression" ||
        parent.type === "FunctionExpression") &&
      grand?.type === "CallExpression"
    ) {
      continue;
    }
    return sliceText(source, parent);
  }
  return source;
}
