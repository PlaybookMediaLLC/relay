# Relay Platform Charter (Plain-English Edition)

**Updated:** December 13, 2026 (Hardened by [Three Rounds of Council of 9 Reviews — 27 Independent Critiques](research/council-9-charter-review.md))  
**Owner:** Playbook Media LLC  
**Evidence Behind This:** [626 Verified Competitor Complaints](research/competitor-complaints-synopsis.md) ([full list](research/competitor-complaints-catalog.md), [JSON data](research/competitor-complaints-500.json)), aligned with [vision.md](../../vision.md), [company.md](../../company.md), and [Growth Execution Roadmap](GROWTH-EXECUTION-ROADMAP.md).  
**Honesty Note:** This charter explains **what Relay is built to own**, **the exact guardrails we enforce**, and **the order we build it**. Target pricing tiers below are hypotheses to test with real buyers—not claims of finished production features or proven traction.

---

## 1. What Relay Is (In One Sentence)

> **Relay is your AI Growth Engineer, verified to real payments: it watches your live website 24/7, tracks which landing pages actually bring paying customers, ships safe fixes and buyer pages through GitHub pull requests you approve, and plugs straight into the tools you already use.**

- **What budget it replaces:** A **$3,000–$8,000/month marketing agency or part-time growth engineer**—NOT a $29 analytics widget or a $19 uptime monitor. Winning even one extra annual software customer pays for a whole year of Relay.
- **Simple picture:** **Claude Code or Codex is the builder holding a hammer. PostHog is your indoor security camera. Relay is the outside scout, the 24/7 front-door alarm, and the cash-register referee proving which plays actually bring paying customers.**

### A Normal Week With Relay

- **Monday:** A code deploy accidentally breaks your signup page or drops a key search tag. Relay's 24/7 alarm confirms the break from two regions and opens a safe GitHub fix pull request.
- **Tuesday:** You review and merge the pull request. Relay re-checks the real live page to prove the form and tags actually work.
- **Friday:** Your weekly check-in skips vanity pageview charts and shows concrete funnel numbers—for example, _"42 search visitors hit your pricing page this week, 3 started checkout, 1 paid."_
- **Next Month:** Relay spots a high-intent `"Us vs. Competitor"` search you are missing, clones your site's own page template, runs you through a 60-second fact-check checklist, opens a clean pull request, and tracks whether visitors landing on that page actually buy.

---

## 2. Why ChatGPT, Claude Code, PostHog, and Old SEO Tools Don't Own This

We audited **626 real, verified user complaints** from Reddit, Hacker News, GitHub, and WordPress reviews:

- **Old SEO plugins broke trust:** **32.9%** of all complaints are bloated plugins (Yoast, RankMath, All in One SEO, Site Kit) crashing sites, injecting unwanted `class="ai-optimize"` tags (`#63`), or nagging users with ads (and **44.7%** of those users quit or uninstalled).
- **Legacy SEO suites trap buyers:** **18.5%** of all complaints are billing traps, and **62.9%** of those angry users canceled or demanded refunds—Semrush alone had a **63.4%** quit rate (`#281`), while RankMath auto-enrolled users into hidden $71 AI trials (`#420`). Another **8.3%** are pricing/credit-burn complaints (**51.9%** quit rate).
- **Google Analytics (GA4) frustrates founders:** **14.1%** of all complaints are GA4 and Search Console headaches—founders literally delete GA4 because pageviews don't show who paid (`#327`, `#328`).
- **Coding agents WILL crush thin SEO tools:** One real user (`#7`) already canceled Ahrefs and Semrush after plugging DataForSEO into Claude Code. If Relay is just a "meta-description pull-request button," Anthropic and OpenAI will wipe it out within a year. Meanwhile, Google AI Overviews and ChatGPT answer basic blog questions without sending clicks (`#591`, `#236`).

**What Claude Code, PostHog, and Vercel do NOT own:**

