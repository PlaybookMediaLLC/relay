# Verification Infrastructure Protection & Governance (ADR-012)

## Repository-Level Mechanical Protections

1. **Anti-circumvention check (`pnpm verify:integrity`)**: Runs on every PR inside `ci.yml` (`static` job -> `pnpm run ci:check`). Blocks silent removal of golden paths, invariants, formal specs, incident regressions, tests, assertions, oxlint rules, CI steps, CODEOWNERS entries, mutation baselines, or any alteration of pre-existing `AGENTS.md` content / mandatory verification rules.
2. **CODEOWNERS (`.github/CODEOWNERS`)**: Requires explicit maintainer review on `AGENTS.md`, `verification/`, `docs/maintainers/adrs/`, `docs/maintainers/verification/`, `.oxlintrc.json`, `knip.jsonc`, `scripts/ci-affected.mjs`, and `.github/`.
3. **Fail-closed change-impact analysis**: Any modification to `verification/**`, `.github/workflows/**`, `.oxlintrc.json`, `knip.jsonc`, `package.json`, or `AGENTS.md` automatically escalates to Tier 3 full regression in `verification/impact-analysis.ts`.

## Required GitHub Platform Controls (Outside Git)

Git files alone cannot prevent a repository administrator from force-pushing or bypassing checks. Maintain these GitHub repository settings on `main` and `develop`:

- **Protected branches / Rulesets**: Require pull requests before merging, dismiss stale approvals on new pushes, require `CODEOWNERS` approval, and block force pushes and branch deletions.
- **Required status checks**: Require the aggregated `ci` summary check (`.github/workflows/ci.yml`), `security`, `e2e-core-playbook`, `e2e-growth-playbook`, and `postgres-tests-playbook` to pass before merge.
- **Merge queue**: Enable GitHub Merge Queue so concurrent PRs are re-tested against the merged state before landing on `main`.
- **Self-approval prevention**: Disallow pull request authors from approving their own PRs so no PR can self-approve a weakening of `verification/` or `.github/workflows/`.

## Administrative Bypass Disclosure

GitHub organization owners and repository administrators with "Do not allow bypassing the above settings" unchecked retain platform-level override capability outside repository control. Keep bypass restricted to break-glass incidents only, require audit-log review of every admin override, and follow `INCIDENT-REGRESSION-WORKFLOW.md` after any emergency bypass.
