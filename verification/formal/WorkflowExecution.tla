---- MODULE WorkflowExecution ----
EXTENDS Naturals, FiniteSets

(*
 * Formal specification of Relay's Cloudflare Workflow Run Coordination
 * (SiteAuditWorkflow, RankCheckWorkflow, AiVisibilityWorkflow, LocalRankWorkflow):
 *   - Partial unique active-slot constraint (at most 1 pending/running run per config/tracker)
 *   - Single-attempt paid steps (retries.limit = 0 -> never double-charged on replay)
 *   - Guarded terminal transitions (reconciler vs workflow completion cannot race)
 *   - Duplicate & out-of-order DataForSEO pingback events are idempotent
 *
 * Protected implementation:
 *   - src/server/workflows/SiteAuditWorkflow.ts
 *   - src/server/workflows/RankCheckWorkflow.ts
 *   - src/server/workflows/AiVisibilityWorkflow.ts
 *   - src/server/workflows/LocalRankWorkflow.ts
 *   - src/server/features/rank-tracking/services/rankCheckRunGuards.ts
 *   - src/server/features/audit/repositories/AuditRepository.ts
 *)

CONSTANTS
  Runs,                 \* Finite set of run IDs for the same config/tracker (e.g. {"run1", "run2"})
  AllowDuplicateActive  \* FALSE in valid model; TRUE in deliberately defective model

VARIABLES
  runStatus,            \* [Runs -> {"none","pending","running","completed","failed","refused"}]
  paidStepExecutions,   \* [Runs -> Nat] number of times non-idempotent paid post step ran
  pingbackEvents        \* [Runs -> 0..2] number of webhook wake-ups received

vars == <<runStatus, paidStepExecutions, pingbackEvents>>

ActiveStatuses == {"pending", "running"}
TerminalStatuses == {"completed", "failed", "refused"}

ActiveRuns == {r \in Runs : runStatus[r] \in ActiveStatuses}

Init ==
  /\ runStatus = [r \in Runs |-> "none"]
  /\ paidStepExecutions = [r \in Runs |-> 0]
  /\ pingbackEvents = [r \in Runs |-> 0]

\* Start run guarded by partial unique index WHERE status IN ('pending', 'running')
StartRun(r) ==
  /\ runStatus[r] = "none"
  /\ (AllowDuplicateActive \/ ActiveRuns = {})
  /\ runStatus' = [runStatus EXCEPT ![r] = "pending"]
  /\ UNCHANGED <<paidStepExecutions, pingbackEvents>>

\* Prepare step flips pending -> running
BeginRun(r) ==
  /\ runStatus[r] = "pending"
  /\ runStatus' = [runStatus EXCEPT ![r] = "running"]
  /\ UNCHANGED <<paidStepExecutions, pingbackEvents>>

\* Paid provider step has retries.limit = 0 (executes at most once per run)
ExecutePaidStep(r) ==
  /\ runStatus[r] = "running"
  /\ paidStepExecutions[r] = 0
  /\ paidStepExecutions' = [paidStepExecutions EXCEPT ![r] = 1]
  /\ UNCHANGED <<runStatus, pingbackEvents>>

\* Duplicate or out-of-order DataForSEO pingback webhook (idempotent wake-up)
ReceivePingback(r) ==
  /\ runStatus[r] \in {"pending", "running", "completed", "failed"}
  /\ pingbackEvents[r] < 2
  /\ pingbackEvents' = [pingbackEvents EXCEPT ![r] = @ + 1]
  /\ UNCHANGED <<runStatus, paidStepExecutions>>

\* Guarded terminal writes: WHERE id = ? AND status = 'running' (or pending on startup crash)
CompleteRun(r) ==
  /\ runStatus[r] = "running"
  /\ runStatus' = [runStatus EXCEPT ![r] = "completed"]
  /\ UNCHANGED <<paidStepExecutions, pingbackEvents>>

RefuseRun(r) ==
  /\ runStatus[r] = "running"
  /\ runStatus' = [runStatus EXCEPT ![r] = "refused"]
  /\ UNCHANGED <<paidStepExecutions, pingbackEvents>>

FailOrReconcileStale(r) ==
  /\ runStatus[r] \in ActiveStatuses
  /\ runStatus' = [runStatus EXCEPT ![r] = "failed"]
  /\ UNCHANGED <<paidStepExecutions, pingbackEvents>>

\* Late reconciler or duplicate finalize after terminal state is a guarded no-op
IgnoredLateTerminalWrite(r) ==
  /\ runStatus[r] \in TerminalStatuses
  /\ UNCHANGED vars

Next ==
  \E r \in Runs :
    \/ StartRun(r)
    \/ BeginRun(r)
    \/ ExecutePaidStep(r)
    \/ ReceivePingback(r)
    \/ CompleteRun(r)
    \/ RefuseRun(r)
    \/ FailOrReconcileStale(r)
    \/ IgnoredLateTerminalWrite(r)

\* Safety Invariants
AtMostOneActiveRun ==
  Cardinality(ActiveRuns) <= 1

PaidStepAtMostOnce ==
  \A r \in Runs : paidStepExecutions[r] <= 1

Safety ==
  /\ AtMostOneActiveRun
  /\ PaidStepAtMostOnce

Spec == Init /\ [][Next]_vars
====
