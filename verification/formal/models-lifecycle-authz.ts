import { exploreBfs, type ModelCheckResult } from "./bfs-engine";

// ---------------------------------------------------------------------------
// 1. OpportunityLifecycle (mirrors verification/formal/OpportunityLifecycle.tla)
// ---------------------------------------------------------------------------

type FormalOpportunityStatus =
  | "discovered"
  | "reviewed"
  | "approved"
  | "in_progress"
  | "implemented"
  | "measuring"
  | "completed"
  | "rejected"
  | "failed"
  | "reverted";

type FormalExecPhase =
  | "none"
  | "validating"
  | "branch_created"
  | "file_committed"
  | "pull_request_created"
  | "failed";

interface OpportunityState {
  readonly oppStatus: FormalOpportunityStatus;
  readonly reviewedOnRun: boolean;
  readonly evidenceFresh: boolean;
  readonly execPhase: FormalExecPhase;
  readonly prMerged: boolean;
  readonly liveVerified: boolean;
}

export function checkOpportunityLifecycleModel(
  allowUnreviewedApproval: boolean,
): ModelCheckResult {
  return exploreBfs<OpportunityState>({
    id: allowUnreviewedApproval
      ? "OpportunityLifecycle_BuggySkipReview"
      : "OpportunityLifecycle",
    defective: allowUnreviewedApproval,
    initial: {
      oppStatus: "discovered",
      reviewedOnRun: false,
      evidenceFresh: true,
      execPhase: "none",
      prMerged: false,
      liveVerified: false,
    },
    serialize: (s) => JSON.stringify(s),
    invariants: [
      {
        name: "ApprovalRequiresReviewAndFreshness",
        check: (s) =>
          ![
            "approved",
            "in_progress",
            "implemented",
            "measuring",
            "completed",
            "reverted",
          ].includes(s.oppStatus) ||
          (s.reviewedOnRun && s.evidenceFresh),
      },
      {
        name: "DeploymentRequiresMergedPR",
        check: (s) =>
          !["implemented", "measuring", "completed"].includes(s.oppStatus) ||
          (s.prMerged &&
            s.liveVerified &&
            s.execPhase === "pull_request_created"),
      },
      {
        name: "RevertRequiresMergedPR",
        check: (s) => s.oppStatus !== "reverted" || s.prMerged,
      },
      {
        name: "ExecutionOnlyAfterApproval",
        check: (s) =>
          s.execPhase === "none" ||
          [
            "in_progress",
            "implemented",
            "measuring",
            "completed",
            "failed",
            "reverted",
          ].includes(s.oppStatus),
      },
    ],
    nextStates: (s) => {
      const out: Array<{ action: string; state: OpportunityState }> = [];
      if (
        ["discovered", "reviewed", "approved", "rejected"].includes(s.oppStatus)
      ) {
        out.push({
          action: "Review",
          state: { ...s, oppStatus: "reviewed", reviewedOnRun: true },
        });
      }
      if (
        s.evidenceFresh &&
        (s.oppStatus === "discovered" || s.oppStatus === "reviewed")
      ) {
        out.push({
          action: "EvidenceExpires",
          state: { ...s, evidenceFresh: false },
        });
      }
      if (
        (s.oppStatus === "discovered" || s.oppStatus === "reviewed") &&
        (allowUnreviewedApproval ||
          (s.oppStatus === "reviewed" && s.reviewedOnRun && s.evidenceFresh))
      ) {
        out.push({
          action: "Approve",
          state: { ...s, oppStatus: "approved" },
        });
      }
      if (s.oppStatus === "discovered" || s.oppStatus === "reviewed") {
        out.push({
          action: "Reject",
          state: { ...s, oppStatus: "rejected" },
        });
      }
      if (s.oppStatus === "approved" && s.execPhase === "none") {
        out.push({
          action: "BeginExecution",
          state: { ...s, oppStatus: "in_progress", execPhase: "validating" },
        });
      }
      if (s.oppStatus === "in_progress" && s.execPhase === "validating") {
        out.push({
          action: "AdvanceBranch",
          state: { ...s, execPhase: "branch_created" },
        });
      }
      if (
        s.oppStatus === "in_progress" &&
        (s.execPhase === "validating" || s.execPhase === "branch_created")
      ) {
        out.push({
          action: "AdvanceCommit",
          state: { ...s, execPhase: "file_committed" },
        });
      }
      if (
        s.oppStatus === "in_progress" &&
        (s.execPhase === "validating" ||
          s.execPhase === "branch_created" ||
          s.execPhase === "file_committed")
      ) {
        out.push({
          action: "AdvancePullRequest",
          state: { ...s, execPhase: "pull_request_created" },
        });
        out.push({
          action: "FailExecution",
          state: { ...s, oppStatus: "failed", execPhase: "failed" },
        });
      }
      if (s.oppStatus === "failed" && s.execPhase === "failed" && !s.prMerged) {
        out.push({
          action: "RecoverFailed",
          state: { ...s, oppStatus: "reviewed", execPhase: "none" },
        });
      }
      if (
        s.oppStatus === "in_progress" &&
        s.execPhase === "pull_request_created" &&
        !s.prMerged
      ) {
        out.push({
          action: "MergePullRequest",
          state: { ...s, prMerged: true },
        });
      }
      if (s.oppStatus === "in_progress" && s.prMerged && !s.liveVerified) {
        out.push({
          action: "ConfirmDeployment",
          state: { ...s, oppStatus: "implemented", liveVerified: true },
        });
      }
      if (
        (s.oppStatus === "implemented" || s.oppStatus === "measuring") &&
        s.liveVerified
      ) {
        out.push({
          action: "MeasureProgress",
          state: { ...s, oppStatus: "measuring" },
        });
        out.push({
          action: "CompleteMeasurement",
          state: { ...s, oppStatus: "completed" },
        });
      }
      if (
        ["in_progress", "implemented", "measuring", "completed"].includes(
          s.oppStatus,
        ) &&
        s.prMerged
      ) {
        out.push({
          action: "ConfirmRevert",
          state: { ...s, oppStatus: "reverted" },
        });
      }
      return out;
    },
  });
}

