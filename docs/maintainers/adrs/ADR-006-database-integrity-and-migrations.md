# ADR-006: Dual-Dialect Database Integrity, Atomicity & Safe Migrations

- **Status**: Accepted
- **Scope**: `src/db/**`, `drizzle/**`, `src/server/**/repositories/**`, `src/server/workflows/**`

## The Architectural Law

1. Every hand-authored schema change MUST update both SQLite (`src/db/*.schema.ts`, `drizzle/sqlite/`) and Postgres (`src/db/pg/*.schema.ts`, `drizzle/pg/`) with equivalent semantics.
2. Multi-statement writes whose partial completion would violate an invariant MUST use `runBatch` from `@/db/runBatch` and build every statement from its `tx` callback. Direct `.batch(` calls are forbidden outside `src/db/runBatch.ts`.
3. Every Cloudflare Workflow step reaching `@/db` MUST execute through `pgStep`; raw `step.do(` is confined to `pgStep.ts` and `yieldingStep.ts`.
4. Destructive migration operations (`DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, `ALTER COLUMN TYPE`, `ADD COLUMN ... NOT NULL` without default) and blocking Postgres index builds MUST be detected and blocked unless explicitly annotated after review.
5. Migrations MUST preserve existing representative data and pass `PRAGMA foreign_key_check` under `PRAGMA foreign_keys = ON`.

## Why It Exists

Relay runs on D1/SQLite (self-host/dev/E2E) and Postgres via Hyperdrive (hosted production). Unchecked dialect drift, non-atomic writes, or destructive migrations cause silent data loss or production outages.

## What Violates It

- Updating SQLite schema/migrations without Postgres (or vice versa).
- Calling `db.batch(` directly outside `src/db/runBatch.ts`.
- Performing multi-table invariant mutations in sequential standalone queries instead of `runBatch`.
- Adding an unannotated destructive SQL migration in `drizzle/sqlite/` or `drizzle/pg/`.
- Calling raw `step.do(` inside a Workflow file instead of `pgStep`.

## Mechanical Enforcement

- `src/db/schema-parity.test.ts` (dual-dialect schema parity).
- `src/db/sqliteMigrations.test.ts` and `verification/tests/migrations-integrity.test.ts` (seeded historical replay + FK integrity + destructive SQL checks).
- `verification/check-migrations.ts` (`pnpm verify:migrations`) checking both SQLite and Postgres migrations.
- `verification/enforce-architecture.ts` (`ADR-006/no-raw-db-batch`, `ADR-006/no-raw-step-do`).
- `.github/workflows/postgres-tests-playbook.yml` (real Postgres 16 execution).

## Enforcement Tests

- `src/db/runBatch.test.ts`, `src/db/schema-parity.test.ts`, `src/db/sqliteMigrations.test.ts`, `verification/tests/migrations-integrity.test.ts`.

## Authorizing an Intentional Change

Intentional destructive migrations require an explicit inline SQL review annotation (`-- everyapp: allow-cascading-drop` or `-- relay: allow-destructive-migration <reason>`) plus `CODEOWNERS` approval and a forward-recovery plan.
