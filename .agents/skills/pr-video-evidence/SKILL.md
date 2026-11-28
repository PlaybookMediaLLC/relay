---
name: pr-video-evidence
description: >
  Use for every implementation task, feature, bug fix, refactor,
  and pull request, including subsequent review corrections.
  Run independent engineering review and produce narrated video
  evidence of the actual running implementation, with visual
  annotations, passing assertions, synchronized captions, and
  playable review-thread attachments before declaring work
  complete or marking a pull request ready for review.
metadata:
  internal: true
---

# Narrated PR Video Evidence

## 1. Objective

Enable asynchronous engineering review without requiring the reviewer to check out branches, start applications, reproduce workflows, or manually verify every implementation.

Every applicable implementation must be accompanied by a concise, narrated, visually annotated recording that demonstrates the actual working functionality.

The reviewer should be able to inspect the code, watch the recording, annotate specific video frames or leave review comments, submit feedback, and review a corrected implementation.

This is a mandatory engineering verification workflow, not a marketing video production workflow.

## 2. When to execute

Execute this skill:

- Before marking any pull request ready for review.
- Before reporting an implementation as complete.
- After implementing a feature or fixing a bug.
- After addressing pull request review comments.
- After receiving visual annotations or frame-level feedback in the review thread.
- After changes that invalidate previous verification evidence.

Execute automatically, even when the user has not explicitly requested a recording, demonstration, or verification. Do not wait for the reviewer to request evidence.

## 3. Understand the implementation

Before recording:

1. Read the original task and acceptance criteria.
2. Inspect the implementation and relevant code changes.
3. Identify every affected user-facing workflow.
4. Identify relevant backend behavior and side effects.
5. Identify important edge cases and failure states.
6. Determine what observable evidence demonstrates that each acceptance criterion has been satisfied.

Create a verification plan mapping acceptance criteria to tests, browser or terminal actions, and observable results.

Do not merely demonstrate the happy path when the change also affects permissions, validation, billing/credit calculations, error handling, or data persistence.

## 4. Prepare the verification environment

Use the actual implementation from the current branch.

- Start the required Relay application and dependent services (`AUTH_MODE=local_noauth`, local D1 migrations via `pnpm db:migrate:local`, seeded data via `pnpm seed:marketing` / `pnpm seed:rank-tracking`, or `VITE_E2E_GROWTH_FIXTURES=1`).
- Use the repository's established setup and seed scripts.
- Use isolated, deterministic test fixtures.
- Authenticate using approved local/test accounts or modes.
- Verify the application is healthy before recording.
- Use fictional or sanitized customer, domain, and billing data.
- Prevent real payments, real provider spend, customer messages, emails, notifications, or other external side effects.

Never bypass authentication, permissions, or application validation to make a demonstration succeed. Never substitute a mock interface for a working application.

If environment setup fails, investigate and resolve the failure where possible. Otherwise, report the exact blocker and keep the PR in draft.

## 5. Execute automated verification

Run all applicable repository-mandated checks, including:

- Static checks (`pnpm ci:check`: Prettier, Knip, TypeScript across all tsconfigs, Oxlint `--type-aware`, `sync-plugin-skills` drift check).
- Unit and integration tests (`pnpm test`).
- Applicable builds when affected (`pnpm build`, `pnpm vite build`, `pnpm build:standalone`, `pnpm --dir web run build`).
- Applicable Playwright end-to-end tests (`pnpm test:e2e:core`, `pnpm exec playwright test -c tests/playwright.growth.config.ts`, `pnpm test:e2e:mcp-isolation`).
- Security, authorization, and billing/spend-limit checks (`pnpm security:scan` when security-sensitive paths change).

Reuse existing test infrastructure. For each demonstrated workflow, assert the expected result using the application UI, API response, database state, or another appropriate verification mechanism.

A successful video recording does not replace automated tests. Never claim a behavior works unless it has been observed and verified.

## Mandatory independent engineering review

Narrated video evidence must be generated only after the implementation has passed independent engineering review. A successful demonstration is not sufficient evidence of architectural correctness, security, billing accuracy, maintainability, or production readiness.

### 1. Discover repository-specific reviewers

Before implementation, inspect the repository's:

- `AGENTS.md`
- `.claude/CLAUDE.md`
- `docs/maintainers/review-guidelines.md`
- `.claude/skills/`
- `.agents/skills/`
- Other repository-defined review procedures

Load all applicable repository instructions. Identify available review skills/agents, their responsibilities, invocation conditions, and required quality gates. Reuse existing reviewer definitions rather than replacing them with generic review prompts. Current repository and product-specific guardrails take precedence over outdated assumptions.

### 2. Review orchestration

After implementation and initial verification, assemble an independent review team. The implementing agent acts as the review coordinator and dispatches independent reviewers in parallel where responsibilities do not require sequential execution.

Each reviewer must receive:

- Original task and acceptance criteria.
- Base branch and current commit SHA.
- Actual implementation diff (`git diff main...HEAD`).
- Relevant architecture and repository instructions (`AGENTS.md`, `docs/maintainers/review-guidelines.md`).
- Affected components, callers, and execution paths.
- Existing and newly added tests.
- Initial verification results.
- Known risks and unresolved questions.

Reviewers must inspect the actual source code and tests — never only the implementing agent's summary. Reviewers operate in read-only mode; the implementing agent coordinates all remediation to prevent conflicting edits.

The implementing agent must not be the sole reviewer of its own implementation. Review-only subagents must not recursively initiate additional review teams or the full `pr-video-evidence` workflow.

### 3. Mandatory Relay core review team

For every substantive code change in Relay, dispatch the following core independent review roles:

#### Senior engineering, security, and invariants reviewer

Source:

- `.agents/skills/merge-ready/SKILL.md`
- `docs/maintainers/review-guidelines.md`

Responsibilities:

- Implementation correctness and architectural integrity.
- Security, tenant and resource scoping (`requireProjectContext`, `withMcpProjectAuth`, SSRF URL policy, safe external links).
- Billing and spend-ledger fail-closed invariants (DataForSEO, Autumn, `spend_ledger`, `audit_events`).
- Dual-dialect SQLite and Postgres parity, `withPgClient`, `pgStep`, and atomic `runBatch`.
- Error handling, concurrency, race conditions, and test quality.

Require a critical assessment with concrete findings and a merge recommendation.

#### Structural and blast-radius reviewer

Source:

- `.agents/skills/review-brief/SKILL.md`
- `code-review-graph` MCP integration (`.mcp.json`, per `.claude/CLAUDE.md`)

Inspect:

- Risk-scored changed functions and crucial hunks (schema, DB writes, security, core logic, jank).
- Callers, callees, affected execution flows, and shared dependencies.
- Impact radius, existing test coverage, and untested high-risk behavior.

Use targeted source inspection to verify graph findings. If `code-review-graph` is unavailable or incomplete, explicitly report the limitation and perform targeted `rg` source-based impact analysis. Never fabricate graph results.

#### Simplicity and production-quality reviewer

Source:

- `.claude/skills/ponytail-review/SKILL.md`
- `.agents/skills/review-simplify/SKILL.md`

Evaluate the implementation in this order:

1. Correctness.
2. Safety.
3. Behavior under expected production load (scale).
4. Adequate testing.
5. Performance.
6. Lean / simplicity.

Identify unnecessary abstractions, duplicated code, unnecessary dependencies, speculative functionality, dead code, and maintainability problems. Every finding must include a concrete failure scenario or demonstrable cost. Prefer the smallest correction that solves the problem.

### 4. Specialist reviewer selection

Dispatch additional specialists according to affected functionality and risk profile. Do not omit an applicable specialist merely because the core review team reported no findings.

#### Frontend, React, and UI states

- Source: `.agents/skills/review-ui-states/SKILL.md` and `AGENTS.md` (TanStack Query/Router/Form, Base UI `render` prop, React 19 rules).
- Inspect runtime failures, hydration, async state, loading/empty/error states, accessibility, responsive layout (desktop and mobile widths), and safe external link handling.

#### Backend, API, MCP, and dual-dialect persistence

- Source: `docs/maintainers/review-guidelines.md` (Backend architecture, Normalized product data, SQLite and Postgres parity).
- Verify TanStack server function → service → repository layering, Zod boundary validation, verified tenant context, `instrumentMcpToolHandler`, `withPgClient`, `pgStep`, `runBatch`, and migration parity.