// ---------------------------------------------------------------------------
// 2. TenantAuthz (mirrors verification/formal/TenantAuthz.tla)
// ---------------------------------------------------------------------------

type FormalOrg = "orgA" | "orgB" | "revoked";
type FormalRole =
  | "owner"
  | "admin"
  | "admin,approver"
  | "member"
  | "member,approver";
type FormalProject = "pA1" | "pA2" | "pB1";

interface TenantState {
  readonly memberOrg: FormalOrg;
  readonly memberRole: FormalRole;
  readonly pickedBitmask: number; // bit 0 = pA1, bit 1 = pA2
  readonly archivedBitmask: number; // bit 0 = pA1, bit 1 = pA2
  readonly lastOk: boolean;
  readonly lastProject: FormalProject | "none";
}

function projectOrg(p: FormalProject): "orgA" | "orgB" {
  return p === "pB1" ? "orgB" : "orgA";
}

function projectBit(p: FormalProject): number {
  if (p === "pA1") return 1;
  if (p === "pA2") return 2;
  return 0;
}

function hasAccessAll(role: FormalRole): boolean {
  return role === "owner" || role === "admin" || role === "admin,approver";
}

export function checkTenantAuthzModel(
  allowCrossTenantLeak: boolean,
): ModelCheckResult {
  const projects: readonly FormalProject[] = ["pA1", "pA2", "pB1"];
  const mutableRoles: readonly FormalRole[] = [
    "admin",
    "admin,approver",
    "member",
    "member,approver",
  ];

  return exploreBfs<TenantState>({
    id: allowCrossTenantLeak ? "TenantAuthz_BuggyCrossTenant" : "TenantAuthz",
    defective: allowCrossTenantLeak,
    initial: {
      memberOrg: "orgA",
      memberRole: "member",
      pickedBitmask: 1,
      archivedBitmask: 0,
      lastOk: false,
      lastProject: "none",
    },
    serialize: (s) => JSON.stringify(s),
    invariants: [
      {
        name: "NoCrossTenantAccess",
        check: (s) =>
          !s.lastOk ||
          (s.lastProject !== "none" &&
            projectOrg(s.lastProject) === s.memberOrg),
      },
      {
        name: "RevokedNeverAuthorized",
        check: (s) => s.memberOrg !== "revoked" || !s.lastOk,
      },
      {
        name: "PickedProjectIsolation",
        check: (s) =>
          !s.lastOk ||
          hasAccessAll(s.memberRole) ||
          (s.lastProject !== "none" &&
            (s.pickedBitmask & projectBit(s.lastProject)) !== 0),
      },
      {
        name: "ArchivedNeverActiveAccess",
        check: (s) =>
          !s.lastOk ||
          (s.lastProject !== "none" &&
            (s.archivedBitmask & projectBit(s.lastProject)) === 0),
      },
      {
        name: "AtLeastOneActiveProject",
        check: (s) => s.archivedBitmask !== 3,
      },
    ],
    nextStates: (s) => {
      const out: Array<{ action: string; state: TenantState }> = [];
      for (const p of projects) {
        const bit = projectBit(p);
        const sameOrg = s.memberOrg === projectOrg(p);
        const allowed =
          s.memberOrg !== "revoked" &&
          (allowCrossTenantLeak || sameOrg) &&
          (s.archivedBitmask & bit) === 0 &&
          (hasAccessAll(s.memberRole) ||
            !sameOrg ||
            (s.pickedBitmask & bit) !== 0);
        out.push({
          action: `AccessProject(${p})`,
          state: {
            ...s,
            lastOk: allowed,
            lastProject: p,
          },
        });
      }
      if (s.memberOrg === "orgA") {
        for (const r of mutableRoles) {
          for (const picks of [0, 1, 2, 3]) {
            out.push({
              action: `ChangeRoleAndPicks(${r},${picks})`,
              state: {
                ...s,
                memberRole: r,
                pickedBitmask: hasAccessAll(r) ? 0 : picks,
                lastOk: false,
                lastProject: "none",
              },
            });
          }
        }
        for (const p of ["pA1", "pA2"] as const) {
          const bit = projectBit(p);
          const alreadyArchived = (s.archivedBitmask & bit) !== 0;
          const remainingCount =
            s.archivedBitmask === 0 ? 2 : s.archivedBitmask === 3 ? 0 : 1;
          if (!alreadyArchived && remainingCount > 1) {
            out.push({
              action: `ArchiveProject(${p})`,
              state: {
                ...s,
                archivedBitmask: s.archivedBitmask | bit,
                lastOk: false,
                lastProject: "none",
              },
            });
          }
        }
      }
      if (s.memberOrg !== "revoked") {
        out.push({
          action: "RevokeMembership",
          state: {
            ...s,
            memberOrg: "revoked",
            lastOk: false,
            lastProject: "none",
          },
        });
      }
      return out;
    },
  });
}
