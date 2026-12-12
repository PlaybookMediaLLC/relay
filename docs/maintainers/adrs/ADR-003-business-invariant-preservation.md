# ADR-003: Business Invariant Preservation at Trusted Boundaries

- **Status**: Accepted
- **Scope**: `src/**`, `verification/invariants.json`

## The Architectural Law

Every system-wide business invariant (tenant isolation, RBAC enforcement, integer financial accounting, monotonic state transitions, non-empty active project invariant, atomic audit logging, safe outbound URLs, sandboxed HTML rendering) MUST be registered in `verification/invariants.json` and enforced at the strongest server/database boundary—never solely in client UI code.

## Why It Exists

Frontend guards are trivially bypassed via direct server-function calls, raw HTTP requests, MCP clients, webhooks, or concurrent tabs. An invariant that is not enforced at the domain, transaction, or database constraint layer is not an invariant.

## What Violates It

- Enforcing authorization, spend limits, or workflow prerequisites only in React components or client hooks.
- Leaving an invariant without both positive (valid path succeeds) and negative (violating path fails closed) automated tests.
- Modifying a workflow that can affect a registered invariant without running its invariant test suite.

## Mechanical Enforcement

- `verification/invariants.json` maps every `INV-*` to its enforcement layers and required positive/negative tests.
- `verification/validate-registry.ts` fails CI if any invariant lacks positive tests, negative tests, or valid file references.
- `verification/impact-analysis.ts` selects every golden path and invariant test transitively affected by a change.

## Enforcement Tests

- `verification/tests/registry-validation.test.ts`
- `verification/tests/property-boundary.test.ts`
- `verification/tests/adversarial-security.test.ts`
- `verification/tests/cross-module.test.ts`

## Authorizing an Intentional Change

Changing or retiring a business invariant requires updating `verification/invariants.json`, any associated formal specification in `verification/formal/`, and all affected tests with `CODEOWNERS` approval.
