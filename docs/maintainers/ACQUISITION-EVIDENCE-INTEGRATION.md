# Acquisition evidence, diagnosis, verified execution and learning

**Status:** Implementation map, with a narrow first code slice. This is not a claim that all nine capabilities are shipped, production-verified or commercially validated.  
**Authority:** [vision.md](../../vision.md), [founder-growth roadmap](GROWTH-EXECUTION-ROADMAP.md), and the live M13 [first-value issue #266](https://github.com/PlaybookMediaLLC/relay/issues/266).  
**Audience:** Founder-led software businesses with owner-authorized, source-controlled acquisition sites, initially Next.js.

## Customer contract

Relay closes the loop **observe → diagnose → prioritize → approve → change → verify → measure → learn**.

Keep **delivery**, **discovery/exposure**, **qualified behavior** and **economic outcome** separate. A merged pull request is not production deployment; a deployed fix is not proof of a changed search ranking; a before/after traffic rise is not proof of causal revenue lift. An evidence-backed **no action** is a valid decision.

This plan reuses existing repository capabilities and issues. It does not create another SEO dashboard, arbitrary coding agent, full attribution warehouse, event-sourcing stack, or AI blog factory.

## Nine gaps, implementation ownership and acceptance

### 1. Commercially important intervention ranking

**Existing:** `src/server/features/opportunities/services/detectors/scoreCandidate.ts`, first-touch revenue score and GSC/GA4 signals

**Tracking:** M1 [#226](https://github.com/PlaybookMediaLLC/relay/issues/226), conversion scope [#273](https://github.com/PlaybookMediaLLC/relay/issues/273), calibration [#327](https://github.com/PlaybookMediaLLC/relay/issues/327)

**Acceptance:** Introduce explicit buyer intent and qualified behavior, display value evidence and missingness, compare priority against founder-reviewed commercial relevance. Never call the current score predicted ROI.

### 2. Validate ranking against real results

**Existing:** Opportunity, experiment and revenue histories

**Tracking:** Page memory [#272](https://github.com/PlaybookMediaLLC/relay/issues/272), outcome ledger [#274](https://github.com/PlaybookMediaLLC/relay/issues/274), calibration [#327](https://github.com/PlaybookMediaLLC/relay/issues/327)

**Acceptance:** Frozen input snapshot at decision time, versioned ranking, site/time-separated holdout, mature outcomes, calibrated confidence and a no-promotion outcome for failed experiments.

### 3. Distinguish demand, seasonality, regressions and external changes

**Existing:** `src/server/features/growth/trafficDrop.ts`, `opportunityInvestigation.ts`

**Tracking:** Protect incident work [#233](https://github.com/PlaybookMediaLLC/relay/issues/233); traffic diagnosis [#328](https://github.com/PlaybookMediaLLC/relay/issues/328)

**Acceptance:** Compare same-page and control-page time series, year-over-year demand, affected query mix, indexing, deployments and search-update timelines. Classify *suspected* causes with supporting and conflicting evidence. Abstain for inadequate coverage.

### 4. Release history and source-to-page attribution

**Existing:** GitHub publisher, `DeploymentSignalService.ts`, deployment records

**Tracking:** M13 [#266](https://github.com/PlaybookMediaLLC/relay/issues/266), source mapping [#235](https://github.com/PlaybookMediaLLC/relay/issues/235), provenance [#329](https://github.com/PlaybookMediaLLC/relay/issues/329)

**Acceptance:** Immutable site/commit/deploy facts, known-good baseline, source map with explicit unsupported routes, compare relevant release changes against live postconditions, never equate temporal proximity with proof.

### 5. Broader safe edit coverage and verified production

**Existing:** `src/server/features/publishing/`, experiment deployment signals, `liveMetadata.ts`

**Tracking:** M13 [#266](https://github.com/PlaybookMediaLLC/relay/issues/266), safe fixes [#227](https://github.com/PlaybookMediaLLC/relay/issues/227), Protect resolution [#237](https://github.com/PlaybookMediaLLC/relay/issues/237)

**Acceptance:** Each edit type has a versioned target resolver, exact approved diff, application safety checks, immutable verification plan, live postcondition and negative fixtures. Unsupported edits fail closed and become tickets, not guessed writes.

### 6. One intervention and outcome history

**Existing:** Opportunity, approval, publishing and experiment repositories

**Tracking:** Page memory [#272](https://github.com/PlaybookMediaLLC/relay/issues/272), acquisition ledger [#274](https://github.com/PlaybookMediaLLC/relay/issues/274)

**Acceptance:** One durable cross-table intervention identity and event lineage from evidence revision through approver/PR/SHA/deploy/postcondition to later GSC/GA4/Stripe observations. Missing or inconclusive must remain visible.

### 7. Qualified conversions and uncertainty

**Existing:** `src/server/features/revenue/`, GA4, Stripe attribution

**Tracking:** Conversion definitions [#273](https://github.com/PlaybookMediaLLC/relay/issues/273), ledger [#274](https://github.com/PlaybookMediaLLC/relay/issues/274)

**Acceptance:** Product-specific signup/trial/activation/payment semantics, consent, source coverage, deduplication, event-lag and join reliability; distinguish measured zero from unknown. No cross-customer PII graph.

### 8. Reproducible, buyer-relevant AI visibility

**Existing:** `src/server/features/ai-visibility/services/aiVisibilityTrend.ts`, collection/evidence services

**Tracking:** AI-search experiment [#268](https://github.com/PlaybookMediaLLC/relay/issues/268), sampling [#330](https://github.com/PlaybookMediaLLC/relay/issues/330)

**Acceptance:** Version prompt/engine/model/market/brand cohorts, preserve answer/citation evidence, repeat measurements with controlled prompt panels, distinguish failed/no-answer/no-mention/mention/citation/recommendation and report sample uncertainty.

### 9. Live baselines, confirmed incidents and proven repairs

**Existing:** `src/server/features/protection/`, reviewer/alerts, publishing

**Tracking:** Baselines [#234](https://github.com/PlaybookMediaLLC/relay/issues/234) → incidents [#233](https://github.com/PlaybookMediaLLC/relay/issues/233) → source mapping [#235](https://github.com/PlaybookMediaLLC/relay/issues/235) → verified repair [#237](https://github.com/PlaybookMediaLLC/relay/issues/237)

**Acceptance:** Owner-accepted baselines, two-observation confirmation, incident fingerprint dedupe, fail-safe repair PR, original-rule recheck on production, proof of customer-owned vs Relay-originated correction and measured false alerts.

## Shared evidence contract

Extend existing records rather than building an unrelated persistence layer.

**Observation** records require organization/site/project scope, origin, source/provider/model when relevant, value and units, event time, collection time, valid window, denominator/coverage, limitations and immutable payload digest. Missing data is recorded as `unknown`, never inferred as zero.

**Intervention** records link an evidence revision to a hypothesis, opportunity or confirmed incident, score version/components, owner, approval, target URL, exact proposal hash, declared expected postcondition, permitted executor and measurement plan.

**Site change** records preserve repository identity, base/merge SHA, source-to-route mapping assumptions, PR/diff, deployment environment, observed deployment receipt and possible revert. An event timestamp is a correlation clue unless the original defect and repaired postcondition are independently observed.

**Verification** records identify check name/version, expected and actual value, fetched URL, status `passed|failed|unsupported|unknown`, observation time, applicable source scope, failure detail and related approved change. A rendered canonical match does not establish Google's chosen canonical or the running commit.

**Outcome** records keep separate delivery, exposure, qualified behavior and economic layers. They include study design, windows, event definitions, sample/consent/join coverage, confounders, observation result and noncausal/controlled classification. A controlled claim requires a valid experiment, not an LLM summary.

Every read/write must preserve tenant scoping, authorization, per-provider budgets, D1/Postgres migrations and test parity, retention policy, secret redaction and idempotent processing. No user-private analytics joins without an authorized scope and necessary consent.

## First implemented slice: supported live canonical checks

The first source change adds a **canonical-aware postcondition verifier** next to the existing experiment deployment reader:

- `src/server/features/experiments/liveMetadata.ts` reads the server-served HTML and exposes the single canonical href plus the number of canonical links. Duplicate canonicals are ambiguous.
- `src/server/features/experiments/livePostconditions.ts` verifies all supported changed metadata fields. A canonical value is resolved against the checked page URL. Incorrect, missing or duplicated canonical links do not create a live-match receipt.
- `src/server/features/experiments/DeploymentSignalService.ts` uses the verifier and preserves the separate GitHub production deployment requirement.
- Tests cover single and duplicate canonicals, mixed metadata conditions, missing page HTML and unsupported edits.

**Not implemented by this slice:** independent robots/X-Robots-Tag policy verification, JavaScript-rendered DOM checks, redirect checks, page copy and JSX/Markdown postconditions, structured data and CWV budgets, automatic fixes, source-to-template attribution or a causal lift model. Robots/copy/attribute changes remain manual rather than receiving a misleading `live_content_match`.

## Acceptance order — preserve existing priorities

1. **M13 first:** [#265](https://github.com/PlaybookMediaLLC/relay/issues/265) onboarding and credible opportunity, then [#266](https://github.com/PlaybookMediaLLC/relay/issues/266) exact human-approved PR, actual customer deployment and independently verified destination. Record real-site and negative-path evidence; passing unit tests is not enough.
2. **Release diagnosis and Protect:** [#234](https://github.com/PlaybookMediaLLC/relay/issues/234) accepted baseline, [#233](https://github.com/PlaybookMediaLLC/relay/issues/233) confirmed incident, [#235](https://github.com/PlaybookMediaLLC/relay/issues/235) conservative source mapping, [#237](https://github.com/PlaybookMediaLLC/relay/issues/237) live repair verification. Build the underlying evidence store only once.
3. **M16 conversion/evidence:** [#273](https://github.com/PlaybookMediaLLC/relay/issues/273) explicit buyer-qualified events and coverage, [#274](https://github.com/PlaybookMediaLLC/relay/issues/274) intervention history and separately labeled results. Preserve the existing 28-day baseline, 7-day washout and 28-day observation windows where applicable.
4. **M15 scored learning:** [#272](https://github.com/PlaybookMediaLLC/relay/issues/272) page memory/cooldowns and an offline ranking evaluation that freezes historical input evidence. A new ranker must outperform the original in held-out data without multiplying unsupported confidence.
5. **M14 AI visibility:** [#268](https://github.com/PlaybookMediaLLC/relay/issues/268) reproducible, cost-bounded buyer-intent observation with no guarantee of model citations.

## Negative-path evidence required before declaring complete

- Revoked repo authorization, changed base SHA, disputed source map, duplicated canonical, HTML fetch failure, unsupported edit type, multiple simultaneous changes and inconclusive signal must all **prevent a false verified state**.
- A temporary 500 or one missing sample must not create a confirmed SEO incident; an owner-accepted baseline must stay quiet.
- A demand-wide seasonal downturn must not be attributed to one deployment; an external search update observed during the drop remains a possible confounder, not proven cause.
- Changed analytics semantics, duplicate conversions and missing consent/source joins yield incomplete/unknown outcomes.
- AI collection failures do not count as zero mentions; reused prompts must keep stable cohort identity.
- Score evaluation must use the original evidence available at decision time, a frozen holdout and a documented ability to retain the current heuristic when the candidate is worse.
- Each live pilot records external authorization, duration, actual provider costs, review burden, deployment receipt, verification result and separately measured outcomes. No launch or pricing claim relies on fixture-only results.

## Evidence of completion

For each milestone, link a passing PR/CI run, deterministic negative fixtures, actual site acceptance receipt, deferred unsupported cases and remaining uncertainty. A specification, issue closure or passing mock test alone is not evidence of customer acquisition lift, repeat paid demand or complete production protection.