#### Security, billing, credits, and spend limits

- Source: `docs/maintainers/review-guidelines.md` (Hard invariants + Security boundaries).
- Dispatch a dedicated security and billing correctness review for changes affecting auth, OAuth, webhooks, external URL fetches, Autumn plans/credits, DataForSEO metering, `spend_ledger`, `audit_events`, workflows, or sensitive configuration.
- Verify integer monetary units (credits/cents), fail-closed gates, idempotency, retry/Workflow replay safety, atomic audit writes, and database constraints. Do not treat passing mocks as proof of real persistence or tenant isolation.

#### Tests and code quality remediation

- Source: `.agents/skills/test-audit/SKILL.md` and `.agents/skills/deslop/SKILL.md`.
- Enforce authoring-gate test quality (no junk patterns, no tautological tests, no ORM chain mocks) and targeted cleanup strictly within the affected implementation.

### 5. Cross-agent compatibility

These review procedures must work across Claude Code, Codex, Antigravity, Capy, or any supported coding agent. When native subagent invocation is available, dispatch independent review subagents with the full repository reviewer instructions. Never claim a reviewer was dispatched when no independent review occurred. If independent review is required but unavailable, report the blocker and keep the PR in draft.

### 6. Review findings and severity

Require every reviewer to provide structured findings containing:

- Reviewer identity and finding ID.
- Severity (`P0`, `P1`, `P2`, `P3`).
- File path and line numbers.
- Affected behavior and concrete failure scenario.
- Supporting evidence, recommended correction, and required verification.

Severity definitions:

- **P0 — Critical**: Cross-tenant data exposure, billing bypass or monetary corruption, credential exposure, unauthorized external actions, or critical data loss.
- **P1 — High**: Material correctness, authorization, dual-dialect parity, spend reconciliation, or reliability defects.
- **P2 — Medium**: Recoverable inconsistencies, limited operational failures, maintainability risks, and meaningful edge cases.
- **P3 — Low**: Non-critical readability, naming, and minor cleanup observations.

P0 and P1 findings MUST block readiness for review. P2 findings must normally be resolved before merge unless explicitly accepted by the authorized reviewer. P3 findings must not distract from higher-risk defects.

### 7. Consolidate and adjudicate findings

Collect all reviewer results into one consolidated review report:

- Deduplicate overlapping findings and verify each against actual source code.
- Resolve disagreements using concrete evidence; reject unsupported or speculative findings with documented rationale.
- Prioritize corrections by severity and identify shared root causes.

### 8. Mandatory remediation and re-review

Resolve all blocking findings following repository testing rules. After remediation:

1. Rerun the relevant automated checks.
2. Return the corrected implementation to the applicable independent reviewers.
3. Require independent verification that original findings are resolved and no new defects were introduced.
4. Repeat until all blocking findings are closed.

The implementing agent may not close blocking findings solely through self-certification. Never weaken tests, lint rules, validation, authorization, billing invariants, or quality gates to get a pass. If review cannot converge, keep the PR in draft and report the unresolved findings.

### 9. Final repository quality gates

For Relay, execute the required local verification gates:

```bash
pnpm ci:check
pnpm test
```

Plus applicable builds (`pnpm build`, `pnpm build:standalone`, `pnpm --dir web run build`), applicable Playwright E2E suites (`pnpm test:e2e:core`, `pnpm exec playwright test -c tests/playwright.growth.config.ts`), and video evidence verification:

```bash
pnpm devx:video-evidence --workflow <workflow> [options]
pnpm devx:verify-video-evidence --body-file <pr-body-or-snippet>
```

Any failed mandatory quality gate blocks readiness for review.

### 10. Review evidence manifest

Preserve a structured record (embedded in `.pr-evidence/<run>/evidence.json` and the consolidated review report) containing:

- Repository, base branch, and reviewed commit SHA.
- Reviewer identities, source definitions, and specialist selection rationale.
- Review scope, findings by severity, corrections applied, and independently verified resolutions.
- Accepted exceptions, outstanding findings, automated verification results, and final recommendation.

