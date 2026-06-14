# AISEO — Product Feature Document

> **Version:** 2.0 (AEO/GEO Edition)  
> **Last Updated:** June 2026  
> **Stack:** FastAPI · PostgreSQL + pgvector · Celery + Redis · React + Vite · OpenAI · DataForSEO · Tavily

---

## What AISEO Is

AISEO is an AI-driven SEO intelligence platform built for the answer-engine era. It crawls a website, runs a full multi-phase analysis pipeline, and delivers a structured action plan — covering topical authority, content gaps, AEO citability, and a 12-week publishing roadmap — all inside a branded client dashboard.

The product is built around one core belief: **ranking in Google AI Overviews, ChatGPT, and Perplexity requires a different playbook than traditional SEO.** AISEO surfaces exactly what that playbook is, page by page and topic by topic.

---

## Platform Architecture

```
Website URL
    │
    ▼
Phase 1 — Crawl
    │  BFS crawler · robots.txt · sitemap · content extraction
    ▼
Phase 2 — Analyse
    │  Classification · Embeddings · Entity extraction · Topic clustering
    │  Business understanding · AI citability scoring · E-E-A-T audit
    ▼
Phase 3 — Strategy
    │  Topical authority · Zone matrix · Funnel risk · Gap detection
    │  Strategic gaps · Internal links · SEO strategy · Content roadmap
    ▼
Client Dashboard (7 tabs)
```

**Infrastructure:** FastAPI (async) · PostgreSQL with pgvector (1536D embeddings) · Celery + Redis (async task queues) · React + Vite + TypeScript (client dashboard)

---

## Current Features

---

### 1. Website Crawling — Phase 1

The crawler discovers every page on the target domain and prepares content for analysis.

| Feature | Detail |
|---|---|
| BFS Crawler | Breadth-first traversal from the homepage, following internal links |
| Robots.txt Compliance | Reads and respects `robots.txt` before crawling any path |
| Sitemap Parsing | Discovers URLs from XML sitemaps if present |
| URL Normalisation | De-duplicates trailing slashes, query strings, and URL variants |
| Content Extraction | Trafilatura + BeautifulSoup4; extracts main body text, headings, meta description, author, published date |
| Crawl Status Tracking | Real-time pipeline progress exposed to the client dashboard |

---

### 2. Content Analysis — Phase 2

Every crawled page is processed through a multi-layer analysis stack.

#### 2.1 Page Classification
- **Page Type** — Classifies each page as blog, product, landing page, FAQ, case study, etc.
- **Search Intent** — Assigns informational, commercial, navigational, or transactional intent
- **Funnel Stage** — Labels every page TOFU (awareness), MOFU (consideration), or BOFU (decision)

#### 2.2 Semantic Analysis
- **Chunking** — Splits long pages into semantically coherent chunks for embedding
- **Embeddings** — Generates 1536-dimensional OpenAI vectors stored in pgvector
- **Semantic Search** — Full pgvector similarity search across the entire content corpus
- **Entity Extraction** — Identifies products, services, brands, technologies, audiences, and pain points
- **Topic Extraction** — Groups pages into parent topic clusters with subtopic tags

#### 2.3 Business Understanding (LLM)
Uses GPT-4o to produce a structured business profile from the crawled content:
- Business model and industry vertical
- Brand entity type and schema category
- Brand tone and monetization model
- Core value propositions and customer pain points
- Conversion goals
- AI query patterns for the industry (queries that trigger AI Overviews)
- Competitive positioning
- Citation formats likely to appear in AI-generated answers

#### 2.4 AI Citability Scoring (Rule-Based, 0–100)

Every page receives a citability score across 11 signals:

| Signal | Max Points |
|---|---|
| Answer-first opening paragraph | 15 |
| FAQ schema markup | 15 |
| Article / HowTo schema | 10 |
| Question-style headings | 10 |
| Citable block structure | 10 |
| Author byline present | 10 |
| Original data or statistics | 10 |
| Word count in 600–2500 range | 5 |
| Authority outbound links | 5 |
| Freshness (published < 12 months) | 5 |
| Meta description present | 5 |

Pages are bucketed into four bands: **Highly Citable (≥ 80) · Partially Citable (55–79) · Needs Work (30–54) · Not AI-Ready (< 30)**