- **PostHog and Vercel only look _inside_ your app** after a visitor already shows up. They do not track outside buyer searches, competitor pricing shifts, or off-site AI recommendations—nor draft and maintain honest buyer pages across any host.
- **Claude Code and OpenAI Codex are stateless builders.** They do not keep multi-year search history, guard your live site 24/7 across deploys, tie landing pages to real subscription payments, or pool opt-in win data across hundreds of software companies (AI labs promise never to pool one customer's business numbers to help others).
- **So Relay integrates with PostHog, Vercel, and coding agents instead of fighting them:** reading PostHog events/feature flags and Vercel deploy hooks, and giving Claude Code/Codex a shared scoreboard through Relay's direct coding-agent connection.

---

## 3. Your First 3 Minutes & First-10 Founding Partner Offer

Asking a busy founder for GitHub write access, Search Console logins, and payment keys on Minute 2 kills 80% of signups. Relay proves value first:

1. **0:00–0:30 — Website URL only:** Paste your live website URL. No GitHub, Search Console, or billing keys yet.
2. **0:30–2:00 — Instant public check:** Relay scans your live homepage, pricing page, and sitemap (both with and without JavaScript), saving your first baseline automatically.
3. **2:00–3:00 — Real proof before any signup wall:** Relay shows (a) any live bug hurting Google visibility, AI readability, or signups today, (b) two high-intent buyer pages competitors rank for that you don't have, and (c) one exact fix previewed as a clean diff.
4. **Minute 3+ — Earned ask:** _Now_ Relay asks to connect GitHub to open that pull request and turn on 24/7 alarms. Search Console, PostHog, and billing keys come _after_ your first real fix ships.

### Closing Customers #1–#10 (First-10 Founding Partner Offer)

- **Pay $0 until live proof:** Run Relay free. You owe **$0** until Relay either catches a real live bug hurting signups/search **or** ships **one merged, live-verified pricing-clarity or buyer-page pull request** you approve.
- **Founding lock-in:** Once that first verified fix is live, lock in **$299/month for 12 months** (first 10 spots only), with 1-click cancel and pre-renewal reminders. If nothing ships in 30 days, you pay $0 and keep everything. _(No fake promises of overnight rankings or instant sales—only real, live-verified work.)_

---

## 4. The Five Layers of Relay (Honest Math, Honest Plumbing, Hard Safety)

### Layer 1 — The Cash-Register Scoreboard (Landing Pages → Real Payments)

- **What it does:** Keeps your Google Search Console history forever (past the 1,000-row screen cap and 16-month cutoff) and shows **which first-touch landing pages actually lead to signups and paid subscriptions**, right next to Google page clicks.
- **Honest tracking plumbing (no magic claims):**
  - **Page-level, never fake keyword-to-dollar claims:** Google Search Console only gives combined keyword totals—never per-user click IDs. Relay ties payments to **first-touch landing pages and channels** alongside Search Console page clicks, with an honest **"Unknown"** bucket whenever tracking is blocked.
  - **No bloated browser scripts:** Relay never injects heavy third-party tracking scripts or WordPress plugins. To capture landing pages across 14–45 day software buying cycles (where Safari deletes browser cookies in 7 days), Relay **either reads your existing analytics (PostHog / GA4) OR gives you a tiny, user-approved first-party server helper** that saves the landing page at signup and forwards clean tracking tags to billing.
  - **1-click plumbing check + timeline receipt:** A built-in self-serve test checks your signup-to-checkout wiring in plain English, and a Day-7 / Day-14 / Day-45 progress timeline highlights live-verified fixes and pricing clicks before slow revenue settles.
  - **Works across real billing providers:** Maps **Stripe, Paddle, LemonSqueezy, and Polar** webhooks into one clean payment format.
- **Keep four results separate (never fake credit):** (1) Did the code verify live? (2) Did search/AI exposure move? (3) Did pricing clicks, checkout starts, or signups move? (4) Did real payments move? If data is too small, say **"Too early to tell."**

### Layer 2 — Safe Fixes, Buyer Pages & AI-Readable Product Truth (Git-Repo-First)

- **What it does:** Ships high-intent fixes and buyer pages—pricing-page clarity improvements, honest `"Us vs. Competitor"` comparisons, `"Alternative to X"` pages, integration guides, and an **AI-Readable Fact Pack** (plain-HTML pricing/feature tables with zero JavaScript-only walls, structured pricing tags, public integration specs, and a code-backed `llms.txt` index so ChatGPT, Perplexity, and Google AI Mode quote accurate prices and features).
- **Explicitly Git-repo-first for paid execution:** Paid pull-request tiers require a **Git-backed website** (Next.js, Markdown/MDX, Astro, or Remix). We do **not** charge Framer or Webflow founders $349/month for manual copy-paste homework—free copy briefs stay in the 3-minute public check, and no-code CMS platforms (Webflow, Sanity) will only join paid execution later via **real CMS APIs** that publish and auto-verify live.
- **Strict PR quality & anti-hallucination rules:**
  - **Clone-only templates + green build gate:** Never let AI invent freehand React/Tailwind layouts from scratch in Month 1. Limit early PRs to surgical text edits on existing pages or cloning an approved template already in the founder's repo—and verify the repo's build passes (or fall back cleanly to a GitHub Issue + copy-paste brief / Claude Code prompt).
  - **60-second evidence-locked fact-check:** Every product or competitor claim must link to a saved live snapshot (your docs + competitor's pricing page) and pass a 60-second founder checklist _before_ Relay opens the PR.
  - **No spam factories:** Cap comparison/tool pages at **2–3 high-effort pages per month**, with **quarterly rival-fact checks** so stale competitor prices never cause false-advertising trouble.

### Layer 3 — 24/7 Site Alarm (Zero Alert Fatigue) & Traffic-Honest Testing

- **24/7 Live Site Alarm (Any Live Website, Day 1):** Watches your live URLs, HTML, sitemaps, and critical signup flows directly. Four strict rules ensure founders never mute Relay:
  1. **Two-region, two-strike confirmation:** Never alert on a single blip—require two consecutive failures from two separate regions 2–3 minutes apart.
  2. **5-minute deploy grace window:** Pause non-fatal alerts for 5 minutes when a deploy hook fires so mid-deploy swaps never cry wolf.
  3. **Bot-challenge & core-check filter:** Label Cloudflare `403`/`429` blocks as _"Monitor Blocked—Check Allowlist"_ (never "site broken"), and verify core rules (status code, accidental `noindex`, working signup form, primary CTA) instead of brittle full-HTML diffs that trip on A/B tests.
  4. **Two severity tiers:** Page **immediately** only for money-losing fires (pricing/signup 5xx, broken checkout, accidental `noindex` on buyer pages); roll minor tag drift into the **Friday Weekly Check-In**.
- **Testing matched honestly to traffic size:**
  - **Under 10,000 visits/month:** Never run fake 50/50 payment A/B tests (at 1,500 visits/month, proving a 20% lift takes **~39 months**!). Track **high-volume micro-steps** (pricing views, button clicks, checkout starts—5–10x more data), broken-funnel catches, and plain before/after checks.
  - **Over 10,000 visits/month or 300+ signups/month:** Wire test pull requests straight into your **existing feature flags (PostHog / Statsig)**—never forcing a second A/B tool—read the payment winner, and open the cleanup pull request. Every test follows Google's rules so Google's crawler always sees the exact same page a normal visitor sees.

### Layer 4 — The Off-Site Citation Radar & No-JS AI Readability Check

- **What it does:** Two checks working together:
  1. **No-JS AI Readability Check:** Fetches your own pricing, docs, and buyer pages with JavaScript turned off to flag hidden prices, blocked AI crawlers, or missing specs that stop AI assistants from recommending you.
  2. **Off-Site Citation Gap Radar:** Spots the **top 5 external pages and threads** (Reddit discussions, G2 reviews, GitHub repos, directories, trusted listicles) where competitors win AI and Google mentions, and delivers a concrete **response brief** (exact thread URL, what rivals claim, and verified facts/benchmarks from your own docs) so you can respond honestly as a real human. On higher tiers, approved creative can hand off to Playbook's **visual/social app (Shots)** or consented outreach to **outreach apps (Verify / Warmbly)**.
- **Hard trust rules:** Zero fake Reddit posts, zero paid votes, zero undisclosed endorsements. Snapshots from our **AI-search tracker (Elmo)**—once deployed—are locked permanently (never rewritten retroactively like `#282`) and always disclose whether data came from an API or a real consumer app.

### Layer 5 — The Opt-In Shared Playbook Brain (Year 3+ Network Moat)

- **Honest moat timeline:** Our **Year 1–2 moat** is **permanent single-company memory** (multi-year search history, live page snapshots, deploy-break logs, PR-to-payment proof) plus **24/7 workflow lock-in** (GitHub + PostHog + coding-agent link). Layer 5 unlocks once we pass **330+ paying accounts** and compounds into a network moat AI labs cannot copy.
- **Privacy & cold-start rules:**
  1. **Private by default:** Every company's revenue and funnel numbers stay 100% isolated unless they actively click **opt in**.
  2. **The 20-Company Rule:** Never compute or show a benchmark unless **at least 20 unrelated companies** are in that group (preventing rivals from reverse-engineering private revenue).
  3. **Group by universal page job first:** Pool wins across _all_ opt-in software companies by page job (pricing pages, comparison pages, signup flows)—cutting the cold-start wall ~10x (from ~3,333 to **~330 paying accounts**). Require **100+ monthly pricing/CTA clicks** for click benchmarks and **300+ monthly signups** for payment benchmarks.

---

## 5. Simple 3-Tier Pricing Ladder, Security Rules & Trust Promise

### Target Pricing Ladder (Test Hypotheses Protecting >75% Gross Margin)

| Tier                                                        | Target Price      | Who It's For & What's Included                                                                                                                                                                                                               | Hard Monthly Cost Cap (Built Into Relay)                                                            |
| ----------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **Free Hook**                                               | **$0** (one-time) | 3-minute live check (homepage, pricing, sitemap + No-JS AI check), 2 missing buyer-page gaps, 1 previewed fix diff. No recurring runs or GitHub access.                                                                                      | **$0.50/domain** (rate-limited, cached lookup)                                                      |
| **Starter** _(Founding 10: $299/mo after 1st verified fix)_ | **$349/mo**       | 1 Git-backed site, 24/7 Site Alarm (zero-noise rules), Search Console + billing scoreboard, **2 fix/buyer PRs/month** (template-cloned + 60s fact-check), weekly check-in, direct coding-agent link. No Elmo scraping or PostHog flag tests. | **$60/mo** data + AI cap (~83% margin floor; alerts at 80%, hard-stops at 100%)                     |
| **Growth**                                                  | **$1,199/mo**     | Up to 3 Git-backed sites, **3 maintained buyer/fix PRs/month**, quarterly rival checks, PostHog/Statsig feature-flag test PRs (10k+ visits/mo), and **Elmo Citation Radar** (top-5 response briefs).                                         | **$250/mo** total data/AI/Elmo cap (~79% margin floor; opt-in top-ups only, never surprise charges) |

### Hard Security & Trust Guardrails

1. **Lock GitHub PRs to safe paths:** Relay PRs are strictly blocked from editing CI workflows (`.github/workflows/*`), `package.json`/dependencies, authentication, or payment code—any disallowed diff is blocked and flagged immediately.
2. **Scrub before billing & isolate vaults:** Strip all query strings, tokens, and personal data from landing-page tracking tags before Stripe/Paddle/Polar sees them; store all read-only PostHog/billing keys and revenue in strictly tenant-isolated encrypted vaults.
3. **The Anti-Semrush Trust Promise:** 1-click self-serve cancel in settings, pre-renewal reminders before every charge, zero hidden auto-enrolled AI add-ons, and hard dollar spend caps on every plan.

### What We Will NOT Build

- No WordPress plugins or bloated third-party browser tracking scripts.
- No mass AI blog farms or robotic keyword-density score chasers.
- No standalone $500/month AI-visibility vanity dashboards.
- No second feature-flag/analytics clone competing head-on with PostHog.
- No automated Reddit bots, fake reviews, or spam backlink schemes.
- No paid copy-paste briefs priced like automated GitHub execution, and **no Elmo scraping or human editorial rescue below $1,000/month**.

---

## 6. Build Order: Five Gated Steps (No Boiling the Ocean)

| Step                    | What Ships                                                                                                                                                                                                                                                                                                                                                                                                                | Gate to Unlock Next Step                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Step 1 (Now — `P0`)** | **3-Minute URL First Run + Verified Change & Site-Alarm Spine + Weekly Check-In:** Save durable live page snapshots, enforce all 4 anti-false-alarm rules, add stack-gate/auto-brief fallback + 1-click billing-plumbing verifier + Day-7/14/45 timeline, ship **at least 1 template-safe pricing-clarity or buyer-page PR in Month 1** (with 60s fact-check + safe-path lock), and auto-verify live fixes on the server. | Close First-10 Founding Partners ($299/mo after 1st live-verified fix); prove Month-2 retention at >75% gross margin. |
| **Step 2 (`P1`)**       | **Multi-Stack & Multi-Billing Cash-Register Scoreboard:** Permanent Search Console storage + unified **Stripe / Paddle / LemonSqueezy / Polar** landing-page payment tracking + expanded Git adapters (Next.js route groups/`generateMetadata`, MDX, Astro, Remix) + AI-Readable Fact Pack (`llms.txt` + plain-HTML pricing tables).                                                                                      | Founders return weekly across 3+ months with low support load.                                                        |
| **Step 3 (`P1`)**       | **PostHog/Statsig-Wired Growth Execution ($1,199/mo Growth Tier):** Maintained comparison/integration pages (capped 2–3/mo + quarterly rival-fact checks) and—strictly for sites with **10,000+ visits/month**—test PRs wired into existing PostHog/Statsig feature flags with automatic winner cleanup PRs.                                                                                                              | Real upgrades from Starter ($349/mo) to Growth ($1,199/mo) with verified wins.                                        |
| **Step 4 (`P2`)**       | **Off-Site Citation Radar & Optional CMS APIs:** Deploy pinned read-only AI-search tracker **Elmo** on Growth+ tiers; deliver top-5 external citation response briefs + No-JS AI readability checks; add opt-in **Shots** / **Verify** handoffs (when ≥2 paying customers ask) or real Webflow/Sanity CMS API publishing only if demand warrants.                                                                         | Verified off-site citations and >75% gross margin after scraping costs.                                               |
| **Step 5 (`P2/P3`)**    | **Opt-In Shared Playbook Brain (330+ paying accounts):** Pool anonymized wins by universal page job across ≥20 unrelated opt-in companies (100+ monthly clicks for click benchmarks; 300+ monthly signups for payment benchmarks).                                                                                                                                                                                        | Measurable lift in customer win rates and multi-year retention.                                                       |

---

## 7. Kill Rules (When We Pause or Cut Scope)

Cut or re-architect immediately if live data shows:

- Paying founders leave because raw Search Console + DataForSEO + Claude Code gives them the same outcome with less friction.
- Human support or PR babysitting drags gross margin below **75%**.
- Month-2 retention stays weak even with weekly funnel check-ins, Month-1 template-safe PRs, and zero-noise 24/7 site alarms.
- Any test, page, or off-site workflow risks Google penalties, security leaks, false-advertising claims, or platform bans.

---

## Appendix: Honest Codebase Mapping (For Engineers)

- **Implemented foundations (`src/server/features/`):** `gsc/`, `ga4/`, `revenue/` (`revenueSync.ts` reads `relay_ft_path` / `relay_ft_source` from Stripe metadata), `conversion/`, `publishing/` (`MetadataProposalService.ts`, `CopyProposalService.ts`, `GithubAppService.ts`, `GithubIssueService.ts`), `opportunities/` (9 detectors), `seo-checks/`, `experiments/` (`RevertService.ts`), `work/`, `backlinks/`, `ai-visibility/`, `ai-search/`, `local-seo/`, `src/server/mcp/`, and `src/server/billing/spendAdmission.ts`.
- **Known unfinished scaffolding (do not overclaim):** `protection/` currently holds enrollment/readiness only (durable `page_snapshots`, `site_regressions`, and release-watch jobs remain open under M13/Protect); `split-tests/` (`splitStats.ts`) currently tests 30–200 SEO page pairs rather than PostHog/Statsig feature-flag visitor tests; `vendor/elmo/` is a pinned gitlink (`160000`) whose deployment and read-only REST client remain open under M20; Paddle/LemonSqueezy/Polar webhooks, safe-path PR guards beyond static metadata, 1-click `relay_ft_*` verifier, and Webflow/Sanity CMS APIs are Phase 1–4 roadmap items.
- **Milestone mapping:** Step 1 → M13 + Protect Spine + M7; Step 2 → M15 + M16; Step 3 → M10 + M17; Step 4 → M14/M20 + M18; Step 5 → M17 Scale.
- **Cited complaint IDs:** `#7`, `#63`, `#221`, `#236`, `#281`, `#282`, `#327`, `#328`, `#420`, `#591`, plus Next.js defects `next.js#79313` (`#615`), `next.js#35172` (`#613`), and `next.js#5214` (`#626`) in [`competitor-complaints-500.json`](research/competitor-complaints-500.json).
