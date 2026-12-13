# Relay Platform Charter — The Full-Funnel Customer Acquisition Operating System

**Adopted:** December 13, 2026  
**Owner:** Playbook Media LLC  
**Evidence Foundation:** [626 Semantically Verified Competitor & Market Complaints Dossier](research/competitor-complaints-synopsis.md) ([full catalog](research/competitor-complaints-catalog.md), [JSON dataset](research/competitor-complaints-500.json)), building on and sharpening [vision.md](../../vision.md), [company.md](../../company.md), [Growth Execution Roadmap](GROWTH-EXECUTION-ROADMAP.md), and [Acquisition Execution Scale Plan](ACQUISITION-EXECUTION-SCALE-PLAN.md).  
**Status:** Governing platform charter and investment boundary. It defines **what Relay must own to be un-commoditizable by foundation-model coding agents (Claude Code, OpenAI Codex, Cursor)**, how Relay turns 626 verified market failures into structural moats, and what Relay explicitly refuses to build. **Charter scope is strategic direction, not a claim that every layer is already deployed or commercially validated.**

---

## 1. The Single-Sentence Charter

> **Relay is the closed-loop Customer Acquisition Operating System for software businesses—owning the full loop from permanent Demand & Citation Intelligence (Search + Consumer AI + Off-Site Citations) → Commercial Surface Creation & Live Conversion Experimentation (Pages + Edge Split Tests + 24/7 Protection) → Off-Site Authority & Citation Capture → Stripe Revenue Attribution, with coding agents (MCP) and GitHub PRs serving as execution pipes into Relay's system of record rather than the product itself.**

---

## 2. The Existential Thesis: Why a Thin "SEO PR Agent" Will Die

Complaint `#7` in our verified dataset states the threat plainly:

> _"DfS definitely beats all tools for me. No more ahrefs, no more semrush, no more dashboards that make seo look like hard work. **Once you introduce your Claude Code to your DfS, you instantly unsubscribe from all those overpriced and overwhelming tools :)**"_ (`r/bigseo`, Feb 2026)

Generalist AI agents (Anthropic Claude Code, OpenAI Codex, Cursor) are rapidly commoditizing:

- One-off keyword research, crawling, and audit summaries via raw MCP servers.
- Editing static or dynamic website files (Next.js, MDX, Astro, Shopify, Webflow) and opening GitHub PRs.
- Running scheduled prompts to check a live URL after deployment.

Simultaneously, our verified complaints (`#591`, `#236`, `#235`, `#610`, `#327`, `#328`) prove two market realities:

1. **Informational SEO clicks are being compressed by AI Overviews and ChatGPT.** Tweaking meta descriptions on existing blog posts touches only ~10–15% of what acquires paying software customers.
2. **Founders do not want pageviews or dashboards—they want qualified signups and Stripe MRR.** SaaS founders are actively deleting GA4 (`#327`, `#328`), churning off Semrush (`63.4%` churn) and Ahrefs (`33.3%` churn), and rejecting bloated WordPress plugins (`44.7%` churn).

**Strategic conclusion:** Relay cannot win as a careful PR wrapper around DataForSEO + GSC. Anthropic and OpenAI sell horizontal tokens and stateless coding agents; they will **not** own the persistent acquisition data warehouse, live conversion experimentation engine, off-site citation graph, cross-customer revenue benchmarks, or commercial accountability of a software business. **Those five layers are what Relay must own.**

---

## 3. The Five Un-Commoditizable Ownership Layers

Every major engineering, product, and commercial investment must strengthen one of these five compounding layers:

### Layer 1 — The Permanent Closed-Loop Acquisition Ledger (System of Record)

