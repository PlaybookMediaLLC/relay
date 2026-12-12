import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runEngineeringEvals } from "../evals/engineering/run-evals";
import {
  verifyNoExpiredWorkspaceExclusions,
  verifyPinnedWorkflowActions,
} from "../lib/supply-chain-hygiene";

describe("Engineering eval suite & supply-chain hygiene guards", () => {
  it("passes all 16 engineering eval benchmarks across all 5 categories", () => {
    const report = runEngineeringEvals(process.cwd());
    const failed = report.results.filter((r) => !r.passed);
    expect(failed).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.totalCount).toBe(16);
  });

  it("verifies zero unpinned workflow actions and zero expired workspace exclusions in the repo", () => {
    expect(verifyPinnedWorkflowActions(process.cwd())).toEqual([]);
    expect(verifyNoExpiredWorkspaceExclusions(process.cwd())).toEqual([]);
  });

  it("catches unpinned @v4 workflow actions and expired TEMPORARY workspace exclusions", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "relay-supply-chain-"));
    try {
      mkdirSync(path.join(dir, ".github/workflows"), { recursive: true });
      writeFileSync(
        path.join(dir, ".github/workflows/test.yml"),
        "steps:\n  - uses: actions/checkout@v4\n  - uses: ./local/action\n",
      );
      writeFileSync(
        path.join(dir, "pnpm-workspace.yaml"),
        'minimumReleaseAgeExclude:\n  # TEMPORARY (remove after 2026-01-01): old fix\n  - "pkg@1.0.0"\n',
      );

      const actionIssues = verifyPinnedWorkflowActions(dir);
      expect(actionIssues).toHaveLength(1);
      expect(actionIssues[0]?.code).toBe("UNPINNED_WORKFLOW_ACTION");

      const wsIssues = verifyNoExpiredWorkspaceExclusions(dir, "2026-12-08");
      expect(wsIssues).toHaveLength(1);
      expect(wsIssues[0]?.code).toBe("EXPIRED_WORKSPACE_EXCLUSION");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
