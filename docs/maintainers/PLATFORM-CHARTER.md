# Relay Platform Charter & Strategic Focus

**Adopted:** December 13, 2026  
**Owner:** Playbook Media LLC  
**Evidence Foundation:** [626 Semantically Verified Competitor & Market Complaints Dossier](research/competitor-complaints-synopsis.md) ([full catalog](research/competitor-complaints-catalog.md), [JSON dataset](research/competitor-complaints-500.json)), aligned with [vision.md](../../vision.md), [company.md](../../company.md), [Growth Execution Roadmap](GROWTH-EXECUTION-ROADMAP.md), and [Acquisition Execution Scale Plan](ACQUISITION-EXECUTION-SCALE-PLAN.md).  
**Status:** Governing platform focus and anti-drift charter for product, engineering, pricing, and positioning decisions. It defines where Relay concentrates investment and what Relay explicitly refuses to build.

---

## 1. The Single-Sentence Charter

> **Relay is the code-native organic acquisition and site-integrity execution platform for independent software founders: turning verified first-party and search evidence into exact, human-approved GitHub pull requests and independently verified production outcomes—with zero runtime plugins, zero credit traps, and zero fabricated ROI.**

---

## 2. Why This Focus Now (Grounded in 626 Verified Market Complaints)

Our audit of **626 semantically verified public complaints** across Reddit, Hacker News, GitHub (`vercel/next.js`), and WordPress.org 1–2★ reviews (purged from 1,487 raw candidates) plus Trustpilot/G2 dossiers reveals that the SEO and growth-tooling market is not suffering from a lack of features—it is suffering from a **structural collapse of user trust**:

| Competitor Failure Mode                                    | Verified Share / Signal                              | What Users Are Doing                                                                                                                                                                                                                                           | How This Centers Relay                                                                                                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Plugin Bloat, Forced AI & Site Breakage**                | **32.9%** (`206/626`) · **44.7% churn**              | Abandoning Yoast, RankMath, AIOSEO, MonsterInsights, and Site Kit over PHP 500/504 crashes, unwanted `class="ai-optimize"` HTML injection, unused DoubleClick scripts, and admin nagware.                                                                      | Relay stays **100% code-native via GitHub PRs**: zero runtime plugins, zero injected JS snippets, zero silent markup changes.                                    |
| **Billing Dark Patterns & Hostile Support**                | **18.5%** (`116/626`) · **62.9% churn**              | Churning off Semrush (`63.4%` churn), RankMath (`$71` auto-enrolled Content AI trial), Moz, Ubersuggest, and Search Atlas (OTTO top-ups billing after project deletion) over surprise rollovers and refund walls.                                              | Make the **Anti-Semrush Trust Contract** (1-click cancel, pre-renewal alerts, zero hidden AI add-ons, upfront spend caps) a core commercial wedge.               |
| **GA4 & Search Console First-Party Data Chaos**            | **14.1%** (`88/626`) · **20.5% churn**               | SaaS founders deleting GA4 (`#327`, `#328`) because pageviews don't connect to MRR; developers stuck behind GSC's 1,000-row UI cap and zero support during overnight de-indexing (`#221`).                                                                     | Unify **GSC + consented Stripe/qualified conversions** under Four Separate Evidence Clocks—never force founders to master GA4 Explorations.                      |
| **Next.js / Framework Silent SEO Regressions**             | **9.7%** (`61/626`) · `17` Next.js defects           | Developers hitting silent metadata placement bugs (`next.js#79313` / `#615`), crawler-invisible `next/head` OG overrides (`next.js#35172` / `#613`), trailing-slash SSR 404s (`next.js#5214` / `#626`), and overnight Cloudflare Workers de-indexing (`#221`). | Lead developer acquisition with **Next.js CI SEO checks (`relay-seo-check`) + Protect live verification**, directly matching Relay's Next.js-first architecture. |
| **Pricing & Credit Traps**                                 | **8.3%** (`52/626`) · **51.9% churn**                | Long-time Ahrefs and Semrush users quitting $129–$500+/mo shelfware and punitive keyword-tracking tiers (`#14`, `#282`, `#284`) to wire **DataForSEO + Claude Code** (`#7`).                                                                                   | Pair Relay's **metered DataForSEO spend admission + native MCP server** with bounded weekly acquisition programs rather than punitive credit gates.              |
| **AI Search / GEO Skepticism & "CEO Phone Test" Failures** | **4.0%** (`25/626`) + Profound/Peec/Otterly dossiers | Practitioners rejecting $200–$1,000+/mo GEO dashboards whose API-scraped "share of voice" contradicts real consumer apps and retroactively mutates exported history (`#282`, `#610`).                                                                          | Gate **M14 / M20 (Elmo)** strictly behind M13 proof; enforce immutable historical snapshots, explicit API vs. consumer provenance, and on-site actionability.    |

