# Relay Platform Charter (Deep Plain-English Edition)

**Status: LOCKED FOR STEP-1 EXECUTION** · **Updated:** December 13, 2026 (Hardened across [Four Rounds of Council of 9 Reviews — 36 Independent Critiques](research/council-9-charter-review.md))  
**Owner:** Playbook Media LLC · **Evidence:** [626 Verified Competitor Complaints](research/competitor-complaints-synopsis.md) ([full catalog](research/competitor-complaints-catalog.md), [JSON dataset](research/competitor-complaints-500.json))  
**Related Docs:** [vision.md](../../vision.md) · [company.md](../../company.md) · [Growth Execution Roadmap](GROWTH-EXECUTION-ROADMAP.md) · [Scale Plan](ACQUISITION-EXECUTION-SCALE-PLAN.md) · [Elmo Integration](ELMO-EVIDENCE-INTEGRATION.md)  
**Honesty Note:** This charter is the complete operating blueprint for **what Relay is built to own**, **the exact rules we enforce**, and **the order we build it**. Target pricing tiers and scale math below are hypotheses to test with real paying founders—not claims of finished production features or proven traction.

---

## 3-Minute Executive Summary

- **What Relay is (one sentence):** Your **AI Growth Engineer, verified to real payments**—watching your live website 24/7, proving which landing pages actually bring paying customers, shipping safe fixes and high-intent buyer pages through GitHub pull requests you approve, and plugging straight into the tools you already use.
- **What budget it replaces:** A **$3,000–$8,000/month marketing agency or part-time growth engineer**—not a $29 analytics widget or a $19 uptime monitor. Winning even one extra annual software customer pays for a whole year of Relay.
- **Simple picture:** **Claude Code or Codex** is the builder holding a hammer. **PostHog** is your indoor security camera. **Relay** is the outside scout, the 24/7 front-door alarm, and the cash-register referee proving which plays actually bring paying customers.
- **Why AI coding agents won't kill Relay:** Coding agents write code statelessly for one repo at a time. Relay owns permanent multi-year search-to-payment memory, zero-noise 24/7 production alarms, outside-in buyer demand, PostHog/Stripe-verified growth execution, and (at scale) opt-in cross-company win benchmarks that AI labs contractually promise never to pool across customers.
- **How a founder tries Relay (3 minutes):** Paste your live URL only → instant live bug + No-JS AI readability + missing buyer-page check → previewed diff → _then_ connect GitHub, Search Console, PostHog, and billing progressively.
- **Target pricing ladder (test hypotheses, >75% margin floor):** **Free Hook ($0)** → **Starter ($349/mo; Founding-10 offer $299/mo after 1st verified fix)** → **Growth ($1,199/mo)** with hard built-in monthly cost caps.
- **What we build right now (Step 1):** Finish the Verified Change & 24/7 Site-Alarm Spine + weekly funnel check-ins + Month-1 template-safe pricing/buyer PRs, and close our First 10 Founding Partners.

---

## 1. Real-World Walkthroughs (Three Founders, Day 1 to Day 90)

Instead of abstract strategy, here is exactly how Relay works for three different software businesses.

### Walkthrough A: Solo SaaS Founder ($12,000/month revenue, Next.js + Stripe)

- **Day 1 (3 minutes, zero logins):** Alex pastes `https://invoicefast.app` into Relay. No GitHub or Stripe keys asked. In 90 seconds, Relay flags two live issues (the `/pricing` page hides annual prices behind a JavaScript click tab so ChatGPT Search cannot read them, and `/blog/freelance-invoicing` has a broken canonical tag), shows two missing buyer searches competitors own (`"InvoiceFast vs FreshBooks"` and `"Simple Stripe invoicing for agencies"`), and previews a clean code diff for the pricing page.
- **Day 1 (Earned connection):** Alex installs the GitHub App on the marketing repo to open that fix pull request and turns on the 24/7 Site Alarm. On Day 3, after the first fix goes live and passes Relay's live verification check, Alex connects Google Search Console and a read-only Stripe key plus Relay's 15-line first-party server helper.
- **Day 9 (Monday morning fire):** Alex ships a weekend redesign that accidentally adds a `noindex` tag to `/pricing`. Relay checks from two regions 3 minutes apart (after waiting out a 5-minute deploy grace window), confirms a P0 revenue fire, pages Alex, and opens a 1-line fix PR. Alex merges it; once Vercel reports production deployment success, Relay re-fetches `/pricing` and marks the fire verified resolved.
- **Day 19 (Month-1 buyer page PR):** Relay clones Alex's existing `/compare` page template to draft `"InvoiceFast vs FreshBooks"`, attaches saved snapshots of Alex's docs and FreshBooks' public US monthly pricing page, and sends a **60-second fact-check checklist**. Alex clicks Approve; Relay runs the repo build check, confirms Prettier/ESLint pass, and opens a clean weekday PR.
- **Day 45 (Why Alex stays past Month 2):** Instead of a silent alarm and _"Too early to tell,"_ Alex's Friday Check-In shows: _"2 live fires prevented, 1 comparison page live and indexed, 68 search visitors hit `/pricing` (+41%), 7 started checkout, 2 net settled Stripe payments ($580 USD, 0 refunds)."_ Alex keeps paying $299/month (Founding Partner lock) because turning Relay off means losing the 24/7 alarm, permanent search-to-cash memory, and automated monthly buyer pages.

