---- MODULE SpendLedger ----
EXTENDS Naturals, FiniteSets

(*
 * Formal specification of Relay's RFC-0009 Spend Admission, Split-Pool Hold,
 * Settlement, Expiry, and Reconciliation state machine.
 *
 * Protected implementation:
 *   - src/server/billing/spendAdmission.ts
 *   - src/server/billing/spendLedger.ts
 *   - src/server/billing/spendReconcile.ts
 *   - src/server/billing/subscription.ts
 *   - src/shared/billing.ts
 *)

CONSTANTS
  MonthlyLimit,      \* Integer monthly spend cap in credits (e.g. 100)
  Requests,          \* Finite set of concurrent request IDs (e.g. {"r1", "r2"})
  EstimateCost,      \* Estimated credits per request (e.g. 60)
  MaxAttempts,       \* Max reconciliation attempts (e.g. 3 in bounded model; 10 in prod)
  AllowOvercommit    \* FALSE in valid model; TRUE in deliberately defective model

VARIABLES
  status,            \* [Requests -> {"none","admitted","refused","released","settled","settle_failed"}]
  estimated,         \* [Requests -> Nat]
  actual,            \* [Requests -> Nat]
  attempts,          \* [Requests -> 0..MaxAttempts]
  chargedCount       \* [Requests -> Nat] number of external Autumn charges landed

vars == <<status, estimated, actual, attempts, chargedCount>>

Statuses == {"none", "admitted", "refused", "released", "settled", "settle_failed"}
TerminalStatuses == {"refused", "released", "settled"}

CommittedFor(r) ==
  IF status[r] = "admitted" THEN estimated[r]
  ELSE IF status[r] \in {"settled", "settle_failed"} THEN actual[r]
  ELSE 0

RECURSIVE SumCommitted(_)
SumCommitted(S) ==
  IF S = {} THEN 0
  ELSE LET r == CHOOSE x \in S : TRUE
       IN CommittedFor(r) + SumCommitted(S \ {r})

TotalCommitted == SumCommitted(Requests)

Init ==
  /\ status = [r \in Requests |-> "none"]
  /\ estimated = [r \in Requests |-> 0]
  /\ actual = [r \in Requests |-> 0]
  /\ attempts = [r \in Requests |-> 0]
  /\ chargedCount = [r \in Requests |-> 0]

\* Atomic spend admission (serialized via spend_limits row lock + conditional INSERT)
Admit(r) ==
  /\ status[r] = "none"
  /\ (AllowOvercommit \/ TotalCommitted + EstimateCost <= MonthlyLimit)
  /\ status' = [status EXCEPT ![r] = "admitted"]
  /\ estimated' = [estimated EXCEPT ![r] = EstimateCost]
  /\ UNCHANGED <<actual, attempts, chargedCount>>

\* Limit exceeded or insufficient Autumn credits -> refused (0 committed)
Refuse(r) ==
  /\ status[r] \in {"none", "admitted"}
  /\ status' = [status EXCEPT ![r] = "refused"]
  /\ estimated' = [estimated EXCEPT ![r] = 0]
  /\ actual' = [actual EXCEPT ![r] = 0]
  /\ UNCHANGED <<attempts, chargedCount>>

\* Pre-call abort or hold expiry without charge -> released (0 committed)
Release(r) ==
  /\ status[r] = "admitted"
  /\ status' = [status EXCEPT ![r] = "released"]
  /\ actual' = [actual EXCEPT ![r] = 0]
  /\ UNCHANGED <<estimated, attempts, chargedCount>>

\* Finalize hold succeeds with positive actual cost (<= EstimateCost in bounded model)
SettleSuccess(r, cost) ==
  /\ status[r] = "admitted"
  /\ cost \in 1..EstimateCost
  /\ status' = [status EXCEPT ![r] = "settled"]
  /\ actual' = [actual EXCEPT ![r] = cost]
  /\ attempts' = [attempts EXCEPT ![r] = IF @ < MaxAttempts THEN @ + 1 ELSE @]
  /\ chargedCount' = [chargedCount EXCEPT ![r] = @ + 1]
  /\ UNCHANGED estimated

\* Finalize hold succeeds with 0 actual cost -> released
SettleZero(r) ==
  /\ status[r] = "admitted"
  /\ status' = [status EXCEPT ![r] = "released"]
  /\ actual' = [actual EXCEPT ![r] = 0]
  /\ attempts' = [attempts EXCEPT ![r] = IF @ < MaxAttempts THEN @ + 1 ELSE @]
  /\ UNCHANGED <<estimated, chargedCount>>

\* Finalize hold fails transiently (Autumn outage) -> settle_failed, stores actual cost first
SettleFail(r, cost) ==
  /\ status[r] = "admitted"
  /\ cost \in 0..EstimateCost
  /\ status' = [status EXCEPT ![r] = "settle_failed"]
  /\ actual' = [actual EXCEPT ![r] = cost]
  /\ attempts' = [attempts EXCEPT ![r] = IF @ < MaxAttempts THEN @ + 1 ELSE @]
  /\ UNCHANGED <<estimated, chargedCount>>

\* Reconciliation retries settle_failed row (optimistic claim on attempts < MaxAttempts)
ReconcileSuccess(r) ==
  /\ status[r] = "settle_failed"
  /\ attempts[r] < MaxAttempts
  /\ status' = [status EXCEPT ![r] = IF actual[r] > 0 THEN "settled" ELSE "released"]
  /\ attempts' = [attempts EXCEPT ![r] = @ + 1]
  /\ chargedCount' = [chargedCount EXCEPT ![r] = IF actual[r] > 0 THEN @ + 1 ELSE @]
  /\ UNCHANGED <<estimated, actual>>

ReconcileRetryFail(r) ==
  /\ status[r] = "settle_failed"
  /\ attempts[r] < MaxAttempts
  /\ attempts' = [attempts EXCEPT ![r] = @ + 1]
  /\ UNCHANGED <<status, estimated, actual, chargedCount>>

\* Duplicate settlement / webhook replay after terminal state must be a no-op
DuplicateReplay(r) ==
  /\ status[r] \in TerminalStatuses
  /\ UNCHANGED vars

Next ==
  \E r \in Requests :
    \/ Admit(r)
    \/ Refuse(r)
    \/ Release(r)
    \/ \E c \in {1, EstimateCost} : SettleSuccess(r, c)
    \/ SettleZero(r)
    \/ \E c \in {0, EstimateCost} : SettleFail(r, c)
    \/ ReconcileSuccess(r)
    \/ ReconcileRetryFail(r)
    \/ DuplicateReplay(r)

\* Safety Invariants
TypeInvariant ==
  /\ \A r \in Requests : status[r] \in Statuses
  /\ \A r \in Requests : attempts[r] <= MaxAttempts

WithinMonthlyLimit ==
  TotalCommitted <= MonthlyLimit

NoDoubleCharge ==
  \A r \in Requests : chargedCount[r] <= 1

ZeroCostNeverSettled ==
  \A r \in Requests : status[r] = "settled" => actual[r] > 0

NonCommittedTerminalZero ==
  \A r \in Requests : status[r] \in {"refused", "released"} => CommittedFor(r) = 0

Safety ==
  /\ TypeInvariant
  /\ WithinMonthlyLimit
  /\ NoDoubleCharge
  /\ ZeroCostNeverSettled
  /\ NonCommittedTerminalZero

Spec == Init /\ [][Next]_vars
====
