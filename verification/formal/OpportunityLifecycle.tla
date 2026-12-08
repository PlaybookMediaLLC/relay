---- MODULE OpportunityLifecycle ----
EXTENDS Naturals

(*
 * Formal specification of Relay's M13 Core Acquisition Execution Loop:
 * Opportunity Detection -> Human Review -> Approval (freshness + CAS) ->
 * Proposal Execution (monotonic PR checkpoints) -> Merge -> Live Verification ->
 * Measurement -> Optional Revert.
 *
 * Protected implementation:
 *   - src/server/features/opportunities/services/opportunityDecisions.ts
 *   - src/server/features/publishing/MetadataExecutionService.ts
 *   - src/server/features/publishing/repositories/beginExecution.ts
 *   - src/server/features/publishing/repositories/checkpoint.ts
 *   - src/server/features/experiments/RevertService.ts
 *   - src/server/features/experiments/repositories/confirmDeployment.ts
 *   - src/server/features/experiments/repositories/completeMeasurement.ts
 *)

CONSTANTS
  AllowUnreviewedApproval \* FALSE in valid model; TRUE in deliberately defective model

MaxAuditSteps == 6

VARIABLES
  oppStatus,         \* {"discovered","reviewed","approved","in_progress","implemented","measuring","completed","rejected","failed","reverted"}
  reviewedOnRun,     \* BOOLEAN: human reviewed on current evidence run
  evidenceFresh,     \* BOOLEAN: evidence <= 14 days old
  execPhase,         \* {"none","validating","branch_created","file_committed","pull_request_created","failed"}
  prMerged,          \* BOOLEAN
  liveVerified,      \* BOOLEAN: github_deployment /\ live_content_match (or human attestation)
  auditCount         \* 0..MaxAuditSteps: bounded atomic audit_events counter

vars == <<oppStatus, reviewedOnRun, evidenceFresh, execPhase, prMerged, liveVerified, auditCount>>

PhaseOrder(p) ==
  CASE p = "none"                 -> 0
    [] p = "validating"           -> 1
    [] p = "branch_created"       -> 2
    [] p = "file_committed"       -> 3
    [] p = "pull_request_created" -> 4
    [] p = "failed"               -> 5

BumpAudit == IF auditCount < MaxAuditSteps THEN auditCount + 1 ELSE MaxAuditSteps

Init ==
  /\ oppStatus = "discovered"
  /\ reviewedOnRun = FALSE
  /\ evidenceFresh = TRUE
  /\ execPhase = "none"
  /\ prMerged = FALSE
  /\ liveVerified = FALSE
  /\ auditCount = 0

Review ==
  /\ oppStatus \in {"discovered", "reviewed", "approved", "rejected"}
  /\ oppStatus' = "reviewed"
  /\ reviewedOnRun' = TRUE
  /\ auditCount' = BumpAudit
  /\ UNCHANGED <<evidenceFresh, execPhase, prMerged, liveVerified>>

EvidenceExpires ==
  /\ evidenceFresh = TRUE
  /\ oppStatus \in {"discovered", "reviewed"}
  /\ evidenceFresh' = FALSE
  /\ UNCHANGED <<oppStatus, reviewedOnRun, execPhase, prMerged, liveVerified, auditCount>>

Approve ==
  /\ (AllowUnreviewedApproval \/ (oppStatus = "reviewed" /\ reviewedOnRun /\ evidenceFresh))
  /\ oppStatus \in {"discovered", "reviewed"}
  /\ oppStatus' = "approved"
  /\ auditCount' = BumpAudit
  /\ UNCHANGED <<reviewedOnRun, evidenceFresh, execPhase, prMerged, liveVerified>>

Reject ==
  /\ oppStatus \in {"discovered", "reviewed"}
  /\ oppStatus' = "rejected"
  /\ auditCount' = BumpAudit
  /\ UNCHANGED <<reviewedOnRun, evidenceFresh, execPhase, prMerged, liveVerified>>

BeginExecution ==
  /\ oppStatus = "approved"
  /\ execPhase = "none"
  /\ oppStatus' = "in_progress"
  /\ execPhase' = "validating"
  /\ auditCount' = BumpAudit
  /\ UNCHANGED <<reviewedOnRun, evidenceFresh, prMerged, liveVerified>>

AdvanceBranch ==
  /\ oppStatus = "in_progress"
  /\ execPhase = "validating"
  /\ execPhase' = "branch_created"
  /\ UNCHANGED <<oppStatus, reviewedOnRun, evidenceFresh, prMerged, liveVerified, auditCount>>

