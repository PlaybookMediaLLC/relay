import type { ArchitectureViolation } from "../enforce-architecture";
import { isBabelNode, walkAst, type BabelNode } from "../dependency-graph";
import {
  collectLocalAliases,
  containsOriginIdent,
  enclosingFunctionSource,
  identName,
  nodeLine,
  outermostCallChainText,
  sliceText,
} from "./arch-ast-helpers";

const PUBLIC_SERVER_FN_FILES = new Set([
  "src/serverFunctions/stripe-projects.ts",
]);

const LEGACY_DIRECT_OPENROUTER = new Set([
  "src/server/lib/openrouter.ts",
  "src/server/features/support/supportEmbeddings.ts",
]);

const WORKFLOW_STEP_HELPERS = new Set([
  "src/server/workflows/pgStep.ts",
  "src/server/workflows/yieldingStep.ts",
]);

const AUTUMN_GUARD_SKIP_FILES = new Set([
  "src/server/billing/auto-reload-status.ts",
]);

const WORKFLOW_ACTIVE_STATUSES = new Set([
  "queued",
  "running",
  "paused",
  "waiting",
  "waitingForPause",
]);

function checkDuplicateDeclName(
  file: string,
  name: string,
  node: BabelNode,
  violations: ArchitectureViolation[],
): void {
  if (name === "hexBytes" && file !== "src/server/lib/cryptoHex.ts") {
    violations.push({
      adr: "ADR-001",
      rule: "ADR-001/no-duplicate-hex-bytes",
      file,
      line: nodeLine(node),
      reason: "Duplicate local hexBytes helper detected",
      remediation: 'Import canonical `hexBytes` from "@/server/lib/cryptoHex".',
    });
  }
  if (
    name === "selectedValues" &&
    file !== "src/server/features/publishing/repositories/publishingSql.ts"
  ) {
    violations.push({
      adr: "ADR-001",
      rule: "ADR-001/no-duplicate-selected-values",
      file,
      line: nodeLine(node),
      reason: "Duplicate local selectedValues SQL helper detected",
      remediation:
        'Import canonical `selectedValues` from "@/server/features/publishing/repositories/publishingSql".',
    });
  }
  if (name === "creditsForProviderUsd" && file !== "src/shared/billing.ts") {
    violations.push({
      adr: "ADR-001",
      rule: "ADR-001/no-duplicate-credit-formula",
      file,
      line: nodeLine(node),
      reason: "Duplicate creditsForProviderUsd billing formula detected",
      remediation:
        'Import canonical `creditsForProviderUsd` from "@/shared/billing".',
    });
  }
}

function checkWorkflowClassRule(
  file: string,
  node: BabelNode,
  source: string,
  violations: ArchitectureViolation[],
): void {
  if (
    node.type !== "ClassDeclaration" ||
    WORKFLOW_STEP_HELPERS.has(file) ||
    !isBabelNode(node.superClass) ||
    !sliceText(source, node.superClass).includes("WorkflowEntrypoint") ||
    !isBabelNode(node.body) ||
    !Array.isArray(node.body.body)
  ) {
    return;
  }

  for (const member of node.body.body) {
    if (
      !isBabelNode(member) ||
      member.type !== "ClassMethod" ||
      identName(member.key) !== "run" ||
      !Array.isArray(member.params) ||
      member.params.length < 2 ||
      !isBabelNode(member.body)
    ) {
      continue;
    }
    const stepName = identName(member.params[1]) ?? "step";
    walkAst(member.body, (inner) => {
      if (
        inner.type === "CallExpression" &&
        isBabelNode(inner.callee) &&
        inner.callee.type === "MemberExpression" &&
        identName(inner.callee.object) === stepName &&
        identName(inner.callee.property) === "do"
      ) {
        violations.push({
          adr: "ADR-006",
          rule: "ADR-006/no-raw-step-do",
          file,
          line: nodeLine(inner),
          reason: `Raw Workflow ${stepName}.do() bypasses pgStep Postgres client scoping`,
          remediation:
            'Execute Workflow steps through `pgStep` from "@/server/workflows/pgStep".',
        });
      }
    });
  }
}

interface CallRuleContext {
  readonly file: string;
  readonly source: string;
  readonly openRouterAliases: ReadonlySet<string>;
  readonly dbAliases: ReadonlySet<string>;
}