### Walkthrough B: Scaling SaaS Team ($120,000/month revenue, 15 people, Turborepo + Vercel + PostHog + Stripe)

- **Setup:** Marketing lives in `apps/web` inside a Turborepo monorepo; the product app lives in `apps/app`; PostHog already runs analytics and feature flags. Relay maps `(repo, app_root: "apps/web", prod_env: "production")`, ignores `*.vercel.app` preview builds, and plugs into PostHog instead of asking the team to install a second analytics tool.
- **Two-role workflow:** Maya (_Growth Editor_) reviews buyer-page copy, completes the 60-second fact-checks, and receives Friday check-ins and quarterly rival-price alerts. Sam (_Repo Owner_) receives **only** safe-path GitHub PRs during weekday hours and P0 production fire pages—never 2 AM marketing alerts.
- **Scaled conversion test (22,000 visits/month):** Relay spots a leaky enterprise CTA on `/pricing`. Rather than building a second A/B splitter, Relay opens a PR wired straight into a **PostHog feature flag** (serving Googlebot the exact same page as visitors). Three weeks later, PostHog + Stripe net cash show Variant B lifted paid conversions cleanly; Relay automatically opens the cleanup PR removing the losing branch and old flag.
- **Why they pay $1,199/month (Growth):** Relay maintains 3 buyer/integration pages per month, flags rival price shifts every quarter, delivers top-5 AI Citation Radar briefs, and saves engineering 15+ hours a month—one-fifth the cost of hiring an agency or growth engineer.

### Walkthrough C: Brand-New Pre-Traffic Founder (150 visits/month)

- **What Relay does honestly:** Relay tells the founder upfront that 150 visits/month is far too small for statistical payment tests—zero fake green badges or invented traffic forecasts.
- **Immediate value delivered:** Fixes broken crawl/index tags and JS-hidden pricing (so Google and AI crawlers can read the product from Day 1), tracks early micro-steps (pricing clicks, button clicks, signup form errors), ships 1–2 foundational buyer pages using the repo's own template, and protects every deploy 24/7.

---

## 2. Competitive Landscape & Battlecards (Grounded in 626 Verified Complaints)

We audited **1,487 raw public posts, comments, GitHub issues, and 1–2★ reviews** across Reddit, Hacker News, GitHub (`vercel/next.js`), and WordPress.org, purging 861 false positives to build a verified dataset of **626 genuine user complaints** (37.9% explicit churn rate overall).

| Competitor Category                                                                          | Verified Signal in Our Dataset                                                                                                                                            | Why Users Actively Quit or Hate Them                                                                                                                                                                                                     | Relay's Structural Counter-Play                                                                                                                                            |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Semrush & Legacy Suites** _(Moz, Ubersuggest, SpyFu)_                                      | **18.5%** of all complaints are billing traps (**62.9%** quit rate); Semrush alone hit **63.4%** churn (`#281`). **8.3%** are pricing/credit traps (**51.9%** quit rate). | Surprise trial rollovers, two-step email cancel traps, strict no-refund walls, $139–$500+/mo shelfware, and unstable AI data flipping retroactively (`#282`).                                                                            | **Anti-Semrush Trust Promise:** 1-click cancel, pre-renewal reminders, zero hidden AI add-ons, hard spend caps, and real shipped PRs instead of unused dashboards.         |
| **Ahrefs**                                                                                   | **33.3%** churn in verified complaints; `#14` ditched after 4.5 years over keyword-tracking tier costs; `#7` replaced Ahrefs + Semrush with DataForSEO + Claude Code.     | Punitive credit limits on basic clicks/filters, steep keyword tiers, noisy audit flags, and separate Brand Radar AI add-on taxes.                                                                                                        | Metered DataForSEO caps inside fixed tiers + code-native execution + permanent payment scoreboard (not a pay-per-click research prison).                                   |
| **Google Analytics (GA4) & Search Console**                                                  | **14.1%** of all complaints (`88/626`); GA4 has **28.4%** churn (`#327`, `#328`).                                                                                         | GA4 hides basic website stats behind an app-centric UI and shows vanity pageviews disconnected from Stripe revenue; GSC caps UI exports at 1,000 rows, drops history at 16 months, and offers zero support during overnight de-indexing. | **Cash-Register Scoreboard:** Permanent GSC storage + landing-page-to-net-USD payment tracking (Stripe/Paddle/LemonSqueezy/Polar) with zero GA4 complexity.                |
| **WordPress SEO & Analytics Plugins** _(Yoast, RankMath, AIOSEO, Site Kit, MonsterInsights)_ | **32.9%** of all complaints (`206/626`) with **44.7%** quit/uninstall rate (`#63`, `#420`).                                                                               | PHP 500/504 crashes after updates, silent `class="ai-optimize"` HTML injection, unused DoubleClick ad scripts slowing sites, auto-enrolled $71 AI trials, and admin nagware.                                                             | **Zero runtime plugins, zero injected browser scripts.** Every change lives cleanly in GitHub under the team's own review and CI.                                          |
| **AI Content & Auto-SEO Wrappers** _(Surfer, Jasper, Search Atlas/OTTO, Alli AI)_            | Verified complaints + Trustpilot/G2 dossiers show heavy backlash against robotic NLP keyword stuffing and credit traps.                                                   | "Green score" keyword stuffing that triggers Google Scaled Content Abuse, hallucinated facts, OTTO top-ups staying billed after project deletion, and Alli AI JS snippets breaking sites on cancel.                                      | **2–3 high-effort, template-cloned buyer pages/month max**, evidence-locked 60-second fact-checks, and zero runtime JS injection.                                          |
| **Standalone GEO / AI Trackers** _(Profound, Otterly, Peec AI, AthenaHQ)_                    | Reddit practitioners call $200–$1,000+/mo GEO trackers "snake oil" when API dashboards fail the real-phone check (`#591`, `#236`, `#282`).                                | Non-deterministic prompt noise, retroactive metric flips, bait-and-switch engine add-ons, and zero actionable website execution.                                                                                                         | **On-site AI-Readable Fact Pack + No-JS check** first; **Elmo Citation Radar** gated to Growth ($1,199/mo+) with immutable snapshots and explicit API vs. consumer labels. |
| **PostHog & Vercel** _(Partner, Never Fight!)_                                               | Scaled teams already rely on PostHog for product analytics/flags and Vercel for deploys/previews.                                                                         | Trying to sell a second analytics/feature-flag tool loses immediately to PostHog's usage pricing and Vercel's built-in deploy checks.                                                                                                    | **Native integration:** Ingest PostHog events/flags and Vercel production deploy hooks; own the **Outside-In Buyer Loop** neither PostHog nor Vercel touches.              |
| **Claude Code, OpenAI Codex & Cursor** _(Interface, Not Ceiling)_                            | `#7` proves coding agents + raw DataForSEO kill thin SEO dashboards immediately.                                                                                          | Stateless builders only see one repo when prompted; they don't keep multi-year payment ledgers, run 24/7 alarms, or pool opt-in cross-company wins.                                                                                      | **Expose Relay via MCP** so Claude Code/Codex read Relay's scoreboard and approved work queue—making Relay the system of record agents depend on.                          |

