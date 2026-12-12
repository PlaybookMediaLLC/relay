import { exploreBfs, type ModelCheckResult } from "./bfs-engine";

// ---------------------------------------------------------------------------
// 1. SpendLedger (mirrors verification/formal/SpendLedger.tla)
// ---------------------------------------------------------------------------

type SpendStatus =
  | "none"
  | "admitted"
  | "refused"
  | "released"
  | "settled"
  | "settle_failed";

interface SpendRow {
  readonly status: SpendStatus;
  readonly estimated: number;
  readonly actual: number;
  readonly attempts: number;
  readonly chargedCount: number;
}

interface SpendState {
  readonly rows: readonly [SpendRow, SpendRow];
}

const SPEND_LIMIT = 100;
const SPEND_ESTIMATE = 60;
const SPEND_MAX_ATTEMPTS = 3;

function committedForRow(row: SpendRow): number {
  if (row.status === "admitted") return row.estimated;
  if (row.status === "settled" || row.status === "settle_failed") {
    return row.actual;
  }
  return 0;
}

function updateRow(
  rows: readonly [SpendRow, SpendRow],
  idx: 0 | 1,
  next: SpendRow,
): readonly [SpendRow, SpendRow] {
  return idx === 0 ? [next, rows[1]] : [rows[0], next];
}

export function checkSpendLedgerModel(
  allowOvercommit: boolean,
): ModelCheckResult {
  const emptyRow: SpendRow = {
    status: "none",
    estimated: 0,
    actual: 0,
    attempts: 0,
    chargedCount: 0,
  };
  return exploreBfs<SpendState>({
    id: allowOvercommit ? "SpendLedger_BuggyOvercommit" : "SpendLedger",
    defective: allowOvercommit,
    initial: { rows: [emptyRow, emptyRow] },
    serialize: (s) => JSON.stringify(s.rows),
    invariants: [
      {
        name: "WithinMonthlyLimit",
        check: (s) =>
          committedForRow(s.rows[0]) + committedForRow(s.rows[1]) <=
          SPEND_LIMIT,
      },
      {
        name: "NoDoubleCharge",
        check: (s) => s.rows.every((r) => r.chargedCount <= 1),
      },
      {
        name: "ZeroCostNeverSettled",
        check: (s) =>
          s.rows.every((r) => r.status !== "settled" || r.actual > 0),
      },
      {
        name: "NonCommittedTerminalZero",
        check: (s) =>
          s.rows.every(
            (r) =>
              (r.status !== "refused" && r.status !== "released") ||
              committedForRow(r) === 0,
          ),
      },
      {
        name: "AttemptsBounded",
        check: (s) => s.rows.every((r) => r.attempts <= SPEND_MAX_ATTEMPTS),
      },
    ],
    nextStates: (s) => {
      const out: Array<{ action: string; state: SpendState }> = [];
      const total = committedForRow(s.rows[0]) + committedForRow(s.rows[1]);
      for (const idx of [0, 1] as const) {
        const r = s.rows[idx];
        const label = idx === 0 ? "r1" : "r2";
        if (r.status === "none") {
          if (allowOvercommit || total + SPEND_ESTIMATE <= SPEND_LIMIT) {
            out.push({
              action: `Admit(${label})`,
              state: {
                rows: updateRow(s.rows, idx, {
                  ...r,
                  status: "admitted",
                  estimated: SPEND_ESTIMATE,
                }),
              },
            });
          }
          out.push({
            action: `Refuse(${label})`,
            state: {
              rows: updateRow(s.rows, idx, {
                ...r,
                status: "refused",
                estimated: 0,
                actual: 0,
              }),
            },
          });
        }
        if (r.status === "admitted") {
          out.push({
            action: `Refuse(${label})`,
            state: {
              rows: updateRow(s.rows, idx, {
                ...r,
                status: "refused",
                estimated: 0,
                actual: 0,
              }),
            },
          });
          out.push({
            action: `Release(${label})`,
            state: {
              rows: updateRow(s.rows, idx, {
                ...r,
                status: "released",
                actual: 0,
              }),
            },
          });
          for (const cost of [1, SPEND_ESTIMATE]) {
            out.push({
              action: `SettleSuccess(${label},${cost})`,
              state: {
                rows: updateRow(s.rows, idx, {
                  ...r,
                  status: "settled",
                  actual: cost,
                  attempts: Math.min(SPEND_MAX_ATTEMPTS, r.attempts + 1),
                  chargedCount: r.chargedCount + 1,
                }),
              },
            });
          }
          out.push({
            action: `SettleZero(${label})`,
            state: {
              rows: updateRow(s.rows, idx, {
                ...r,
                status: "released",
                actual: 0,
                attempts: Math.min(SPEND_MAX_ATTEMPTS, r.attempts + 1),
              }),
            },
          });
          for (const cost of [0, SPEND_ESTIMATE]) {
            out.push({
              action: `SettleFail(${label},${cost})`,
              state: {
                rows: updateRow(s.rows, idx, {
                  ...r,
                  status: "settle_failed",
                  actual: cost,
                  attempts: Math.min(SPEND_MAX_ATTEMPTS, r.attempts + 1),
                }),
              },
            });
          }
        }
        if (r.status === "settle_failed" && r.attempts < SPEND_MAX_ATTEMPTS) {
          out.push({
            action: `ReconcileSuccess(${label})`,
            state: {
              rows: updateRow(s.rows, idx, {
                ...r,
                status: r.actual > 0 ? "settled" : "released",
                attempts: r.attempts + 1,
                chargedCount:
                  r.actual > 0 ? r.chargedCount + 1 : r.chargedCount,
              }),
            },
          });
          out.push({
            action: `ReconcileRetryFail(${label})`,
            state: {
              rows: updateRow(s.rows, idx, {
                ...r,
                attempts: r.attempts + 1,
              }),
            },
          });
        }
      }
      return out;
    },
  });
}

