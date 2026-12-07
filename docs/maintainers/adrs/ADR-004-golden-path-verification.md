# ADR-004: Golden Path Registry & Mandatory Multi-Layer Verification

- **Status**: Accepted
- **Scope**: `verification/golden-paths.json`, `src/serverFunctions/**`, `src/routes/api/**`, `src/server/workflows/**`, `src/server/billing/**`, `src/server/auth/**`

## The Architectural Law

Every golden user path MUST be registered in `verification/golden-paths.json` with its owner module, entry points, canonical implementation, protected files, transitive dependencies, database tables, business invariants, formal specifications, multi-layer tests, security requirements, performance budgets, ADRs, and required CI checks. New critical entry points (server functions, API routes, Cloudflare Workflows, auth/billing modules) MUST NOT remain unregistered.

## Why It Exists

Undocumented critical paths silently drift out of CI protection. A machine-validated registry coupled to static dependency discovery ensures new capabilities automatically join change-impact analysis and regression verification.

## What Violates It

- Adding a new `src/serverFunctions/*.ts`, `src/routes/api/**/*.ts`, `src/server/workflows/*Workflow.ts`, `src/server/billing/*.ts`, or `src/server/auth/*.ts` production file without registering it in `verification/golden-paths.json` (or an explicitly justified non-critical exclusion).
- Pointing a registry entry to a non-existent file, test, spec, invariant, or ADR.
- Removing a golden path or reducing its required verification layers without authorization.

## Mechanical Enforcement

- `verification/validate-registry.ts` runs in Tier 0 (`pnpm verify:registry` and `pnpm ci:check`).
- `verification/verify-integrity.ts` blocks unauthorized removal or weakening of golden path entries.

## Enforcement Tests

- `verification/tests/registry-validation.test.ts`
- `verification/tests/verification-integrity.test.ts`

## Authorizing an Intentional Change

Adding or modifying a golden path entry is part of normal feature work and validated by `pnpm verify:registry`. Removing or downgrading protection on an existing golden path requires updating `verification/integrity-baseline.json` with explicit `CODEOWNERS` review.