The review report and narrated video must describe the exact same commit SHA.

### 11. Narrated video generation

Generate the final narrated recording only after:

- Independent engineering review is complete.
- All blocking (P0/P1) findings are resolved and independently re-verified.
- Applicable mandatory quality gates pass.
- The final implementation commit SHA is known.

Include demonstration beats covering important defects identified and corrected during review where relevant. Deliver both the narrated video and consolidated engineering review report to the review thread and PR.

### 12. Subsequent review iterations

When human feedback results in implementation changes:

- Reassess blast radius and dispatch the core and applicable specialist reviewers.
- Resolve new and previously outstanding findings.
- Rerun required verification and regenerate the narrated video against the new commit SHA.
- Update the consolidated review report and PR evidence section.

Never reuse stale review approvals or recordings from an earlier commit.

### 13. Final readiness gate

An implementation must not be declared complete or marked ready for review until:

- Core review team and applicable specialists executed.
- Review findings consolidated and all P0/P1 findings independently verified resolved.
- P2 findings resolved or explicitly accepted.
- Repository quality gates (`pnpm ci:check`, `pnpm test`, and applicable E2E/builds) passed.
- Security and billing invariants verified where applicable.
- Consolidated review report and narrated video attached where applicable.
- Evidence manifest passes `pnpm devx:verify-video-evidence` against the exact head commit SHA.
- Remaining limitations explicitly disclosed.

Never merge without explicit maintainer authorization.

## 6. Build the demonstration storyboard

Generate a structured storyboard before recording. Each demonstration beat identifies:

- Acceptance criterion ID and description.
- Application route or starting state.
- Browser or terminal action and target element/control.
- Expected result and assertion confirming it.
- Spoken narration and visual annotation treatment.
- Estimated duration.

Organize the recording around what the reviewer needs to understand rather than the order code was written. Show the error or edge state where relevant, followed by the verified behavior. Prioritize evidence over presentation.

## 7. Capture the actual application

For web applications, use Playwright and Chromium via `scripts/video-evidence/capture-core.ts` and `pnpm devx:video-evidence`.

- Prefer Chrome DevTools Protocol (`Page.startScreencast`) for crisp, timestamped capture.
- Record actual interactions: navigation, visible cursor glide, click indicators, form inputs, menus/dialogs, data updates, validation messages, loading/success states, error/recovery states, and persisted state.
- Do not record long installs, compilation delays, irrelevant navigation, or unnecessary waiting.
- Never edit out genuine application failures to present a misleadingly clean recording.

## 8. Visual annotations

Every recording must make it immediately obvious which part of the interface is being discussed:

- Element bounding boxes and animated highlights.
- Visible cursor movement and click indicator ripples.
- Arrows, numbered callouts, and brief explanatory labels.
- Subtle spotlights around target components.
- Restrained camera zooms (capped around 1.2x–1.4x) where needed for readability.

Derive element coordinates from live Playwright locators. Keep annotations synchronized with narration and never obscure important values, error messages, or controls. Preserve an unmodified raw capture (`raw-capture.mp4`) alongside the annotated output.

## 9. Spoken narration

Every applicable demonstration must include clear, audible, intelligible spoken narration.

- Default local TTS provider: **Kokoro-ONNX** (`kokoro`, cached locally via `scripts/video-evidence/kokoro_tts.py` + `uv run`, zero npm dependency bloat).
- Optional approved cloud fallback: OpenAI TTS (`--tts-provider openai` with explicit `OPENAI_API_KEY`, never transmitting sensitive data).
- Optional local offline fallback: `espeak-ng` (`--tts-provider espeak-ng`, explicit opt-in only).

Generate narration per demonstration beat and measure exact audio durations before pacing recording beats.

Narration must explain:

- What was broken or missing and what changed.
- How the new behavior works and what happens on user interaction.
- Which acceptance criterion is being demonstrated.
- Relevant error states, edge cases, and limitations.

Use direct, factual engineering language. Never use music, promotional phrasing, generic intros/outros, or claims about unverified behavior.

## 10. Audio and video synchronization

Narration, recorded actions, visual annotations, cursor movements, and captions share one monotonic timeline:

