# Relay Platform Charter (Plain-English Edition)

**Updated:** December 13, 2026 (Revised after [Council of 9 Review](research/council-9-charter-review.md))  
**Owner:** Playbook Media LLC  
**Evidence Behind This:** [626 Verified Competitor Complaints](research/competitor-complaints-synopsis.md) ([full list](research/competitor-complaints-catalog.md), [JSON data](research/competitor-complaints-500.json)), aligned with [vision.md](../../vision.md), [company.md](../../company.md), and [Growth Execution Roadmap](GROWTH-EXECUTION-ROADMAP.md).  
**Honesty Note:** This charter says **what Relay is built to own** and **in what order**. It is **not** a claim that every layer below already works in production today.

---

## 1. What Relay Does (In One Sentence)

> **Relay watches your live website 24/7, tracks which pages and changes actually bring paying Stripe customers, helps ship safe fixes and buyer pages through GitHub pull requests you approve, and learns what works across real software businesses so you stop guessing.**

Think of it like this: **Claude Code or Codex is the builder holding a hammer. Relay is the scoreboard, the 24/7 security alarm, and the coach who knows which plays actually win games.**

---

## 2. Why ChatGPT, Claude Code, and Old SEO Tools Don't Solve This

We audited **626 real, verified user complaints** from Reddit, Hacker News, GitHub, and WordPress reviews. Two things jumped off the page:

1. **Old SEO & analytics tools broke everyone's trust:**
   - **32.9%** of complaints are bloated plugins (Yoast, RankMath, AIOSEO, Site Kit) crashing sites, injecting unwanted `class="ai-optimize"` tags (`#63`), or nagging users with ads.
   - **18.5%** are billing traps (Semrush has a **63.4% churn rate** in our dataset) — surprise trial charges, no refunds, and hidden AI add-ons (`#281`, `#420`).
   - **14.1%** are Google Analytics (GA4) & Search Console headaches — founders literally delete GA4 because "pageviews" don't tell them who paid (`#327`, `#328`).
2. **Coding agents alone aren't enough either (and they WILL crush thin SEO tools):**
   - A real user in our dataset (`#7`) already canceled Ahrefs and Semrush after plugging DataForSEO into Claude Code.
   - Any AI coding agent can rewrite a title tag, draft a blog post, or open a GitHub PR in 15 seconds. **If Relay is just a "safe SEO PR button," Anthropic and OpenAI will crush it within a year.**
   - Worse, Google AI Overviews and ChatGPT answer basic blog questions without sending clicks (`#591`, `#236`). Tweaking meta descriptions alone will never build a $100M company.

**What Claude Code and OpenAI will NOT own:**