AdvanceCommit ==
  /\ oppStatus = "in_progress"
  /\ execPhase \in {"validating", "branch_created"}
  /\ execPhase' = "file_committed"
  /\ UNCHANGED <<oppStatus, reviewedOnRun, evidenceFresh, prMerged, liveVerified, auditCount>>

AdvancePullRequest ==
  /\ oppStatus = "in_progress"
  /\ execPhase \in {"validating", "branch_created", "file_committed"}
  /\ execPhase' = "pull_request_created"
  /\ UNCHANGED <<oppStatus, reviewedOnRun, evidenceFresh, prMerged, liveVerified, auditCount>>

FailExecution ==
  /\ oppStatus = "in_progress"
  /\ execPhase \in {"validating", "branch_created", "file_committed"}
  /\ oppStatus' = "failed"
  /\ execPhase' = "failed"
  /\ UNCHANGED <<reviewedOnRun, evidenceFresh, prMerged, liveVerified, auditCount>>

RecoverFailed ==
  /\ oppStatus = "failed"
  /\ execPhase = "failed"
  /\ prMerged = FALSE
  /\ oppStatus' = "reviewed"
  /\ execPhase' = "none"
  /\ auditCount' = BumpAudit
  /\ UNCHANGED <<reviewedOnRun, evidenceFresh, prMerged, liveVerified>>

MergePullRequest ==
  /\ oppStatus = "in_progress"
  /\ execPhase = "pull_request_created"
  /\ prMerged = FALSE
  /\ prMerged' = TRUE
  /\ UNCHANGED <<oppStatus, reviewedOnRun, evidenceFresh, execPhase, liveVerified, auditCount>>

ConfirmDeployment ==
  /\ oppStatus = "in_progress"
  /\ prMerged = TRUE
  /\ liveVerified = FALSE
  /\ oppStatus' = "implemented"
  /\ liveVerified' = TRUE
  /\ auditCount' = BumpAudit
  /\ UNCHANGED <<reviewedOnRun, evidenceFresh, execPhase, prMerged>>

MeasureProgress ==
  /\ oppStatus \in {"implemented", "measuring"}
  /\ liveVerified = TRUE
  /\ oppStatus' = "measuring"
  /\ UNCHANGED <<reviewedOnRun, evidenceFresh, execPhase, prMerged, liveVerified, auditCount>>

CompleteMeasurement ==
  /\ oppStatus \in {"implemented", "measuring"}
  /\ liveVerified = TRUE
  /\ oppStatus' = "completed"
  /\ UNCHANGED <<reviewedOnRun, evidenceFresh, execPhase, prMerged, liveVerified, auditCount>>

\* Revert is valid for merged changes in in_progress, implemented, measuring, or completed (INC-004)
ConfirmRevert ==
  /\ oppStatus \in {"in_progress", "implemented", "measuring", "completed"}
  /\ prMerged = TRUE
  /\ oppStatus' = "reverted"
  /\ auditCount' = BumpAudit
  /\ UNCHANGED <<reviewedOnRun, evidenceFresh, execPhase, prMerged, liveVerified>>

Next ==
  \/ Review
  \/ EvidenceExpires
  \/ Approve
  \/ Reject
  \/ BeginExecution
  \/ AdvanceBranch
  \/ AdvanceCommit
  \/ AdvancePullRequest
  \/ FailExecution
  \/ RecoverFailed
  \/ MergePullRequest
  \/ ConfirmDeployment
  \/ MeasureProgress
  \/ CompleteMeasurement
  \/ ConfirmRevert

\* Safety Invariants
ApprovalRequiresReviewAndFreshness ==
  oppStatus \in {"approved", "in_progress", "implemented", "measuring", "completed", "reverted"}
    => (reviewedOnRun /\ evidenceFresh)

DeploymentRequiresMergedPR ==
  oppStatus \in {"implemented", "measuring", "completed"}
    => (prMerged /\ liveVerified /\ execPhase = "pull_request_created")

RevertRequiresMergedPR ==
  oppStatus = "reverted" => prMerged

ExecutionOnlyAfterApproval ==
  execPhase /= "none" => oppStatus \in {"in_progress", "implemented", "measuring", "completed", "failed", "reverted"}

Safety ==
  /\ ApprovalRequiresReviewAndFreshness
  /\ DeploymentRequiresMergedPR
  /\ RevertRequiresMergedPR
  /\ ExecutionOnlyAfterApproval

Spec == Init /\ [][Next]_vars
====