- Synthesize and measure cue durations before pacing each visual beat (`runSynchronizedBeat`).
- Hold each screen beat at least for the full speech duration plus reading tail padding.
- Assemble the master audio track at exact recorded cue offsets via FFmpeg `adelay` + `amix` + `alimiter`.
- Generate `.srt`, `.vtt`, `.ass`, and `transcript.txt` from the exact same cue timestamps.

Verify there is no clipping, no truncated narration, no unintended silent gaps, and no narration talking over an unrelated screen.

## 11. Recording specifications

Default engineering verification profile:

- Container: MP4 (`+faststart`)
- Video codec: H.264 (`libx264`, `yuv420p`)
- Audio codec: AAC (`128 kbps`, `48 kHz`)
- Resolution: `1920 × 1080` (16:9)
- Frame rate: `30 fps`
- Captions: legible, synchronized lower-third subtitles (burned in + `.srt`/`.vtt` preserved)
- Background music: none
- Target duration: 30–120 seconds for straightforward changes; produce multiple focused recordings for large implementations rather than one sprawling video.

## 12. Backend and infrastructure implementations

For backend, API, database, worker, CI, or developer-tooling changes without a user-facing UI, use `pnpm devx:video-evidence --workflow backend` (or a custom terminal/API scenario) to record observable behavior:

- Real terminal execution, API requests/responses, database assertions, integration tests, worker processing, or performance measurements.
- Highlight the verified output lines and narrate what is being proved. Redact credentials and sensitive data.

For genuinely non-demonstrable changes (e.g., pure prose docs or mechanical metadata updates), run `pnpm devx:video-evidence --workflow non-demonstrable --reason "..." --artifact "..."` to record an explicit justification and equivalent verification artifacts. Never silently skip verification.

## 13. Evidence integrity

Every evidence manifest (`.pr-evidence/<run>/evidence.json` and the PR description block) binds the recording to:

- Repository name and branch name.
- Exact 40-character commit SHA.
- Pull request number (once assigned).
- Capture timestamp (ISO-8601).
- Application environment and routes/scope.
- Acceptance criteria, test commands, and assertion results.
- Video codec/resolution/fps/duration/SHA-256 and accessible URL.
- Independent engineering review verdict and reviewers.
- Known limitations.

Never reuse a recording from an earlier commit after relevant changes. Never fabricate footage, assertions, or review approvals.

## 14. Review the recording before delivery

Inspect every generated recording before presenting it:

1. Verify `ffprobe` confirms H.264 video, AAC audio, `1920 × 1080`, `30 fps`, and non-zero duration (enforced automatically by `composeEvidenceVideo`).
2. Inspect the generated `keyframes/*.png` at each demonstration beat and watch/verify the final MP4 to confirm legible UI text, sharp captions, accurate bounding boxes/highlights, synchronized narration, zero exposed secrets, and zero unintended broken UI states.
3. If any check fails, fix the recording or underlying implementation and regenerate.

## 15. Deliver evidence in thread and PR

- Deliver the actual playable `.mp4` attachment directly in the active review thread (Capy / Antigravity artifact directory + playable attachment) so the reviewer can inspect and annotate frames asynchronously.
- Include an accessible recording link and the generated `pr-evidence.md` block in the pull request description. Never expose private recordings on unapproved public file hosts.
- Preserve supporting artifacts locally under `.pr-evidence/` (gitignored): `raw-capture.mp4`, `transcript.txt`, `captions.srt`, `captions.vtt`, `keyframes/`, `playwright-trace.zip`, `evidence.json`, and `pr-evidence.md`.
- Never commit binary recording artifacts to the application repository (enforced by `.gitignore` and the `pr-video-evidence` CI check).
- If attachment delivery or video capture fails, report the exact blocker and keep the PR in draft.

## 16. Pull request evidence summary

Include the standardized output of `pnpm devx:video-evidence` (`pr-evidence.md`) in every applicable PR description alongside the `simple-issue-description` narrative:

