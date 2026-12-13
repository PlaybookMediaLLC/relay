# Relay Platform Charter (Plain-English Edition)

**Status: LOCKED FOR STEP-1 EXECUTION** · **Updated:** December 13, 2026 (Hardened across [Four Rounds of Council of 9 Reviews — 36 Independent Critiques](research/council-9-charter-review.md))  
**Owner:** Playbook Media LLC · **Evidence:** [626 Verified Competitor Complaints](research/competitor-complaints-synopsis.md) ([full list](research/competitor-complaints-catalog.md), [JSON data](research/competitor-complaints-500.json))  
**Honesty Note:** This charter defines **what Relay is built to own**, **our hard guardrails**, and **our build order**. Target pricing tiers below are buyer-test hypotheses, not claims of finished production features or proven traction.

---

## 3-Minute Summary

- **What Relay is:** Your **AI Growth Engineer, verified to real payments**—replacing a **$3,000–$8,000/month** agency retainer, not a $29 analytics widget.
- **Simple picture:** Claude Code/Codex is the builder with a hammer. PostHog is your indoor camera. **Relay is the outside scout, the 24/7 front-door alarm, and the cash-register referee.**
- **Why AI coding agents won't kill it:** Coding agents write code statelessly for one repo. Relay owns permanent multi-year search-to-payment memory, zero-noise 24/7 deploy alarms, outside-in buyer demand, PostHog/Stripe-verified growth execution, and (at scale) opt-in cross-company win benchmarks AI labs promise never to pool.
- **How you try it (3 minutes):** Paste your live URL only → instant live bug + No-JS AI readability + missing buyer-page check → previewed diff → _then_ connect GitHub, Search Console, and billing progressively.
- **Target pricing ladder (test hypotheses, >75% margin floor):** **Free Hook ($0)** → **Starter ($349/mo; Founding-10 offer $299/mo after 1st verified fix)** → **Growth ($1,199/mo)** with hard built-in monthly spend caps.
- **What we build right now (Step 1):** Finish the Verified Change & 24/7 Site-Alarm Spine + weekly funnel check-ins + Month-1 template-safe buyer/pricing PRs, and close our First 10 Founding Partners.

---

## 1. A Normal Week With Relay

- **Monday:** A deploy accidentally breaks your signup form or drops a key search tag. Relay's 24/7 alarm confirms the break from two regions and opens a safe GitHub fix pull request.
- **Tuesday:** You review and merge the pull request. Once production finishes deploying, Relay re-checks the live page to prove the form and tags actually work.
- **Friday:** Your weekly check-in skips vanity pageview charts and shows concrete funnel numbers—for example, _"42 search visitors hit your pricing page this week, 3 started checkout, 1 paid."_
- **Next Month:** Relay spots a high-intent `"Us vs. Competitor"` search you are missing, clones your site's own page template, runs you through a 60-second fact-check checklist, opens a clean pull request, and tracks whether visitors landing on that page actually buy.

---

## 2. Why Old SEO Tools, GA4, PostHog & Coding Agents Don't Own This

Our audit of **626 verified complaints** across Reddit, Hacker News, GitHub, and WordPress shows widespread buyer fatigue:

- **Bloated plugins broke trust:** **32.9%** of all complaints target plugins (Yoast, RankMath, All in One SEO, Site Kit) for crashes, unwanted `class="ai-optimize"` HTML tags (`#63`), and ad nagware (**44.7%** quit/uninstalled).
- **Billing & pricing traps drive churn:** **18.5%** of complaints are billing dark patterns (**62.9%** quit rate; Semrush alone hit **63.4%** churn, `#281`; RankMath auto-enrolled $71 AI trials, `#420`), and **8.3%** are pricing/credit-burn traps (**51.9%** quit rate).
- **GA4 frustrates founders:** **14.1%** target GA4 and Search Console—founders delete GA4 because pageviews don't show who paid (`#327`, `#328`).
- **Coding agents will crush thin SEO wrappers:** Users already cancel Ahrefs/Semrush after wiring DataForSEO into Claude Code (`#7`), while Google AI Overviews and ChatGPT eat generic blog clicks (`#591`, `#236`).

