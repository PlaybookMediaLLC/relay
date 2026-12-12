# New-Feature Verification Checklist (ADR-004)

A new critical feature is **incomplete** until it is integrated into Relay's permanent verification system:

1. **Canonical owner**: Place business logic in `src/server/features/<feature>/services/` and persistence in `repositories/` (`ADR-001`, `ADR-002`).
2. **Golden path registration**: Add the new entry points (`src/serverFunctions/*.ts`, `src/routes/api/**/*.ts`, `*Workflow.ts`, `src/server/billing/*`, `src/server/auth/*`) to an existing or new entry in `verification/golden-paths.json` (`pnpm verify:registry` enforces zero unregistered critical files).
3. **Dependencies & tables**: Declare `protectedFiles`, `transitiveDependencies`, and `databaseTables`.
4. **Business invariants**: Link existing `INV-*` IDs or add new invariants with positive and negative tests to `verification/invariants.json`.
5. **Formal spec (if stateful)**: Model critical state machines in `verification/formal/` and map them in `verification/spec-mappings.json`.
6. **Multi-layer tests**: Add unit, integration, negative/authorization, boundary, failure/recovery, and E2E coverage.
7. **Dual-dialect DB parity**: Update both SQLite and Postgres schemas/migrations (`pnpm verify:migrations` + `src/db/schema-parity.test.ts`).
8. **Change-impact & integrity**: Confirm `pnpm verify:impact <changed-files>` selects the new feature's tests and `pnpm verify:all` passes cleanly.
