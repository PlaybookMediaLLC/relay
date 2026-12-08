# ADR-012: Verification Infrastructure Integrity & Anti-Circumvention

- **Status**: Accepted
- **Scope**: `verification/**`, `AGENTS.md`, `.oxlintrc.json`, `knip.jsonc`, `.github/workflows/**`, `.github/CODEOWNERS`, `scripts/ci-affected.mjs`

## The Architectural Law

Verification infrastructure, registries, lint/type-check configurations, CI workflows, mutation/performance baselines, and `AGENTS.md` (both pre-existing guidance and the appended mandatory verification section) MUST NOT be silently weakened, bypassed, deleted, or circumvented to make CI pass.

## Why It Exists

Both humans under deadline pressure and AI coding agents optimizing for a green check can inadvertently or deliberately make CI pass by skipping tests, removing assertions, disabling lint rules, loosening budgets, or editing CI triggers instead of fixing the root defect.

## What Violates It

- Deleting tests, adding `.skip`/`.only`/`it.todo`, stripping assertions, or adding empty test bodies.
- Adding unreasoned `oxlint-disable`, `eslint-disable`, `@ts-ignore`, `@ts-nocheck`, or `@ts-expect-error`.
- Removing or weakening entries in `verification/golden-paths.json`, `verification/invariants.json`, `verification/incidents.json`, `verification/mutation/baseline.json`, or `verification/perf-budgets.json`.
- Removing required jobs/steps from `.github/workflows/ci.yml` or weakening `scripts/ci-affected.mjs` fail-closed defaults.
- Removing mandatory invariant clauses from `AGENTS.md` or letting `AGENTS.md` bloat past its size budget (causing agent harness truncation).
- Breaking `.claude/skills/` symlinks to `.agents/skills/` or referencing non-existent repo paths in `AGENTS.md` / ADRs.

## Mechanical Enforcement

- `verification/verify-integrity.ts` (`pnpm verify:integrity`) runs in Tier 0 and CI `static` checks, comparing against `verification/integrity-baseline.json`, checking required semantic clauses and size budget on `AGENTS.md`, validating `.claude/skills/` symlinks, and verifying backticked repo paths in governance docs.
- `.github/CODEOWNERS` requires explicit maintainer approval on all verification control-plane paths.

## Enforcement Tests

- `verification/tests/verification-integrity.test.ts` (positive & negative tampering simulations for every circumvention vector).

## Authorizing an Intentional Change

Legitimate updates to verification baselines, rules, or `AGENTS.md` MUST explicitly update `verification/integrity-baseline.json` in the same PR with justification and receive independent `CODEOWNERS` approval.