#### 2.5 E-E-A-T Signal Audit
- Detects 10+ trust signals across Experience, Expertise, Authority, and Trust
- Produces a site-wide E-E-A-T score (0–100) with band classification
- AI-generated improvement plan (critical fixes / quick wins / long-term) with effort levels and point lifts

#### 2.6 Zero-Click Risk Assessment (AI)
- Classifies each page's zero-click risk as High, Medium, or Low
- Identifies query type (factual, navigational, how-to, comparison, etc.)
- Provides per-page reasoning explaining why AI answers the query without a click

#### 2.7 AI Citability Fix Plans (Per-Page, LLM)
- Generated for every page scoring below 70
- Each fix has: area (schema / author / headings / structure / etc.), instruction, and a copy-paste example
- Estimated point lift shown alongside each plan

#### 2.8 Schema Detection and Generation
- Detects existing schema types on each page (FAQ, Article, HowTo, Organization, etc.)
- Flags schema errors
- Generates copy-paste JSON-LD for priority pages that are missing schema

---

### 3. Topical Authority — Phase 3

Scores every topic cluster the site covers across two dimensions.

#### 3.1 Authority Scoring Algorithm
| Dimension | Weight | Method |
|---|---|---|
| Coverage | 60% | % of LLM-expected subtopic search queries covered by existing pages |
| Depth | 40% | Normalised average word count + TOFU/MOFU/BOFU funnel balance |

- One GPT-4o-mini call per topic cluster generates 5–12 expected search queries
- Missing subtopics are surfaced as content gaps

#### 3.2 AEO Zone Matrix (A / B / C / D)
Every topic cluster is classified into one of four strategic zones:

| Zone | Meaning | Action |
|---|---|---|
| **A — Cited** | High coverage · AI already cites the site | Maintain and optimise for citation |
| **B — Protect Clicks** | High coverage · AI answers itself | Add unique data to defend click-through |
| **C — Skip / Rebuild** | Low coverage · AI answers itself | Wasted ground — consolidate or pivot |
| **D — Opportunity** | Low coverage · AI cannot answer | Build content fast — highest-leverage zone |

#### 3.3 Funnel Risk Report
- Per-funnel counts (TOFU / MOFU / BOFU pages) with at-risk derivatives
- High-risk TOFU detection (pages that are both citation-ready and click-threatened)
- TOFU Action Plan — four buckets per page: Optimise for Citation / Add Unique Data / Rebuild as Comparison / Consolidate or Remove
- MOFU/BOFU protection score with reasoning

---

### 4. Content Gap Analysis — Phase 3

Two complementary gap engines run in parallel.

#### 4.1 Rule-Based Gap Engine (5 Dimensions)
Mechanical structural analysis against the topic model:

| Gap Type | Trigger |
|---|---|
| **Subtopic** | A topic cluster has a missing subtopic (from authority engine) |
| **Funnel** | BOFU < 10% or MOFU < 20% of a topic cluster's pages |
| **FAQ** | No FAQ-type page exists for a topic cluster |
| **Entity** | A named entity has pgvector coverage score < 0.70 |
| **Thin Cluster** | Pages averaging < 500 words with few internal links |

Each gap is tagged with priority (high / medium / low), funnel stage, and intent.

#### 4.2 Strategic Gap Engine (LLM, 3 Buckets)
One GPT-4o-mini call using the full Phase 3 context (authority zones + business profile + existing pages) produces three strategic lists:

- **AI Citation Gaps** — Topics competitors get cited for; build these to capture AI citations (with recommended schema and content format)
- **Click-Worthy Gaps** — Topics where AI gives a partial answer but users still click; includes zero-click risk level and recommended format
- **Quick Wins** — Specific sections missing from existing pages; no new page needed, just an addition

---

### 5. Entity Optimisation — Phase 3

Powered by pgvector semantic coverage analysis and GPT-4o.

- **Entity Gap Analysis** — Identifies named entities with weak coverage (< 0.70 pgvector similarity score)
- **Missing Entities** — Entities expected for the business type that are absent from the content
- **Brand Entity Plan** — AI-generated recommendations to strengthen brand entity presence, including `sameAs` links for Google Knowledge Graph
- **Homepage Organisation Schema** — Auto-generated JSON-LD for the homepage based on the business profile

