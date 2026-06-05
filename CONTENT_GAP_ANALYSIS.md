# AISEO — Complete Content Gap & Content Generation Pipeline Analysis

> Written: 2026-06-04  
> Status: Honest audit of what actually runs, what uses real data, and what is pure LLM.

---

## Table of Contents

1. [How Content Gaps Are Detected](#1-how-content-gaps-are-detected)
2. [How Gaps Are Filtered & Shown on the Client Dashboard](#2-how-gaps-are-filtered--shown-on-the-client-dashboard)
3. [How Content Is Generated From Gaps](#3-how-content-is-generated-from-gaps)
4. [What Is Actually Calling DataForSEO (and What Isn't)](#4-what-is-actually-calling-dataforseo-and-what-isnt)
5. [Prompts Used at Every Stage](#5-prompts-used-at-every-stage)
6. [Known Bugs Found Today (June 4 2026)](#6-known-bugs-found-today-june-4-2026)

---

## 1. How Content Gaps Are Detected

The system runs **two completely separate gap engines** back to back. They live in:

- `modules/gaps/content_gap_engine.py` — rule-based, mechanical
- `modules/gaps/strategic_gap_engine.py` — LLM-driven, AEO-aware
- `modules/gaps/competitor_gap_engine.py` — DataForSEO Domain Intersection *(new, just built)*

All three are triggered by the Celery task `apps/worker/tasks/gaps.py → detect_content_gaps()`.  
This task auto-runs after `compute_authority_scores` completes (Phase 3 pipeline).

---

### Engine A — Rule-Based Gap Engine (`content_gap_engine.py`)

This engine has **zero DataForSEO calls**. It detects gaps by analysing the site's own crawled data.

#### Three Detection Steps

**Step A1 — Subtopic Gaps**
- Reads `TopicalAuthorityScore` rows from DB
- Each score has a `missing_subtopics` array (filled by the authority scoring engine from crawled pages)
- Every missing subtopic → one `ContentGap` row
- Default priority: `medium`, funnel: `TOFU`, intent: `informational`
- **No volume data. No competitor data. Pure structural inference.**

**Step A2 — Funnel Gaps**
- Reads the same `TopicalAuthorityScore` rows
- Checks `bofu_ratio` and `mofu_ratio` per topic cluster
- If `bofu_ratio < 10%` → flag as `HIGH priority BOFU gap`
- If `mofu_ratio < 20%` → flag as `MEDIUM priority MOFU gap`
- Thresholds hardcoded in code:
  ```python
  BOFU_MIN_RATIO = 0.10
  MOFU_MIN_RATIO = 0.20
  ```

**Step A3 — FAQ Gaps**
- Reads all parent `Topic` rows for this website
- Checks if any page in the topic cluster is classified as `page_classification = "faq"`
- If no FAQ page exists → flag as `MEDIUM priority TOFU gap`
- **This alone can produce 10-30 gaps on a site with many topic clusters**

#### LLM Prioritisation Step (1 GPT call)
After detection, all raw gaps are sent to **GPT-4o-mini** in a single call (capped at first 40 gaps):

**Prompt sent:**
```
Business context: {business_model}; Audience: {target_audience}; Core offers: {offers}

Content gaps detected (N):
1. [subtopic] Topic / Subtopic | TOFU | informational
2. [funnel] Topic | BOFU | transactional
...

For each gap, assign a priority (high/medium/low) and write a concise reason
explaining the business impact. Return a JSON array with the same number of items.
```

**System prompt:**
```
You are a senior SEO content strategist.
Given a list of content gaps for a website, assign each gap a priority
(high / medium / low) and return them in a JSON array.

Priority rules:
- high   : gap directly blocks conversions or is in a BOFU/MOFU cluster with no coverage
- medium : gap weakens topical authority or leaves a common search query unanswered
- low    : informational gap that is nice-to-have but not urgent
```

**What happens to gaps 41+:** They are appended to the results with their original default priorities — **no LLM scoring, no volume, nothing.** This is why the client was seeing 100+ gaps.

#### What Gets Stored
Each gap → one `ContentGap` DB row with:
- `topic`, `subtopic`, `gap_type` (subtopic/funnel/faq)
- `intent`, `funnel_stage`, `priority`
- `reason` (LLM-written or default string)
- `is_addressed = False`
- **No search_volume field. No keyword_difficulty. No competitor data.**

---

### Engine B — Strategic Gap Engine (`strategic_gap_engine.py`)

One GPT call using `gpt-5.4-mini` (premium model). Produces **three LLM-driven buckets** stored in a separate table `strategic_content_gaps`.

**Input it receives:**
- Business model, industry, entity type
- AI-search query patterns (from `BusinessUnderstanding.ai_search_query_types`)
- Topical authority zones (Zone A/B/C/D per topic cluster)
- Existing page list (url, title, page_classification) — up to 60 pages

**System prompt (key rules):**
```
You are a strategic content expert for the AI search era.

Return THREE strategic gap lists:

1. ai_citation_gaps (4-8 items):
   Topics AI engines cite competitors for; build to BE cited.
   Fields: topic, why_ai_cites_this, recommended_format, schema_to_use,
           citability_potential (high/medium), priority

2. click_worthy_gaps (4-8 items):
   Topics with low zero-click risk that still drive clicks.
   (comparisons, case studies, local guides, opinion)
   Fields: topic, why_this_drives_clicks, zero_click_risk,
           recommended_format, priority, keyword_data (null — placeholder)

3. quick_win_gaps (3-5 items):
   Page-level fixes inside EXISTING pages — not new pages.
   Fields: existing_page_url (MUST be from the real page list),
           gap_within_page, fix, effort

Rules:
- keyword_data MUST be null (DataForSEO placeholder — never filled in yet)
- quick_win URLs MUST reference an existing page from the input list
- Topics must not duplicate across the three buckets
- Capped: ai_citation_gaps[:10], click_worthy_gaps[:10], quick_win_gaps[:8]
```

**Note on `keyword_data: null`:** The strategic engine has a placeholder for DataForSEO data that was **never implemented**. The field is always null. The comment in the code literally says "DataForSEO placeholder (spec Rule 3)".

---

### Engine C — Competitor Gap Engine (`competitor_gap_engine.py`) *(NEW)*

**Just built today. Has NOT run for any existing website yet.**

Uses `DataForSEO /v3/dataforseo_labs/google/domain_intersection/live` — the only engine that calls real SERP ranking data.

**How it works:**
1. Reads `BusinessUnderstanding.competitors[0]` — the #1 LLM-identified competitor
2. Calls DataForSEO Domain Intersection:
   - `target1` = competitor domain (the one that ranks)
   - `target2` = our domain
   - `intersections = False` → returns keywords competitor ranks for that we don't
3. Filters: minimum 50 monthly search volume
4. Scores each gap:
   - **Easy win**: volume ≥ 100 AND keyword_difficulty ≤ 30
   - **High volume**: volume ≥ 1000
   - **Priority**: high if easy_win OR high_volume, medium otherwise
5. Sorts: easy wins first, then by volume descending
6. **Caps at 15 gaps** — this is the only engine with a hard client-facing cap
7. Stores in `competitor_gap_analysis` table with: keyword, volume, difficulty, their rank, our rank, priority, is_easy_win

**Cost:** ~$0.02 per run (one Labs task).  
**Trigger:** Runs automatically at the end of `detect_content_gaps`.  
**Skips if:** No competitor in `BusinessUnderstanding.competitors` — currently the case for cricheroes website (competitor will be populated after business analysis runs).

---

## 2. How Gaps Are Filtered & Shown on the Client Dashboard

### What Was Shown Before (Broken)
All 100+ rule-based gaps from Engine A were shown in `RuleBasedSection.tsx`.  
The count showed in the tab badge. The `GapsHero` headline said "N gaps identified" including the full 100+ number. No volume data. All LLM-guessed priorities.

### What Is Shown Now (After Today's Changes)

**Client dashboard shows:**
1. **CompetitorGapSection** (PRIMARY) — max 15 gaps, volume-ranked, from Engine C
2. **AiCitationSection** — Engine B output (LLM, capped at 10)
3. **ClickWorthySection** — Engine B output (LLM, capped at 10)
4. **QuickWinsSection** — Engine B output (quick page fixes, capped at 8)

**Hidden from client:**
- `RuleBasedSection` — the 100+ mechanical gaps — completely removed from client view
- Rule-based data still computed and stored in DB (available in admin)

**Tab badge:** Now shows `competitorGaps.gaps.length` (max 15) instead of rule-based total

**Hero stats:**
- Competitor: how many DataForSEO gaps
- Easy Wins: how many of those have low KD
- AI Citation: how many LLM citation gaps
- Click-Worthy: how many LLM click-worthy gaps

---

### The API Endpoints

| Endpoint | Data source | Cap |
|---|---|---|
| `GET /{id}/competitor-gaps` | `competitor_gap_analysis` table (DataForSEO) | 15 |
| `GET /{id}/strategic-content-gaps` | `strategic_content_gaps` table (LLM) | 10+10+8 |
| `GET /{id}/content-gaps` | `content_gaps` table (rule-based LLM) | No cap (not shown to client anymore) |

---

## 3. How Content Is Generated From Gaps

Content generation runs through **two separate pipelines** after gaps are detected.

### Pipeline 1 — SEO Strategy Engine (`seo_strategy_engine.py`)

This is the most expensive and most important pipeline. It uses **4 phases**:

#### Phase 0 — Pre-fetch (before LLM starts)
Before any LLM call:
1. **Calendar tool** — fetches this month's and next month's events (free, local)
2. **DB context builder** — reads top 5 weakest authority topics, top 10 content gaps, top 5 link suggestions
3. **AEO context builder** — reads entity type, brand strength, zone counts, funnel risk, E-E-A-T score
4. **DataForSEO keyword research** — reads top 5 weakest `TopicalAuthorityScore.topic_name` values and calls `keyword_suggestions/live` for each

**DataForSEO call at this step:**
```
For each of the 5 weakest topic cluster NAMES (e.g. "Cricket Scoring Apps"):
  → POST /v3/dataforseo_labs/google/keyword_suggestions/live
  → limit=15, location_code=2356 (India)
  → Returns: keyword, search_volume, keyword_difficulty, CPC
  → Picks: best keyword (volume/difficulty ratio) + top 3 long-tail variants
```

This keyword data is injected into the LLM prompt as `KEYWORD_INTELLIGENCE`.

#### Phase 1 — Agentic Research Loop (up to 20 rounds)
The LLM (`gpt-5.4-mini`) is given `web_search` as a tool and runs searches aggressively.  
It researches: industry trends, competitors, user psychology (Reddit/forums), cultural context, content landscape, news.

**Initial prompt sent (condensed):**
```
You are generating a 1-month content strategy covering SEO, AEO, and GEO.
Today's date: {date}
Website domain: {domain}

BUSINESS CONTEXT: {business_model, audience, pain points, core offers}

SITE ANALYSIS:
  TOPICAL AUTHORITY — weakest topics:
  • Cricket Scoring Apps: score=42/100 (coverage=38, depth=47) | missing: offline scoring, umpire tools
  • ...

  CONTENT GAPS — unaddressed:
  • [HIGH] Cricket Scoring Apps / offline scoring | type=subtopic | BOFU
  • ...

KEYWORD_INTELLIGENCE — DataForSEO India data:
  Topic: Cricket Scoring Apps
    Best keyword: "cricket scoring apps" — vol:4400, kd:48, cpc:$0.12
    Long-tail variants: cricket score app android (vol:1900, kd:35) | ...

SITE_AEO_CONTEXT:
  Brand entity strength: weak
  AI Overview triggers: "best cricket apps", "how to score cricket"...
  Zone counts — A(cited):1 B(protect_clicks):2 C(skip):1 D(opportunity):3

CALENDAR — UPCOMING EVENTS:
  June: IPL Final, ICC World Test Championship...

Start Phase 1: Use web_search to deeply research this business domain.
```

#### Phase 2 — Signal Extraction
After research is done, this prompt is sent to force WHY reasoning:

```
Research phase complete. Before writing the final strategy JSON, synthesize:

1. EMOTIONAL SIGNALS — What emotions drive users? WHY culturally?
2. BEHAVIOURAL SIGNALS — What specific behaviours (sharing, complaining, comparing)?
3. IDENTITY & STATUS SIGNALS — What identity do users project through this product?
4. ECONOMIC SIGNALS — Price sensitivity, free vs paid psychology
5. FRUSTRATION PATTERNS — What do users genuinely hate about existing solutions?
6. CULTURAL SIGNALS — Class mobility, local heroes, regional pride
7. CONTENT CONSUMPTION REALITY — How does this audience actually consume content?
8. HIDDEN MOTIVATIONS — "They say they want X but really want Y"
```

#### Phase 3 — Final JSON Output
The prompt:
```
Signal extraction complete. Now produce the full strategy JSON exactly as specified
in the system prompt. Use your research and signal analysis to write deeply specific,
non-generic insights. Return ONLY valid JSON — no markdown, no commentary.
```

Output schema (8 priority_actions, each with):
- `action` — the blog title
- `type` — content_gap / news_driven / event_driven / authority
- `funnel_stage`, `target_segment`, `target_keyword`
- `search_volume`, `keyword_difficulty` (from KEYWORD_INTELLIGENCE if matched)
- `zero_click_risk`, `recommended_angle`, `content_format`
- `schema_to_implement`, `citation_vs_clicks`
- `featured_snippet_opportunity` — viable, type, approach
- `reason` — "why THIS piece, why THIS month, what if they skip it"

#### Phase 4 — Post-Strategy Keyword Enrichment
After the JSON is returned, for any `priority_action` that still has `search_volume = null`:
```
→ POST /v3/keywords_data/google_ads/search_volume/live
→ Sends all 8 target_keywords in one batch
→ Back-fills search_volume and CPC
```

**Known bug:** The LLM sometimes writes long-tail phrases (>10 words) as target_keywords.  
Google Ads API rejects keywords with too many words → `keywords=0`.

---

### Pipeline 2 — Content Plan Engine (`content_plan_engine.py`)

Runs after strategy. Reads rule-based `ContentGap` rows (NOT competitor gaps) and builds a 12-week publishing sequence.

#### Step 1 — Raw Item Assembly
- Reads all `ContentGap` rows sorted by priority (high→medium→low) then funnel (BOFU→MOFU→TOFU)
- Assigns each gap to a week slot using a 4-step cycle: `[TOFU_pillar, TOFU_supporting, MOFU, FAQ]`
- Max 2 items per week, max 12 weeks = max 24 items
- Draft title at this stage: `"Complete Guide to {subtopic}"` or `"Everything You Need to Know About {topic}"`

#### Step 2 — Keyword Enrichment (3-phase cost-optimised)

**Phase 2a — Free: Google Autocomplete**
For every unique gap key (topic + subtopic + funnel + intent):
- Builds seed variants: `"{topic}"`, `"{topic} app"`, `"best {topic}"`, `"how to {topic}"`
- Calls Google's autocomplete API (free, no auth)
- Collects all suggestions as candidate keywords

**Phase 2b — Cheap: DataForSEO Batch Volume**
All autocomplete candidates (up to 300) sent in ONE batch:
```
→ POST /v3/keywords_data/google_ads/search_volume/live
→ Returns volume + CPC for each keyword that exists in Google Ads
→ Cost: ~$0.0075 per 1000 keywords
```
Best keyword per gap = autocomplete candidate with highest `volume / (1 + difficulty)` score.

**Phase 2c — Expensive (capped): DataForSEO Labs for top 3 BOFU gaps only**
```
→ POST /v3/dataforseo_labs/google/keyword_suggestions/live
→ Called max 3 times (only for BOFU priority gaps)
→ Cost: $0.025 each → max $0.075 per run
```

**Known bug:** The seeds passed to Labs suggestions at this step are topic cluster names like `"Cricket Community and Networking"` — not real keywords. These return `count=0` every time. This is WHY the content plan has no real keyword data despite DataForSEO being called.

#### Step 3 — Opportunity Filter
Items are dropped if:
- `keyword_source == "fallback"` (no keyword found at all)
- `search_volume < 100`
- `keyword_difficulty > kd_ceiling` (kd_ceiling depends on site size: <15 pages → KD≤20, 15-49 pages → KD≤28, 50+ pages → KD≤35)

**This filter is correct in logic but fails in practice because the upstream keyword data is empty (bug above).**

#### Step 4 — LLM Sequencing
The items that survive the filter are sent to GPT-4o-mini:

**Prompt:**
```
Business context: {context}

Content items to sequence and refine (N total):
1. [TOFU] Complete Guide to offline scoring | pillar | week 1
   | keyword: "cricket score app android" (1,900/mo | difficulty: 35/100 | CPC: $0.08)
2. ...

For each item write a keyword-targeted title, assign week numbers 1-12,
and write a one-sentence rationale that mentions the keyword, monthly search volume,
and why this piece will drive organic traffic.
Return a JSON object with key "plan" containing N items.
```

**System prompt (key rules):**
```
You are a content strategist and AEO/GEO planner.

Return each item with:
- content_title: SEO headline including the keyword
- week_number: 1-12
- aeo_content_format: comparison | research | how_to | case_study | guide | faq...
- answer_first_opening_suggestion: EXACT first paragraph (40-80 words, answer-first)
  BAD: "In this article we'll discuss..."
  GOOD: "Cricket scoring on mobile takes 4 steps: enter the over, log each ball..."
- faq_questions_to_include: 2-3 real user questions with 1-2 sentence answers
- schema_to_implement: HowTo for how_to, FAQPage for faq, etc.
- zero_click_risk: high/medium/low
- estimated_citability_score_target: 65+ for citation pieces, 40-65 for click-protected
```

---

### Pipeline 3 — Content Calendar (`content_calendar/calendar_engine.py`)

Builds the 4-week calendar visible in the dashboard.

**Sources (priority order):**
1. Strategy `priority_actions` (8 strategy items → weeks 1-4, slots 1-2 per week)
2. Rule-based `ContentGap` rows (3 gap items → weeks 3-4 as filler)

**Gap items for calendar are fetched as:**
```python
db.query(ContentGap)
  .filter(is_addressed=False)
  .order_by(ContentGap.created_at.desc())
  .limit(3)
```
This is ordered by `created_at`, not by priority or volume — another bug.

**Result:** The calendar currently shows 8 strategy items + 3 gap-filler items = 11 total (visible in your screenshot: "8 strategy-driven · 3 gap-filler · 11 total pieces").

---

## 4. What Is Actually Calling DataForSEO (and What Isn't)

### Calls That Actually Happen

| When | Endpoint | What it looks up | Working? |
|---|---|---|---|
| Strategy pre-fetch | `keyword_suggestions/live` | Top 5 weakest topic cluster names (e.g. "Cricket Scoring Apps") | ✅ Works — returns real data |
| Strategy post-enrich | `search_volume/live` | LLM's chosen target_keywords (batch) | ⚠️ Fails if keyword is >10 words |
| Content plan Phase 2b | `search_volume/live` | Autocomplete suggestions (batch, up to 300) | ✅ Works in principle |
| Content plan Phase 2c | `keyword_suggestions/live` | Top 3 BOFU gap seeds | ❌ Broken — seeds are topic labels, return 0 |
| Competitor gap (NEW) | `domain_intersection/live` | Our domain vs competitor #1 | ✅ Just built, not yet run |

### Calls That Are Claimed But Never Happen

| Where | What was planned | Actual status |
|---|---|---|
| `strategic_gap_engine.py` line 184 | `keyword_data` field in click_worthy_gaps | Always `null` — placeholder never implemented |
| `GapsHero` stats | "Easy Wins" count with real volume | Was showing rule-based count, now fixed to competitor data |

---

## 5. Prompts Used at Every Stage

### Strategy System Prompt (full summary)

4-phase structure in the system prompt:
1. **RESEARCH phase** — directs LLM to run web searches across: industry, competitors, user psychology (Reddit), cultural context, content landscape, news
2. **SIGNAL EXTRACTION phase** — 8-dimension emotional/behavioral/identity analysis before writing JSON
3. **OUTPUT phase** — strict JSON schema with business deep dive, 3-5 audience personas, industry analysis, news insights, calendar opportunities, funnel distribution, 8 priority_actions
4. **FORBIDDEN list** — rejects: generic persona names, vague SaaS language, shallow demographics, single persona, generic blog titles

**Hard rules:**
- Minimum 3 audience personas
- Exactly 8 priority_actions
- Every blog must have zero_click_risk + content_format + schema (1-3) + citation_vs_clicks
- schema values must come from: Article, FAQPage, HowTo, NewsArticle, Product, Review, BreadcrumbList, Organization

### Content Plan System Prompt (full summary)

Directs LLM to:
1. Assign week numbers (high-volume + low-difficulty → earlier weeks)
2. Write keyword-targeted click-worthy titles
3. Produce AEO fields: answer_first_opening_suggestion (exact ready-to-paste paragraph), 2-3 FAQ Q&As, schema recommendations, zero_click_risk assessment, estimated citability score

**Hard rule on answer_first_opening:**
```
MUST be a complete, ready-to-paste paragraph that opens with a direct answer.
BAD:  "In this article we'll discuss..."
GOOD: "Cricket scoring on mobile takes 4 steps: enter the over, log each ball..."
```

---

## 6. Known Bugs Found Today (June 4 2026)

### Bug 1 — Content Plan Labs Seeds Are Topic Labels, Not Keywords
**File:** `modules/planning/content_plan_engine.py` line ~286  
**What happens:** Phase 2c (Labs suggestions) iterates over BOFU gap keys where the seed is `item["target_topic"]` — e.g. `"Cricket Community and Networking"`. DataForSEO Labs returns `count=0` for topic labels.  
**Result:** All content plan items end up with no volume, fail the opportunity filter, plan is empty or purely autocomplete-based.  
**Fix needed:** Pass shorter keyword seeds (2-4 words, the core concept) — same `_shorten_seed()` helper already exists in `seo_strategy_engine.py` but isn't used here.

### Bug 2 — Strategy Post-Enrichment Sends Long Phrases to Search Volume API
**File:** `modules/strategy/seo_strategy_engine.py` line ~934  
**What happens:** LLM writes target_keywords like `"how to watch full cricket match replay online free in india"`. Google Ads API rejects anything over ~10 words with error code `40501`.  
**Result:** `keywords=0`, no volume data enriched.  
**Fix needed:** Truncate keywords to 8 words max before sending to `get_search_volumes()`.

### Bug 3 — Competitor Gap Not Running for Existing Websites
**Status:** `Competitor gap skipped — no competitor on record`  
**Reason:** cricfight and cricheroes websites ran their pipelines before today's changes. Competitor data in `BusinessUnderstanding.competitors` exists for cricfight but the pipeline ran before the new code was deployed.  
**Fix needed:** Re-run Phase 3 for cricfight. Cricheroes needs to finish crawling + business analysis first.

### Bug 4 — Content Calendar Gap-Filler Ordered By `created_at` Not Priority
**File:** `modules/content_calendar/calendar_engine.py` line ~118  
**What happens:** The 3 gap-filler slots pull `ContentGap` rows ordered by `created_at desc` — meaning the most recently detected gaps fill the calendar, not the highest-priority or highest-volume ones.  
**Fix needed:** Order by `priority asc, search_volume desc` to put high-priority, high-volume gaps in the calendar.

### Bug 5 — Rule-Based Engine Produces 100+ Gaps With No Volume Cap
**Status:** Fixed today (hidden from client dashboard, RuleBasedSection removed from client view).  
**Remaining issue:** 100+ rows still written to DB on every pipeline run. Acceptable for now (admin-only), but wastes one LLM call to prioritise gaps 1-40 when only the first 15 matter for the client.

---

*End of document.*
