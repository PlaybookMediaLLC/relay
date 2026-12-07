# ADR-010: Backward Compatibility & API/MCP Contract Stability

- **Status**: Accepted
- **Scope**: `src/server/mcp/**`, `src/shared/error-codes.ts`, `src/shared/billing.ts`, `src/server/workflows/**`, `src/routes/api/**`

## The Architectural Law

1. All MCP tools MUST publish forward-compatible output JSON Schemas without `additionalProperties: false` or `unevaluatedProperties: false`, and MUST validate outputs through `instrumentMcpToolHandler`.
2. In-flight Cloudflare Workflow instances resume on newly deployed code: existing Workflow parameter and step-result shapes MUST remain backward-compatible until in-flight runs drain.
3. Public `ErrorCode` values, checkout plan IDs, and CI/webhook payload schemas MUST NOT undergo silent breaking renames or removals.

## Why It Exists

External MCP clients cache tool schemas, active Cloudflare Workflows replay persisted step outputs after deploy, and CI actions/webhooks rely on stable wire contracts.

## What Violates It

- Adding `additionalProperties: false` to MCP tool output schemas or dropping an output schema.
- Removing or renaming an existing `ErrorCode` enum member without a compatibility plan.
- Changing Workflow step return shapes incompatibly without versioning the step name.
- Diverging `CHECKOUT_PLAN_IDS` from billing contract expectations.

## Mechanical Enforcement

- `verification/tests/contracts.test.ts` (MCP, ErrorCode, webhook, release-gate, and billing contracts).
- `src/server/mcp/output-schema-contract.test.ts`.
- `verification/impact-analysis.ts` selects contract tests on any change to shared schemas or MCP contracts.

## Enforcement Tests

- `verification/tests/contracts.test.ts`
- `src/server/mcp/output-schema-contract.test.ts`
- `src/server/mcp/tools/output-schema-validation.test.ts`

## Authorizing an Intentional Change

Breaking contract changes require an explicit versioned endpoint/step or coordinated deprecation plan documented in the PR and updating `verification/tests/contracts.test.ts` with `CODEOWNERS` approval.