---

### 6. SEO Strategy — Phase 3

A 4-phase agentic pipeline producing a tailored 1-month content strategy.

#### Pipeline Phases
1. **Research** — GPT-4o calls `web_search()` via Tavily (up to 20 rounds) covering industry trends, competitor positioning, Reddit/forum signals, seasonal patterns, news events, and cultural hooks
2. **Extraction** — Structured extraction of emotional, behavioural, and cultural signals from research
3. **Synthesis** — Produces structured JSON strategy from extracted signals
4. **Output** — Enforces schema, caps at 8 blog recommendations

#### Outputs
| Section | Content |
|---|---|
| Strategic Summary | 2–3 sentence executive summary for the period |
| Focus Areas | Priority themes identified from analysis |
| Monthly Content Mix | Recommended split: Citation-Optimised / Click-Protected / Conversion |
| Business Deep Dive | Business model summary · core value proposition · competitive position |
| Industry Analysis | Market maturity · competitive intensity · key trends · best content formats |
| Audience Personas | Multiple segments with: identity motivations · emotional triggers · pain points · trust signals · search behaviour |
| News Insights | Recent industry headlines turned into content opportunities |
| Calendar Opportunities | Upcoming events with urgency ratings and content angles |
| Funnel Distribution | Recommended TOFU/MOFU/BOFU split with reasoning |
| Blog Recommendations | Up to 8 posts sorted by urgency (Publish Now / This Month / Evergreen) with AEO badges, audience fit, and estimated impact |

---

### 7. Content Roadmap — Phase 3

A 12-week week-by-week publishing calendar.

**Scheduling Algorithm:**
- Week 1: Highest-priority TOFU pillar page gap
- Week 2: Supporting subtopic pages for Week 1's topic
- Week 3: Highest-priority MOFU/commercial gap
- Week 4: FAQ cluster for the same topic
- Cycle repeats, interleaving BOFU pages

**Per-Brief Data (DataForSEO integration):**
- Target keyword with monthly search volume, keyword difficulty (0–100), and CPC
- Related keywords (top 3 displayed, full list stored)
- Keyword source and trend score

**AEO Writer Brief (per piece):**
- Content format (how-to, comparison, FAQ-led, etc.)
- Zero-click risk rating
- Estimated citability score target
- Schema to implement
- Answer-first opening suggestion (AI-generated)
- FAQ questions with answers (AI-generated)
- Author signal requirement with reasoning

---

### 8. Internal Link Suggestions — Phase 3

Uses pgvector cosine similarity to identify high-relevance link opportunities.

- Compares every page against every other page using 1536D embeddings
- Returns ranked suggestions with relevance score, anchor text recommendation, and reasoning
- Visible in the admin dashboard (hidden from client view by design)

---

### 9. AI Visibility Tracker

The measured counterpart to the AEO Audit. The audit scores whether pages are
*ready* to be cited (on-page readiness — an input); this tracker measures
whether AI engines *actually cite the site* (the outcome). Nothing here is
estimated — every number comes from a live engine response.

| Component | Detail |
|---|---|
| Query Panel | A stable per-website panel (≤18 queries) built once from the business profile + validated Topic Registry topics: 2 brand probes ("What is {brand}?") + LLM-generated buyer queries (category / informational / comparison), brand deliberately excluded so unprompted discovery is what's tested |
| Answer Engines | Perplexity Sonar (optional key) · OpenAI web-search model ("ChatGPT Search") · Tavily (the AI retrieval layer). Adapters are pluggable; the run uses whichever keys are configured |
| Per-Answer Evidence | Answer text + ordered citation list per (query × engine); our-domain citation + position, brand mentions, every cited domain |
| Aggregates | Cited-in-X-of-N headline · share of voice · brand recognition (requires an actual citation on a brand probe, not a name echo) · per-engine and per-category breakdowns |
| Citation Leaderboard | Domains AI cites *instead*, ranked by citations, with known-competitor and platform flags — the trust holders to target |
| Off-Page Action Plan | LLM-generated from the MEASURED results: distribution moves (communities, listicles, reviews, creators) referencing the actual cited domains |
| Trend | Weekly Celery Beat sweep (Mon 05:00 UTC) re-runs the same panel so share-of-voice is comparable run-to-run; on-demand re-checks from the dashboard |

