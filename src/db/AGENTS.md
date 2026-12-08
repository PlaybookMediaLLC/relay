# `src/db/` Agent Guidance

- **Dual-dialect parity:** Every table, column, default, unique index, secondary index, FK (`ON DELETE`), and check constraint in `src/db/*.schema.ts` MUST have an exact mirror in `src/db/pg/*.schema.ts` (verified by `src/db/schema-parity.test.ts`).
- **Migrations:** Run `pnpm db:generate` to keep `drizzle/sqlite/` and `drizzle/pg/` in lockstep with `meta/_journal.json`. Never add `NOT NULL` without `DEFAULT` or Postgres `CREATE INDEX` without `CONCURRENTLY` on populated tables (`pnpm verify:migrations`).
- **Atomic writes:** Multi-statement writes MUST go through `runBatch` / `executeInBatches` from `src/db/runBatch.ts` — never call `db.batch()` directly (it throws on Postgres).
- **D1 bind-parameter cap:** Cloudflare D1 enforces a strict 100 bind-parameter limit per SQL statement. Chunk bulk inserts and `inArray(...)` predicates so parameter count stays safely under 100.
- **No float money columns:** Store credits/cents as integers (`costUsd` is the sole provider-reported exception).
- **GDPR erasure:** Any new table containing user-identifying columns MUST be wired into `src/server/account-deletion/relayErasure.ts` (verified by `src/db/erasure-coverage.test.ts`).