---

## 3. First 3 Minutes & First-10 Founding Partner Playbook

### The 3-Minute Zero-Friction First Run

Demanding GitHub write access, Google Search Console logins, and Stripe keys on Minute 2 kills ~80% of signups. Relay earns permissions progressively:

| Clock         | User Action                                       | What Relay Does Automatically                                                                                                                                                                                       | Cost / Risk Cap                                     |
| ------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **0:00–0:30** | Pastes live website URL only (no OAuth, no keys). | Validates URL safely (SSRF/public-origin checks), resolves canonical domain.                                                                                                                                        | $0                                                  |
| **0:30–2:00** | Watches live progress (no blank spinner).         | Scans homepage, `/pricing`, `/robots.txt`, and `sitemap.xml` **twice** (with JS and with JS disabled); checks AI crawler access (`GPTBot`, `OAI-SearchBot`, `PerplexityBot`); saves first baseline snapshot.        | Hard cap: **$0.50/domain** (IP/domain rate-limited) |
| **2:00–3:00** | Sees immediate concrete proof.                    | Displays: **(1)** any live SEO, signup-form, or No-JS AI-readability bugs; **(2)** 2 missing high-intent buyer pages competitors rank for; **(3)** 1 exact ready-to-review fix diff.                                | Zero repo/account access required                   |
| **Minute 3+** | Chooses to fix & protect.                         | **Earned ask #1:** Install GitHub App (marketing repo only) to open the PR + turn on 24/7 Site Alarm. **Earned ask #2 (after 1st live fix):** Connect Search Console, PostHog/analytics, and read-only billing key. | Scoped least-privilege permissions                  |

### The First-10 Founding Partner Offer (Fair Both Ways)

To close customers #1–#10 honestly with zero fake ROI promises and zero free-rider abuse:

1. **Pay $0 until live proof:** Founding partners (first 10 spots only) pay **$0** upfront and lock in **$299/month for 12 months** (with 1-click cancel and pre-renewal reminders) **only** once one of two clear triggers fires:
   - **Trigger A — P0 Live Fire Catch:** Relay catches a **new, post-signup revenue or indexing fire** (pricing, signup, or checkout 5xx; accidental `noindex` on a buyer page; broken primary CTA—never minor tag drift or pre-existing broken links), confirmed from two regions and explicitly confirmed by the founder as a real catch; **OR**
   - **Trigger B — Shipped Verified Fix:** Relay's approved pricing-clarity or buyer-page PR merges **or** Relay's live production check confirms the same proposed fix shipped on `main` (preventing manual copy-paste cherry-picking).
2. **Clean Pilot Cap:** Unpaid pilots cap at **2 PR drafts or 30 calendar days**—if neither trigger fires, monitoring pauses cleanly at **$0**, no card is charged, and the founder keeps all findings.

---

## 4. Deep Blueprint of the Five Ownership Layers

### Layer 1 — The Cash-Register Scoreboard (Landing Pages → Net Settled Cash)