---

### 10. Client Dashboard

An 8-tab React dashboard served to authenticated clients.

| Tab | Key Content |
|---|---|
| **Dashboard** | AI Readiness grade · headline metrics · priorities grid · zone matrix snapshot · upcoming content |
| **Business Intel** | Business identity hero · audience profile · value architecture · AI search landscape · entity gaps · brand plan · homepage schema |
| **Topical Authority** | Authority hero stats · AEO Zone Matrix · Funnel Risk Report · Topic Clusters (expandable, sorted by action priority) |
| **Gap Analysis** | Gap hero stats · Strategic bucket cards · AI Citation gaps · Click-Worthy gaps · Quick Wins · Rule-based gap grid with filters |
| **SEO Strategy** | Strategy hero · Monthly content mix · Business context · Audience personas · News/calendar signals · Funnel distribution · Blog recommendations |
| **Content Roadmap** | Plan hero (easy-wins callout) · Week-by-week brief grid with keyword data + AEO writer briefs |
| **AEO Audit** | Citability hero stats · Band distribution · Zero-click risk map · E-E-A-T signals + plan · Schema audit + JSON-LD · Per-page expandable scores |
| **AI Visibility** | Measured citation hero (cited X/N + share of voice + brand recognition + trend) · off-page action plan · citation leaderboard · per-query, per-engine answer evidence |

---

### 11. Admin Panel

A separate admin-only dashboard for internal management.

- **Overview** — All websites registered, pipeline status, user list
- **Per-Website Tabs** — Overview, Intelligence, Entities, Topics, Authority, Gaps, Links, Strategy, Plan
- Entities and Topics tabs are admin-only (hidden from clients)
- Internal link suggestions are admin-only

---

### 12. Authentication and Access

- JWT-based authentication
- User registration auto-creates a website record and triggers the crawl pipeline
- Separate admin authentication context (role-based access)
- All API routes require a valid JWT; admin routes require admin role

---

### 13. Integrations

| Integration | Purpose |
|---|---|
| **OpenAI GPT-4o** | Business understanding, SEO strategy research, entity optimisation, E-E-A-T plans, citability fix plans |
| **OpenAI GPT-4o-mini** | Topic extraction, authority scoring, gap detection, content planning, strategic gaps |
| **Google Gemini** | Alternative LLM (hot-swappable via config) |
| **DataForSEO** | Keyword search volume, difficulty score, CPC, related keyword data |
| **Tavily** | Live web search used by the SEO strategy research agent + AI-retrieval-layer probe in the visibility tracker |
| **Perplexity Sonar** | Optional answer engine for the AI Visibility tracker (PERPLEXITY_API_KEY) |
| **pgvector (PostgreSQL)** | 1536D semantic search for entity coverage, link suggestions, and semantic similarity |
| **Celery + Redis** | Async task queue for crawl, extraction, classification, analysis, and strategy tasks |

---

## Future Features (Roadmap)

The following features represent the natural next phase of the platform. They are grouped by category and ordered roughly by implementation feasibility.

---

### Near-Term (3–6 Months)

#### Google Search Console Integration
Connect GSC to import real keyword positions, impressions, and click-through rates. Overlay live ranking data on the content roadmap to prioritise posts that are close to Page 1. Identify "quick win" keywords at positions 5–15 that need a content refresh, not a new page.

#### PDF and Shareable Reports
Export any tab as a branded PDF report for client presentations. Include a one-page executive summary auto-generated from the Dashboard tab. Useful for agencies presenting AISEO findings to non-technical stakeholders.

#### Automated Re-Crawl Scheduling
Schedule periodic re-crawls (weekly, bi-weekly, or monthly) to track improvements over time. Show before/after comparisons for citability scores, E-E-A-T, and funnel balance. The progress infrastructure already exists in Phase 2 — this extends it to a recurring cadence.

#### Content Refresh Recommendations
Identify existing pages that have gone stale (published > 18 months, no links added, declining citability score) and generate specific refresh instructions. Different from gap analysis — this improves pages that used to rank rather than creating new ones.