---

## 3. Target Customer & Explicit Non-Targets

### Who We Center On

1. **Primary Beachhead (Day-1 Buyer):** Independent software founders, indie hackers, and small developer-led SaaS teams who own a **GitHub-managed acquisition website (Next.js first)**, have limited time and zero dedicated SEO headcount, and want one trustworthy loop from real search/site evidence to a safe, verified production improvement.
2. **Expansion Account (Scale Path):** The same founder-led software company as its traffic, landing-page groups, conversion stakes, and acquisition budget grow (`M15`–`M17`)—expanding via higher-responsibility recurring acquisition programs rather than seat taxes or keyword-credit upsells.

### Explicit Non-Targets (Where Relay Refuses to Compete)

- **WordPress SMB Plugin Ecosystem:** No WordPress plugins, no runtime script injection, no freemium admin-dashboard nagware.
- **Mass AI Content Farms & "Green Score" Keyword Stuffers:** No bulk blog generation, no arbitrary NLP keyword-density chasing (Surfer/Jasper/RankMath style), and no unverified product claims.
- **Standalone GEO / AI-Visibility Vanity Dashboards:** No $500/mo prompt-score dashboards detached from verifiable website work.
- **Enterprise Procurement / Agency Seat-Farm Suites:** No complex multi-tier enterprise RBAC, white-label agency reporting portals, or annual lock-in sales motion before founder repeat retention is proven.
- **Adjacent Playbook Product Territory:** Release kits, visuals, and social distribution belong to **Shots**; outbound prospecting and cold outreach belong to **Verify / Warmbly**; generalized Product Reality Engine / Sync / Relay-owned Launch remain frozen unless separately justified by paid demand.

---

## 4. The Five Non-Negotiable Platform Principles

Every feature, PR, pricing tier, and marketing claim must pass these five tests:

1. **Code-Native Execution, Zero Runtime Footprint:** Every customer website change is delivered as an exact-fingerprint, human-approved GitHub pull request (`src/server/features/publishing/`)—never a runtime JS snippet, never an auto-merge, never a silent HTML/CSS injection. When a target file or route is unsupported, Relay fails closed into a reviewable GitHub issue (`GithubIssueService.ts`) rather than guessing.
2. **The Anti-Semrush Trust Contract:** 1-click self-serve cancellation, explicit pre-renewal reminders, zero auto-enrolled AI add-ons, zero punitive credit burn on basic navigation/filtering, and transparent per-task provider spend limits (`spendAdmission.ts`).
3. **One Verified Action Over Twenty Dashboards:** Optimize for completing a real decision cycle—not dashboard time or edit volume. A weekly review that concludes **No Action Needed** with clear evidence is a first-class successful product outcome.
4. **Four Separate, Honest Evidence Clocks:** Never collapse shipped code into search lift or before/after clicks into causal revenue. Always report separately:
   - **Execution:** Approved diff → merged PR → fresh independent live production postcondition.
   - **Exposure:** Search Console queries/clicks, consented sessions, or reproducible AI-search samples.
   - **Qualified Behavior:** Founder-defined signup, trial, demo, or activation events with explicit coverage.
   - **Economic Result:** Authorized Stripe/billing observations with explicit attribution limits and `Inconclusive / Unknown` states preserved honestly.
