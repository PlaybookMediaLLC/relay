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

Produce concise, narrated, visually annotated verification evidence from the actual running branch so reviewers can inspect behavior asynchronously without checking out code or starting services. This is an engineering verification workflow (separate from the silent marketing profile `pnpm capture:product`).

## 1. When to execute

Run automatically—without waiting to be asked—before marking any PR ready for review, before declaring an implementation complete, and after any review-driven code change or frame-annotated feedback. Never reuse a recording or review approval from an earlier commit.

## 2. Independent engineering review (required before recording)

The implementing agent coordinates review in read-only subagent passes and MUST NOT self-certify blocking findings. Review subagents must inspect the actual `git diff`, source code, callers, and tests—never only a summary—and must not recursively launch this workflow.

### Core Relay review team (every substantive change)

1. **Senior engineering, security & invariants:** `.agents/skills/merge-ready/SKILL.md` + `docs/maintainers/review-guidelines.md` (tenant scoping, fail-closed billing/spend ledger, SQLite/Postgres parity, `withPgClient`/`pgStep`/`runBatch`, SSRF, concurrency).
2. **Structural & blast radius:** `.agents/skills/review-brief/SKILL.md` + `code-review-graph` MCP (falling back to targeted `rg` impact analysis if unavailable; never fabricate graph output).
3. **Simplicity & production quality:** `.agents/skills/ponytail-review/SKILL.md` + `.agents/skills/review-simplify/SKILL.md` (correctness → safety → scale → testing → performance → lean).

### Specialist reviewers (dispatch when relevant areas change)

- **Frontend & UI states:** `.agents/skills/review-ui-states/SKILL.md` (Base UI `render` prop, async loading/empty/error states, responsive layout, `SafeExternalLink`).
- **Backend, API, MCP & dual-dialect DB:** `docs/maintainers/review-guidelines.md` (server function → service → repo, Zod boundary parsing, `instrumentMcpToolHandler`, migration parity).
- **Security, billing & spend limits:** `docs/maintainers/review-guidelines.md` (integer credits/cents, fail-closed gates, idempotency, atomic `runBatch` audit writes).
- **Tests:** `.agents/skills/test-audit/SKILL.md` (no junk patterns, no ORM chain mocks, regression fails pre-fix).

### Severity & remediation loop

- **P0 (Critical)** and **P1 (High)** block readiness. **P2 (Medium)** must be resolved unless explicitly accepted. **P3 (Low)** is non-blocking.
- Consolidate and deduplicate findings, fix blocking issues with tests, rerun automated checks, and send fixes back to the independent reviewers until all P0/P1 findings are independently verified closed.

## 3. Environment & automated verification

1. Run the real Relay app on the current branch with deterministic local fixtures (`AUTH_MODE=local_noauth`, `pnpm db:migrate:local`, `pnpm seed:marketing` / `pnpm seed:rank-tracking`, or `VITE_E2E_GROWTH_FIXTURES=1`). Use sanitized fictional data; prevent real payments, provider spend, or external messages. Never bypass auth or validation.
2. Run all applicable quality gates and record real pass/fail outcomes:
   - `pnpm ci:check` (Prettier, Knip, TypeScript, Oxlint `--type-aware`, `verify:all`, `sync-plugin-skills`)
   - `pnpm test`
   - Affected builds (`pnpm build`, `pnpm build:standalone`, `pnpm --dir web run build`)
   - Affected Playwright E2E suites (`pnpm test:e2e:core`, `tests/playwright.growth.config.ts`, `pnpm test:e2e:mcp-isolation`)
   - `pnpm security:scan` when security-sensitive paths change

## 4. Storyboard, capture, annotations & narration

Build a concise storyboard mapping every acceptance criterion (including relevant error/edge/permission/billing states, not only the happy path) to route/action, assertion, visual callout, and narration.

Generate the recording using Relay's pipeline (`pnpm devx:video-evidence`, built on `scripts/video-evidence/{capture-core,tts,kokoro_tts.py,compose,schema,markdown,relay-workflows}.ts`):

- **Media profile:** MP4 (`+faststart`), H.264 (`libx264`, `yuv420p`), AAC (`128 kbps`, `48 kHz`), `1920 × 1080`, `30 fps`, target 30–120s (split large changes into focused clips), no background music.
- **Visual annotations:** Derive coordinates from live Playwright locators; show visible cursor movement, click ripples, bounding-box highlights, numbered callouts, and restrained zoom (`1.2x–1.4x`). Preserve `raw-capture.mp4`.
- **Spoken narration & sync:** Default local **Kokoro-ONNX** (`kokoro_tts.py`, optional `--tts-provider openai` or `--tts-provider espeak-ng`). Synthesize and measure each beat first (`runSynchronizedBeat`), pace screen holds to speech duration, assemble master audio via FFmpeg `adelay`/`amix`/`alimiter`, and emit synchronized burned-in captions plus `.srt`/`.vtt`/`.ass`/`transcript.txt`. Use direct factual engineering language.
- **Backend / infrastructure / non-demonstrable changes:**
  - Backend/API/DB/CI changes: `pnpm devx:video-evidence --workflow backend` recording real terminal/API/DB/test verification.
  - Pure prose or mechanical metadata: `pnpm devx:video-evidence --workflow non-demonstrable --reason "..." --artifact "..."`. Never silently skip verification.

## 5. Inspect, deliver & validate

1. Verify `ffprobe` codec/resolution/fps/duration and inspect `keyframes/*.png` + final MP4 for legible UI, accurate callouts, synchronized audio/captions, zero leaked secrets, and zero unintended broken UI.
2. Keep raw artifacts under `.pr-evidence/` (gitignored; never commit binaries). Attach the playable `.mp4` and consolidated review report in the review thread.
3. Add the generated `pr-evidence.md` summary (commit SHA, acceptance-criterion table, automated checks, independent review verdict, known limitations, and collapsible `<!-- pr-video-evidence:start --> ... <!-- pr-video-evidence:end -->` manifest) to the PR description alongside the `simple-issue-description` narrative.
4. Validate against the exact 40-char head commit SHA:
   ```bash
   pnpm devx:verify-video-evidence --body-file <pr-body-or-snippet>
   ```
5. On reviewer comments or frame annotations: translate every comment into acceptance criteria, fix + add regression tests, re-run independent review and checks, record a fresh video against the new SHA, attach it, and report addressed vs. outstanding items.

## 6. Readiness gate

Keep the PR in **draft** and report exact blockers honestly if any item is incomplete. Ready for review only when:

- [ ] Independent core + applicable specialist reviews passed with 0 unresolved P0/P1 blockers (and P2 resolved or explicitly accepted).
- [ ] `pnpm ci:check`, `pnpm test`, and applicable builds/E2E passed on the current head commit SHA.
- [ ] Narrated video (`1920 × 1080`, `30 fps`, H.264/AAC, synced captions/annotations) inspected and attached—or documented `--workflow non-demonstrable` artifact recorded.
- [ ] PR evidence manifest passes `pnpm devx:verify-video-evidence` against the exact head SHA with no exposed secrets or PII.
- [ ] Never merge without explicit maintainer authorization.
