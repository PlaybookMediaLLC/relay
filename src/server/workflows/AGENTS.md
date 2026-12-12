# `src/server/workflows/` Agent Guidance

- **Always use `pgStep`:** Never call raw `step.do()` or `engineStep.do()` inside a `WorkflowEntrypoint` — every step MUST execute through `pgStep` (`src/server/workflows/pgStep.ts`) so Hyperdrive/Postgres connections are scoped per step (`ADR-006/no-raw-step-do`).
- **Paid step retries:** Steps that spend provider credits or attach billing holds MUST use single-attempt step config (`retries: { limit: 0 }`) so engine retries never double-charge.
- **Backward-compatible payloads:** In-flight Workflow instances resume on newly deployed code with old params and checkpointed step outputs. Validate `event.payload` with Zod at entry and keep newly added fields optional/defaulted until existing runs finish.
- **Active status checks:** Never re-declare Cloudflare active status arrays; import `isWorkflowActive` and `startWorkflow` from `src/server/lib/startWorkflow.ts` (`ADR-001`).
- **Error propagation & telemetry:** Report unexpected failures via `captureServerError` and structured logging, and never swallow terminal errors so a broken run looks `complete` in Cloudflare Workflows.
