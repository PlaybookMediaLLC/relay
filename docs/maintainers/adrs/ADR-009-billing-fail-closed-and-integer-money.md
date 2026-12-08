# ADR-009: Billing Fail-Closed & Integer Money Invariants

- **Status**: Accepted
- **Scope**: `src/shared/billing*.ts`, `src/server/billing/**`, `src/server/lib/dataforseo/**`, `src/server/lib/openrouter.ts`, `src/server/lib/audit/rendering-billing.ts`

## The Architectural Law

1. All stored and computed credit/money quantities MUST be exact integers (credits or cents), using integer arithmetic so IEEE-754 floating-point drift cannot inflate or deflate charges (`creditsForProviderUsd`). Provider-reported `costUsd` is the sole float exception.
2. Every hosted paid provider call MUST fail closed on insufficient credits, monthly spend limits, or Autumn outages (including `autumn-js` empty-customer `!customer.id` outage responses via `assertAutumnCustomerPresent`).
3. Every Autumn billing mutation (`attach`, `update`, `openCustomerPortal`) MUST be constructed server-side from fixed plan IDs and narrow Zod-validated parameters—never forwarding client payloads.
4. Split monthly+topup holds MUST be recorded atomically in `spend_ledger` via `runBatch`, and reconciliation MUST preserve `actualCredits` and distinguish zero-credit releases (`"released"`) from paid settlements (`"settled"`).

## Why It Exists

Fail-open billing or float rounding bugs directly lose revenue, overcharge customers, or enable unbounded provider-cost abuse.

## What Violates It

- Dividing and re-multiplying floats before `Math.ceil` in credit conversion.
- Reading `autumn.customers.get`/`getOrCreate` without checking `assertAutumnCustomerPresent` (allowing `!customer.id` outage objects to silently pass or trigger wrong errors).
- Writing split `spend_ledger` holds in separate non-atomic queries.
- Calling paid DataForSEO/OpenRouter endpoints outside the metered billing seams.

## Mechanical Enforcement

- `verification/enforce-architecture.ts` (`ADR-001/no-duplicate-credit-formula`, `ADR-009/no-direct-openrouter`, `ADR-009/autumn-customer-guard`).
- `verification/check-migrations.ts` (`ADR-009/no-float-money-column`).
- `verification/tests/property-boundary.test.ts` (exhaustive + randomized credit-math integer invariants).
- `verification/mutation/` (mutation tests on `src/shared/billing.ts` and `src/server/billing/`).

## Enforcement Tests

- `verification/tests/property-boundary.test.ts`
- `verification/tests/concurrency-resilience.test.ts`
- `src/server/billing/spendAdmission.test.ts`
- `src/server/billing/spendReconcile.test.ts`

## Authorizing an Intentional Change

Changes to credit conversion, markup, hold TTLs, or plan definitions require updating `src/shared/billing.ts`, `autumn.config.ts`, `verification/tests/contracts.test.ts`, and `verification/tests/property-boundary.test.ts` with `CODEOWNERS` approval.
