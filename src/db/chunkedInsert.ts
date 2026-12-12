import { getTableColumns, type Table } from "drizzle-orm";

/**
 * Cloudflare D1 caps bound parameters per SQL statement at 100.
 * Chunking bulk inserts under this ceiling prevents runtime D1_ERROR failures
 * that pass undetected on standard SQLite/Postgres tests.
 */
export const D1_MAX_BIND_PARAMS = 99;

/**
 * Split rows into chunks guaranteed to stay within `maxBindParams` bound
 * parameters for a given number of columns per row.
 */
export function chunkRowsForBindLimit<T>(
  rows: readonly T[],
  columnsPerRow: number,
  maxBindParams = D1_MAX_BIND_PARAMS,
): T[][] {
  if (rows.length === 0) return [];
  const safeCols = Math.max(1, Math.floor(columnsPerRow));
  const safeLimit = Math.max(safeCols, Math.floor(maxBindParams));
  const rowsPerChunk = Math.max(1, Math.floor(safeLimit / safeCols));
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += rowsPerChunk) {
    chunks.push(rows.slice(i, i + rowsPerChunk));
  }
  return chunks;
}

type InsertCapableDb<TTable extends Table> = {
  insert: (table: TTable) => {
    values: (rows: TTable["$inferInsert"][]) => PromiseLike<unknown>;
  };
};

/**
 * Execute a bulk Drizzle `.insert(table).values(...)` safely chunked under
 * D1's 100-bind-parameter ceiling, using the dialect-agnostic table column
 * count so both SQLite/D1 and Postgres tables (including heterogeneous rows)
 * work identically without overflowing the bind budget.
 */
export async function insertChunked<TTable extends Table>(
  executor: InsertCapableDb<TTable>,
  table: TTable,
  rows: readonly TTable["$inferInsert"][],
  options?: { columnsPerRow?: number; maxBindParams?: number },
): Promise<number> {
  if (rows.length === 0) return 0;
  const tableColumns = Object.keys(getTableColumns(table)).length;
  const inferredColumns = options?.columnsPerRow ?? Math.max(1, tableColumns);
  const chunks = chunkRowsForBindLimit(
    rows,
    inferredColumns,
    options?.maxBindParams,
  );
  for (const batch of chunks) {
    await executor.insert(table).values(batch);
  }
  return chunks.length;
}