function checkMemberCallRules(
  ctx: CallRuleContext,
  node: BabelNode,
  callee: BabelNode,
  parents: readonly BabelNode[],
  violations: ArchitectureViolation[],
): void {
  const { file, source, dbAliases } = ctx;
  const propName = identName(callee.property);
  const objNode = isBabelNode(callee.object) ? callee.object : null;
  const objIdent = identName(objNode);
  const objText = objNode ? sliceText(source, objNode) : "";

  if (
    file !== "src/db/runBatch.ts" &&
    propName === "batch" &&
    ((objIdent && dbAliases.has(objIdent)) || objText === "env.DB")
  ) {
    violations.push({
      adr: "ADR-006",
      rule: "ADR-006/no-raw-db-batch",
      file,
      line: nodeLine(node),
      reason: "Direct database .batch() call bypasses dual-dialect runBatch",
      remediation: 'Use `runBatch` or `executeInBatches` from "@/db/runBatch".',
    });
  }

  if (
    file.startsWith("src/server/workflows/") &&
    !WORKFLOW_STEP_HELPERS.has(file) &&
    propName === "do" &&
    (objIdent === "step" || objIdent === "engineStep")
  ) {
    const line = nodeLine(node);
    if (
      !violations.some(
        (v) => v.rule === "ADR-006/no-raw-step-do" && v.line === line,
      )
    ) {
      violations.push({
        adr: "ADR-006",
        rule: "ADR-006/no-raw-step-do",
        file,
        line,
        reason: `Raw Workflow ${objIdent}.do() bypasses pgStep Postgres client scoping`,
        remediation:
          'Execute Workflow steps through `pgStep` from "@/server/workflows/pgStep".',
      });
    }
  }

  if (
    file.startsWith("src/server/mcp/") &&
    file !== "src/server/mcp/server.ts" &&
    (propName === "registerTool" || propName === "tool")
  ) {
    violations.push({
      adr: "ADR-007",
      rule: "ADR-007/mcp-instrumented-handler",
      file,
      line: nodeLine(node),
      reason: `Raw MCP tool registration via .${propName}() bypasses instrumentMcpToolHandler`,
      remediation:
        "Register MCP tools through src/server/mcp/server.ts and instrumentMcpToolHandler.",
    });
  }

  if (
    (file.startsWith("src/server/billing/") ||
      file.startsWith("src/server/account-deletion/")) &&
    !AUTUMN_GUARD_SKIP_FILES.has(file) &&
    (propName === "get" || propName === "getOrCreate") &&
    objText.endsWith("autumn.customers")
  ) {
    const insideGuard = parents.some(
      (p) =>
        p.type === "CallExpression" &&
        identName(p.callee) === "assertAutumnCustomerPresent",
    );
    const scopeText = enclosingFunctionSource(parents, source);
    if (!insideGuard && !scopeText.includes("assertAutumnCustomerPresent(")) {
      violations.push({
        adr: "ADR-009",
        rule: "ADR-009/autumn-customer-guard",
        file,
        line: nodeLine(node),
        reason: `autumn.customers.${propName}() lacks assertAutumnCustomerPresent outage guard`,
        remediation:
          'Wrap the returned customer with `assertAutumnCustomerPresent` from "@/server/billing/autumnErrors".',
      });
    }
  }

  if (
    propName === "startsWith" &&
    Array.isArray(node.arguments) &&
    node.arguments.length >= 1 &&
    isBabelNode(node.arguments[0]) &&
    containsOriginIdent(node.arguments[0])
  ) {
    violations.push({
      adr: "ADR-013",
      rule: "ADR-013/no-prefix-origin-check",
      file,
      line: nodeLine(node),
      reason: `Origin check uses .startsWith(${sliceText(source, node.arguments[0])}), which is vulnerable to host-prefix confusion (https://example.com.evil.com)`,
      remediation:
        "Parse with `new URL(...)` and compare `parsed.origin === origin` or use `isSameOrigin`.",
    });
  }
}

