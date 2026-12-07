# ADR-005: Formal Specification-to-Implementation Conformance

- **Status**: Accepted
- **Scope**: `verification/formal/**`, `verification/spec-mappings.json`, critical state-machine implementations

## The Architectural Law

Critical state machines (`SpendLedger`, `OpportunityLifecycle`, `TenantAuthz`, `WorkflowExecution`) MUST have formal behavioral specifications (`.tla` + `.cfg` + executable bounded model checker) with explicit safety invariants, forbidden transitions, deliberately defective counterexample models that MUST fail verification, and implementation-level conformance tests capturing real DB/service state transitions.

## Why It Exists

Unit tests check isolated examples; formal state-space exploration exhaustively checks concurrent interleavings, retries, partial failures, out-of-order events, and terminal-state immutability. Pairing models with implementation conformance tests prevents model-vs-code drift.

## What Violates It

- Modifying a spec-mapped implementation file without passing both the formal model checker and its implementation conformance tests.
- Introducing an illegal state transition (e.g., approving an unreviewed opportunity, charging a released hold, double-activating a workflow slot, or cross-tenant access).
- Breaking a deliberately defective counterexample model so it stops failing verification.
- Claiming model checking proves implementation correctness without documenting model bounds and assumptions (`verification/formal/ASSUMPTIONS.md`).

## Mechanical Enforcement

- `verification/check-spec-conformance.ts` (`pnpm verify:formal`) runs exhaustive BFS model checking on all valid and deliberately defective models, validates `verification/spec-mappings.json`, and checks whether protected implementation files changed relative to spec-conformance coverage.
- `verification/tests/formal-conformance.test.ts` executes real implementation transitions against the modeled transition relation and invariants.

## Enforcement Tests

- `verification/tests/formal-conformance.test.ts`

## Authorizing an Intentional Change

Intentional behavioral state-machine changes MUST update the formal `.tla` specification, the executable transition model, the conformance tests, and `verification/formal/ASSUMPTIONS.md` in the same PR.