```markdown
### Narrated verification

Recording: [Playable demonstration](<accessible-url>)
Commit: `<40-char-commit-sha>`

### Demonstrated behavior

| Acceptance criterion | Timestamp | Verification |
| --- | --- | --- |
| AC-1: ... | 00:00 | Passed |

### Automated checks

- `<command>`: **passed**

### Independent engineering review

- Reviewers: ...
- Blocking defects resolved: ...
- Verdict: **approved**

### Known limitations

- ...
```

Followed by the collapsible `<!-- pr-video-evidence:start --> ... <!-- pr-video-evidence:end -->` JSON manifest block validated by `.github/workflows/pr-video-evidence.yml`.

## 17. Visual feedback loop

When the reviewer annotates video frames or submits review comments:

1. Inspect every annotated frame and associated comment.
2. Retrieve the corresponding recording and commit context.
3. Locate the affected implementation and translate feedback into concrete acceptance criteria.
4. Implement the corrections and add/update regression tests.
5. Re-run independent engineering review and all applicable automated verification.
6. Generate a fresh narrated recording against the new commit SHA.
7. Attach the updated recording to the same thread and update the PR description evidence block.
8. Explicitly list which review comments are addressed and which remain outstanding.

Preserve prior recordings as historical evidence; never reuse an outdated recording for corrected behavior. Repeat until approved.

## 18. Relay repository integration

Inspect and reuse Relay's existing recording and verification infrastructure:

- Shared capture primitives: `scripts/video-evidence/capture-core.ts` (shared with `scripts/capture-product-video.ts`).
- TTS narration engine: `scripts/video-evidence/tts.ts` and `scripts/video-evidence/kokoro_tts.py`.
- Composition, captions, and FFprobe verification: `scripts/video-evidence/compose.ts`.
- Evidence schema, leak checks, and PR markdown: `scripts/video-evidence/schema.ts` and `scripts/video-evidence/markdown.ts`.
- Built-in isolated Relay workflows: `scripts/video-evidence/relay-workflows.ts`.
- CLI entrypoint: `pnpm devx:video-evidence` (`scripts/pr-video-evidence.ts`).
- Validator & CI check: `pnpm devx:verify-video-evidence` (`scripts/verify-pr-video-evidence.ts`) and `.github/workflows/pr-video-evidence.yml`.
- Existing Playwright fixtures & local seeding: `tests/playwright.core.config.ts`, `tests/playwright.growth.config.ts`, `src/server/e2e/growthProviderFake.ts`, `scripts/seed-marketing.ts`, `scripts/seed-rank-tracking.ts`.

Preserve `pnpm capture:product` (`scripts/capture-product-video.ts`) as the silent looping marketing video profile for `src/public/product/app-demo.{mp4,webm,webp}`. Engineering verification recordings use `pnpm devx:video-evidence` without marketing-specific duration, silence, or looping constraints.

## 19. Failure handling

If any mandatory verification step fails:

- Investigate and fix the underlying issue where possible, then rerun verification and regenerate evidence.
- If blocked, report the exact blocker, commands attempted, relevant error output, what remains unverified, and the action required to proceed.
- Keep the pull request in draft. Never bypass verification or invent evidence.

## 20. Definition of done

An implementation is ready for review only when:

- [ ] Original acceptance criteria are addressed.
- [ ] Independent core and specialist engineering reviews passed with zero unresolved P0/P1 blockers.
- [ ] Applicable automated tests and quality gates (`pnpm ci:check`, `pnpm test`, E2E) pass.
- [ ] Actual running implementation behavior has been verified.
- [ ] Relevant error states and edge cases have been examined.
- [ ] Narrated recording has been generated (`1920 × 1080`, `30 fps`, H.264/AAC).
- [ ] Visual annotations (cursor, clicks, bounding boxes, highlights, restrained zoom) are accurate.
- [ ] Captions and spoken narration are synchronized and legible.
- [ ] Recording has passed media and frame-level quality inspection.
- [ ] Evidence corresponds to the exact current head commit SHA.
- [ ] Playable recording and consolidated review report are attached in the review thread.
- [ ] Pull request evidence summary is updated and passes `pnpm devx:verify-video-evidence`.
- [ ] Known limitations are explicitly documented and no sensitive information is exposed.

For changes where video is genuinely inapplicable, document the justification and equivalent evidence via `--workflow non-demonstrable`. Never merge without explicit maintainer authorization.
