# ADR-008: Idempotency, Concurrency & Distributed-System Correctness

- **Status**: Accepted
- **Scope**: `src/server/billing/**`, `src/server/workflows/**`, `src/server/features/opportunities/**`, `src/server/features/publishing/**`, `src/server/features/experiments/**`, `src/server/features/growth/**`, `src/server/features/projects/**`

## The Architectural Law

1. Every operation that can run concurrently, retry, or receive duplicate/out-of-order deliveries MUST preserve the same business invariants as sequential execution.
2. Capacity/admission gates (spend limits, active workflow slots, last-project archive guard, team access updates) MUST use database constraints, transactional conditional writes, or optimistic CAS fences—NEVER unsynchronized count-then-act queries.
3. Paid provider Workflow steps MUST configure `retries: { limit: 0 }` and use deterministic IDs or idempotent lock keys so retries never double-charge.
4. Scheduled jobs operating inside one project MUST NOT spawn parallel workers that collide on the project-wide exclusive claim `publishing:${projectId}`.
5. Webhook deliveries MUST be deduplicated atomically or handled convergently.

## Why It Exists

Cloudflare Workers, Workflows, Trigger.dev tasks, and user browsers routinely retry requests, race on double-clicks, or redeliver webhooks. Unsynchronized checks create double charges, duplicate PRs, lost updates, or stuck jobs.

## What Violates It

- Separate `SELECT COUNT(*)` followed by `UPDATE`/`INSERT` for hard limits or last-project guards.
- Parallel `Promise.all` loops over items that acquire the same exclusive project claim.
- Retryable Workflow steps making non-idempotent paid provider or GitHub write calls.
- Updating stateful rows without CAS/version/expected-state fences.

## Mechanical Enforcement

- Formal specs `SpendLedger.tla`, `OpportunityLifecycle.tla`, and `WorkflowExecution.tla` exhaustively check concurrent interleavings and retries.
- `verification/tests/concurrency-resilience.test.ts` runs real concurrent race tests (`Promise.allSettled`) against SQLite and real service logic.

## Enforcement Tests

- `verification/tests/concurrency-resilience.test.ts`
- `verification/tests/formal-conformance.test.ts`
- `src/server/billing/spendAdmission.test.ts`

## Authorizing an Intentional Change

Relaxing a concurrency fence or retry guarantee requires updating the affected formal specification (`verification/formal/`) and concurrency test suite with `CODEOWNERS` approval.
