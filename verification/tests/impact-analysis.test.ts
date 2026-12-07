import { describe, expect, it } from "vitest";
import { buildDependencyGraph } from "../dependency-graph";
import { analyzeChangeImpact } from "../impact-analysis";

describe("Change-impact analysis engine & tiered CI selection", () => {
  const root = process.cwd();
  const graph = buildDependencyGraph(root);

  it("keeps unrelated documentation changes fast at Tier 0 without triggering heavy builds", () => {
    const report = analyzeChangeImpact(
      root,
      ["docs/maintainers/README.md"],
      graph,
    );
    expect(report.tier).toBe(0);
    expect(report.affectedGoldenPaths).toEqual([]);
    expect(report.ciJobs.app).toBe(false);
    expect(report.ciJobs.website).toBe(false);
    expect(report.ciJobs.docker).toBe(false);
    expect(report.ciJobs.standalone_image).toBe(false);
    expect(report.runFormalCheck).toBe(false);
    expect(report.runIntegrityCheck).toBe(true);
  });

  it("selects all transitively affected golden paths, invariants, and formal specs when a shared dependency changes", () => {
    const report = analyzeChangeImpact(root, ["src/shared/billing.ts"], graph);
    expect(report.tier).toBe(2);
    expect(report.affectedGoldenPaths).toContain("GP-06");
    expect(report.affectedGoldenPaths).toContain("GP-07");
    expect(report.affectedGoldenPaths).toContain("GP-12");
    expect(report.affectedInvariants).toContain("INV-05");
    expect(report.affectedSpecs).toContain("SpendLedger");
    expect(report.ciJobs.app).toBe(true);
    expect(report.ciJobs.website).toBe(true);
    expect(report.runFormalCheck).toBe(true);
  });

  it("selects the website CI job when web-imported src/client/features/ai-mcp files change", () => {
    const report = analyzeChangeImpact(
      root,
      ["src/client/features/ai-mcp/agentSetupPrompt.ts"],
      graph,
    );
    expect(report.ciJobs.website).toBe(true);
  });

  it("fails closed to Tier 3 full regression on critical infrastructure, verification control plane, or unmapped files", () => {
    const infra = analyzeChangeImpact(root, ["package.json"], graph);
    expect(infra.tier).toBe(3);
    expect(infra.failClosedReason).not.toBeNull();
    expect(infra.affectedGoldenPaths.length).toBeGreaterThanOrEqual(14);
    expect(infra.ciJobs.docker).toBe(true);

    const agents = analyzeChangeImpact(root, ["AGENTS.md"], graph);
    expect(agents.tier).toBe(3);
    expect(agents.runIntegrityCheck).toBe(true);

    const empty = analyzeChangeImpact(root, [], graph);
    expect(empty.tier).toBe(3);
    expect(empty.failClosedReason).not.toBeNull();
  });
});