- **What Relay owns:** A permanent, queryable acquisition warehouse that outlives stateless agent sessions and platform retention cliffs—joining **Google Search Console (beyond the 1,000-row UI cap and 16-month cutoff) + real consumer AI-search citations (Elmo / M20) + continuous site/SERP/competitor snapshots + consented product activation events + Stripe MRR**.
- **Market pain solved:** Eliminates GA4 reporting chaos (`#27`, `#325`, `#327`, `#328`), GSC data ceilings (`#250`), retroactive historical metric mutation (`#282`), and agency black boxes (`#222`, `#10`).
- **Existing codebase anchor:** `src/server/features/{gsc, ga4, revenue, conversion, activity, work}/`, `src/server/billing/spendAdmission.ts`, `vendor/elmo` (M20 planned).
- **Evidence contract:** Strictly maintain **Four Separate Evidence Clocks** (**Execution** / **Exposure** / **Qualified Behavior** / **Economic Result**) with explicit sample sizes, confounders, and `Inconclusive / Unknown` states—never fabricating causal lift.

### Layer 2 — Commercial Surface Creation & Code-Native Execution

- **What Relay owns:** Moving beyond minor meta-description edits to create, maintain, and factually ground **high-intent commercial acquisition assets** that capture ready-to-buy software demand: programmatic `X vs Y` comparisons, `Best Alternative to X` pages, integration directories, interactive free micro-tools/calculators, docs-as-acquisition, and conversion-engineered landing/pricing pages—delivered cleanly through the customer's GitHub repo and CI with human approval.
- **Market pain solved:** Directly addresses AI Overviews cannibalizing generic informational blogs (`#591`, `#236`) while avoiding the plugin bloat, forced `class="ai-optimize"` markup injection (`#63`), and robotic "green score" AI slop (`#174`, `#79`) that users despise.
- **Existing codebase anchor:** `src/server/features/{publishing, opportunities, docs}/` (`MetadataProposalService`, `CopyProposalService`, `GithubAppService`, `GithubIssueService`, 9 opportunity detectors).
- **Guardrail:** Zero runtime JS injection, zero unapproved writes/auto-merges, strict product-claim truth verification against the customer's actual product/repo, and clean GitHub Issue fallback when an adapter cannot prove a safe diff.

### Layer 3 — Live Conversion Experimentation & 24/7 Site Protection (The Fast Feedback Loop)

- **What Relay owns:** Closing the 38-day SEO feedback lag by owning **live conversion-rate experimentation (edge/app A/B and multivariate split tests)** on headlines, CTAs, pricing structures, commercial pages, and signup paths—measured directly against **consented activation and Stripe checkout events**—paired with **continuous 24/7 production site protection** that catches silent metadata/canonical/sitemap/indexing regressions (e.g., `next.js#79313` / `#615`, `next.js#35172` / `#613`, `next.js#5214` / `#626`, overnight Cloudflare Workers de-indexing `#221`) and prepares instant, verified repairs or rollbacks.
- **Market pain solved:** Bridges the gap between "shipping a PR" and "increasing paid subscriptions" (`#327`, `#328`) while eliminating silent framework SEO breakage (`61` verified complaints) and desktop crawler friction (`#11`, `#587`).
- **Existing codebase anchor:** `src/server/features/{split-tests, experiments, protection, seo-checks, accessibility, performance}/`, `RevertService.ts`, and `relay-seo-check`.

### Layer 4 — Off-Site Authority, AI Citation Capture & Multi-Channel Distribution