**How Relay wins alongside them:** PostHog and Vercel only see _inside_ your app after visitors arrive; Claude Code and Codex are stateless builders. Relay **integrates** with PostHog (reading events/feature flags), Vercel (reading production deploy hooks), and coding agents (via our direct coding-agent link), while owning the **Outside-In Buyer Loop** and **Cash-Register Scoreboard** none of them own.

---

## 3. First 3 Minutes & First-10 Founding Partner Offer

- **3-Minute URL-Only First Run:** (1) Paste your live URL only (0:00–0:30); (2) instant live scan of homepage, pricing, sitemap, and No-JS AI readability saving your first baseline (0:30–2:00); (3) see live bugs, 2 missing buyer pages, and 1 previewed diff (2:00–3:00); (4) _then_ earn GitHub access, Search Console, and billing connections progressively.
- **First-10 Founding Partner Offer (Fair Both Ways):**
  - **Pay $0 until live proof:** Billing ($299/month locked for 12 months, first 10 spots only) starts **only** when either (a) Relay catches a **new, post-signup revenue/index fire** confirmed from two regions (pricing/signup/checkout 5xx, accidental `noindex`, or broken primary CTA—never minor drift or pre-existing bugs) and you confirm it, **or** (b) Relay's approved pricing/buyer PR merges (or live checks confirm the same proposed fix shipped on `main`).
  - **Clean cap:** Unpaid pilots cap at **2 PR drafts or 30 days**—if neither triggers, monitoring pauses cleanly at **$0** and you keep everything.

---

## 4. The Five Layers of Relay (Honest Plumbing, Honest Math)

### Layer 1 — The Cash-Register Scoreboard (Landing Pages → Net Settled Cash)

