# Relay Platform Charter (Plain-English Edition)

**Updated:** December 13, 2026 (Hardened by [Two Rounds of Council of 9 Reviews](research/council-9-charter-review.md))  
**Owner:** Playbook Media LLC  
**Evidence Behind This:** [626 Verified Competitor Complaints](research/competitor-complaints-synopsis.md) ([full list](research/competitor-complaints-catalog.md), [JSON data](research/competitor-complaints-500.json)), aligned with [vision.md](../../vision.md), [company.md](../../company.md), and [Growth Execution Roadmap](GROWTH-EXECUTION-ROADMAP.md).  
**Honesty Note:** This charter explains **what Relay is built to own** and **the exact order we build it**. It is **not** a claim that every step below is finished or proven in production today.

---

## 1. What Relay Is (In One Sentence)

> **Relay is your AI Growth Engineer, verified to real payments: it watches your live website 24/7, tracks which landing pages actually bring paying customers, opens ready-to-merge GitHub fixes and buyer pages you approve, and plugs straight into the tools you already use.**

- **What budget it replaces:** A **$3,000–$8,000/month marketing agency or part-time growth engineer**—NOT a $29 analytics widget or a $19 uptime monitor. At $299–$1,500/month, winning even one extra annual software customer pays for the whole year.
- **Simple picture:** **Claude Code or Codex is the builder holding a hammer. PostHog is your indoor security camera. Relay is the outside scout, the 24/7 front-door alarm, and the cash-register referee proving which plays actually bring paying customers.**

### A Normal Week With Relay

- **Monday:** A code deploy accidentally breaks your signup page or drops a key metadata tag. Relay's 24/7 alarm catches it live and opens a GitHub fix pull request.
- **Tuesday:** You review and merge the pull request. Relay re-checks the real live page to prove the form and tags actually work.
- **Friday:** Your weekly check-in skips useless pageview charts and shows concrete funnel numbers—for example, _"42 search visitors hit your pricing page this week, 3 started checkout, 1 paid."_
- **Next Month:** Relay spots a high-intent `"Us vs. Competitor"` search you are missing, drafts an honest, fact-checked comparison page pull request for you to approve, and tracks whether visitors landing on that page actually buy.

---

## 2. Why ChatGPT, Claude Code, PostHog, and Old SEO Tools Don't Own This

We audited **626 real, verified user complaints** from Reddit, Hacker News, GitHub, and WordPress reviews:

- **Old SEO plugins broke trust:** **32.9%** of complaints are bloated plugins (Yoast, RankMath, All in One SEO, Site Kit) crashing sites, injecting unwanted `class="ai-optimize"` tags (`#63`), or nagging users with ads.
- **Legacy SEO suites trap buyers:** **18.5%** are billing dark patterns (Semrush has a **63.4% churn rate** in our dataset) — surprise trial charges, no refunds, and hidden AI add-ons (`#281`, `#420`).
- **Google Analytics (GA4) frustrates founders:** **14.1%** of complaints are GA4 and Search Console headaches — founders delete GA4 because pageviews don't show who paid (`#327`, `#328`).
- **Coding agents WILL crush thin SEO tools:** One real user (`#7`) already canceled Ahrefs and Semrush after connecting DataForSEO to Claude Code. If Relay is just a "meta-description pull-request button," Anthropic and OpenAI will wipe it out within a year. Meanwhile, Google AI Overviews and ChatGPT answer basic blog questions without sending clicks (`#591`, `#236`).

**What Claude Code, PostHog, and Vercel do NOT own:**

