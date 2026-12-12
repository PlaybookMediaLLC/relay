# `src/server/billing/` Agent Guidance

- **Fail closed:** Hosted paid calls MUST reject on insufficient credits, exceeded monthly spend limits, missing `PAID_ACTION_RATE_LIMIT`, or Autumn outages.
- **Autumn outage guard:** Every `autumn.customers.get` / `getOrCreate` call MUST pass through `assertAutumnCustomerPresent` (`src/server/billing/autumnErrors.ts`) because `autumn-js` returns `{}` without `id` on outages (`ADR-009/autumn-customer-guard`).
- **Integer money only:** Use exact integer credits from `creditsForProviderUsd` (`src/shared/billing.ts`). Validate credit inputs with positive/non-negative integer guards before writing SQL.
- **Spend ledger state machine:** Always gate settlements with `inArray(spendLedger.status, ["admitted", "settle_failed"])` + `.returning()`, write split holds atomically via `runBatch`, preserve `actualCredits`, distinguish `released` (`0` credits) from `settled` (`>0` credits), and emit `captureServerError` on dead-letter (`attempts >= MAX_ATTEMPTS`) or ledger persistence failure.
- **Idempotency:** Accept caller-derived deterministic `idempotencyKey` values so Workflow/HTTP retries never double-charge or double-hold.
- **Upstream seams:** Keep edits to upstream OpenSEO billing files minimal and tagged `// playbook-seam`.
