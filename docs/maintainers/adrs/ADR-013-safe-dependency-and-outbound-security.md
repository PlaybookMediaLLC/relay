# ADR-013: Safe Dependency Management & Outbound Security Boundaries

- **Status**: Accepted
- **Scope**: `package.json`, `pnpm-workspace.yaml`, `src/server/lib/audit/url-policy.ts`, `src/server/lib/scrape.ts`, `src/shared/safe-url.ts`, `src/shared/report-sandbox.ts`, `security/**`

## The Architectural Law

1. Every untrusted outbound URL fetch MUST pass `normalizeAndValidateStartUrl` (and re-validate every manual redirect hop), use `redirect: "manual"`, and check true origin equality (`isSameOrigin` / `URL.origin`), never prefix `.startsWith(origin)`.
2. Every clickable external URL rendered from untrusted data MUST pass `safeHttpUrl` / `SafeExternalLink`, and every stored HTML report MUST be served through `reportDocumentResponse` with double sandboxing (opaque origin, strict CSP, nonce/hash scripts only).
3. Dependency overrides MUST stay in `pnpm-workspace.yaml` (never a `pnpm` field in `package.json`), heavy server SDKs MUST NOT re-enter the eager Worker bundle (`vite-plugin-lean-worker-bundle.ts`), and known dependency vulnerabilities MUST have permanent regression tests (`security/tests/dependency-regressions.test.mjs`).

## Why It Exists

SSRF, origin-prefix confusion, stored XSS in shared HTML reports, open redirects, and supply-chain regressions expose internal metadata, customer tokens, and user browsers.

## What Violates It

- Using `resolved.startsWith(origin)` for same-origin checks.
- Fetching user-supplied URLs with automatic redirect following or without `normalizeAndValidateStartUrl`.
- Serving report HTML without `reportDocumentResponse` CSP/sandbox headers or allowing `allow-same-origin`.
- Adding a `pnpm` overrides block in `package.json` or importing denylisted heavy packages into the eager Worker entry graph.

## Mechanical Enforcement

- `verification/tests/adversarial-security.test.ts` (SSRF, origin-prefix, XSS, redirect, prompt-injection tests).
- `security/tests/dependency-regressions.test.mjs` and `.github/workflows/security.yml`.
- `vite-plugin-lean-worker-bundle.ts` (eager bundle denylist).
- CI `static` check forbidding `package.json` `pnpm` key.

## Enforcement Tests

- `verification/tests/adversarial-security.test.ts`
- `src/server/lib/audit/url-policy.test.ts`
- `src/shared/report-sandbox.test.ts`
- `security/tests/dependency-regressions.test.mjs`

## Authorizing an Intentional Change

New dependencies or outbound hosts require a security read per `docs/maintainers/review-guidelines.md`, updating `pnpm-lock.yaml`, and adding regression tests where security-sensitive.