#### Email and Slack Notifications
Alert users when the pipeline completes, when new high-priority gaps are detected, or when a keyword they're targeting sees a significant search volume change. Delivers the right insight at the right moment without requiring a login.

---

### Medium-Term (6–12 Months)

#### Competitor Gap Analysis
Crawl and analyse 2–5 competitor domains and compare their topic coverage, citability scores, and zone classifications against the user's site. Identify topics competitors rank for that the user does not. Surface the "steal this topic" opportunities with the highest leverage.

#### AI Content Draft Generation
Generate full article drafts from content briefs already in the roadmap. Each draft follows the AEO writer brief specifications: answer-first structure, FAQ section, specified schema, and the exact content format recommended. Drafts are not final copy — they are structured starting points for human editors.

#### Rank Tracking Dashboard
Track keyword positions over time for the target keywords identified in the content roadmap. Show position history charts, Pages 1–3 movement, and estimated traffic lift. Integrate with DataForSEO's rank-tracking API.

#### Multi-Language and International SEO
Analyse hreflang implementation, detect missing language variants, and generate content roadmaps per locale. Essential for businesses targeting multiple regions. Extend the citability scoring to non-English content with language-appropriate signals.

#### Agency Mode (Multi-Client Workspace)
A workspace layer above the current single-website model. Agencies can manage multiple client websites under one account, with white-label branding per client, separate billing, and a consolidated agency overview showing pipeline status for all clients.

---

### Long-Term (12+ Months)

#### Predictive Traffic Modeling
Use historical DataForSEO data and current site authority signals to predict the expected organic traffic gain from publishing each piece in the content roadmap. Give users a ranked list sorted by estimated traffic ROI, not just content priority. Built on a regression model trained across similar-sized sites in the same industry.

#### Chrome Extension — Live Citability Scorer
A browser extension that scores any webpage in real time as the user browses. Shows the citability score, key missing signals, and a one-click "how to fix" panel. Surfaces AISEO's scoring engine to non-users and acts as a top-of-funnel acquisition tool.

#### Public API and Webhook System
Expose the full analysis pipeline as a programmable API. Agencies and enterprise users can trigger crawls, pull structured analysis results, and receive webhook callbacks when phases complete. Enables integration with existing CMS workflows, Notion, Airtable, and custom reporting tools.

#### Video and Podcast Optimisation
Extend the platform beyond text pages. Transcribe YouTube videos and podcast episodes, score them for AI citability, and generate FAQ schemas and chapter structures. AI increasingly surfaces video and audio content in responses — the citability playbook applies equally.

#### Social Listening and Trend Signals
Connect to Reddit, Twitter/X, and LinkedIn to surface real-time community signals for the business's industry. Feed trending topics and questions directly into the gap analysis and strategy engines. Replace the static Tavily web search with a live, continuously updated signal stream.

#### Fine-Tuned Models on Client Content
Train lightweight LoRA adapters on each client's existing content corpus, tone, and audience data. Use the fine-tuned model to generate content briefs and drafts that sound exactly like the brand's voice rather than a generic GPT output. Unlocks true brand-consistent AI content at scale.

#### Automated Link Building Outreach
Extend the internal link suggestions engine to external opportunities. Identify authoritative sites that cover related topics, generate personalised outreach emails, and track response rates. Bring the backlink acquisition process inside the platform alongside the existing content pipeline.

---

## Technical Debt and Known Constraints

| Item | Note |
|---|---|
| DataForSEO dependency | Keyword data (volume, KD, CPC) is unavailable when DataForSEO is not configured. The UI shows graceful fallback messaging but plans without keyword data are less actionable |
| Single-website per user | The current account model supports one website per user. Multi-site support requires a workspace model (planned in Agency Mode) |
| LLM cost per analysis | A full Phase 3 run (authority + gaps + strategy + planning) makes 20–30 LLM calls. Cost is acceptable at current scale but needs batching or caching for high-volume agency use |
| Admin-only features | Entities, Topics, and Internal Links are visible only in the admin panel. A future release should expose a curated version of each to clients |
| No persistent re-crawl | The pipeline is triggered manually or on registration. Scheduled re-crawls are not yet implemented |

---

*Document maintained by the AISEO engineering team. Feature status subject to change based on user feedback and product priorities.*