// ---------------------------------------------------------------------------
// 2. WorkflowExecution (mirrors verification/formal/WorkflowExecution.tla)
// ---------------------------------------------------------------------------

type RunStatus =
  | "none"
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "refused";

interface RunSlot {
  readonly status: RunStatus;
  readonly paidExecutions: number;
  readonly pingbacks: number;
}

interface WorkflowState {
  readonly runs: readonly [RunSlot, RunSlot];
}

function isRunActive(status: RunStatus): boolean {
  return status === "pending" || status === "running";
}

function updateRun(
  runs: readonly [RunSlot, RunSlot],
  idx: 0 | 1,
  next: RunSlot,
): readonly [RunSlot, RunSlot] {
  return idx === 0 ? [next, runs[1]] : [runs[0], next];
}

export function checkWorkflowExecutionModel(
  allowDuplicateActive: boolean,
): ModelCheckResult {
  const emptyRun: RunSlot = { status: "none", paidExecutions: 0, pingbacks: 0 };
  return exploreBfs<WorkflowState>({
    id: allowDuplicateActive
      ? "WorkflowExecution_BuggyDuplicateActive"
      : "WorkflowExecution",
    defective: allowDuplicateActive,
    initial: { runs: [emptyRun, emptyRun] },
    serialize: (s) => JSON.stringify(s.runs),
    invariants: [
      {
        name: "AtMostOneActiveRun",
        check: (s) => s.runs.filter((r) => isRunActive(r.status)).length <= 1,
      },
      {
        name: "PaidStepAtMostOnce",
        check: (s) => s.runs.every((r) => r.paidExecutions <= 1),
      },
    ],
    nextStates: (s) => {
      const out: Array<{ action: string; state: WorkflowState }> = [];
      const activeCount = s.runs.filter((r) => isRunActive(r.status)).length;
      for (const idx of [0, 1] as const) {
        const r = s.runs[idx];
        const label = idx === 0 ? "run1" : "run2";
        if (
          r.status === "none" &&
          (allowDuplicateActive || activeCount === 0)
        ) {
          out.push({
            action: `StartRun(${label})`,
            state: {
              runs: updateRun(s.runs, idx, { ...r, status: "pending" }),
            },
          });
        }
        if (r.status === "pending") {
          out.push({
            action: `BeginRun(${label})`,
            state: {
              runs: updateRun(s.runs, idx, { ...r, status: "running" }),
            },
          });
        }
        if (r.status === "running" && r.paidExecutions === 0) {
          out.push({
            action: `ExecutePaidStep(${label})`,
            state: {
              runs: updateRun(s.runs, idx, { ...r, paidExecutions: 1 }),
            },
          });
        }
        if (r.status !== "none" && r.status !== "refused" && r.pingbacks < 2) {
          out.push({
            action: `ReceivePingback(${label})`,
            state: {
              runs: updateRun(s.runs, idx, {
                ...r,
                pingbacks: r.pingbacks + 1,
              }),
            },
          });
        }
        if (r.status === "running") {
          out.push({
            action: `CompleteRun(${label})`,
            state: {
              runs: updateRun(s.runs, idx, { ...r, status: "completed" }),
            },
          });
          out.push({
            action: `RefuseRun(${label})`,
            state: {
              runs: updateRun(s.runs, idx, { ...r, status: "refused" }),
            },
          });
        }
        if (isRunActive(r.status)) {
          out.push({
            action: `FailOrReconcileStale(${label})`,
            state: {
              runs: updateRun(s.runs, idx, { ...r, status: "failed" }),
            },
          });
        }
      }
      return out;
    },
  });
}