- Watching your live site and Stripe cash register **24/7** so you never silently fall off Google (`#221`) or break a signup page.
- Proving **which specific pages, changes, and experiments actually brought paying customers** (instead of guessing from pageviews).
- Running **safe, real-world conversion tests** wired straight to Stripe payments.
- Pooling **opt-in, anonymized win data across many software companies** to learn what actually converts (AI labs promise never to pool one customer's business numbers to help others).

---

## 3. The Five Layers of Relay's Full-Funnel Acquisition OS (Explained Simply)

Instead of pitching five separate startups at once, every piece fits into **one loop** that grows deeper as a founder's business grows:

### Layer 1 — The Cash-Register Scoreboard (Permanent Data + Stripe Truth)

- **What it does in plain English:** Saves your Google Search Console data forever (no 1,000-row cap or 16-month cliff), tracks what people click on your site, and connects it straight to **real signups and Stripe payments**—without forcing you to fight GA4.
- **Keep four things separate (never fake credit):**
  1. **Did the code go live?** (We checked the real live page, not just a merged PR.)
  2. **Did more people see it?** (Google clicks, impressions, or AI answers.)
  3. **Did people take action?** (Pricing clicks, checkout starts, signups.)
  4. **Did money show up?** (Stripe payments—and if there isn't enough data yet, we honestly say **"Too early to tell."**)
- **What already exists in code:** `gsc/`, `ga4/`, `revenue/` (Stripe), `conversion/`, `activity/`, `work/`, `spendAdmission.ts`.

### Layer 2 — Safe Fixes & Real Buyer Pages (Code-Native, Zero Plugins)

- **What it does in plain English:** Instead of churning out generic AI blog spam, Relay helps fix real site problems and ship **high-intent buyer pages**—like honest `"Us vs. Competitor"` comparisons, `"Alternative to X"` pages, integration pages, pricing-page clarity fixes, and useful free calculators—always through a clean GitHub Pull Request that **you** approve.
- **Hard quality rules (from Council of 9):**
  - **No spam factories:** Cap high-effort comparison/tool pages at **2–3 per month** for proven buyer searches, backed by real product facts/tests—never 30 thin template pages that get flagged by Google as Scaled Content Abuse.
  - **Auto-flag stale rival claims:** Quarterly checks so outdated competitor pricing or features never create legal (false advertising) headaches.
  - **Zero runtime plugins:** Relay never installs a bloated WordPress plugin or injects hidden scripts that slow down your site (`#208`) or break when you cancel.
- **What already exists in code:** `publishing/` (App & Pages Router metadata, copy proposals, GitHub App, GitHub Issue fallback), `opportunities/` (9 detectors), `docs/`. _(Still narrow on dynamic routes; fails closed to a GitHub Issue when unsure.)_

### Layer 3 — 24/7 Site Alarm & Smart Conversion Testing

- **What it does in plain English:** Two jobs—one for **every** founder on Day 1, and one that unlocks as your traffic grows:
  1. **24/7 Site Alarm (Every Founder, Day 1):** Watches your live pages after every deploy so silent Next.js bugs (`next.js#79313` / `#615`, `#35172` / `#613`, `#5214` / `#626`), broken tags, broken signup forms, or overnight Google drops (`#221`) get caught immediately and turned into a ready-to-review fix PR. **This is infrastructure you don't unplug in Month 2.**
  2. **Honest Conversion Testing (Matched to Your Traffic):**
     - **Under 10,000 visits/month (Small/Early Sites):** Do **NOT** run fake 50/50 Stripe A/B tests (at 1,500 visits/month, a 50/50 test takes **~39 months** to prove a 20% lift!). Instead, track **high-volume micro-steps** (pricing page views, CTA clicks, checkout starts—5–10x more data), broken-funnel catches, and honest before/after checks.
     - **Over 10,000 visits/month or 300+ signups/month (Scaled Sites):** Unlock **live A/B split testing wired to Stripe** so winners compound automatically.
- **Hard safety rule:** Every split test must follow Google's official testing rules—**Googlebot always sees the exact same page a normal human visitor sees** (zero cloaking risk).
- **What already exists in code:** `seo-checks/`, `protection/` _(enrollment/readiness exist; durable `page_snapshots`, `site_regressions`, and release-watch jobs are still to be finished)_, `split-tests/` _(currently SEO page-pair tests via `splitStats.ts`, not live visitor CRO yet)_, `experiments/`, `RevertService.ts`.

### Layer 4 — The Off-Site Citation Radar (Winning Google & AI Mentions Honestly)

- **What it does in plain English:** People and AI tools (ChatGPT, Perplexity, Google AI Overviews) don't just read your website—they check **Reddit threads, G2 reviews, GitHub repos, directories, and trusted listicles**. Relay maps the **top 5 external pages and conversations** where buyers are choosing competitors instead of you, and gives you an honest proof kit (facts, benchmarks, release notes) so you can show up as a real human—or, for higher tiers, hand off explicitly approved creative/distribution tasks to Playbook's **Shots** or consented outreach to **Verify / Warmbly**.
- **Hard trust & margin rules:**
  - **Zero astroturfing:** Relay never secretly posts, upvotes, or buys fake mentions on Reddit or review sites. Clear disclosure and customer sign-off always.
  - **Keep AI scraping honest:** Under M20 (**Elmo**, currently an empty submodule awaiting deployment), lock old snapshots permanently (never rewrite history like `#282`) and always show whether data came from an API or real consumer chat app.
- **What already exists in code:** `backlinks/`, `ai-visibility/`, `ai-search/`, `local-seo/`, `vendor/elmo` _(gitlink pinned; service deployment & REST client still open under M20)_.

### Layer 5 — The Shared Playbook Brain (Network Effect That AI Labs Can't Copy)

- **What it does in plain English:** One small startup doesn't get enough traffic to test every idea alone. Over time, Relay learns from **opt-in, anonymized win data across many software companies**—which pricing layouts, comparison page structures, and signup flows actually turn visitors into Stripe customers.
- **Three non-negotiable privacy & math rules (from Council of 9):**
  1. **Private by default:** Every company's Stripe and funnel data stays 100% isolated unless they actively click **opt in**.
  2. **The 20-Company Rule:** Never compute or show a benchmark unless **at least 20 unrelated companies** are in that group (so no competitor can reverse-engineer your revenue).
  3. **The 300-Signup Quality Filter:** Only feed the shared brain from funnels with **300+ monthly signups** so tiny, noisy sites don't poison everyone else's advice.

---

## 4. The "Anti-Semrush" Trust Promise (How We Win Angry Churners)

Because **62.9%** of billing complaints and **51.9%** of pricing complaints in our dataset end in immediate churn, Relay puts these five promises right on the pricing page:

1. **1-click cancel** inside settings—no hidden confirmation emails or support-ticket traps.
2. **Pre-renewal reminders** before every bill—no sneaky trial rollovers.
3. **Zero hidden AI add-ons** auto-enrolled behind your back.
4. **Hard dollar spend caps** on DataForSEO and AI research—no surprise credit-burn lockouts.
5. **Coding agents welcome (MCP):** Claude Code, Cursor, and Codex can plug into Relay's Scoreboard and work queue via MCP (`src/server/mcp/`), making Relay the source of truth they rely on.

---

## 5. What We Will NOT Build

- **No WordPress plugins** or runtime JS scripts injected onto customer sites.
- **No mass AI blog farms** or robotic "green score" keyword stuffers.
- **No standalone $500/mo AI-visibility vanity dashboards** that fail the "CEO phone test."
- **No automated Reddit bots, fake reviews, or spammy link schemes.**
- **No duplicate sister products:** **Shots** owns visuals/release kits/social creative; **Verify / Warmbly** own contact discovery and consented outbound.
- **No expensive scraping or human editorial hand-holding on cheap plans:** Ban Elmo scraping, custom page writing, and human rescue below **$1,000/mo** so SaaS gross margins stay **above 75%**.

---

## 6. Build Order: Don't Boil the Ocean (5 Gated Steps)

We own the full-funnel vision, **but we ship one rock-solid spine at a time**—never five half-built features:

| Step                                              | What Ships                                                                                                                                                                                                                                                                                                                   | How We Get Users / Keep Margins                                                                                                                                                                                              | Gate to Unlock Next Step                                                                              |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Step 1 (Now — `P0`: M13 + Protect Spine + M7)** | **The Verified Change & Site-Alarm Spine:** Save durable live page snapshots (`page_snapshots`), catch real live bugs (`site_regressions`), let both live bugs and real GSC opportunities open safe GitHub PRs, and make the server **automatically prove the live page is fixed** (replacing manual deployment checkboxes). | Use `relay-seo-check` as a **free diagnostic hook** (shows broken Next.js tags, missing buyer pages, and funnel leaks). Charge for 24/7 site alarm + verified PRs + GSC-to-Stripe scoreboard under the Anti-Semrush Promise. | 5–10 paying founder partners complete real verified fixes + stay past Month 2 with >75% gross margin. |
| **Step 2 (`P1`: M15 + M16)**                      | **Cash-Register Scoreboard & Fast Funnel Checks:** Permanent GSC history + Stripe MRR link + micro-step tracking (pricing clicks, CTA clicks, checkout starts) for low-traffic sites + weekly `This Week` habit (including honest No-Action weeks).                                                                          | Replaces GA4 frustration (`#327`, `#328`) and eliminates the 38-day SEO wait that causes Month-2 churn.                                                                                                                      | Founders return weekly and renew across 3+ months without human support rescue.                       |
| **Step 3 (`P1`: M10 + Scaled CRO)**               | **High-Intent Buyer Pages & Scaled A/B Testing:** Expand safe GitHub adapters (MDX, comparison/alternative pages capped at 2–3/mo with quarterly staleness checks). Turn on **live Stripe-wired A/B tests** strictly for sites with **10k+ visits/mo** (following Google's anti-cloaking rules).                             | Moves accounts from entry plans ($199–$499/mo) into higher-value recurring programs ($750–$2,500/mo).                                                                                                                        | Measurable expansion revenue and verified conversion wins on scaled sites.                            |
| **Step 4 (`P2`: M14/M20 + M18)**                  | **Off-Site Citation Gap Radar:** Deploy pinned read-only **Elmo** (`vendor/elmo`) on higher tiers ($1,000+/mo); show the top 5 external threads, reviews, and listicles winning AI/Google picks + honest proof kits; unlock opt-in **Shots** / **Verify** handoffs when ≥2 paying customers ask for the same workflow.       | Hard tier floor protects gross margin from scraping/LLM judge costs.                                                                                                                                                         | Off-site radar produces verified citations and higher retention at positive margin.                   |
| **Step 5 (`P2/P3`: M17 Scale)**                   | **The Opt-In Shared Playbook Brain:** Pool strictly anonymized wins from opt-in funnels with **300+ monthly signups** across **≥20 unrelated companies per group** to guide tests and pages automatically.                                                                                                                   | Creates the compounding network moat Anthropic and OpenAI cannot copy.                                                                                                                                                       | Proven lift in test win-rate and multi-year account retention.                                        |

---

## 7. When We Stop or Cut Scope (Kill Rules)

We pause or cut any feature immediately if real evidence shows:

- Paying founders leave because raw GSC + DataForSEO + Claude Code gives them the same result for less hassle.
- Automated PRs or buyer pages need constant human babysitting (dragging gross margin below 75%).
- Month-2 churn stays high even with the 24/7 Site Alarm and Stripe Scoreboard active.
- Any test, page, or off-site workflow risks Google penalties, platform bans, false-advertising claims, or customer data leaks.