```text
  Google / AI Search / Referral Visitor
                 │
                 ▼
  First-Touch Landing Page (e.g. /compare/vs-rival)
        │                                  │
        ▼ (If user consents / or PostHog)  ▼ (Unconsented EU / Blocked)
  First-Party Server Helper / PostHog   Cookieless Same-Session or "Unknown"
  (scrubs query strings & PII!)            │
        │                                  │
        ▼ Saves landing path on user at signup (survives 7-day Safari wipe!)
  Checkout → Stripe / Paddle / LemonSqueezy / Polar Webhook (relay_ft_*)
        │
        ▼
  Relay Net Settled USD Ledger (Payments − Refunds − Lost Chargebacks)
        │
        ▼ Shown alongside Permanent Search Console History (No 1,000-row / 16-mo cap)
  Four Separate Outcomes: Live Code | Search/AI Exposure | Funnel Steps | Net Cash
```

#### Exact Layer 1 Accounting, Attribution & Privacy Rules

1. **Landing-page level, never fake keyword-to-dollar claims:** Google Search Console only supplies aggregate query totals, never per-user click IDs. Relay joins **first-touch landing pages and channels** to billing events, displayed side-by-side with Search Console page clicks and an explicit **"Unknown"** bucket whenever attribution is blocked or unconsented.
2. **Net Settled Cash in USD (Zero Double-Counting):**
   - Count **only settled payments**—never failed, open, or dunning invoices.
   - Subtract **refunds and lost chargebacks/disputes** (never silently skip refunds on missing permissions).
   - Normalize EUR, GBP, and other currencies to **USD at payment-date FX** before summing.
   - Report four metrics strictly separately: **`$0` Trial Starts**, **New Paid Customers**, **New Monthly Recurring Revenue**, and **Renewals**—so a $1,200 annual prepay or a 10th monthly renewal never falsely inflates a new landing page's win score.
3. **EU GDPR / ePrivacy & Consent Matrix:**

| Visitor Context                                   | Allowed Storage Mechanism                                                                                                                                                                                                            | What Relay Stores                                                                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| **Consented (or non-ePrivacy region)**            | Tiny user-approved first-party server/edge cookie (`HttpOnly`, `SameSite=Lax`) OR existing PostHog/GA4 capture, persisted to the customer's own user record at signup so 14–45 day buying cycles survive Safari's 7-day cookie wipe. | Clean landing path & channel only (query strings, magic links, emails, IPs, and personal IDs stripped before billing). |
| **Unconsented (EU/UK ePrivacy Art. 5(3) / PECR)** | Zero persistent marketing cookies. Cookieless same-session memory only if legally permitted, otherwise route attribution cleanly to `"Unknown"`.                                                                                     | Aggregate page counts only; zero personal identifiers.                                                                 |

4. **Four Separate Evidence Results (Never Collapse Into One Fake ROI Score):**

| Result Layer           | What It Measures                                                                                 | What It Proves                                                         | What It Explicitly Does NOT Prove                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **1. Execution**       | Approved diff → merged PR → fresh independent live production check.                             | Your approved code is live and passes the technical rule.              | That anyone visited or bought.                                                                                       |
| **2. Exposure**        | Permanent Search Console page clicks/impressions + sampled AI visibility.                        | Search engines or AI tools surfaced the page more/less.                | That your edit alone caused the change or generated cash.                                                            |
| **3. Funnel Behavior** | High-volume micro-steps: pricing page views, primary CTA clicks, checkout starts, signups.       | Visitors engaged with buying steps (5–10x faster signal than revenue). | That those visitors completed payment.                                                                               |
| **4. Economic Result** | Net settled USD payments, new paid customers, and new MRR from Stripe/Paddle/LemonSqueezy/Polar. | Real money arrived via that landing page or flow.                      | Statistical causality without sufficient volume or a clean split test (labeled **"Too early to tell"** when sparse). |

5. **Self-Serve Support Eliminators:**
   - **1-Click Plumbing Verifier:** Runs a live test check verifying whether `relay_ft_*` metadata arrives cleanly from signup to checkout and explains exact missing wiring in plain English.
   - **Day-7 / Day-14 / Day-45 Timeline Receipt:** Shows founders exactly what is verified today (live fixes, crawl/index status, pricing clicks) while slower search and revenue windows mature.

---

### Layer 2 — Safe Fixes, Buyer Pages & AI-Readable Product Truth (Git-Repo-First)

#### Supported Stacks & Explicit Execution Scope

- **Paid PR Execution (Git-Repo-First):** Next.js (App Router, Pages Router, route groups, `generateMetadata`), Markdown/MDX blogs/docs, Astro, and Remix.
- **No-Code / Headless Marketing Sites (Framer, Webflow, Sanity, Contentful, Notion):** Included in the **free 3-minute public check** (with free copy briefs), but **not** sold paid PR execution tiers for manual copy-paste homework. Real CMS API publishing (pushing draft items you publish and Relay auto-verifies live) is gated to Step 4 only if customer demand proves it.

#### The Month-1 Zero-Hallucination PR Pipeline (Zero Human Babysitting Below $1,000/mo)

