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

- `verification/check-spec-conformance.ts` (`pnpm verify:formal`) runs exhaustive TypeScript BFS model checking on all valid and deliberately defective models, executes real TLC (`verification/formal/run-tlc.ts`, pinned `tla2tools.jar` v1.8.0 verified by SHA-256, `pnpm verify:tlc`) whenever Java + cached JAR are present (failing closed when `TLC_REQUIRED=1`), and validates `verification/spec-mappings.json`.
- `verification/formal/trace-validator.ts` validates NDJSON execution traces emitted from real SQLite/service transitions against modeled TLA+ invariants (`SpendLedger`, `OpportunityLifecycle`).
- `verification/smt/verify_invariants.py` (`pnpm verify:smt`) runs Z3 SMT proofs over the RBAC permission lattice, split-pool billing arithmetic (`creditsForProviderUsd` rounding, monotonicity, sub-additivity, conservation), and 128-bit SSRF IPv4/IPv6 CIDR coverage.
- `verification/tests/formal-conformance.test.ts` executes real implementation transitions (`RevertService`, real SQLite `SpendLedger` traces, and runtime helpers) against modeled invariants.
- **Lean 4 deferral decision:** Interactive theorem proving in Lean 4 is deliberately deferred until `IRFC-0032` (multi-party escrow/revenue-attribution ledger) introduces unbounded cryptographic or financial-conservation properties that exceed bounded TLC + Z3 SMT proofs.

## Enforcement Tests

- `verification/tests/formal-conformance.test.ts`

## Authorizing an Intentional Change

Intentional behavioral state-machine changes MUST update the formal `.tla` specification, the executable transition model, the NDJSON trace conformance tests, and `verification/formal/ASSUMPTIONS.md` in the same PR.
