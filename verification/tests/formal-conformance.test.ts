import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { verifyFormalSpecifications } from "../check-spec-conformance";
import {
  checkOpportunityLifecycleModel,
  checkSpendLedgerModel,
  checkTenantAuthzModel,
  checkWorkflowExecutionModel,
} from "../formal/model-checker";
import { creditsForProviderUsd } from "@/shared/billing";
import { hasOrgPermission } from "@/lib/org-permissions";
import { isWorkflowActive } from "@/server/lib/startWorkflow";

describe("Formal specification verification & implementation conformance", () => {
  it("verifies all 4 valid TLA+ models exhaustively and confirms all 4 defective models produce their documented counterexamples", () => {
    const report = verifyFormalSpecifications(process.cwd());
    expect(report.errors).toEqual([]);
    expect(report.ok).toBe(true);

    // Explicitly verify state-space exploration and exact counterexamples
    const spendValid = checkSpendLedgerModel(false);
    expect(spendValid.passed).toBe(true);
    expect(spendValid.statesExplored).toBeGreaterThan(20);

    const spendBuggy = checkSpendLedgerModel(true);
    expect(spendBuggy.passed).toBe(false);
    expect(spendBuggy.violatedInvariant).toBe("WithinMonthlyLimit");
    expect(spendBuggy.counterexampleTrace).toEqual([
      "Init",
      "Admit(r1)",
      "Admit(r2)",
    ]);

    const oppValid = checkOpportunityLifecycleModel(false);
    expect(oppValid.passed).toBe(true);
    expect(oppValid.statesExplored).toBeGreaterThan(15);

    const oppBuggy = checkOpportunityLifecycleModel(true);
    expect(oppBuggy.passed).toBe(false);
    expect(oppBuggy.violatedInvariant).toBe(
      "ApprovalRequiresReviewAndFreshness",
    );
    expect(oppBuggy.counterexampleTrace).toEqual(["Init", "Approve"]);

    const tenantValid = checkTenantAuthzModel(false);
    expect(tenantValid.passed).toBe(true);
    expect(tenantValid.statesExplored).toBeGreaterThan(100);

    const tenantBuggy = checkTenantAuthzModel(true);
    expect(tenantBuggy.passed).toBe(false);
    expect(tenantBuggy.violatedInvariant).toBe("NoCrossTenantAccess");
    expect(tenantBuggy.counterexampleTrace).toEqual([
      "Init",
      "AccessProject(pB1)",
    ]);

    const wfValid = checkWorkflowExecutionModel(false);
    expect(wfValid.passed).toBe(true);
    expect(wfValid.statesExplored).toBeGreaterThan(20);

    const wfBuggy = checkWorkflowExecutionModel(true);
    expect(wfBuggy.passed).toBe(false);
    expect(wfBuggy.violatedInvariant).toBe("AtMostOneActiveRun");
    expect(wfBuggy.counterexampleTrace).toEqual([
      "Init",
      "StartRun(run1)",
      "StartRun(run2)",
    ]);
  });

  it("INC-004: merged opportunities in measuring and completed states remain eligible for revert", () => {
    // Spec-to-implementation conformance check on OpportunityLifecycle.tla ConfirmRevert:
    // Both service and repository guards must permit all 4 post-PR statuses.
    const root = process.cwd();
    const revertService = readFileSync(
      path.join(root, "src/server/features/experiments/RevertService.ts"),
      "utf8",
    );
    const publishingProposals = readFileSync(
      path.join(
        root,
        "src/server/features/publishing/repositories/publishingProposals.ts",
      ),
      "utf8",
    );
    const beginExecution = readFileSync(
      path.join(
        root,
        "src/server/features/publishing/repositories/beginExecution.ts",
      ),
      "utf8",
    );

    const prepareStart = revertService.indexOf("async function prepare(");
    const prepareEnd = revertService.indexOf(
      "async function confirmDeployed(",
      prepareStart,
    );
    expect(prepareStart).toBeGreaterThan(-1);
    expect(prepareEnd).toBeGreaterThan(prepareStart);
    const prepareBody = revertService.slice(prepareStart, prepareEnd);
    const guardMatch = /!\[([^\]]+)\]\.includes\(\s*opportunity\.status/.exec(
      prepareBody,
    );
    expect(guardMatch?.[1]).toBeDefined();

    const requiredStatuses = [
      '"in_progress"',
      '"implemented"',
      '"measuring"',
      '"completed"',
    ];
    for (const status of requiredStatuses) {
      expect(guardMatch?.[1]).toContain(status);
      expect(publishingProposals).toContain(status);
      expect(beginExecution).toContain(status);
    }

    // Forbidden: pre-approval statuses must never be revertible
    expect(guardMatch?.[1]).not.toContain('"discovered"');
    expect(guardMatch?.[1]).not.toContain('"rejected"');
  });

  it("conforms SpendLedger, TenantAuthz, and WorkflowExecution runtime helpers to modeled invariants", () => {
    // SpendLedger: zero-cost yields 0 credits; positive rawUsd yields positive integer credits
    expect(creditsForProviderUsd(0)).toBe(0);
    expect(creditsForProviderUsd(0.001)).toBeGreaterThan(0);

    // TenantAuthz: HasAccessAll matches owner/admin/admin,approver only
    expect(hasOrgPermission("owner", { project: ["accessAll"] })).toBe(true);
    expect(hasOrgPermission("admin", { project: ["accessAll"] })).toBe(true);
    expect(hasOrgPermission("admin,approver", { project: ["accessAll"] })).toBe(
      true,
    );
    expect(hasOrgPermission("member", { project: ["accessAll"] })).toBe(false);
    expect(
      hasOrgPermission("member,approver", { project: ["accessAll"] }),
    ).toBe(false);

    // WorkflowExecution: active vs terminal statuses match modeled partition
    for (const active of [
      "queued",
      "running",
      "paused",
      "waiting",
      "waitingForPause",
    ] as const) {
      expect(isWorkflowActive({ status: active })).toBe(true);
    }
    for (const terminal of ["complete", "errored", "terminated"] as const) {
      expect(isWorkflowActive({ status: terminal })).toBe(false);
    }
  });
});