1. **Stack Gate Upfront:** Inspect connected repo framework, package manager, formatter (`Prettier`/`ESLint`), and CI rules on setup. If unsupported, fail cleanly upfront into a GitHub Issue + copy brief / Claude Code prompt.
2. **Clone-Only Templates (No Freehand React/Tailwind Generation):** Month-1 PRs are restricted to **(a)** surgical copy/clarity edits inside existing pricing/landing-page text slots, or **(b)** cloning an existing approved page/MDX template in the founder's own repo and filling locked content slots so custom design tokens and Tailwind classes never break.
3. **Evidence-Locked 60-Second Founder Fact-Check:** Every product claim and competitor number must link to a saved live URL snapshot (your docs/pricing page + competitor's pricing page). Before opening any PR, Relay presents a 60-second fact-check checklist so the founder verifies every claim once.
4. **Rival-Pricing Freshness & Fallback Matrix (Quarterly Re-Checks):**

| Rival Pricing Page Condition              | Relay Behavior (Never Guess!)                                                                                                             |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Public static HTML price**              | Capture snapshot, date-stamp (_"Verified Dec 2026 — US monthly list"_), auto-recheck quarterly.                                           |
| **JS toggle / seat calculator**           | Run JS-rendered snapshot capture, explicitly note billing cadence & seat assumptions.                                                     |
| **"Contact Sales" / unlisted**            | Write _"Custom / Contact Sales (Verified Dec 2026)"_—never invent a dollar figure.                                                        |
| **Cloudflare `403`/`429` or geo-blocked** | Flag quarterly check as **"Blocked—60-Second Manual Check Needed"** with the direct live link for human confirmation before any PR ships. |

5. **AI-Readable Fact Pack (Built for 2026–2027 Agentic Buying):** Alongside human comparison pages (strictly capped at **2–3 high-effort pages/month** to avoid Google Scaled Content Abuse), Relay ships machine-readable product truth generated from your real codebase/docs:
   - Plain-HTML pricing and feature comparison tables (zero JS-only hidden tabs).
   - Valid `Schema.org` `SoftwareApplication` / `Offer` pricing markup.
   - Clean public integration/API summaries, dated benchmark tables, and a code-backed `llms.txt` index refreshed quarterly.
6. **Hard GitHub PR Etiquette Contract (Why Engineers Don't Uninstall Relay):**
   - Never push directly to `main` (even if branch protection is off).
   - Always format to match the repo's `Prettier`/`ESLint` config and require a green build/typecheck (otherwise fall back to a GitHub Issue + Claude Code prompt).
   - **Never reopen or re-suggest a PR a developer closed** without merging.
   - Keep at most **1 open non-urgent PR** at a time (bundle minor fixes; auto-close stale unmerged PRs instead of nagging).
   - **Zero weekend non-urgent PRs or reviewer pings**—weekend PRs are strictly reserved for confirmed P0 live-site fires.

---

### Layer 3 — 24/7 Site Alarm (Zero Alert Fatigue) & Traffic-Honest Testing

#### Monorepo & Production Topology Safety

- Map every monitored surface explicitly to **`(repo, app_root, prod_env)`**:
  - Scope builds, linters, and safe-path file locks strictly to `app_root` (e.g., `apps/web` inside a Turborepo monorepo) so sibling apps never break checks or falsely mute alerts.
  - Ignore `*.vercel.app` / preview deployment URLs (which intentionally emit `X-Robots-Tag: noindex`).
  - Trigger deploy grace windows and post-fix live verification strictly on **production `deployment_status: success`** for the canonical production domain (handling squash-merge SHA rewrites cleanly).
  - Keep write scope to **1 connected marketing repo**; emit reviewable GitHub Issues when a finding lives in a separate `app` repo.

#### The Four Anti-False-Alarm Rules (So Nobody Mutes Relay in Week 2)

| Rule                                                        | Exact Behavior                                                                                                                                                                                                                                                                                                                         | False Alarm Eliminated                                                                 |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **1. Two-Region, Two-Strike Confirmation**                  | Require **2 consecutive failures from 2 separate geographic regions** spaced 2–3 minutes apart before firing any alert.                                                                                                                                                                                                                | Transient 5xx blips, single-edge routing hiccups, cold-start timeouts.                 |
| **2. 5-Minute Deploy Grace Window**                         | When a production deploy hook fires (or build hash changes), pause non-fatal alarms for 5 minutes while CDN caches propagate.                                                                                                                                                                                                          | Mid-deploy asset swaps and rolling edge propagation.                                   |
| **3. Bot-Challenge, Cookie-Banner & Core-Invariant Filter** | Classify Cloudflare `403`/`429` challenges and CAPTCHAs separately as **"Monitor Blocked—Check Allowlist"** (never "site broken"). Dismiss EU cookie overlays before reading pricing/forms. Check core invariants (HTTP status, accidental `noindex`, canonical, working signup form, primary CTA) instead of brittle full-HTML diffs. | WAF/bot blocks, EU cookie banners hiding content, and normal copy/A-B test variations. |
| **4. Two Strict Severity Tiers**                            | **P0 Immediate Page:** pricing/signup/checkout 5xx, accidental `noindex` on buyer pages, broken primary CTA or checkout form. **P2 Weekly Digest:** minor meta/canonical/schema drift rolled quietly into the Friday Check-In.                                                                                                         | Alert fatigue and 2 AM non-urgent wakeups.                                             |

#### Traffic-Honest Conversion Testing Matrix

| Monthly Site Traffic                                            | What Relay Runs                                                                                                                                                                                                                   | Why (Honest Math)                                                                                                                                       |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Under 10,000 visits/month** _(Early Founders)_                | **High-volume micro-step tracking** (pricing views, primary CTA clicks, checkout starts — 5–10x more events than payments) + broken-funnel catches + plain directional before/after checks.                                       | At 1,500 visits and 20 signups/month, a 50/50 payment A/B test takes **~39 months** to detect a 20% lift. Running fake stat-sig tests lies to founders. |
| **10,000+ visits/month or 300+ signups/month** _(Scaled Sites)_ | **PostHog / Statsig Feature-Flag Test PRs:** Relay opens the test PR wired into the team's _existing_ feature flags (never forcing a second A/B splitter), reads the net-cash payment winner, and opens the automatic cleanup PR. | Respects existing engineering stacks and achieves real statistical power within 2–6 weeks.                                                              |

**Googlebot Anti-Cloaking Invariant:** Every live test strictly follows Google's official website testing rules—Googlebot always receives the exact same rendered page a real human visitor receives (never serving special bot-only variants).

---

### Layer 4 — Off-Site Citation Radar & No-JS AI Readability Check

1. **No-JS AI Readability Check (On-Site):** Fetches your homepage, pricing page, docs, and buyer pages with JavaScript turned off to catch client-only pricing tables, blocked AI crawlers, and missing machine-readable facts that prevent AI assistants from citing you accurately.
2. **Off-Site Citation Gap Radar (Growth $1,199/mo+ Tiers):**
   - Identifies the **top 5 external pages and threads** (Reddit discussions, G2/review pages, GitHub repos, directories, trusted comparison listicles) where competitors win Google and AI recommendations.
   - Delivers a concrete **Response Brief** containing: (a) exact live URL, (b) what competitors are claiming, (c) verified product facts and dated benchmarks pulled from your own docs, and (d) an honest human-ready draft you post yourself with full disclosure.
   - **Zero astroturfing:** Relay never runs secret Reddit bots, buys fake reviews, or posts undisclosed endorsements.
3. **Immutable AI-Search Provenance (Elmo, M20):** Once deployed as a separate read-only service on Growth+ tiers, every snapshot is **append-only** (historical numbers never mutate after export like `#282`), explicitly labels **API vs. consumer-app collection surface**, shows run-to-run model variance, and never blends different models as equivalent.
4. **Playbook Media Sister-Product Boundaries:** When ≥2 paying customers explicitly request a bounded off-site workflow, Relay hands off approved briefs with verifiable receipts—never rebuilding sister products:
   - **Shots** owns product visuals, release kits, and social distribution.
   - **Verify / Warmbly** own prospect discovery and consented outreach.

---

### Layer 5 — The Opt-In Shared Playbook Brain (Year 3+ Compounding Moat)

#### Honest Moat Timeline (No Day-1 Vaporware)

| Horizon                              | Primary Defensible Moat                                                                                                                                                                         | Why Claude Code / PostHog Can't Easily Copy It                                                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Years 1–2 (Day 1 → 330 Accounts)** | **Permanent Single-Company Memory + 24/7 Workflow Lock-In** (multi-year Search Console history, live `page_snapshots`, deploy-break logs, PR-to-net-cash proof, PostHog/GitHub/MCP scoreboard). | Leaving Relay erases the company's permanent revenue-attribution history and disconnects their 24/7 site guard and agent scoreboard.                      |
| **Year 3+ (330+ Paying Accounts)**   | **Opt-In Cross-Company Playbook Brain** (anonymized conversion & discovery win rates across hundreds of software funnels).                                                                      | AI labs contractually promise never to pool one customer's private revenue outcomes to help other companies; PostHog only analyzes one company at a time. |

#### Exact Cold-Start & Privacy Rules

- **Private by Default:** Every company's billing and funnel data stays 100% isolated unless an administrator actively clicks **Opt In**.
- **20-Company Minimum Rule:** Never compute or display any shared benchmark unless **at least 20 unrelated companies** contribute to that group—preventing competitors in small niches from reverse-engineering private revenue.
- **Universal Page-Job Grouping (10x Faster Unlock):** Instead of fragmenting into 10 tiny SaaS verticals (which would require ~3,333 paying customers at 30% opt-in × 20% volume), pool wins across _all_ opt-in software companies by **universal page job** (pricing pages, comparison pages, signup flows)—unlocking at **~330 paying accounts**.
- **Volume Quality Filter:** Require **100+ monthly pricing/CTA clicks** for early click benchmarks and **300+ monthly signups** for payment benchmarks so noisy tiny sites never poison everyone else's recommendations.

---

## 5. Pricing, Unit Economics, Team Roles & Security Blueprint

### 3-Tier Pricing Ladder & COGS Margin Model (Test Hypotheses — >75% Gross Margin Floor)

| Tier                                 | Target Price      | Included Scope                                                                                                                                                                                                                                   | Hard Monthly Cost Cap                                                                                | Target Gross Margin Floor                        |
| ------------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| **Free Hook**                        | **$0** (one-time) | 3-minute live scan (homepage, pricing, sitemap, No-JS AI check), 2 missing buyer-page gaps, 1 previewed fix diff.                                                                                                                                | **$0.50/domain** (IP/domain rate-limited, cached)                                                    | Acquisition CAC (capped)                         |
| **Starter** _(Founding 10: $299/mo)_ | **$349/mo**       | 1 Git-backed site, 24/7 zero-noise Site Alarm, Cash-Register Scoreboard, **2 template-safe fix/buyer PRs/month**, weekly check-in, 1-click plumbing verifier, direct coding-agent link. _No Elmo scraping, PostHog flag tests, or human rescue._ | **$60/mo** hard cap (DataForSEO + LLM + probes; alerts at 80%, stops at 100%)                        | **~82.8%** at $349 (**~79.9%** at $299 Founding) |
| **Growth**                           | **$1,199/mo**     | Up to 3 Git-backed sites, **3 maintained buyer/fix PRs/month**, quarterly rival checks, PostHog/Statsig flag-test PRs (10k+ visits/mo), **Elmo Citation Radar** (top-5 response briefs), two-role team workflow.                                 | **$250/mo** hard cap (DataForSEO + LLM + Elmo + probes; opt-in top-ups only, never surprise charges) | **~79.1%** at $1,199                             |

**Illustrative $100M ARR Arithmetic (Direction Only — NOT a Forecast):** Reaching $100M ARR requires sustainable retention and expansion—for example, ~4,000 Starter accounts ($349/mo = ~$16.8M) + ~3,500 Growth accounts ($1,199/mo = ~$50.4M) + ~900 Multi-Product Expansion accounts ($3,000/mo = ~$32.4M). We never hire or spend ahead of proven Cohort Month-2/Month-6 retention and contribution margin.

### Two Lightweight Team Roles on Growth (Zero Enterprise RBAC Bloat)

| Role                                      | What They Own in Relay                                                                                                | What Notifications They Get                                                                                |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Growth Editor** _(Founder or Marketer)_ | Reviews buyer-page copy, completes 60-second fact-checks _before_ PRs open, reads Citation Radar briefs & scoreboard. | Friday Weekly Check-In, quarterly rival-price checks, minor P2 tag drift—**never 2 AM engineering pages**. |
| **Repo Owner** _(Founder or Engineer)_    | Connects GitHub repo, sets safe paths, reviews & merges weekday PRs in GitHub.                                        | Weekday PR notifications + immediate P0 live-fire pages only—**never marketing noise**.                    |

### Hard Security & AppSec Threat Model

| Attack / Leak Vector                                                      | Hard Relay Defense                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Prompt-injected webpage poisoning a GitHub PR**                         | **Strict Safe-Path Allowlist:** Relay PRs are hard-blocked from modifying `.github/workflows/*`, `package.json`/lockfiles, auth routes, or payment/checkout server code; any disallowed diff aborts and alerts immediately.                                           |
| **Magic links, emails, or tokens leaking into Stripe/Paddle metadata**    | **Pre-Billing Scrubber:** Strip all query strings, fragments, and personal data from landing-page tracking tags before forwarding `relay_ft_*` metadata to billing webhooks; cap metadata byte length so checkouts never fail.                                        |
| **Leaked read-only PostHog/Stripe keys or cross-tenant revenue exposure** | **Tenant-Isolated Encrypted Vaults:** Keys and revenue rows are strictly scoped by verified `organizationId`/`projectId` (never client input), encrypted at rest, never logged, and blocked from Layer 5 unless explicitly opted in and meeting the ≥20-company rule. |

### The Anti-Semrush Trust Promise & Hard Scope Exclusions

- **Trust Promise (Front and Center on Pricing):** 1-click cancel inside settings, pre-renewal reminders before every bill, zero hidden auto-enrolled AI add-ons, and hard dollar spend caps on every plan.
- **Explicitly Refused Scope:** WordPress plugins, bloated third-party browser scripts, bulk AI blog farms, robotic keyword-density score chasers, standalone $500/mo GEO vanity dashboards, competing feature-flag/analytics clones, automated Reddit bots/spam links, paid manual copy-paste briefs, and **Elmo scraping or human editorial rescue below $1,000/month**.

---

## 6. Five-Step Gated Build Plan & Kill Rules

### Step 1 (Now — `P0`): The Verified Change, 24/7 Alarm & Month-1 Proof Spine

- **3-Minute URL First Run:** Public live scan (with + without JS) → instant bugs, 2 missing buyer pages, 1 previewed diff → progressive GitHub/GSC/billing onboarding.
- **Durable Protection Spine:** Build `page_snapshots`, `site_regressions`, release-watch polling scoped to `(repo, app_root, prod_env)`, and all 4 anti-false-alarm rules.
- **Template-Safe Month-1 PRs + Automated Live Verification:** Enforce clone-only templates, safe-path lock, 60-second evidence-locked fact-check, green build check (with auto-brief fallback), GitHub PR etiquette, and automated server-side live verification on production deploy success.
- **Day-45 Churn Defense:** Ship Friday Weekly Check-In with pricing/CTA/checkout micro-step tracking, 1-click plumbing verifier, and Day-7/14/45 timeline receipt.
- **Exit Gate:** Close **First-10 Founding Partners** ($299/mo after live proof); prove real Month-2 retention with **>75% gross margin** and low support load.

### Step 2 (`P1`): Multi-Stack & Multi-Billing Cash-Register Scoreboard

- Permanent Search Console history storage + unified **Stripe / Paddle / LemonSqueezy / Polar** net settled USD ledger (consent-gated EU compliance, refunds/chargebacks/FX handled cleanly, trials/new MRR/renewals separated).
- Expand Git adapters cleanly: Next.js route groups & `generateMetadata`, Markdown/MDX, Astro, Remix + **AI-Readable Fact Pack** (`llms.txt`, plain-HTML pricing tables, Schema.org pricing markup).
- **Exit Gate:** Weekly repeat engagement across 3+ months without human rescue.

### Step 3 (`P1`): PostHog/Statsig-Wired Growth Tier ($1,199/mo)

- Two lightweight roles (_Growth Editor_ + _Repo Owner_), maintained comparison/integration pages (capped 2–3/mo + quarterly rival-price checks with date/region/blocked fallbacks).
- Strictly for sites with **10,000+ visits/month**, wire test PRs into existing **PostHog / Statsig feature flags** (zero Googlebot cloaking), read net-cash payment winners, and open automatic cleanup PRs.
- **Exit Gate:** Demonstrated Starter → Growth upgrades with verified customer wins and >75% gross margin.

### Step 4 (`P2`): Off-Site Citation Radar & Demand-Gated CMS APIs

- Deploy pinned read-only **Elmo** AI-search tracker on Growth ($1,199/mo+) tiers with immutable snapshots + top-5 external citation response briefs.
- Activate receipt-verified handoffs to **Shots** / **Verify / Warmbly** (only when ≥2 paying customers request the same bounded workflow) and real **Webflow / Sanity CMS API** publishing only if demand proves unit economics.
- **Exit Gate:** Verified off-site citations and sustained >75% margin after scraping costs.

### Step 5 (`P2/P3`): Opt-In Shared Playbook Brain (330+ Paying Accounts)

- Unlock cross-company win benchmarks grouped by universal page job across ≥20 unrelated opt-in companies (100+ monthly clicks for click benchmarks; 300+ monthly signups for payment benchmarks).
- **Exit Gate:** Measurable lift in customer test win rates and multi-year account retention.

### Hard Kill & Narrow Rules

| Signal Observed                                                                                              | Mandatory Action                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Paying founders churn because raw GSC + DataForSEO + Claude Code matches Relay's results with less friction. | Narrow or pivot immediately—stop investing in thin PR workflows and double down on 24/7 alarms, revenue ledger, or live testing. |
| Human support or PR babysitting pushes gross margin below **75%** on Starter or Growth.                      | Freeze new signups on affected stack adapters; route unsupported repos strictly to auto-brief fallback until automation passes.  |
| Month-2 retention stays weak despite weekly check-ins, Month-1 buyer PRs, and zero-noise alarms.             | Pause Step 3–5 expansion; interview every churned founder before writing more feature code.                                      |
| Any workflow triggers Google penalties, security/PII leaks, false-advertising disputes, or platform bans.    | Kill the offending automation immediately, publish transparent post-mortem, and tighten automated pre-flight blocks.             |

---

## Appendix: Engineering & Open-Core Architecture Map

- **Implemented foundations (`src/server/features/`):** `gsc/`, `ga4/`, `revenue/` (`revenueSync.ts` reads `relay_ft_path` / `relay_ft_source` from Stripe metadata; note line 231 skips refunds on `FORBIDDEN` and lacks chargeback/FX handling—harden in Step 2), `conversion/`, `publishing/` (`MetadataProposalService.ts`, `CopyProposalService.ts`, `GithubAppService.ts`, `GithubIssueService.ts`), `opportunities/` (9 detectors), `seo-checks/`, `experiments/` (`RevertService.ts`), `work/`, `backlinks/`, `ai-visibility/`, `ai-search/`, `local-seo/`, `src/server/mcp/`, and `src/server/billing/spendAdmission.ts`.
- **Unfinished scaffolding (do not overclaim):** `protection/` currently holds enrollment/readiness only (durable `page_snapshots`, `site_regressions`, and release-watch polling remain open under Step 1); `split-tests/` (`splitStats.ts`, `MIN_PAGES = 30`, `MAX_PAGES = 200`) currently tests SEO page pairs rather than PostHog/Statsig feature-flag visitor tests; `vendor/elmo/` is a pinned gitlink (`160000`) whose deployment and read-only REST client remain open under M20; Paddle/LemonSqueezy/Polar webhooks, expanded safe-path PR guards beyond static metadata, 1-click `relay_ft_*` verifier, and Webflow/Sanity CMS APIs are Steps 1–4 roadmap items.
- **OpenSEO upstream sync, dual-DB & hosting boundaries:** Keep new Relay logic inside `src/server|client/features/` and mark minimal upstream OpenSEO edits with `// playbook-seam` (`vite-plugin-relay-brand.ts`). Keep Layers 1–3 dual-dialect SQLite + Postgres (`src/db/*.schema.ts` ↔ `src/db/pg/*.schema.ts`, `src/db/runBatch.ts`, chunked under D1's 100 bind-parameter cap). **Layers 1–3 work self-hosted** (two-region probing requires multi-region workers); **Layer 4 managed services (Elmo, Shots, Verify/Warmbly) and Layer 5 cross-tenant Shared Playbook Brain are strictly hosted-only** and must never require cross-tenant tables in self-hosted builds.
- **Milestone mapping:** Step 1 → M13 + Protect Spine + M7; Step 2 → M15 + M16; Step 3 → M10 + M17; Step 4 → M14/M20 + M18; Step 5 → M17 Scale.
- **Cited dataset IDs:** `#7`, `#14`, `#63`, `#236`, `#281`, `#282`, `#327`, `#328`, `#420`, `#591` in [`competitor-complaints-500.json`](research/competitor-complaints-500.json).