5. **Immutable, Reproducible AI-Search Provenance:** Historical snapshots are append-only (never retroactively altered after export), collection surfaces (API vs. consumer app) and model run-to-run variance are always disclosed, models are never blended as equivalent, and AI visibility findings are surfaced only when actionable.

---

## 5. Three Focused Platform Pillars (Investment Allocation)

### Pillar 1 — Core Loop: Grow Execution (`P0` · M13 → M15 → M10)

- **Own the end-to-end loop:** Evidence-backed opportunity (`src/server/features/opportunities/services/detectors/`) → exact source-mapped proposal → explicit human approval → GitHub PR → **independent automated live production verification** → weekly memory & cooldowns (`workCycle.ts`).
- **Immediate technical gap to close:** Replace manual human deployment attestation (`docs/EXPERIMENTS.md`) with automated, fresh live-URL postcondition verification (M13 slice E4), then expand safe Next.js publishing adapters one verified class at a time (static App/Pages Router metadata → MDX/content files → static `generateMetadata` lookup maps).

### Pillar 2 — Developer Wedge & Site Integrity: Protect + CI Checks + MCP (`P0/P1` · Protect / M19)

- **Distribution entry point:** Pair **`relay-seo-check` (GitHub CI SEO checks)** and Relay's **native MCP server (`src/server/mcp/`)** as the natural developer wedge—directly capturing the cohort already wiring DataForSEO + Claude Code (`#7`) and preventing silent Next.js metadata/sitemap/canonical regressions (`#615`, `#613`, `#626`, `#221`).
- **Protect completion gate:** Finish durable `monitored_pages` baselines, regression detection outside Relay-initiated PRs, and original-rule live repair verification (`relay-release-assurance-audit.md`) to test Protect beside Grow in M7 paid founder pilots.

### Pillar 3 — Founder Outcome Clarity & Bounded AI Evidence (`P1/P2` · M16 + M14/M20)

- **Replace GA4 pain with SaaS funnel clarity (M16):** Make GSC + consented Stripe/qualified conversion tracking effortless for founders who deleted GA4 (`#327`, `#328`), while giving pre-traffic sites honest technical/indexability value instead of fabricated forecasts.
- **Bounded Elmo AI-Search Evidence (M14 / M20):** Keep `vendor/elmo` isolated as a separately deployed, pinned read-only REST service (`ELMO-EVIDENCE-INTEGRATION.md`). Pilot 10–20 buyer prompts on a Playbook property first; promote to customers only if it yields verified on-site website actions beyond DataForSEO at sustainable unit cost.

---

## 6. Sequenced Execution Focus & Kill Criteria

### Active Focus Sequence

1. **P0 — M13 End-to-End Proof:** Complete one external founder site loop from opportunity → approved GitHub PR → **independently verified live production state** → honest follow-up observation, with negative paths (stale SHA, unsupported route, revoked token, sparse data) failing safely.
2. **P0 — M7 / M17 Commercial Proof:** Run paid Grow vs. Protect founder pilots (target 5–10 paying design partners) under the Anti-Semrush Trust Contract; measure actual payment, repeat second-cycle decisions, provider + support gross margin, and explicit refusal reasons.
3. **P1 — M15 / M16 Recurring Program & Qualified Outcomes:** Make the weekly `This Week` review cycle (including valid No-Action weeks) and Four-Clock outcome ledger sticky enough to earn renewals without manual engineering rescue.
4. **P2 — M14 / M20 Demand-Gated AI Evidence:** Advance Elmo integration only after M13 proof and validated cost/actionability on Playbook sites.

### Explicit Stop / Narrow Conditions

Pause, narrow, or kill any workstream that triggers these signals:

- Founders consistently prefer raw Search Console + Claude Code / Cursor over Relay's approval, verification, and memory loop.
- Recommendations require heavy manual editorial or engineering rescue to produce safe, accurate diffs.
- Customers refuse scoped repository/GSC permissions at rates that break CAC payback.
- Second-cycle weekly engagement collapses once initial obvious technical fixes ship.
- Provider + AI + routine support costs erode contribution margin on tested program tiers.
- Any feature drifts toward runtime script injection, bulk AI content generation, vanity scoring, or opaque billing.
