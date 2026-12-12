import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { db } from "@/db";
import { organization, projects, spendLedger, spendLimits } from "@/db/schema";
import { hasOrgPermission } from "@/lib/org-permissions";
import { admitSpend } from "@/server/billing/spendAdmission";
import {
  attachHolds,
  closeSpend,
  recordSettlement,
} from "@/server/billing/spendLedger";
import { RevertService } from "@/server/features/experiments/RevertService";
import { gitBlobHash } from "@/server/features/publishing/proposalFingerprint";
import type * as PublishingAccess from "@/server/features/publishing/publishingAccess";
import { isWorkflowActive } from "@/server/lib/startWorkflow";
import { creditsForProviderUsd } from "@/shared/billing";
import { verifyFormalSpecifications } from "../check-spec-conformance";
import {
  checkOpportunityLifecycleModel,
  checkSpendLedgerModel,
  checkTenantAuthzModel,
  checkWorkflowExecutionModel,
} from "../formal/model-checker";
import {
  validateOpportunityLifecycleTrace,
  validateSpendLedgerTrace,
} from "../formal/trace-validator";

const database = await vi.hoisted(async () => {
  const { createExperimentTestDatabase } =
    await import("@/server/features/experiments/repositories/experimentTestDb");
  return createExperimentTestDatabase();
});

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  limit: vi.fn(),
  getExperiment: vi.fn(),
  getOpportunityDetail: vi.fn(),
  getConnection: vi.fn(),
  saveProposal: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    DATABASE_PROVIDER: database.isPostgres ? "postgres" : "d1",
    PAID_ACTION_RATE_LIMIT: { limit: mocks.limit },
  },
}));
vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: async () => false,
}));
vi.mock("@/db", () => ({ db: database.db }));
vi.mock("@/db/d1/client", () => ({ d1Db: database.db }));
vi.mock("@/db/pg/client", () => ({ pgDb: database.db }));
vi.mock("@/server/billing/subscription", () => ({
  reserveUsageCredits: mocks.reserve,
}));

const PAGE_SOURCE = `export const metadata = { description: 'New pricing copy' };\n`;

vi.mock("@/server/features/publishing/publishingAccess", async (actual) => ({
  ...(await actual<typeof PublishingAccess>()),
  authorizePublishing: vi.fn(),
  withPublishingClaim: (
    _context: unknown,
    _projectId: string,
    run: (claim: string, signal: AbortSignal) => unknown,
  ) => run("claim-1", new AbortController().signal),
  connectedGithub: () => ({
    getRepository: async () => ({
      id: "repo-1",
      archived: false,
      canPush: true,
    }),
    getRef: async () => ({ sha: "c".repeat(40) }),
    readFile: async (filePath: string) => {
      const source =
        filePath === "package.json"
          ? '{"dependencies":{"next":"15.4.0"}}'
          : PAGE_SOURCE;
      return { source, blobSha: await gitBlobHash(source) };
    },
  }),
}));
vi.mock(
  "@/server/features/publishing/repositories/PublishingRepository",
  () => ({
    PublishingRepository: {
      getConnection: mocks.getConnection,
      saveProposal: mocks.saveProposal,
    },
  }),
);
vi.mock(
  "@/server/features/opportunities/repositories/OpportunityRepository",
  () => ({
    OpportunityRepository: { getDetail: mocks.getOpportunityDetail },
  }),
);
vi.mock(
  "@/server/features/experiments/repositories/ExperimentRepository",
  () => ({
    ExperimentRepository: { get: mocks.getExperiment },
  }),
);

beforeAll(() => database.prepare());
afterAll(() => database.close());

beforeEach(() => {
  mocks.limit.mockResolvedValue({ success: true });
  mocks.reserve.mockResolvedValue({ ok: true });
  mocks.getExperiment.mockResolvedValue({
    experiment: { pullRequestState: "merged" },
    latestRun: null,
    publishing: {
      connection: { repositoryId: "repo-1" },
      proposal: {
        id: "proposal-1",
        changeKind: "metadata",
        opportunityId: "opportunity-1",
        filePath: "app/pricing/page.tsx",
        targetUrl: "https://example.com/pricing",
        descriptionBefore: "Old pricing copy",
        descriptionAfter: "New pricing copy",
        titleBefore: null,
        titleAfter: null,
        canonicalBefore: null,
        canonicalAfter: null,
        robotsBefore: null,
        robotsAfter: null,
        revertsProposalId: null,
        draftId: null,
      },
    },
  });
  mocks.getConnection.mockResolvedValue({
    id: "connection-1",
    repositoryId: "repo-1",
    baseBranch: "main",
    rootDirectory: "",
  });
  mocks.saveProposal.mockResolvedValue(true);
});

function oppStep(
  action: string,
  status: string,
  prMerged: boolean,
  checkpointSeq: number,
) {
  return JSON.stringify({
    action,
    status,
    evidenceFresh: true,
    prMerged,
    checkpointSeq,
  });
}

