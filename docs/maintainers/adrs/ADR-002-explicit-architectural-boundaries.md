# ADR-002: One Authoritative Owner per Concept & Explicit Layer Boundaries

- **Status**: Accepted
- **Scope**: `src/**`, `web/**`, `vendor/elmo`

## The Architectural Law

Each architectural layer has strict import boundaries:

1. `src/shared/**` holds pure schemas, constants, and pure logic ONLY. It MUST NEVER import `@/db`, `@/server`, `@/serverFunctions`, `@/client`, or `web/`.
2. `src/server/**` MUST NEVER import `@/client/**` or `web/**`.
3. `src/client/**` MUST NEVER import runtime code from `@/server/**`, `@/db/**`, or `web/**`.
4. `src/**` MUST NEVER import from `web/**` or `vendor/elmo/**`.
5. New application-backed server functions follow `TanStack server function -> service -> repository -> provider-aware @/db`. Server functions MUST NOT import `@/db` directly (tracked legacy exceptions cannot grow).
6. Only `src/db/**` and `src/lib/auth.ts` may import dialect-specific `@/db/d1*` or `@/db/pg*`.

## Why It Exists

Violating layer boundaries pulls server secrets or Node/Workers bindings into client bundles, breaks SQLite/Postgres portability, creates circular dependencies, and leaks Elmo runtime modules into Cloudflare Workers.

## What Violates It

- Importing `@/client/lib/*` from `src/server/**` (such as `sharePage.tsx` importing client formatting helpers).
- Importing `@/db` or `@/server` from `src/shared/**`.
- Importing `@/db` directly in new `src/serverFunctions/**` files.
- Importing `@/db/d1/*` or `@/db/pg/*` outside `src/db/**` and `src/lib/auth.ts`.
- Importing `vendor/elmo/**` anywhere in Relay.
- Importing `web/**` from `src/**`.

## Mechanical Enforcement

- `.oxlintrc.json` `eslint/no-restricted-imports` (dialect isolation, Elmo isolation, `src/shared` purity, `src/server` client ban, `src` web ban) and `import/no-cycle`.
- `verification/enforce-architecture.ts` rules `ADR-002/shared-purity`, `ADR-002/server-no-client`, `ADR-002/client-no-server-runtime`, `ADR-002/server-functions-no-direct-db`.
- `scripts/elmo-submodule.mjs verify` (Elmo isolation).
- `vite-plugin-lean-worker-bundle.ts` (eager worker startup import guard).

## Enforcement Tests

- `verification/tests/architecture-enforcement.test.ts` (positive/negative boundary fixtures).
- `scripts/elmo-submodule.test.ts`.

## Authorizing an Intentional Change

Boundary changes require updating `.oxlintrc.json`, `verification/enforce-architecture.ts`, and this ADR together with explicit `CODEOWNERS` review.
