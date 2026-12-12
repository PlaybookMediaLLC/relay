---- MODULE SpendLedgerCrash ----
EXTENDS Naturals

(*
 * Crash-fault formal specification for Relay's split-pool SpendLedger:
 * models monthly + topup credit holds, worker crashes mid-settlement,
 * hold expiry past HOLD_TTL_MS, and reconciler retry / fallback track races.
 *
 * Protected implementation:
 *   - src/server/billing/spendAdmission.ts
 *   - src/server/billing/spendLedger.ts
 *   - src/server/billing/spendReconcile.ts
 *)

CONSTANTS
  MonthlyCap,              \* e.g. 60
  TopupCap,                \* e.g. 40
  AllowUnsafeExpiredTrack  \* FALSE in valid spec; TRUE in defective spec

VARIABLES
  status,          \* "none" | "admitted" | "settlement_failed" | "settled" | "released"
  monthlyHold,     \* 0..MonthlyCap
  topupHold,       \* 0..TopupCap
  holdExpired,     \* BOOLEAN (clock jumped past HOLD_TTL_MS)
  providerDone,    \* BOOLEAN (provider call completed before crash)
  autumnCharged,   \* BOOLEAN (external billing system recorded charge)
  chargedCount     \* 0..2 (must remain <= 1)

vars == <<status, monthlyHold, topupHold, holdExpired, providerDone, autumnCharged, chargedCount>>

Init ==
  /\ status = "none"
  /\ monthlyHold = 0
  /\ topupHold = 0
  /\ holdExpired = FALSE
  /\ providerDone = FALSE
  /\ autumnCharged = FALSE
  /\ chargedCount = 0

\* Admit a split hold across monthly + topup pools within bounds
AdmitSplit(m, t) ==
  /\ status = "none"
  /\ m \in 0..MonthlyCap
  /\ t \in 0..TopupCap
  /\ m + t > 0
  /\ status' = "admitted"
  /\ monthlyHold' = m
  /\ topupHold' = t
  /\ UNCHANGED <<holdExpired, providerDone, autumnCharged, chargedCount>>

\* Provider work completes; worker may either settle normally or crash
CompleteProvider ==
  /\ status = "admitted"
  /\ ~providerDone
  /\ providerDone' = TRUE
  /\ UNCHANGED <<status, monthlyHold, topupHold, holdExpired, autumnCharged, chargedCount>>

\* Worker crashes before recording settlement; reconciler sees settlement_failed
CrashMidSettle ==
  /\ status = "admitted"
  /\ providerDone
  /\ status' = "settlement_failed"
  /\ UNCHANGED <<monthlyHold, topupHold, holdExpired, providerDone, autumnCharged, chargedCount>>

\* Clock jumps past HOLD_TTL_MS while hold is still open or failed
ExpireHold ==
  /\ status \in {"admitted", "settlement_failed"}
  /\ ~holdExpired
  /\ holdExpired' = TRUE
  /\ UNCHANGED <<status, monthlyHold, topupHold, providerDone, autumnCharged, chargedCount>>

\* Normal settlement before hold expires
SettleActiveHold ==
  /\ status = "admitted"
  /\ providerDone
  /\ ~holdExpired
  /\ ~autumnCharged
  /\ status' = "settled"
  /\ autumnCharged' = TRUE
  /\ chargedCount' = chargedCount + 1
  /\ UNCHANGED <<monthlyHold, topupHold, holdExpired, providerDone>>

\* Release unused hold before provider completes
ReleaseUnused ==
  /\ status = "admitted"
  /\ ~providerDone
  /\ status' = "released"
  /\ monthlyHold' = 0
  /\ topupHold' = 0
  /\ UNCHANGED <<holdExpired, providerDone, autumnCharged, chargedCount>>

\* Reconciler recovers settlement_failed with idempotent check against autumnCharged
ReconcileIdempotent ==
  /\ status = "settlement_failed"
  /\ IF autumnCharged
     THEN /\ status' = "settled"
          /\ UNCHANGED <<chargedCount, autumnCharged>>
     ELSE /\ status' = "settled"
          /\ autumnCharged' = TRUE
          /\ chargedCount' = chargedCount + 1
  /\ UNCHANGED <<monthlyHold, topupHold, holdExpired, providerDone>>

\* Defective crash window: fallback track() charges Autumn after hold expiry
\* without idempotency key, then worker crashes before updating DB status.
DefectiveTrackCrashWindow ==
  /\ AllowUnsafeExpiredTrack
  /\ status = "settlement_failed"
  /\ holdExpired
  /\ ~autumnCharged
  /\ autumnCharged' = TRUE
  /\ chargedCount' = chargedCount + 1
  /\ UNCHANGED <<status, monthlyHold, topupHold, holdExpired, providerDone>>

\* Defective reconciler retries track() blindly because DB still says settlement_failed
DefectiveBlindRetry ==
  /\ AllowUnsafeExpiredTrack
  /\ status = "settlement_failed"
  /\ holdExpired
  /\ autumnCharged
  /\ status' = "settled"
  /\ chargedCount' = chargedCount + 1
  /\ UNCHANGED <<monthlyHold, topupHold, holdExpired, providerDone, autumnCharged>>

Next ==
  \/ AdmitSplit(60, 20)
  \/ AdmitSplit(40, 0)
  \/ CompleteProvider
  \/ CrashMidSettle
  \/ ExpireHold
  \/ SettleActiveHold
  \/ ReleaseUnused
  \/ ReconcileIdempotent
  \/ DefectiveTrackCrashWindow
  \/ DefectiveBlindRetry

PoolBounds ==
  /\ monthlyHold <= MonthlyCap
  /\ topupHold <= TopupCap

SplitConservation ==
  monthlyHold + topupHold <= MonthlyCap + TopupCap

ReleasedZeroHold ==
  status = "released" => (monthlyHold = 0 /\ topupHold = 0)

NoDoubleChargeOnCrash ==
  chargedCount <= 1

Safety ==
  /\ PoolBounds
  /\ SplitConservation
  /\ ReleasedZeroHold
  /\ NoDoubleChargeOnCrash

Spec == Init /\ [][Next]_vars
====