describe("Formal specification verification & implementation conformance", () => {
  it("verifies all 4 valid TLA+ models exhaustively (TS BFS + real TLC when available) and confirms all 4 defective models produce their documented counterexamples", () => {
    const report = verifyFormalSpecifications(process.cwd());
    expect(report.errors).toEqual([]);
    expect(report.ok).toBe(true);
    if (report.tlc.available) {
      expect(report.tlc.ok).toBe(true);
      expect(report.tlc.outcomes.length).toBe(10);
    }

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
  }, 60_000);

  it("INC-004: merged opportunities in measuring and completed states remain eligible for revert", async () => {
    const context = {
      organizationId: "org-1",
      userId: "user-1",
      role: "owner",
    };
    const input = { projectId: "project-1", experimentId: "experiment-1" };

    for (const allowedStatus of [
      "in_progress",
      "implemented",
      "measuring",
      "completed",
    ] as const) {
      mocks.getOpportunityDetail.mockResolvedValue({
        opportunity: {
          id: "opportunity-1",
          status: allowedStatus,
          version: 4,
          evidenceRunId: "run-1",
        },
      });
      const res = await RevertService.prepare(context, input);
      expect(res.ok, `Expected ${allowedStatus} to be revertible`).toBe(true);
    }

    for (const forbiddenStatus of [
      "discovered",
      "reviewed",
      "approved",
      "rejected",
    ] as const) {
      mocks.getOpportunityDetail.mockResolvedValue({
        opportunity: {
          id: "opportunity-1",
          status: forbiddenStatus,
          version: 4,
          evidenceRunId: "run-1",
        },
      });
      const res = await RevertService.prepare(context, input);
      expect(res.ok, `Expected ${forbiddenStatus} to be rejected`).toBe(false);
    }
  });

  it("validates real SQLite SpendLedger NDJSON execution traces against SpendLedger.tla invariants", async () => {
    const organizationId = `org-trace-${crypto.randomUUID()}`;
    const projectId = `proj-trace-${crypto.randomUUID()}`;
    const now = new Date();
    await db.insert(organization).values({
      id: organizationId,
      name: "Trace Org",
      slug: organizationId,
      createdAt: now,
    });
    await db.insert(projects).values({
      id: projectId,
      organizationId,
      name: "Trace Project",
      domain: "trace.example.com",
    });
    const monthlyLimit = 100;
    await db.insert(spendLimits).values({
      id: crypto.randomUUID(),
      organizationId,
      projectId: null,
      monthlyLimitCredits: monthlyLimit,
      updatedBy: "owner",
      updatedAt: now.toISOString(),
    });

    const customer = {
      organizationId,
      projectId,
      userId: "member-1",
      userEmail: "member@example.com",
    };

    const traceLines: string[] = [];
    const emit = async (action: string, ledgerId: string) => {
      const [row] = await db
        .select()
        .from(spendLedger)
        .where(eq(spendLedger.id, ledgerId));
      if (!row) throw new Error(`Missing spend_ledger row ${ledgerId}`);
      const tlaStatus = row.status === "admitted" ? "reserved" : row.status;
      traceLines.push(
        JSON.stringify({
          action,
          ledgerId: row.id,
          status: tlaStatus,
          estimatedCredits: row.estimatedCredits,
          actualCredits: row.actualCredits,
        }),
      );
    };

    const firstId = await admitSpend({
      customer,
      provider: "dataforseo",
      feature: "keyword-research",
      estimatedCredits: 60,
    });
    await attachHolds(firstId, [
      { lockId: "lock-trace-1", estimatedCredits: 60 },
    ]);
    await emit("admit", firstId);
    await recordSettlement("lock-trace-1", {
      costs: [{ costUsd: 0.01 }],
      credits: 40,
      landed: true,
    });
    await emit("settle", firstId);

    const secondId = await admitSpend({
      customer,
      provider: "dataforseo",
      feature: "keyword-research",
      estimatedCredits: 50,
    });
    await emit("admit", secondId);
    await closeSpend(secondId, "released");
    await emit("release", secondId);

    const validated = validateSpendLedgerTrace(
      traceLines.join("\n"),
      monthlyLimit,
    );
    expect(validated.violations).toEqual([]);
    expect(validated.ok).toBe(true);
    expect(validated.stepsValidated).toBe(4);

    // Negative control: trace validator catches overcommit violations
    const badTrace = ["l1", "l2"]
      .map((ledgerId) =>
        JSON.stringify({
          action: "admit",
          ledgerId,
          status: "reserved",
          estimatedCredits: 60,
          actualCredits: null,
        }),
      )
      .join("\n");
    const badResult = validateSpendLedgerTrace(badTrace, 100);
    expect(badResult.ok).toBe(false);
    expect(badResult.violations.join(" ")).toContain("WithinMonthlyLimit");
  });

  it("validates OpportunityLifecycle NDJSON traces and catches forbidden transitions", () => {
    const validTrace = [
      oppStep("review", "reviewed", false, 0),
      oppStep("approve", "approved", false, 0),
      oppStep("begin_execution", "in_progress", false, 1),
      oppStep("merge_pr", "implemented", true, 2),
      oppStep("confirm_deployed", "measuring", true, 3),
      oppStep("confirm_revert", "reverted", true, 4),
    ].join("\n");

    const okRes = validateOpportunityLifecycleTrace(validTrace);
    expect(okRes.violations).toEqual([]);
    expect(okRes.ok).toBe(true);

    const badRes = validateOpportunityLifecycleTrace(
      oppStep("approve", "approved", false, 0),
    );
    expect(badRes.ok).toBe(false);
    expect(badRes.violations.join(" ")).toContain(
      "ApprovalRequiresReviewAndFreshness",
    );
  });

  it("conforms SpendLedger, TenantAuthz, and WorkflowExecution runtime helpers to modeled invariants", () => {
    expect(creditsForProviderUsd(0)).toBe(0);
    expect(creditsForProviderUsd(0.001)).toBeGreaterThan(0);

    expect(hasOrgPermission("owner", { project: ["accessAll"] })).toBe(true);
    expect(hasOrgPermission("admin", { project: ["accessAll"] })).toBe(true);
    expect(hasOrgPermission("admin,approver", { project: ["accessAll"] })).toBe(
      true,
    );
    expect(hasOrgPermission("member", { project: ["accessAll"] })).toBe(false);
    expect(
      hasOrgPermission("member,approver", { project: ["accessAll"] }),
    ).toBe(false);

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