- **Permanent Search + Payment Ledger:** Saves Google Search Console history forever (past the 1,000-row cap and 16-month cliff) and ties **first-touch landing pages** to **Stripe, Paddle, LemonSqueezy, and Polar** webhooks alongside Search Console page clicks. _(Never claims impossible keyword-to-dollar attribution; blocked traffic goes to an honest `"Unknown"` bucket.)_
- **Clean Accounting Rules:** Count **net settled cash normalized to USD** (ignore failed/dunning invoices, subtract refunds and lost chargebacks) and always separate **$0 trial starts**, **New Paid Customers**, **New Monthly Recurring Revenue**, and **renewals** so renewals never fake new page wins.
- **Privacy & Consent-First Plumbing:** Zero bloated third-party browser scripts or WordPress plugins. Capture landing pages via **existing analytics (PostHog/GA4) OR a tiny user-approved first-party server helper** that persists the landing page on the user record at signup (beating Safari's 7-day cookie wipe on 14–45 day buying cycles). Under EU/UK privacy law, write persistent cookies **only when user consent allows** (otherwise use cookieless same-session capture or `"Unknown"`), and never store IPs, fingerprints, or personal IDs in Relay.
- **Self-Serve Clarity:** Includes a **1-click plumbing verifier** (diagnoses missing signup→checkout wiring in plain English), a **Day-7 / Day-14 / Day-45 progress timeline**, and **four separate outcomes** (Code Verified Live / Search & AI Exposure / Pricing & Signup Steps / Real Payments—honestly saying _"Too early to tell"_ when sparse).

### Layer 2 — Safe Fixes, Buyer Pages & AI-Readable Product Truth (Git-Repo-First)

- **High-Intent Assets Only:** Ships pricing-page clarity edits, honest `"Us vs. Competitor"` and `"Alternative to X"` pages (capped at **2–3 high-effort pages/month**), integration guides, and an **AI-Readable Fact Pack** (plain-HTML pricing/feature tables with zero JS-only walls, structured pricing tags, public integration specs, and a code-backed `llms.txt` index).
- **Git-Repo-First Rule:** Paid pull-request tiers require a **Git-backed site** (Next.js, Markdown/MDX, Astro, or Remix). We do **not** charge Webflow/Framer founders execution prices for manual copy-paste briefs; no-code CMS platforms join paid execution only later via **real CMS APIs**.
- **PR Quality, Rival-Fact & Developer Etiquette Rules:**
  - **Clone-only templates + green build gate:** Never generate freehand React/Tailwind layouts in Month 1; edit existing text slots or clone an approved repo template, require a passing build, or fall back cleanly to a GitHub Issue + copy brief / coding-agent prompt.
  - **60-second evidence-locked fact-check & quarterly rival checks:** Date-stamp every rival claim (_"Verified Dec 2026 — US monthly list"_), write _"Custom / Contact Sales"_ when unlisted, and flag Cloudflare-blocked or toggle-hidden rival pages as _"Blocked—60-Second Manual Check Needed"_ instead of guessing.
  - **Respect developers' repos:** Never push directly to `main`, match repo Prettier/ESLint formatting, **never reopen a PR a developer closed**, keep at most **1 open non-urgent PR** at a time (auto-closing stale ones), and **never open non-urgent PRs or ping reviewers on weekends**.

### Layer 3 — 24/7 Site Alarm (Zero Alert Fatigue) & Traffic-Honest Testing

- **Monorepo & Production-Safe Watching:** Map each surface to `(repo, app_root, prod_env)` so builds and path locks stay scoped, `*.vercel.app` preview URLs (`noindex`) are ignored, deploy grace windows and live checks run only on **production deployment success**, and split `app` repos receive GitHub Issues rather than unauthorized writes.
- **Four Anti-False-Alarm Rules:** (1) **Two-region, two-strike confirmation** (2–3 min apart); (2) **5-minute deploy grace window**; (3) **Bot-challenge, cookie-banner & core-check filter** (label `403`/`429` as _"Monitor Blocked—Check Allowlist"_, dismiss EU cookie overlays, validate core status/`noindex`/form/CTA rules instead of brittle full-HTML diffs); (4) **Two severity tiers** (page immediately only for money-losing fires; roll minor drift into Friday Check-In).
- **Traffic-Honest Testing:** Under **10,000 visits/month**, track **high-volume micro-steps** (pricing views, button clicks, checkout starts) instead of fake 50/50 payment A/B tests (which take ~39 months at 1,500 visits/mo). Over **10,000 visits/month or 300+ signups/month**, wire test PRs into **existing PostHog/Statsig feature flags**—always serving Google's crawler the exact same page as visitors—read the payment winner, and open the cleanup PR.

### Layer 4 — Off-Site Citation Radar & No-JS AI Readability Check

- **Two Checks Working Together:** (1) **No-JS AI Readability Check** fetches your pricing and buyer pages with JavaScript off to catch hidden prices or blocked AI crawlers; (2) **Citation Gap Radar** spots the **top 5 external threads and pages** (Reddit, G2, GitHub, directories, listicles) where rivals win Google/AI recommendations and gives you a concrete **response brief** (thread URL, rival claims, verified facts from your docs) so you respond honestly as a human. Higher tiers can optionally hand off approved creative to Playbook's **visual/social app (Shots)** or consented outreach to **outreach apps (Verify / Warmbly)**.
- **Zero Astroturfing & Immutable AI History:** Never post disguised mentions or buy votes. Snapshots from our **AI-search tracker (Elmo)**—once deployed—are append-only (never rewritten like `#282`) and always state API vs. consumer-app source.

### Layer 5 — Opt-In Shared Playbook Brain (Year 3+ Network Moat)

- **Honest Timeline:** Our **Year 1–2 moat** is **permanent single-company memory** + **24/7 workflow lock-in** (GitHub + PostHog + coding-agent link). Layer 5 unlocks once we pass **330+ paying accounts**.
- **Privacy & Cold-Start Rules:** Strictly **private by default** (opt-in only); **20-Company Minimum Rule** (never compute/show a benchmark with fewer than 20 unrelated companies); pool by **universal page job** (pricing, comparison, signup) across all opt-in software companies first (~10x faster than splitting into 10 niches), requiring **100+ monthly pricing/CTA clicks** for click benchmarks and **300+ monthly signups** for payment benchmarks.

---

## 5. Pricing Ladder, Team Roles, Security & Hard Boundaries

### Target 3-Tier Pricing Ladder (Test Hypotheses Protecting >75% Gross Margin)

| Tier                                 | Target Price      | Included Scope & Team Governance                                                                                                                                                                                                                                                                                                                      | Hard Monthly Cost Cap                                                       |
| ------------------------------------ | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Free Hook**                        | **$0** (one-time) | 3-minute public scan (homepage, pricing, sitemap, No-JS AI check), 2 buyer-page gaps, 1 previewed fix diff.                                                                                                                                                                                                                                           | **$0.50/domain** (rate-limited, cached)                                     |
| **Starter** _(Founding 10: $299/mo)_ | **$349/mo**       | 1 Git-backed site, 24/7 zero-noise Site Alarm, Cash-Register Scoreboard, **2 fix/buyer PRs/month**, weekly check-in, direct coding-agent link. No Elmo scraping or flag tests.                                                                                                                                                                        | **$60/mo** data + AI cap (~83% margin floor; 80% alert, 100% hard-stop)     |
| **Growth**                           | **$1,199/mo**     | Up to 3 Git-backed sites, **3 maintained buyer/fix PRs/month**, quarterly rival checks, PostHog/Statsig flag-test PRs (10k+ visits/mo), **Elmo Citation Radar**. **Two lightweight roles:** _Growth Editor_ approves facts/copy and gets Friday check-ins; _Repo Owner_ merges in GitHub and gets 24/7 fire alerts only (never 2 AM marketing pages). | **$250/mo** total data/AI/Elmo cap (~79% margin floor; opt-in top-ups only) |

### Hard Security, Trust & Scope Guardrails

- **Security:** Lock GitHub PRs to safe paths (hard-block `.github/workflows/*`, `package.json`/dependencies, auth, and payment code); scrub all query strings and personal data from tracking tags before billing sees them; store keys and revenue in strictly tenant-isolated encrypted vaults.
- **Anti-Semrush Trust Promise:** 1-click cancel in settings, pre-renewal reminders, zero hidden AI add-ons, and hard dollar spend caps on every plan.
- **Explicitly Out of Scope:** WordPress plugins, bloated third-party browser scripts, bulk AI blog farms, standalone $500/mo GEO vanity dashboards, competing feature-flag/analytics clones, automated Reddit bots/spam links, paid manual copy-paste briefs, and **Elmo scraping or human editorial rescue below $1,000/month**.

---

## 6. Build Order (Five Gated Steps) & Kill Rules

| Step                    | What Ships                                                                                                                                                                                                                                                                                      | Gate to Unlock Next Step                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Step 1 (Now — `P0`)** | 3-Minute URL First Run + Verified Change & 24/7 Site-Alarm Spine (monorepo/prod-env scoped + 4 zero-noise rules) + weekly funnel check-in + 1-click plumbing verifier + Day-7/14/45 timeline + Month-1 template-safe pricing/buyer PR (safe-path lock, 60s fact-check, auto live verification). | Close First-10 Founding Partners ($299/mo after live proof); prove Month-2 retention at >75% gross margin. |
| **Step 2 (`P1`)**       | Permanent Search Console history + unified **Stripe / Paddle / LemonSqueezy / Polar** net-cash USD scoreboard (consent-gated) + expanded Git adapters (Next.js route groups/`generateMetadata`, MDX, Astro, Remix) + AI-Readable Fact Pack (`llms.txt` + plain-HTML pricing).                   | Founders return weekly across 3+ months with minimal support load.                                         |
| **Step 3 (`P1`)**       | Growth Tier ($1,199/mo): two-role workflow (Growth Editor + Repo Owner), maintained comparison/integration PRs (capped 2–3/mo + quarterly rival checks), and PostHog/Statsig feature-flag test PRs (10k+ visits/mo).                                                                            | Real upgrades from Starter to Growth with verified wins.                                                   |
| **Step 4 (`P2`)**       | Pinned read-only **Elmo** Citation Radar on Growth+ tiers (top-5 response briefs + No-JS AI checks); opt-in **Shots** / **Verify** handoffs (≥2 paying requests) or Webflow/Sanity CMS APIs only if demand warrants.                                                                            | Verified off-site citations and >75% gross margin after scraping costs.                                    |
| **Step 5 (`P2/P3`)**    | Opt-In Shared Playbook Brain (330+ paying accounts, ≥20 unrelated companies/group, grouped by universal page job).                                                                                                                                                                              | Measurable lift in win rates and multi-year retention.                                                     |

**Kill Rules:** Pause or cut immediately if paying founders prefer raw Search Console + DataForSEO + Claude Code, human rescue drags gross margin below **75%**, Month-2 retention stays weak despite weekly check-ins and Month-1 PRs, or any workflow risks Google penalties, security/privacy leaks, or platform bans.

---

## Appendix: Engineering & Open-Core Architecture Notes

- **Implemented foundations (`src/server/features/`):** `gsc/`, `ga4/`, `revenue/` (`revenueSync.ts` reads `relay_ft_path` / `relay_ft_source` from Stripe metadata; refund/chargeback/FX hardening needed for Step 2), `conversion/`, `publishing/` (`MetadataProposalService.ts`, `CopyProposalService.ts`, `GithubAppService.ts`, `GithubIssueService.ts`), `opportunities/` (9 detectors), `seo-checks/`, `experiments/` (`RevertService.ts`), `work/`, `backlinks/`, `ai-visibility/`, `ai-search/`, `local-seo/`, `src/server/mcp/`, and `src/server/billing/spendAdmission.ts`.
- **Unfinished scaffolding (do not overclaim):** `protection/` currently holds enrollment/readiness only (durable `page_snapshots`, `site_regressions`, and release-watch jobs remain open under M13/Protect); `split-tests/` (`splitStats.ts`) currently tests 30–200 SEO page pairs rather than PostHog/Statsig visitor flags; `vendor/elmo/` is a pinned gitlink (`160000`) whose deployment and read-only REST client remain open under M20; Paddle/LemonSqueezy/Polar webhooks, safe-path PR guards beyond static metadata, 1-click `relay_ft_*` verifier, and Webflow/Sanity CMS APIs are Steps 1–4 roadmap items.
- **OpenSEO upstream sync, dual-DB & hosting boundaries:** Keep new Relay logic inside `src/server|client/features/` and mark minimal upstream OpenSEO edits with `// playbook-seam` (`vite-plugin-relay-brand.ts`). Keep Layers 1–3 dual-dialect SQLite + Postgres (`src/db/*.schema.ts` ↔ `src/db/pg/*.schema.ts`, `runBatch()`, chunked under D1's 100 bind-parameter cap). **Layers 1–3 work self-hosted** (two-region probing requires multi-region workers); **Layer 4 managed services (Elmo, Shots, Verify/Warmbly) and Layer 5 cross-tenant Shared Playbook Brain are strictly hosted-only** and must never require cross-tenant tables in self-hosted builds.
- **Milestone mapping:** Step 1 → M13 + Protect Spine + M7; Step 2 → M15 + M16; Step 3 → M10 + M17; Step 4 → M14/M20 + M18; Step 5 → M17 Scale.
- **Cited dataset IDs:** `#7`, `#63`, `#236`, `#281`, `#282`, `#327`, `#328`, `#420`, `#591` in [`competitor-complaints-500.json`](research/competitor-complaints-500.json).