- **What Relay owns:** Capturing the **other 75% of organic and AI discovery** that on-site repo edits cannot touch. Both Google and LLMs (ChatGPT, Perplexity, Claude, AI Overviews) synthesize **third-party citations**: Reddit discussions, comparison listicles, software directories, G2/review sites, GitHub repositories, creator/YouTube mentions, and authoritative backlinks. Relay owns the **Off-Site Citation & Authority Graph**—identifying the exact third-party surfaces driving buyer recommendations and competitors' share of voice—and orchestrates permissioned execution across Relay's workflows and Playbook Media's specialized sister products (**Shots** for release kits, visuals, and social distribution; **Verify / Warmbly** for consented digital-PR, partner, and citation outreach) via narrow, receipt-verified contracts.
- **Market pain solved:** Solves why founders fail to appear in ChatGPT/Perplexity even with perfect on-site SEO (`#591`) and why standalone $500/mo GEO trackers fail the "CEO phone test" without giving any actionable path to win citations (`#610`, `#282`).
- **Existing codebase anchor:** `src/server/features/{backlinks, ai-visibility, ai-search, local-seo}/`, `vendor/elmo` (M20 planned), and M18 permissioned channel handoffs to Shots and Verify/Warmbly.
- **Guardrail:** Zero spam backlink schemes, zero unsolicited cold spam, zero astroturfing—every off-site action is explicitly authorized, traceable, and compliance-bound.

### Layer 5 — The Cross-Customer Empirical Growth Brain (Compounding Network Moat)

- **What Relay owns:** Aggregated, strictly anonymized, consented cross-customer outcome intelligence across thousands of software funnels—learning **which exact page archetypes, comparison formats, pricing layouts, schema patterns, split-test treatments, and third-party citation sources actually move qualified signups and Stripe MRR** in specific software categories post-AI Overviews.
- **Why no stateless agent can copy this:** An individual founder's site rarely has enough traffic to reach statistical significance on every hypothesis, and Claude Code/Codex only ever sees one repository in isolation. Relay's cross-customer empirical priors turn sparse single-site data into high-probability acquisition decisions—compounding with every completed cycle across the platform.
- **Guardrail:** Strictly opt-in/anonymized aggregate priors only; zero tenant data leakage (`TenantAuthz`), zero sharing of proprietary customer copy, credentials, or raw revenue records.

---

## 4. Non-Negotiable Trust & Product Principles

Born directly from the top churn drivers in our 626-complaint audit, these principles are permanent constraints:

1. **The Anti-Semrush Trust Contract:** 1-click self-serve cancellation, explicit pre-renewal reminders, zero auto-enrolled AI add-ons, zero punitive credit burn on basic navigation/filtering, and transparent upfront spend caps (`spendAdmission.ts`).
2. **Zero Runtime Bloat & Explicit Human Authority:** No WordPress plugins, no opaque third-party JS injection that slows customer sites (`#208`) or breaks on cancel (Alli AI), no auto-merging production code without explicit approval, and no silent markup changes (`#63`).
3. **MCP & Coding Agents as an Interface, Not Our Ceiling:** Relay's native MCP server (`src/server/mcp/`) lets Claude Code, Cursor, and Codex read Relay's Acquisition Ledger, benchmarks, and approved work queues—making Relay the **source of truth** those agents connect to rather than a wrapper they replace.
4. **Honest Measurement & Valid No-Action Weeks:** Never collapse delivery into search lift or search lift into revenue. Label sparse data honestly and treat a documented **No-Action** week as a legitimate, high-trust outcome.
5. **Immutable AI-Search Provenance:** Historical AI-visibility snapshots are append-only (never retroactively altered like `#282`), collection surfaces (API vs. consumer app) and run-to-run variance are always disclosed, and models are never blended as equivalent.

---

## 5. Explicit Non-Targets (Anti-Drift Boundaries)

To protect focus while building a deep Full-Funnel Acquisition OS, Relay explicitly refuses to build:

- **WordPress SMB freemium plugins or admin nagware** (32.9% of market complaints; wrong architecture and wrong buyer).
- **Bulk AI blog farms or arbitrary NLP "green score" keyword stuffers** (Surfer/Jasper/RankMath anti-pattern).
- **Standalone vanity GEO prompt-tracking dashboards** detached from on-site/off-site execution and revenue tracking.
- **Duplicate sister-product engines:** Relay owns acquisition intelligence, web surfaces, live experimentation, protection, and attribution; **Shots** owns visual/release-kit/social creative production; **Verify / Warmbly** own contact discovery and consented outbound execution.
- **Enterprise procurement / agency white-label seat-farm suites** before founder-led software retention and expansion are proven.

