# ADR-001: One Canonical Implementation per Business Capability

- **Status**: Accepted
- **Scope**: `src/**`, `scripts/**`, `trigger/**`, `web/src/**`

## The Architectural Law

Every shared business rule, calculation, authorization predicate, workflow-state helper, provider billing seam, URL safety check, and SQL fencing utility MUST live in exactly one canonical owner module. Callers MUST import that canonical implementation rather than re-implementing or copying it.

## Why It Exists

Duplicate implementations drift silently: a security fix (such as same-origin validation or Svix verification) or an accounting fix (such as integer credit rounding or spend hold TTLs) applied to one copy leaves every other copy broken in production.

## What Violates It

- Re-declaring `isWorkflowActive` status arrays outside `src/server/lib/startWorkflow.ts`.
- Duplicating `creditsForProviderUsd` or provider-USD markup formulas outside `src/shared/billing.ts`.
- Duplicating `hexBytes` / constant-time hex decoding outside `src/server/lib/cryptoHex.ts`.
- Duplicating `selectedValues` SQL helpers outside `src/server/features/publishing/repositories/publishingSql.ts`.
- Bypassing `createDataforseoClient` for paid DataForSEO endpoints or calling `createOpenRouter` outside `src/server/lib/openrouter.ts`.
- Duplicating `assertAutumnCustomerPresent` empty-customer outage checks instead of importing the shared guard.
- Forking upstream OpenSEO core modules instead of marking minimal edits with `// playbook-seam`.

## Mechanical Enforcement

- `verification/enforce-architecture.ts` rules `ADR-001/no-duplicate-workflow-active`, `ADR-001/no-duplicate-hex-bytes`, `ADR-001/no-duplicate-credit-formula`, `ADR-001/no-direct-openrouter`, `ADR-001/no-duplicate-selected-values`.
- `verification/validate-registry.ts` rejects duplicate `canonicalImplementation` ownership across golden paths.
- `pnpm knip` flags orphaned duplicate exports and dead files.

## Enforcement Tests

- `verification/tests/architecture-enforcement.test.ts` (positive and negative tests for every ADR-001 rule).
- `verification/tests/registry-validation.test.ts` (duplicate ownership rejection).

## Authorizing an Intentional Change

If two call sites genuinely differ in authorization, tenant scope, billing, side effects, or workspace boundary, document the distinction in the PR and record an explicit, bounded allowlist entry in `verification/enforce-architecture.ts` with `CODEOWNERS` approval.
