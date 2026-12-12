import { describe, expect, it } from "vitest";
import { checkSourceFile, enforceArchitecture } from "../enforce-architecture";

describe("Executable architectural law enforcement (ADR-001, ADR-002, ADR-006, ADR-007, ADR-009, ADR-013)", () => {
  it("passes across the entire live Relay production codebase with zero violations", () => {
    const result = enforceArchitecture(process.cwd());
    expect(result.violations).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.filesScanned).toBeGreaterThan(500);
  }, 45_000);

  it("rejects every prohibited architectural pattern with ADR ID and remediation", () => {
    // ADR-001: duplicate hexBytes
    expect(
      checkSourceFile(
        "src/server/features/demo/auth.ts",
        "function hexBytes(hex: string) { return new Uint8Array(); }",
      ).map((v) => v.rule),
    ).toContain("ADR-001/no-duplicate-hex-bytes");

    // ADR-001: duplicate workflow active list
    expect(
      checkSourceFile(
        "src/server/features/demo/svc.ts",
        'const active = ["queued", "running", "paused", "waiting", "waitingForPause"].includes(s);',
      ).map((v) => v.rule),
    ).toContain("ADR-001/no-duplicate-workflow-active");

    // ADR-001: duplicate creditsForProviderUsd
    expect(
      checkSourceFile(
        "src/server/features/demo/price.ts",
        "export function creditsForProviderUsd(x: number) { return Math.ceil(x * 1280); }",
      ).map((v) => v.rule),
    ).toContain("ADR-001/no-duplicate-credit-formula");

    // ADR-002: src/shared importing @/server
    expect(
      checkSourceFile(
        "src/shared/bad.ts",
        'import { db } from "@/db";\nexport const x = db;',
      ).map((v) => v.rule),
    ).toContain("ADR-002/shared-purity");

    // ADR-002: src/server importing @/client
    expect(
      checkSourceFile(
        "src/server/features/demo/render.ts",
        'import { formatRelativeTime } from "@/client/lib/relative-time";',
      ).map((v) => v.rule),
    ).toContain("ADR-002/server-no-client");

    // ADR-002: src/client runtime-importing @/server
    expect(
      checkSourceFile(
        "src/client/features/demo/Widget.tsx",
        'import { ProjectService } from "@/server/features/projects/services/ProjectService";',
      ).map((v) => v.rule),
    ).toContain("ADR-002/client-no-server-runtime");

    // ADR-002: new serverFunction importing @/db directly
    expect(
      checkSourceFile(
        "src/serverFunctions/newFeature.ts",
        'import { db } from "@/db";\nexport const run = () => db;',
      ).map((v) => v.rule),
    ).toContain("ADR-002/server-functions-no-direct-db");

    // ADR-006: direct db.batch outside runBatch.ts
    expect(
      checkSourceFile(
        "src/server/features/demo/repo.ts",
        "await db.batch([stmt1, stmt2]);",
      ).map((v) => v.rule),
    ).toContain("ADR-006/no-raw-db-batch");

    // ADR-006: raw step.do inside Workflow
    expect(
      checkSourceFile(
        "src/server/workflows/NewWorkflow.ts",
        'await step.do("raw-step", async () => 1);',
      ).map((v) => v.rule),
    ).toContain("ADR-006/no-raw-step-do");

    // ADR-007: project-scoped MCP tool missing withMcpProjectAuth
    expect(
      checkSourceFile(
        "src/server/mcp/tools/unprotected-tool.ts",
        "export const tool = { handler: async ({ projectId }: { projectId: string }) => projectId };",
      ).map((v) => v.rule),
    ).toContain("ADR-007/mcp-project-auth");

    // ADR-009: direct createOpenRouter instantiation
    expect(
      checkSourceFile(
        "src/server/features/demo/ai.ts",
        "const client = createOpenRouter({ apiKey: 'sk' });",
      ).map((v) => v.rule),
    ).toContain("ADR-009/no-direct-openrouter");

    // ADR-013: prefix-matched origin check
    expect(
      checkSourceFile(
        "src/server/lib/newScraper.ts",
        "if (resolved.startsWith(origin)) return true;",
      ).map((v) => v.rule),
    ).toContain("ADR-013/no-prefix-origin-check");
  });

  it("blocks AST bypasses: relative imports, dynamic imports, aliases, engineStep.do, unguarded serverFn, per-tool MCP auth, asChild, and I-prefix interfaces", () => {
    // Relative import bypassing src/shared purity
    expect(
      checkSourceFile(
        "src/shared/leak.ts",
        'import { db } from "../db";\nexport const x = db;',
      ).map((v) => v.rule),
    ).toContain("ADR-002/shared-purity");

    // Dynamic import bypassing client -> server boundary
    expect(
      checkSourceFile(
        "src/client/features/demo/Dyn.tsx",
        'export const load = () => import("@/server/billing/spendLedger");',
      ).map((v) => v.rule),
    ).toContain("ADR-002/client-no-server-runtime");

    // Re-export bypassing serverFunction -> db boundary
    expect(
      checkSourceFile(
        "src/serverFunctions/reexportDb.ts",
        'export { db } from "../db";',
      ).map((v) => v.rule),
    ).toContain("ADR-002/server-functions-no-direct-db");

    // ADR-007/server-function-auth: createServerFn without .middleware(...)
    expect(
      checkSourceFile(
        "src/serverFunctions/unprotected.ts",
        'export const fn = createServerFn({ method: "POST" }).handler(async () => 1);',
      ).map((v) => v.rule),
    ).toContain("ADR-007/server-function-auth");

    // ADR-007/mcp-project-auth per-tool check (one wrapped, second unguarded)
    expect(
      checkSourceFile(
        "src/server/mcp/tools/multi.ts",
        `export const t1 = { handler: ({ projectId }: { projectId: string }) => withMcpProjectAuth(projectId, async () => 1) };
         export const t2 = { handler: async ({ projectId }: { projectId: string }) => projectId };`,
      ).map((v) => v.rule),
    ).toContain("ADR-007/mcp-project-auth");

    // ADR-007/mcp-instrumented-handler: raw server.registerTool outside server.ts
    expect(
      checkSourceFile(
        "src/server/mcp/tools/raw-reg.ts",
        'server.registerTool("raw", {}, async () => ({}));',
      ).map((v) => v.rule),
    ).toContain("ADR-007/mcp-instrumented-handler");

    // ADR-006: engineStep.do inside WorkflowEntrypoint outside src/server/workflows/
    expect(
      checkSourceFile(
        "src/server/features/seo-checks/CustomWorkflow.ts",
        `export class CustomWorkflow extends WorkflowEntrypoint {
           async run(event: unknown, engineStep: { do: Function }) {
             await engineStep.do("raw", async () => 1);
           }
         }`,
      ).map((v) => v.rule),
    ).toContain("ADR-006/no-raw-step-do");

    // ADR-009: aliased createOpenRouter bypass
    expect(
      checkSourceFile(
        "src/server/features/demo/aliased.ts",
        'import { createOpenRouter as makeOr } from "@openrouter/ai-sdk-provider";\nexport const c = makeOr({});',
      ).map((v) => v.rule),
    ).toContain("ADR-009/no-direct-openrouter");

    // ADR-009: unguarded autumn.customers.get in billing
    expect(
      checkSourceFile(
        "src/server/billing/unguarded.ts",
        'export const get = () => autumn.customers.get({ customerId: "org_1" });',
      ).map((v) => v.rule),
    ).toContain("ADR-009/autumn-customer-guard");

    // ADR-013: .startsWith(baseOrigin) bypass
    expect(
      checkSourceFile(
        "src/server/lib/originLeak.ts",
        "export const ok = (u: string, baseOrigin: string) => u.startsWith(baseOrigin);",
      ).map((v) => v.rule),
    ).toContain("ADR-013/no-prefix-origin-check");

    // AGENTS: Base UI forbids Radix asChild
    expect(
      checkSourceFile(
        "src/client/components/BadButton.tsx",
        "export const Bad = () => <DialogTrigger asChild><button /></DialogTrigger>;",
      ).map((v) => v.rule),
    ).toContain("AGENTS/no-radix-aschild");

    // AGENTS: No I-prefix interfaces
    expect(
      checkSourceFile(
        "src/server/features/demo/types.ts",
        "export interface IProjectRepo { get(): void; }",
      ).map((v) => v.rule),
    ).toContain("AGENTS/no-i-prefix-interface");
  });

  it("allows type-only client imports from @/server and canonical implementations", () => {
    expect(
      checkSourceFile(
        "src/client/features/demo/Types.tsx",
        'import type { PlanSummary } from "@/server/billing/billing-account";',
      ),
    ).toEqual([]);
    expect(
      checkSourceFile(
        "src/server/lib/cryptoHex.ts",
        "export function hexBytes(hex: string) { return new Uint8Array(); }",
      ),
    ).toEqual([]);
  });
});