---

## 6. Phased Sequencing: Earning Full-Funnel Ownership Step by Step

Owning all five layers is the **company-scale destination**, NOT permission to build five half-finished systems in parallel. Each layer unlocks only after the prior gate proves real customer pull and unit economics:

| Phase                                                                              | Core Ownership Milestone                            | Concrete Technical & Commercial Exit Gate                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 1 — Wedge & Trust Proof (`P0`: M13 + M7)**                                 | **Verified Code-Native Loop + Developer Wedge**     | Close M13 E0–E5 on a real external founder site (opportunity → approved GitHub PR → **automated independent live production verification**, replacing manual deployment attestation in `EXPERIMENTS.md`). Pair `relay-seo-check` CI + MCP as developer entry. Validate paid Grow vs. Protect demand with 5–10 paying founder partners under the Anti-Semrush Trust Contract.           |
| **Phase 2 — Fast Revenue Feedback Loop (`P1`: M15 + M16 + Split Tests / Protect)** | **Acquisition Ledger + Live CRO + 24/7 Protection** | Unite permanent GSC storage + consented activation + **Stripe MRR attribution** (solving GA4 deletion `#327`/`#328`). Elevate existing `split-tests/` + `conversion/` into live landing/pricing experiments tied to Stripe outcomes. Finish durable Protect baselines and original-rule repair verification (`relay-release-assurance-audit.md`) for continuous Next.js/web integrity. |
| **Phase 3 — Commercial Surface Expansion (`P1`: M10 + Expanded Adapters)**         | **Full Commercial Asset Creation**                  | Expand beyond static metadata literals to safe, product-truth-grounded commercial surfaces (MDX/content files, comparison/alternative pages, integration pages, interactive tools, `generateMetadata` maps) with page memory and cooldowns across weekly cycles (`M15`).                                                                                                               |
| **Phase 4 — Off-Site Citation & Multi-Channel Engine (`P2`: M14/M20 + M18)**       | **AI Citation Graph + Off-Site Authority**          | Deploy pinned read-only **Elmo** (`vendor/elmo`, M20) on consumer AI surfaces + query fan-out; map third-party citation gaps (Reddit, directories, review sites, listicles, backlinks); activate receipt-verified handoffs to **Shots** and **Verify / Warmbly** when ≥2 paying customers demand the same bounded off-site workflow (`M18`).                                           |
| **Phase 5 — Compounding Network Moat (`P2/P3`: M17 Scale)**                        | **Cross-Customer Empirical Growth Brain**           | Aggregate strictly anonymized, opt-in conversion and discovery priors across paying accounts to power vertical benchmarks, high-confidence test selection, and higher-ACV multi-product acquisition programs (`$750–$8,000+/mo` earned through demonstrated expansion and gross margin).                                                                                               |

---

## 7. Kill Criteria & Anti-Drift Guardrails

Stop, narrow, or re-architect any layer if real customer data triggers these conditions:

- **Commoditization check:** Paying founders abandon Relay's execution/experimentation loop because raw GSC + DataForSEO + Claude Code / Codex delivers equivalent outcomes with less friction.
- **Attribution integrity check:** Stripe/conversion coverage is too noisy or sparse to support faster, clearer decisions than GA4/GSC alone.
- **Operational margin check:** Commercial surface creation, off-site citation workflows, or support require heavy manual human rescue that breaks target gross contribution margin.
- **Retention & expansion check:** Second-cycle weekly usage decays after initial quick-win fixes ship, or accounts refuse to expand beyond low-ACV research tiers.
- **Trust check:** Any shipped workflow introduces unapproved site mutations, runtime performance regressions, spammy off-site behavior, or billing friction.
