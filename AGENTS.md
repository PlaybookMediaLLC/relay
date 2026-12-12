# Agent guidance

## Relay product direction and priorities

**Product direction:** Relay builds recurring **customer-acquisition execution for independent software founders**. Start from [vision.md](vision.md), [growth execution roadmap](docs/maintainers/GROWTH-EXECUTION-ROADMAP.md), [company scale plan](docs/maintainers/ACQUISITION-EXECUTION-SCALE-PLAN.md), and [founder distribution plan](docs/maintainers/FOUNDER-ACQUISITION-DISTRIBUTION.md).

- **Do not implement the historical Protect → generalized Product Reality Engine → Sync → Relay-owned Launch RFC sequence merely because an IRFC number is next.** The [IRFC index](docs/maintainers/rfcs/implementation/README.md) is authoritative only for a specifically approved technical slice and its prerequisites.
- **First product-value gate (M13):** source-backed website opportunity → approved source change → independently verified live postcondition. M7/M17 test paid demand, repeat use, distribution, and economics in parallel; M15/M16 establish recurring work and credible acquisition evidence; M18 is demand-gated.
- For every acquisition task, identify the founder job, accepted evidence, authorized next action, supported source/adapter, independently checked live postcondition, provider/support costs, and real customer result. Keep **delivery**, **search/exposure observation**, **qualified behavior**, and **economic outcome** separate.
- **No unapproved external side effects:** never auto-merge PRs, deploy customer sites, send unsolicited messages, purchase ads, change billing, or claim incremental acquired revenue without a separately approved and validated contract.
- **M20 (Elmo):** Read [docs/maintainers/ELMO-EVIDENCE-INTEGRATION.md](docs/maintainers/ELMO-EVIDENCE-INTEGRATION.md) before Elmo work. Elmo is a separately deployed Node + PostgreSQL service consumed over HTTP; never import Elmo runtime modules or tables into Relay or treat Elmo suggestions as trusted execution instructions. `vendor/elmo` advances only via reviewed gitlink update PRs.

## Reuse before writing new code

Before adding a component, hook, schema, query, repository, service, MCP tool, Workflow, Trigger.dev task, helper, test, or fixture:

1. Read this file, any nested `AGENTS.md` in the directory you touch (`src/db/AGENTS.md`, `src/server/billing/AGENTS.md`, `src/server/workflows/AGENTS.md`, `src/server/mcp/AGENTS.md`, `src/server/features/AGENTS.md`, `web/AGENTS.md`), and the relevant sections of [docs/maintainers/review-guidelines.md](docs/maintainers/review-guidelines.md).
2. Name the owner workspace, feature (`src/server/features/<feature>/`, `src/client/features/<feature>/`), and layer (TanStack server function → service → repository).
3. Search by behavior (domain terms, tables, columns, `ErrorCode`, query keys, provider endpoints) with `code-review-graph` MCP or `rg`, then read candidate sources, callers, and tests.
4. Decide in order: **(1) Use** existing → **(2) Extend** owner preserving caller invariants → **(3) Extract** to shared owner once ≥2 real callers need it (move, don't copy) → **(4) Write new** only when auth, tenant scope, billing, error semantics, side effects, or layer boundaries diverge (state why in one line).

### Where shared code lives

- **UI primitives & patterns:** `src/client/components/ui/` (Base UI — compose with `render`, never Radix `asChild`), `src/client/components/` (`DataTable`, `QueryState`, `PageHeader`, `EmptyState`, `ConfirmDialog`, `SafeExternalLink`), `src/client/components/form/` (`useAppForm`), `src/client/hooks/`, `src/client/lib/`.
- **Cross-layer pure code (client/server/MCP/`web/`):** `src/shared/` (Zod schemas, constants, pure logic; no server/db/client/`web/` imports).
- **Auth & tenant context:** `requireProjectContext` / `requireAuthenticatedContext` (`src/serverFunctions/middleware.ts`), `withMcpProjectAuth` (`src/server/mcp/project-auth.ts`), Every App identity (`src/middleware/ensure-user/everyApp.ts`). Always derive `organizationId`, `projectId`, and `userId` from verified context, never client input.
- **Billing, errors, providers & background work:** `src/server/billing/`, `createDataforseoClient` (`src/server/lib/dataforseo/`), `AppError` (`src/server/lib/errors.ts`), `ErrorCode` (`src/shared/error-codes.ts`), `src/server/lib/`, `src/server/workflows/` (`pgStep`, `startWorkflow`), `trigger/`.
- **Upstream OpenSEO core:** Make minimal surgical edits to upstream core modules (billing, providers, sign-in, audits, MCP) marked `// playbook-seam`; never fork a duplicate copy. Seam registry: `vite-plugin-relay-brand.ts`.

## Engineering & TypeScript invariants

Mechanical lint, import-boundary, type-safety, migration, and formatting rules are enforced by `.oxlintrc.json`, `verification/enforce-architecture.ts`, `verification/check-migrations.ts`, `verification/verify-integrity.ts`, and Prettier via `pnpm ci:check` (never suppress them without a concrete invariant after `--`). Judgment rules that remain yours:

- Prefer simple, readable, flat code with minimal indirection. Split cohesive modules by responsibility before hitting oxlint's 400-line cap; never fracture a cohesive function solely for line count.
- Keep product data normalized and relational; do not pack relational rows into JSON to avoid joins. Keep schema and queries compatible with both SQLite and Postgres.
- Parse every runtime trust boundary once with Zod (`safeParse` for untrusted input/providers/webhooks; `parse` only where invalid data is an internal bug) and derive data types with `z.infer<typeof schema>`. Keep money in exact integer credits or cents (`costUsd` is the sole provider-reported float exception).
- Model mutually exclusive states as discriminated unions. Throw `AppError` (or leaf `Error` subclasses) and never swallow unexpected errors with silent fallbacks.
- Never hand-edit `src/routeTree.gen.ts`. Check `package.json` before adding dependencies.
- **Every App mode (`AUTH_MODE=everyapp`):** Read `docs/maintainers/every-app.md`; run with `pnpm dev:everyapp`, declare bindings in `everyapp.config.ts`, read identity only via `src/middleware/ensure-user/everyApp.ts`, and treat `public` routes as internet-exposed.

## Testing

- Follow `.agents/skills/test-audit/SKILL.md`. Tests protect real behavior, invariants, or plausible regressions—not library internals or mock wiring.
- Any change to auth/authz, billing/metering, persistence/migrations, provider serialization, Workflow state transitions, or URL policy MUST include a focused behavioral test that fails on pre-fix code.
- Test through public entry points; use real SQL evaluation rather than mocking Drizzle ORM builder chains; keep fixtures minimal via factories; set persistent mock defaults in `beforeEach` (Vitest `clearMocks` resets call history only); never export production helpers solely for tests (Knip fails CI).

## Mandatory Golden Path Protection and Regression Verification

Code is **not** complete merely because it compiles or one unit test passes.

### Canonical executable sources of truth

- Golden paths & invariants: `verification/golden-paths.json`, `verification/invariants.json` (`pnpm verify:registry`)
- Formal specs & mappings: `verification/formal/`, `verification/spec-mappings.json` (`pnpm verify:formal`)
- Core ADRs & architecture enforcement: `docs/maintainers/adrs/`, `verification/enforce-architecture.ts` (`pnpm verify:arch`)
- Migration safety & change impact: `verification/check-migrations.ts` (`pnpm verify:migrations`), `verification/impact-analysis.ts` (`pnpm verify:impact`)
- Incidents, mutation & integrity: `verification/incidents.json`, `verification/mutation/` (`pnpm verify:mutation`), `verification/verify-integrity.ts` (`pnpm verify:integrity`)

### Mandatory pre-implementation workflow

1. Read this `AGENTS.md`, any nested directory `AGENTS.md`, and applicable ADRs in `docs/maintainers/adrs/`.
2. Check affected golden paths, invariants, formal specs, and incidents via `pnpm verify:impact`, `verification/golden-paths.json`, `verification/invariants.json`, `verification/formal/`, and `verification/incidents.json`.

### Mandatory implementation requirements

- Preserve all business invariants at server, transaction, and database boundaries; reuse canonical implementations (`ADR-001`) and respect layer boundaries (`ADR-002`, `ADR-006`, `ADR-007`).
- Update formal specs (`verification/formal/`) and conformance tests when protected state-machine behavior intentionally changes (`ADR-005`).
- Add a failing-before-fix regression test and register every confirmed defect in `verification/incidents.json` (`ADR-011`). Register new critical routes, server functions, Workflows, or billing/auth modules in `verification/golden-paths.json` (`ADR-004`).

### Mandatory post-implementation workflow

1. Use `pnpm check:fast` during inner-loop edits; before handoff run `pnpm verify:impact`, `pnpm ci:check` (which runs `pnpm verify:all`), `pnpm test`, plus affected builds (`pnpm build`, `pnpm build:standalone`, `pnpm --dir web run build`) and E2E suites.
2. For critical auth, billing, or state-machine changes, run `pnpm verify:mutation` and confirm no baseline regression.
3. For every substantive PR, execute `.agents/skills/pr-video-evidence/SKILL.md`: run independent engineering review (`ponytail-review`, `merge-ready` / `docs/maintainers/review-guidelines.md`, `review-brief`, plus domain specialists such as `review-ui-states`, `review-simplify`, `test-audit`), resolve all P0/P1 findings (and P2 unless accepted) with independent re-review, record and inspect narrated video evidence (`pnpm devx:video-evidence`) or documented `non-demonstrable` evidence, and validate with `pnpm devx:verify-video-evidence`. Keep incomplete PRs in draft; never merge without explicit authorization.

### Prohibited agent behavior

Agents MUST NOT:

- Skip verification, fabricate execution evidence, or reuse stale video evidence from an earlier commit.
- Delete tests, add `.skip`/`.only`/`it.todo`/`skipIf`, strip assertions, or weaken coverage/mutation/perf baselines without `CODEOWNERS` approval.
- Disable lint rules, add `@ts-ignore`/`@ts-nocheck`/`@ts-expect-error` (except `.typecheck.test.ts`), or add lint-disable comments without a concrete invariant (`>=8` chars) after `--`.
- Remove golden paths, invariants, incidents, CI gates, or mandatory clauses from `AGENTS.md`.

## Plugin versions, docs, papercuts & handoff

- **Plugin versions:** Bump `plugins/openseo/{.codex-plugin,.claude-plugin,.cursor-plugin}/plugin.json` together (patch by default, once per PR vs `origin/main`) only when adding an MCP tool or shipped skill, or substantially changing a shipped skill. Always run `pnpm sync-plugin-skills` after editing shipped skills.
- **Docs & papercuts:** Keep `docs/` (excluding `docs/maintainers/`) and `web/content/docs/` strictly user-facing; put engineering specs/decisions in `docs/maintainers/`. Log small non-blocking repo friction in `.agents/PAPERCUTS.md` via `papercuts`. Promote only recurring high-risk review learnings to `docs/maintainers/review-guidelines.md`.
- **Upstream sync:** `.github/workflows/upstream-sync-playbook.yml` syncs `every-app/open-seo` on the 1st and 15th (2h time-box; keep upstream core + Relay UI + `// playbook-seam` markers).
- **Single handoff format (in reply):** Scale to the change and include: **Reused**, **New despite a candidate** (if any), **Affected** (shared callers/features), and **Checks** (exact commands + outcomes + limitations). Put PR descriptions in `simple-issue-description` format plus the `pr-video-evidence` manifest block.
