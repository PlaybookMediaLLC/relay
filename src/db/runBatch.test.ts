import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getDatabaseProviderMock,
  d1BatchMock,
  pgTransactionMock,
  envDbBatchMock,
} = vi.hoisted(() => ({
  getDatabaseProviderMock: vi.fn<() => "d1" | "postgres">(),
  d1BatchMock: vi.fn<(stmts: readonly unknown[]) => Promise<unknown[]>>(),
  pgTransactionMock: vi.fn(),
  envDbBatchMock: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({
  env: { DB: { batch: envDbBatchMock } },
}));
vi.mock("./provider", () => ({
  getDatabaseProvider: getDatabaseProviderMock,
}));
vi.mock("./d1/client", () => ({
  d1Db: { batch: d1BatchMock, marker: "d1" },
}));
vi.mock("./pg/client", () => ({
  pgDb: { transaction: pgTransactionMock },
}));

import {
  DB_BATCH_SIZE,
  executeInBatches,
  runBatch,
  runD1ImportBatch,
} from "./runBatch";

function makePreparedStatementStub(): D1PreparedStatement {
  const emptyResult = {
    results: [],
    success: true as const,
    meta: {
      duration: 0,
      size_after: 0,
      rows_read: 0,
      rows_written: 0,
      last_row_id: 0,
      changed_db: false,
      changes: 0,
    },
  };
  const stub: D1PreparedStatement = {
    bind: () => stub,
    first: async () => null,
    run: async () => emptyResult,
    all: async () => emptyResult,
    raw: async () => {
      throw new Error("raw() not used in runBatch unit test");
    },
  };
  return stub;
}

describe("runBatch dual-dialect atomicity", () => {
  beforeEach(() => {
    getDatabaseProviderMock.mockReturnValue("d1");
    d1BatchMock.mockResolvedValue([]);
    pgTransactionMock.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn({ marker: "pg-tx" }),
    );
    envDbBatchMock.mockResolvedValue([]);
  });

  it("executes non-empty statements via d1Db.batch in d1 mode and skips empty batches", async () => {
    await runBatch(() => []);
    expect(d1BatchMock).not.toHaveBeenCalled();

    const stmt1 = Promise.resolve("a");
    const stmt2 = Promise.resolve("b");
    await runBatch(() => [stmt1, stmt2]);
    expect(d1BatchMock).toHaveBeenCalledTimes(1);
    expect(d1BatchMock).toHaveBeenCalledWith([stmt1, stmt2]);
  });

  it("pipelines statements inside pgDb.transaction in postgres mode and propagates failure for rollback", async () => {
    getDatabaseProviderMock.mockReturnValue("postgres");
    const observedTx: unknown[] = [];

    await runBatch((tx) => {
      observedTx.push(tx);
      return [Promise.resolve(1), Promise.resolve(2)];
    });
    expect(pgTransactionMock).toHaveBeenCalledTimes(1);
    expect(observedTx).toEqual([{ marker: "pg-tx" }]);

    await expect(
      runBatch(() => [
        Promise.resolve("ok"),
        Promise.reject(new Error("constraint violation")),
      ]),
    ).rejects.toThrow("constraint violation");
  });

  it("chunks executeInBatches strictly at DB_BATCH_SIZE boundaries", async () => {
    const items = Array.from({ length: DB_BATCH_SIZE + 17 }, (_, i) => i);
    await executeInBatches(items, (_tx, item) => Promise.resolve(item));
    expect(d1BatchMock).toHaveBeenCalledTimes(2);
    const firstCall = d1BatchMock.mock.calls[0]?.[0];
    const secondCall = d1BatchMock.mock.calls[1]?.[0];
    expect(firstCall).toHaveLength(DB_BATCH_SIZE);
    expect(secondCall).toHaveLength(17);
  });

  it("refuses runD1ImportBatch in postgres mode and executes in d1 mode", async () => {
    const fakeStmt = makePreparedStatementStub();
    await runD1ImportBatch([fakeStmt]);
    expect(envDbBatchMock).toHaveBeenCalledWith([fakeStmt]);

    getDatabaseProviderMock.mockReturnValue("postgres");
    await expect(runD1ImportBatch([fakeStmt])).rejects.toThrow(
      "Data import requires SQLite",
    );
  });
});