function checkCallExpressionRules(
  ctx: CallRuleContext,
  node: BabelNode,
  parents: readonly BabelNode[],
  violations: ArchitectureViolation[],
): void {
  if (!isBabelNode(node.callee)) return;
  const calleeIdent = identName(node.callee);

  if (
    !LEGACY_DIRECT_OPENROUTER.has(ctx.file) &&
    calleeIdent &&
    ctx.openRouterAliases.has(calleeIdent)
  ) {
    violations.push({
      adr: "ADR-009",
      rule: "ADR-009/no-direct-openrouter",
      file: ctx.file,
      line: nodeLine(node),
      reason:
        "Direct createOpenRouter instantiation bypasses canonical provider access and metering seam",
      remediation:
        'Use `requireOpenRouterAccess` / canonical OpenRouter helper from "@/server/lib/openrouter".',
    });
  }

  if (
    ctx.file.startsWith("src/serverFunctions/") &&
    ctx.file !== "src/serverFunctions/middleware.ts" &&
    !PUBLIC_SERVER_FN_FILES.has(ctx.file) &&
    calleeIdent === "createServerFn"
  ) {
    const chainText = outermostCallChainText(parents, node, ctx.source);
    if (!chainText.includes(".middleware(")) {
      violations.push({
        adr: "ADR-007",
        rule: "ADR-007/server-function-auth",
        file: ctx.file,
        line: nodeLine(node),
        reason:
          "createServerFn does not establish an explicit authorization middleware chain",
        remediation:
          "Chain `.middleware([requireProjectContext])` or `.middleware([requireAuthenticatedContext])` (or document a public allowlist exception).",
      });
    }
  }

  if (node.callee.type === "MemberExpression") {
    checkMemberCallRules(ctx, node, node.callee, parents, violations);
  }
}

export function checkAstSemanticRules(
  file: string,
  ast: BabelNode,
  source: string,
): ArchitectureViolation[] {
  const violations: ArchitectureViolation[] = [];
  const openRouterAliases = collectLocalAliases(ast, ["createOpenRouter"]);
  const dbAliases = collectLocalAliases(ast, ["db", "d1Db", "pgDb"]);
  const callCtx: CallRuleContext = {
    file,
    source,
    openRouterAliases,
    dbAliases,
  };

  walkAst(ast, (node, parents) => {
    if (node.type === "VariableDeclarator") {
      const id = identName(node.id);
      const init = identName(node.init);
      if (id && init && dbAliases.has(init)) dbAliases.add(id);
      if (id) checkDuplicateDeclName(file, id, node, violations);
    }

    if (node.type === "FunctionDeclaration") {
      const id = identName(node.id);
      if (id) checkDuplicateDeclName(file, id, node, violations);
    }

    if (
      file !== "src/server/lib/startWorkflow.ts" &&
      node.type === "ArrayExpression" &&
      Array.isArray(node.elements) &&
      node.elements.length === WORKFLOW_ACTIVE_STATUSES.size
    ) {
      const literals = node.elements
        .filter(
          (el): el is BabelNode =>
            isBabelNode(el) && el.type === "StringLiteral",
        )
        .map((el) => (typeof el.value === "string" ? el.value : ""));
      if (
        literals.length === WORKFLOW_ACTIVE_STATUSES.size &&
        literals.every((v) => WORKFLOW_ACTIVE_STATUSES.has(v))
      ) {
        violations.push({
          adr: "ADR-001",
          rule: "ADR-001/no-duplicate-workflow-active",
          file,
          line: nodeLine(node),
          reason: "Duplicate active Cloudflare Workflow status list detected",
          remediation:
            'Import canonical `isWorkflowActive` from "@/server/lib/startWorkflow".',
        });
      }
    }

    if (node.type === "TSInterfaceDeclaration") {
      const id = identName(node.id);
      if (id && /^I[A-Z]/.test(id)) {
        violations.push({
          adr: "ADR-002",
          rule: "AGENTS/no-i-prefix-interface",
          file,
          line: nodeLine(node),
          reason: `Interface "${id}" uses banned "I" prefix`,
          remediation: "Drop the `I` prefix per AGENTS.md naming conventions.",
        });
      }
    }

    if (
      (file.startsWith("src/client/") || file.startsWith("src/routes/")) &&
      node.type === "JSXAttribute" &&
      isBabelNode(node.name) &&
      node.name.type === "JSXIdentifier" &&
      node.name.name === "asChild"
    ) {
      violations.push({
        adr: "ADR-002",
        rule: "AGENTS/no-radix-aschild",
        file,
        line: nodeLine(node),
        reason: "JSX uses Radix `asChild` prop on Base UI components",
        remediation:
          "Compose Base UI primitives with the `render` prop instead of `asChild`.",
      });
    }

    checkWorkflowClassRule(file, node, source, violations);

    if (node.type === "CallExpression") {
      checkCallExpressionRules(callCtx, node, parents, violations);
    }
  });

  return violations;
}