- **PostHog and Vercel only look _inside_ your app** after a visitor already shows up. They do not track outside buyer searches, competitor pricing shifts, or off-site AI recommendations—nor draft and maintain honest buyer pages across any host.
- **Claude Code and OpenAI Codex are stateless builders.** They do not keep multi-year search history, guard your live site 24/7 across deploys, tie landing pages to real subscription payments, or pool opt-in win data across hundreds of software companies (AI labs promise never to pool one customer's business numbers to help others).
- **So Relay integrates with PostHog, Vercel, and coding agents instead of fighting them:** ingesting PostHog events/flags and Vercel deploy hooks, and giving Claude Code/Codex a shared scoreboard to read from.

---

## 3. Your First 3 Minutes (Zero-Friction Onboarding)

Asking a busy founder for GitHub write access, Search Console logins, and payment keys on Minute 2 kills 80% of signups. Relay earns trust in three minutes:

1. **0:00–0:30 — Website URL only:** Paste your live site URL. No GitHub, Search Console, or billing keys yet.
2. **0:30–2:00 — Instant public check:** Relay scans your live homepage, pricing page, and sitemap, and saves your first live baseline automatically.
3. **2:00–3:00 — Real proof before any signup wall:** Relay shows (a) any live bug hurting Google visibility or signups today, (b) two high-intent buyer pages competitors rank for that you don't have, and (c) the exact fix previewed as a clean diff.
4. **Minute 3+ — Earned ask:** _Now_ Relay asks to connect GitHub to open that pull request and turn on 24/7 alarms. Search Console, PostHog/analytics, and billing keys come _after_ your first real fix ships.

---

## 4. The Five Layers of Relay (Honest Math, Honest Plumbing)

### Layer 1 — The Cash-Register Scoreboard (Landing Pages → Real Payments)

- **What it does:** Keeps your Google Search Console history forever (past the 1,000-row screen cap and 16-month cutoff) and shows **which first-touch landing pages actually lead to signups and paid subscriptions**, right next to Google page clicks.
- **Honest tracking plumbing (no magic claims):**
  - **Page-level, never fake keyword-to-dollar claims:** Google Search Console only gives combined keyword totals—never per-user click IDs. Relay ties payments to **first-touch landing pages and channels** alongside Search Console page clicks, with an honest **"Unknown"** bucket whenever tracking is blocked.
  - **No bloated browser scripts:** Relay never injects heavy third-party tracking scripts or WordPress plugins. To capture landing pages across 14–45 day software buying cycles (where Safari deletes browser cookies in 7 days), Relay **either reads your existing analytics (PostHog / GA4) OR provides a tiny, user-approved first-party server/edge middleware** that saves the first landing page on the user record at signup and forwards `relay_ft_*` metadata to billing.
  - **Works across real billing providers:** Maps **Stripe, Paddle, LemonSqueezy, and Polar** webhooks into one clean payment format.
- **Keep four results separate (never fake credit):** (1) Did the code verify live? (2) Did search/AI exposure move? (3) Did pricing clicks, checkout starts, or signups move? (4) Did real payments move? If data is too small, say **"Too early to tell."**

### Layer 2 — Safe Fixes & High-Intent Buyer Pages (Any Stack)

- **What it does:** Ships real fixes and buyer pages that bring people ready to pay—honest `"Us vs. Competitor"` comparisons, `"Alternative to X"` pages, integration guides, pricing-page clarity fixes, and useful free calculators.
- **Works on real founder stacks (two clean lanes, no messy page builder):**
  - **Git repos:** Opens clean, human-approved GitHub pull requests for Next.js (App Router, Pages Router, route groups, `generateMetadata`), Markdown/MDX blogs, Astro, and Remix.
  - **Framer, Webflow, Sanity, Contentful, or Notion marketing sites:** Outputs a ready-to-paste copy brief (or a structured agent task for Claude Code/Codex) instead of pretending a Git PR can edit a no-code site.
- **Anti-spam & legal rules:** Cap comparison/tool pages at **2–3 high-effort pages per month** backed by real product facts/tests (never 30 thin template pages that trigger Google spam filters), and **auto-flag stale competitor pricing/features every quarter** to prevent false-advertising claims.

### Layer 3 — 24/7 Site Alarm & Traffic-Honest Testing

- **24/7 Live Site Alarm (Every Founder, Day 1, Any Stack):** Watches your live URLs, HTML, sitemaps, and critical signup flows directly (working on any host). When a deploy silently breaks tags (`next.js#79313` / `#615`, `next.js#35172` / `#613`, `next.js#5214` / `#626`) or drops pages off Google (`#221`), Relay alerts you and prepares a fix PR—then re-checks the live page to prove the bug is truly gone.
- **Testing matched honestly to traffic size:**
  - **Under 10,000 visits/month (Small/Early Sites):** Never run fake 50/50 payment A/B tests (at 1,500 visits/month, a 50/50 test takes **~39 months** to prove a 20% lift!). Instead, track **high-volume micro-steps** (pricing page views, CTA clicks, checkout starts—5–10x more data), broken-funnel catches, and plain before/after checks.
  - **Over 10,000 visits/month or 300+ signups/month (Scaled Sites):** Wire test PRs straight into the founder's **existing feature flags (PostHog / Statsig)**—never forcing a second A/B splitter—read the payment winner, and open the cleanup PR.
- **Zero-cloaking rule:** Every live test follows Google's official testing guidelines so Google's crawler always sees the exact same page a real visitor sees.

### Layer 4 — The Off-Site Citation Radar (Winning Google & AI Mentions Honestly)

- **What it does:** Buyers and AI chat apps (ChatGPT, Perplexity, Google AI Overviews) check **Reddit threads, G2 reviews, GitHub repos, directories, and trusted listicles**—not just your website. Relay spots the **top 5 external pages and threads** driving competitor recommendations and gives you a concrete **response brief** (exact thread/page URL, what competitors are claiming, and verified facts/benchmarks from your own docs/code) so you can respond honestly as a real human—or, on higher tiers, hand off approved creative to Playbook's **Shots** or consented outreach to **Verify / Warmbly**.
- **Hard trust rules:** Zero fake Reddit posts, zero paid votes, zero undisclosed endorsements. AI-search snapshots (via Elmo once deployed) are locked permanently (never rewritten retroactively like `#282`) and always disclose whether data came from an API or a real consumer app.

### Layer 5 — The Opt-In Shared Playbook Brain (Long-Term Compounding Moat)

- **Honest timing (Year 1–2 vs. Year 3+):** Our **Year 1–2 moat** is **permanent single-company memory** (multi-year search history, live page snapshots, deploy-break logs, PR-to-payment proof) plus **24/7 workflow lock-in** (GitHub + PostHog + coding-agent tools). Layer 5 unlocks once we pass **300+ paying accounts** and compounds into a network moat AI labs cannot copy.
- **How we beat the cold-start math without leaking privacy:**
  1. **Private by default:** Every company's revenue and funnel numbers stay 100% isolated unless they actively opt in.
  2. **The 20-Company Rule:** Never compute or show a shared benchmark unless **at least 20 unrelated companies** are in that group (preventing reverse-engineering).
  3. **Group by universal page job first (not 10 tiny niches):** Pool wins across _all_ opt-in software companies by page job (pricing pages, comparison pages, signup flows)—cutting the cold-start wall ~10x (from ~3,300 to ~330 paying accounts). Use **100+ monthly pricing/CTA clicks** for early click benchmarks and **300+ monthly signups** for payment benchmarks.

---

## 5. The "Anti-Semrush" Trust Promise & Hard Boundaries

Every pricing page and contract enforces five promises (directly countering the **62.9%** billing churn and **51.9%** pricing churn in our 626-complaint audit):

1. **1-click cancel** in settings—no email hoops or support tickets.
2. **Pre-renewal reminders** before every charge—no surprise trial rollovers.
3. **Zero hidden AI add-ons** auto-enrolled behind your back.
4. **Hard dollar spend caps** on paid research/AI calls—no surprise credit burn.
5. **Open to your coding agents:** Claude Code, Cursor, and Codex can connect via Relay's MCP server to read your scoreboard and work queue.

**What we will NOT build:**

- No WordPress plugins or bloated third-party browser tracking scripts.
- No mass AI blog farms or robotic keyword-density score chasers.
- No standalone $500/month AI-visibility vanity dashboards.
- No second feature-flag/analytics clone competing head-on with PostHog.
- No automated Reddit bots, fake reviews, or spam backlink schemes.
- **Hard margin floor:** Ban expensive Elmo AI scraping, custom bespoke page writing, and human editorial rescue below **$1,000/month** so SaaS gross margins stay **above 75%**.

---

## 6. Build Order: Five Gated Steps (No Boiling the Ocean)

| Step                    | What Actually Ships                                                                                                                                                                                                                                                                                                                                                                           | Why Founders Stay Past Day 45                                                                                                                   | Gate to Unlock Next Step                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Step 1 (Now — `P0`)** | **3-Minute URL First Run + Verified Change & Site-Alarm Spine + Weekly Check-In:** Save durable live page snapshots, catch live site/funnel bugs, track weekly pricing/CTA/checkout steps (via PostHog/GA4 or approved first-party server events), ship **at least 1 real buyer-page or pricing-clarity PR in Month 1** (not just metadata tweaks), and auto-verify live fixes on the server. | Prevents Day-45 "silent alarm + too early to tell" churn by showing concrete weekly funnel numbers and shipping visible buyer fixes in Month 1. | 5–10 paying founder partners ($299–$499/mo) complete verified fixes and stay past Month 2 at >75% gross margin. |
| **Step 2 (`P1`)**       | **Multi-Stack & Multi-Billing Cash-Register Scoreboard:** Permanent Search Console storage + unified **Stripe / Paddle / LemonSqueezy / Polar** page-level payment tracking + expanded change lanes (Next.js route groups/`generateMetadata`, MDX, Astro, Remix + ready-to-paste briefs for Framer/Webflow/headless CMS).                                                                     | Locks in multi-year single-company memory so founders never want to lose their revenue history.                                                 | Founders return weekly across 3+ months with low support burden.                                                |
| **Step 3 (`P1`)**       | **PostHog/Statsig-Wired Growth Execution & Buyer Page Maintenance:** Ship maintained comparison/integration pages (capped 2–3/mo + quarterly rival-fact checks) and—strictly for sites with **10,000+ visits/month**—wire test PRs into existing PostHog/Statsig feature flags, read the payment winner, and open the cleanup PR.                                                             | Justifies $750–$2,500/mo expansion by saving engineers 15+ hours/month without competing with PostHog.                                          | Real upgrades from entry tiers to $1,000+/mo programs with verified wins.                                       |
| **Step 4 (`P2`)**       | **Off-Site Citation Gap Radar ($1,000+/mo tiers):** Deploy pinned read-only **Elmo**; deliver top-5 external citation response briefs; add opt-in **Shots** / **Verify** handoffs only when ≥2 paying customers request the same workflow.                                                                                                                                                    | Tier floor protects margins against scraping/LLM judge costs.                                                                                   | Verified off-site citations and positive unit economics.                                                        |
| **Step 5 (`P2/P3`)**    | **Opt-In Shared Playbook Brain (300+ paying accounts):** Pool anonymized wins by universal page job across ≥20 unrelated opt-in companies (100+ clicks for click benchmarks; 300+ signups for payment benchmarks).                                                                                                                                                                            | Creates the compounding network moat AI labs cannot copy.                                                                                       | Measurable lift in customer win rates and multi-year retention.                                                 |

---

## 7. Kill Rules (When We Pause or Cut Scope)

Cut or re-architect immediately if live data shows:

- Paying founders churn because raw Search Console + DataForSEO + Claude Code gives them the same outcome with less friction.
- Human support or editorial fixes drag gross margin below **75%**.
- Month-2 retention stays weak even with weekly funnel check-ins, Month-1 buyer-page PRs, and 24/7 site alarms.
- Any test, page, or off-site workflow risks Google penalties, platform bans, false-advertising claims, or customer data leaks.

---

## Appendix: Honest Codebase Mapping (For Engineers)

- **Implemented foundations (`src/server/features/`):** `gsc/`, `ga4/`, `revenue/` (`revenueSync.ts` reads `relay_ft_path` / `relay_ft_source` from Stripe metadata), `conversion/`, `publishing/` (static Next.js App/Pages Router metadata & copy proposals, GitHub App, `GithubIssueService.ts` fallback), `opportunities/` (9 detectors), `seo-checks/`, `experiments/` (`RevertService.ts`), `work/`, `backlinks/`, `ai-visibility/`, `ai-search/`, `local-seo/`, `src/server/mcp/`, and `src/server/billing/spendAdmission.ts`.
- **Known unfinished scaffolding (do not overclaim):** `protection/` currently holds enrollment/readiness only (durable `page_snapshots`, `site_regressions`, and release-watch jobs remain open under M13/Protect); `split-tests/` (`splitStats.ts`) currently tests 30–200 SEO page pairs rather than live visitor/PostHog feature-flag tests; `vendor/elmo/` is a pinned gitlink (`160000`) whose deployment and read-only REST client remain open under M20; Paddle/LemonSqueezy/Polar webhooks and Framer/Webflow copy-brief lanes are Phase 2 roadmap items.
- **Milestone mapping:** Step 1 → M13 + Protect Spine + M7; Step 2 → M15 + M16; Step 3 → M10 + M17; Step 4 → M14/M20 + M18; Step 5 → M17 Scale.
