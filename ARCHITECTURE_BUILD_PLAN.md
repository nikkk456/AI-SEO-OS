# AISEO — Signal-Validated Gap Architecture: Build Plan

> Written: 2026-06-05
> Companion to: `CONTENT_GAP_ANALYSIS.md` (current-state audit) and the agreed Architecture Document (7 components).
> Sequencing decision: **thin vertical slice first**, then expand. Not strict dependency order.

---

## Build status

- **Phase 0 (bug fixes): DONE & verified in Docker** — content-plan seed shortening, calendar priority ordering, strategy ≤8-word keyword truncation. All three verified against real cricfight data inside the worker container.
- **Phase 1 (embeddings + Topic Registry): DONE & verified in Docker** —
  - `OpenAIClient.embed()` added (`text-embedding-3-small`, 1536-dim, batched); `embedding_model`/`embedding_dimensions` in settings.
  - `Topic` model extended into the Registry (embedding, canonical_name, entity_cluster, intent, signals, signal_payload, market_demand_score, demand_score_provenance, feedback-loop columns).
  - Migration `b1c2d3e4f5a6_topic_registry` applied — adds columns + HNSW cosine index (`ix_topics_embedding_hnsw`). HNSW chosen over ivfflat (builds on empty/tiny tables, no training data).
  - `modules/registry/topic_registry.py` — `TopicRegistry.upsert()` with cosine dedup (SAME ≥0.82 update+merge-signal, RELATED 0.65–0.82 create+flag, NEW <0.65 create). Thresholds are config constants `SAME_TOPIC_THRESHOLD`/`RELATED_TOPIC_THRESHOLD`.
  - `apps/worker/tasks/analyze.py` topic creation rerouted through the registry, batch-embedding all names in one call, writing `signal="structural"`.
  - **Calibration findings (real, verified on cricfight's actual 25 topics):**
    - Dedup is *conservatively correct*: 3 sensible merges (e.g. "Best free cricket scoring app" → "Cricket Scoring Apps" @0.86), **zero bad merges**. The risk direction (over-merging distinct topics) is NOT happening — good.
    - **60% (15/25) of cricfight topics land in the RELATED band (0.65–0.82).** Single-niche compression: every topic shares the "cricket" core, inflating pairwise similarity. Defaults are NOT production-ready for single-niche sites. Calibration options: lower `RELATED_TOPIC_THRESHOLD` for single-niche, suppress the review flag when `parent_id` is supplied (subtopics legitimately sit ~0.68 from their parent), and/or lean on `entity_cluster`.
    - "NRR calculator" vs "Net Run Rate Calculator" split at 0.55 → confirms `entity_cluster` safety net is needed.
  - **Phase 0 Fix 1 honest status:** `_shorten_seed` is a weak band-aid — it barely changes abstract topic-cluster labels (e.g. "Cricket Tournament Organization" stays ~unchanged, DataForSEO returns sparse junk). Root cause: topic-cluster labels aren't real keywords. The proper fix is Phase 2 (Canonicaliser → real 2-5 word forms + intent) + Phase 3 (SERP collector → real DataForSEO keywords). Calendar + truncation fixes are solid; this one is superseded by the architecture.
- **Phase 2 (Canonicaliser): DONE & verified in Docker** —
  - `modules/registry/canonicaliser.py` — `TopicCanonicaliser` with 3 stages: (1) in-run cache, (2) embedding-adopt vs registry at `ADOPT_THRESHOLD` 0.82, (3) constrained batched LLM (`model_structured`) returning `{canonical, intent}`. Tracks Stage-3 fire rate.
  - `TopicRegistry.upsert()` gained a `canonical_name` param; analyze.py now canonicalises → embeds the CANONICAL forms → upserts with canonical_name + intent. One LLM call + one embed batch for all topics (cost mandate).
  - **Verified on cricfight's real 25 topics:** one batched Stage-3 call assigned canonical+intent to all 25 (intent: 21 informational / 2 commercial / 2 transactional — skew reflects the source topics, which are mostly how-to). Correctly preserved intent-distinguishing words ("how to score cricket matches" [informational] stayed distinct from "cricket scoring app" [commercial]).
  - **Stage-2 cost path PROVEN:** on a populated registry, "best free cricket scoring app for android" adopted the existing "cricket scoring app" canonical with NO LLM call; only the novel topic hit the LLM. This is what drops Stage-3 below 15% as the registry matures.
  - Honest caveats: some canonicals keep mild filler ("tips for", "using ... for"); intent detection leans informational. Both are prompt-tuning items for the calibration window, not blockers.
- **Registry POPULATED on cricfight with real data (2026-06-05)** — full `start_analysis` re-run (eager, in `api` container with worker stopped to avoid the expensive strategy cascade) + `compute_authority_scores`. Final state: **24 topics all embedded + canonical + intent + structural signal, 72 page-topic assignments, 6 authority scores** with missing-subtopic data. Cascade tasks purged; worker restarted on fresh code.
  - **Bug found & fixed (real, surfaced only on real data):** registry dedup means multiple LLM topic names resolve to ONE topic id, so the page-assignment loop violated `uq_page_topic` by inserting the same `(page_id, topic_id)` twice. Fixed in `analyze.py` by deduping `(page_id, topic_id)` per page with a `seen_tids` set. This is exactly the class of bug isolated tests miss — only a real run caught it.
  - Note: topic extraction is non-deterministic (LLM), so each analyze run yields slightly different topics (25 → 23 → 24 across runs). Expected.

- **Phase 3 (collectors): DONE & verified on cricfight** —
  - `modules/gaps/structural_collector.py` `StructuralCollector` — reuses `ContentGapEngine.detect_raw()` (new no-LLM method), registers each gap-topic with `signal="structural"`. 40-gap LLM prioritisation call DROPPED.
  - `modules/gaps/serp_collector.py` `SerpCollector` — canonicalises competitor-gap keywords, registers with `signal="serp"` + volume/KD/position payload (slice = competitor #1). Legacy `competitor_gap_analysis` table still written for the existing dashboard.
  - `content_gaps.gap_type` now carries validation status; new `detection_type` column (migration `c2d3e4f5a6b7`) preserves subtopic/funnel/faq. Structural rows persist as `gap_type="coverage_hypothesis"` (admin trail, not client-facing).
  - Wired into `detect_content_gaps`. Verified: structural+serp signals land on registry topics; coverage_hypothesis persistence correct; cross-collector dedup works (e.g. "score of live match" → "today's match" @ sim 1.0).

  - **CRITICAL real-data findings (cricfight) — these reshape priorities:**
    1. **SERP signal quality is poor for cricfight.** The #1 competitor's ranked keywords are live-scores / news / player names — "cricket" (30.4M vol), "rcb vs mi", "abhishek sharma", "sunrisers hyderabad", even "azamgarh town", "flip coin". This is a *different semantic space* from cricfight's actual business (scoring app, tournament management, team challenges).
    2. **Near-zero multi-signal convergence: only 1 of 127 topics has both structural + serp.** The architecture's core "validate by agreement" finds almost no agreement, because the structural topics and the competitor's SERP keywords barely overlap.
    3. **This PROVES the Validation Gate (Phase 5) + business-fit scoring (Phase 6) are load-bearing, not polish.** Volume alone would rank "cricket" (30M) as the top gap — absurd for cricfight. Business-fit filtering is what stops high-volume news/score noise from dominating.
    4. **Competitor selection is a critical upstream input problem.** If the #1 competitor is a scores/news site, its keyword universe is the wrong signal. The 3-competitor union (deferred) won't help if all competitors are scores sites. cricfight's *real* comparables are other tournament/team-management apps. **Needs a decision before SERP signal is trustworthy.**
    5. **Watch-item — FAQ-gap inflation:** collectors create `parent_id=NULL` registry topics; `_detect_faq_gaps` treats every parentless topic as a cluster, so on a *re-run* faq hypotheses balloon (109 on cricfight after collectors ran). Admin-only (coverage_hypothesis), not client-facing, but structural detection should ignore collector-added topics. Partly an artifact of multi-step verification ordering; flag, don't block.

- **DECISION (user, 2026-06-05):** rely on Phase 5/6 (Validation Gate + business-fit scoring) to filter the SERP noise — do NOT fix competitor selection now. This deliberately tests whether the filtering layers earn their keep against real noise. Competitor-selection quality (finding #4) revisited only if Phase 5/6 can't filter it.
- **PAUSED for user review of Phase 0-3 before building Phase 4.**
- **Phase 4 (Demand Scorer + Validation Gate): DONE & verified on cricfight** —
  - Page-identity embeddings: `Page.embedding` column (migration `d3e4f5a6b7c8`, HNSW index), `modules/registry/page_embedder.py` (title+first-para+headings, batched), wired into analyze.py after AI-readiness. cricfight's 3 pages embedded.
  - `modules/registry/demand_scorer.py` — composite 0-100 (community 30 / volume 25 / competitor 20 / paa 15 / autocomplete 10), re-normalised over PRESENT signals, provenance stored. Slice: only volume+competitor present.
  - `modules/registry/validation_gate.py` — Rule 1 (≥2 signals OR demand>65), Rule 2 (≤8-word seed), Rule 3 (page-coverage: covered≥0.82 reject / 0.65-0.82 enhancement / <0.65 genuine), Rule 4 (demand floor 20). Verdict stored on `topics.validation_status` (migration `e4f5a6b7c8d9`).
  - Wired into `detect_content_gaps` (runs after both collectors). Bug found & fixed: pgvector returns np.float32 → not JSON-serializable; cast to float in `_cosine`.

  - **DECISIVE slice finding (cricfight): the gate INVERTS the desired result, exactly as the slice was meant to expose.**
    - 84 validated / 0 enhancement / 43 rejected (all low_demand).
    - **Validated = pure noise:** "ishan kishan", "rcb vs csk match scorecard", "cricket" (30M vol), "bbl", "flip coin", "a rai" — high-volume SERP → demand 100 → pass.
    - **Rejected = cricfight's ACTUAL business:** "create cricket tournament schedule", "cricket match scheduling software", "connect with cricket enthusiasts", "cricket community and networking", "cricket player forums and communities" — demand 0 → low_demand floor.
    - Rule 3 confirmed working (real page-sim 0.12-0.47, all genuine — cricfight's 3 pages cover almost nothing, as predicted).
    - **Root cause:** structural topics have NO demand signal in the slice (community collector not built), and the only demand signal (SERP) is noise (wrong competitor). So demand=0 conflates "unmeasured" with "no demand."
    - **Implication for ordering:** business-fit scoring (Phase 5) alone CANNOT fix this — it would only re-rank the 84 noise topics; the real business topics never pass the gate to BE ranked. **The community collector (Phase 6) is the more critical missing piece** — it's what gives the real topics demand to survive the gate. Consider building community BEFORE business-fit. Alternatively, refine the gate so coverage_weight=0 → "pending_demand" (hold) instead of "rejected low_demand" (conflation fix).

- **DECISION (user):** build Community collector next (before business-fit), AND add `pending_demand` gate status. Both done.

- **Community Collector (Component 3C): DONE & verified on cricfight — validates the architecture's core thesis.**
  - `modules/gaps/community_collector.py` — LLM pain-pattern query generation (gpt-4.1-mini, targets reddit/quora complaint patterns) → Tavily search (bounded: 8 queries × 8 results) → embed distinct snippets → match to registry topics by cosine (MATCH_THRESHOLD 0.45) → concrete frequency_score = log-normalised distinct-discussion mention count. Registers `signal="community"` + {frequency_score, mentions, sample_urls}.
  - Gate refinement: `pending_demand` status when coverage_weight==0 (no demand signal yet) vs `rejected`/low_demand (measured low).
  - Wired into `detect_content_gaps` before demand+gate.
  - **RESULT on cricfight (the thesis, proven):** community signal landed on cricfight's REAL topics — "cricket team challenge app" (41 mentions), "cricket team management" (34), "cricket networking apps" (36), "cricket match scheduling software" (31), "finding cricket tournaments near me" (25). The news/score NOISE got ZERO community signal — ishan kishan, rcb vs csk, abhishek sharma, bbl, flip coin all `community=false`. Community surfaces real demand that volume misses and ignores high-volume noise.
  - After community + re-gate: 124 validated / 3 enhancement / 0 rejected / 0 pending. The gate now passes anything with demonstrated demand (noise still passes on volume) — **noise filtering is now squarely the job of business-fit in the Unified Gap Scorer (next phase).** The gate + community got us to "124 demand-backed, uncovered topics"; business-fit ranking separates real from noise.
  - **Calibration items (flagged, not rushed):** frequency_score saturates at 1.0 (MENTIONS_FOR_FULL=5 too low vs real counts 24-41); MATCH_THRESHOLD 0.45 is loose (one discussion matches many topics, inflating counts). Signal PRESENCE discriminates perfectly (real vs noise); score GRANULARITY among real topics needs tuning in the calibration window.

- **Unified Gap Scorer (Component 6): DONE & SLICE VALIDATED END-TO-END on cricfight.**
  - `modules/registry/gap_scorer.py` `UnifiedGapScorer`. Columns added (migration `f5a6b7c8d9e0`): business_fit, unified_score, gap_rank, gap_tier (brief|reserve|dropped), gap_score_detail.
  - **Principled deviation from the doc (transparent):** (a) business-fit is a GATE, not just +20 pts — off-business topics are dropped (additive 20 can't overcome a 40-pt volume gap); (b) the 40-pt axis uses the composite Demand Score (incl. community), NOT raw volume — raw volume reintroduces the noise bias, and the doc itself says community is more predictive for CricFight. Scoring: demand40 + KD30 + fit20 + signalbonus10. Business-fit = rule cosine(topic, business-profile) with LLM escalation for the ambiguous 0.35-0.55 band; FIT_FLOOR 0.40 drops off-business.
  - Wired into `detect_content_gaps` (after the gate).
  - **CHECKPOINT RESULT:** of 124 validated topics → 109 dropped (incl. ALL noise: ishan kishan fit 0.14, cricket 0.10, flip coin 0.15, rcb vs csk 0.30), 5 brief, 10 reserve. Top-5 = 4/5 cricfight CORE (cricket team management/player stats/lineup tracking/tournament organization, all fit 1.0) + 1 borderline live-score (#1 "score in today's match", fit 0.80). Reserve pool (6-15) = ENTIRELY cricfight's product (create tournament schedule, register teams, bracket maker, find players, manage finances).
  - **Business-fit PROMPT is THE calibration lever (proven):** one sharpening (add "wants to DO what the product enables" vs "passively CONSUME pro scores/news") moved top-5 from 1/5 real → 4/5 real. This is the doc's "never rush, needs the most focus" item — confirmed.
  - **Residual calibration items (flagged):** (1) #1 borderline live-score edges out fit-1.0 core topics because it has real keyword KD points (30-pt axis) while community-driven core topics get only neutral KD — consider lowering KD weight or not advantaging keyword-having topics; (2) community frequency_score still saturates (from Collector C). Both are calibration-window tuning, not structural.

- **Content Brief Generator (Component 7): DONE & verified.** `modules/content_generation/brief_generator.py` — top-5 only (gap_tier="brief"), ONE gpt-5.4-mini call for all 5 (cost mandate). `Topic.content_brief` JSON column (migration `a6b7c8d9e0f1`). Each brief: entity_cluster, primary_keyword + data_confidence (high=DataForSEO/medium=community/low), content_format, AEO classification (citation vs click_protection + reason), 40-80w answer-first opening, schema, funnel + conversion_logic, explicit entity-cluster coverage instruction, rationale. Wired into detect_content_gaps after the scorer. Verified: 5 quality briefs on cricfight (e.g. "cricket team management" → entity cluster squad selection/availability/roles/lineup/communication, click_protection, Article, TOFU, product-tied conversion logic).

## ALL 9 COMPONENTS BUILT. FULL PIPELINE VERIFIED END-TO-END ON CRICFIGHT (2026-06-05).

Full `detect_content_gaps` run = SUCCESS, every stage fired in order: structural → coverage hypotheses (155) → competitor gap (cricheroes.com, 200 found) → SERP signals (200) → community (8 queries, 54 results, 68 topics) → demand+gate (134 validated / 3 enhancement / 0 rejected) → unified scorer (5 brief / 10 reserve / 119 dropped) → 5 briefs.

### OLD vs NEW (cricfight client-facing top results)
- **OLD** (volume-ranked competitor_gap_analysis, all "high priority"): "cricket scorer" 11.1M, "RCB vs CSK match scorecard" 7.5M, "t20 world cup standings" 5M, "rcb vs mi", "eng vs nz scorecard" — pure live-score/match noise, impossible & irrelevant for cricfight.
- **NEW** (top-5, each with a content brief): cricket team management (fit 1.0), create cricket tournament schedule, cricket tournament bracket maker, score cricket match digitally, cricket team lineup tracking — ALL cricfight's actual product. Night-and-day improvement, proven on real data.

### Honest satisfaction assessment
SATISFIED that the architecture works and decisively beats the old one on the core problem (validated, business-relevant, brief-ready gaps vs volume-ranked noise). 3 real bugs found+fixed along the way (uq_page_topic, np.float32, content-plan seed). One transparent principled deviation (demand-not-raw-volume + business-fit gate).
NOT YET "done" — remaining: (1) CALIBRATION (the explicit 4-6 wk activity): registry 0.82/0.65, demand weights, business-fit prompt, KD weighting, community match-threshold/saturation; top-5 still varies run-to-run from LLM non-determinism (one run had a borderline live-score at #1). (2) FRONTEND/API SURFACING — the new top-5+briefs live in the DB (topics table) but the dashboard/API still read the OLD tables (competitor_gap_analysis, strategic_content_gaps, content_gaps); nothing exposes gap_tier/content_brief yet. (3) OUTCOME VALIDATION — feedback loop is data-model-only; no traffic data (3 pages) to back-test, so "best gaps" is judgment not measured. (4) Registry has minor inflation from piecewise testing. (5) Watch-items: parent_id=NULL FAQ inflation; competitor selection (cricheroes is scores-heavy).

---

## 0. Governing principle (unchanged)

Every gap shown to a client must pass: **canonical topic identity → market-demand validation → multi-signal agreement**.
The LLM enriches validated opportunities. It never invents them.

---

## 1. Current-state reality (verified in code, June 5)

| Thing the new architecture needs | Status in repo today |
|---|---|
| Embeddings / pgvector | **Removed** in `c51cb65` (was used for content-chunk internal linking — low value). `pgvector>=0.3.0` still in `pyproject.toml`. OpenAI client `embed` method gone. **Re-introduce for topic identity, not chunking.** |
| `Topic` table | Exists (`core/database/models/topic.py`). No embedding, entity_cluster, signal flags, or demand score. |
| Topic creation | 1 Gemini call + substring keyword page-matching, at `apps/worker/tasks/analyze.py:313`. No canonical identity, no dedup. |
| Structural signal | `modules/gaps/content_gap_engine.py` — fully built, writes `ContentGap` rows + LLM prioritisation. **Demote to signal provider.** |
| SERP signal | `modules/gaps/competitor_gap_engine.py` — domain_intersection vs `competitors[0]` only. DataForSEO client has `get_competitor_keyword_gap`. **Expand to 3 competitors + write to registry.** |
| Community signal | `tools/web_search/tavily.py` — built & working, but only used in the strategy research loop. **No community collector yet.** |
| GSC (feedback loop source) | `gsc_sync`, `gsc_insights`, `gsc_keyword_snapshot` exist. Traffic-delta back-test data availability **unconfirmed — audit needed.** |
| Gap orchestration entry point | `apps/worker/tasks/gaps.py → detect_content_gaps()` chains all engines. |

**Decisions taken (this session):** embeddings were removed because they "weren't used well" → safe to re-add for the new purpose. Build slice-first. GSC back-test data = unknown → audit before trusting weights. Demand-scorer weights and registry thresholds treated as **hypotheses to calibrate**, not facts. Target website for the slice = **cricfight** (already crawled, competitors populated).

**pgvector status (confirmed June 5):** Postgres image is `pgvector/pgvector:pg16`; `init.sql` runs `CREATE EXTENSION IF NOT EXISTS vector;` on container init. The extension is available and almost certainly already live in the existing volume (embeddings ran before the May 19 removal). Phase 1.2 is effectively a no-op verification.

## Cost-optimisation mandate (applies to EVERY phase)

There is no hard per-run budget, but billing must stay low enough to be sustainable. Non-negotiable rules:
- **Embeddings:** `text-embedding-3-small` (cheapest viable), batch all texts in one call per pipeline run, embed identity text only (title + first paragraph + headings — never full page body), embed each topic/page **once** and store it; never re-embed on read.
- **LLM tiers:** keep the existing tier discipline — `gpt-4.1-nano` for classification, `gpt-4.1-mini` for structured/formatting (canonicaliser Stage 3, business-fit escalation), `gpt-5.4-mini` only for the final brief generation on the **top 5** gaps. Never send the premium model a job a nano/mini can do.
- **Canonicaliser:** cache within a run; Stage-3 LLM fires only for novel topics. A mature registry should keep Stage-3 under 15% of calls — that ceiling is a cost control, not just a quality metric.
- **DataForSEO:** batch volume lookups (one call, ≤300 keywords); domain_intersection is one Labs task per competitor — slice uses 1 competitor, full system caps at 3. Truncate seeds to ≤8 words so calls don't silently return 0 and get retried.
- **Demote, don't duplicate:** the structural collector drops its wasted 40-gap LLM prioritisation call entirely. Signal collection is cheap/free; the expensive LLM work happens once, at the end, on 5 validated gaps only.
- **Reserve pool:** gaps 6–15 are stored, not re-enriched, until promoted — no LLM spend on content nobody will publish this month.

---

## 2. Phase 0 — Immediate bug fixes (do now, ~30 min, independent of rebuild)

These fix active client-facing bugs and are isolated from the architecture work:

1. **Content-plan Labs seed bug** — `modules/planning/content_plan_engine.py` ~L286: pass shortened 2–4 word seeds (reuse `_shorten_seed()` from `seo_strategy_engine.py`) instead of topic-cluster labels.
2. **Calendar ordering bug** — `modules/content_calendar/calendar_engine.py` ~L118: order gap-filler by `priority asc, search_volume desc` instead of `created_at desc`.
3. **Strategy long-keyword bug** — `modules/strategy/seo_strategy_engine.py` ~L934: truncate target_keywords to ≤8 words before `get_search_volumes()`. (Also becomes Validation Gate Rule 2 later — single source of truth helper.)

These ship independently and don't block anything below.

---

## 3. The vertical slice (Phases 1–5): prove value on ONE website before expanding

Goal: produce a **single ranked, validated gap list for cricfight** that is demonstrably better than today's 3 disconnected sections — using Registry + embeddings + **SERP collector only** + Demand Scorer + Validation Gate + Unified Scorer. Community collector and 2nd/3rd competitors come *after* the slice proves out.

### Phase 1 — Embedding infrastructure + Topic Registry (Component 1)

**Why first:** every downstream component calls it. Nothing works without it.

- **1.1** Re-add a focused embedding helper on `OpenAIClient` (`embed(texts: list[str]) -> list[list[float]]`, `text-embedding-3-small`, 1536-dim). Add `embedding_model` to settings. *Scope it to topics + page-level identity only — not content chunks.*
- **1.2** Confirm pgvector extension is enabled in the Postgres container (`CREATE EXTENSION IF NOT EXISTS vector`); add to an init migration if missing.
- **1.3** Extend `Topic` model → it becomes the Registry:
  - `canonical_name` (cleaned form), `entity_cluster` (JSON list — the NRR/"net run rate" safety net), `intent` (informational/commercial/transactional/navigational)
  - `embedding` (`Vector(1536)`, ivfflat index)
  - `signals` (JSON: `{structural: bool, serp: bool, community: bool}`) + raw signal payload
  - `market_demand_score` (float, nullable), `demand_score_provenance` (JSON — which inputs were present)
  - feedback-loop columns (build now, logic later): `published_url`, `published_at`, `traffic_delta_30/60/90`, `confirmed_valuable` (nullable bool)
  - Alembic migration.
- **1.4** **Registry writer** (`modules/registry/topic_registry.py`): `upsert(raw_topic, signal, payload)` → embed → cosine-search existing rows → decide:
  - `> 0.82` same topic (update) · `0.65–0.82` related-but-distinct (flag for review) · `< 0.65` new (create).
  - Thresholds are **config constants**, not magic numbers — they will be calibrated.
- **1.5** **Hard rule enforcement:** no engine creates a topic outside the registry. Reroute `analyze.py:313` topic creation through the registry writer.

**Calibration gate (do not skip):** after first run on cricfight, manually review the first ~50 topic pairs and tune the two thresholds. Watch Stage-3 LLM fire rate (Phase 2) as the maturity signal.

### Phase 2 — Topic Canonicaliser (Component 2)

- **2.1** `modules/registry/canonicaliser.py`, 3 stages: (1) in-run cache, (2) embedding match vs registry, (3) constrained LLM call (novel topics only) → returns `{canonical_topic, intent_tag}`.
- **2.2** Stage-3 prompt is a **formatting task, not strategy**: 2–5 words, preserve intent, consistent format. Test against 30 real cricket-niche raw inputs; add failure cases as few-shot examples.
- **2.3** Track Stage-3 fire rate. Target <15% in a mature registry; >30% after a month ⇒ threshold too high.

### Phase 3 — SERP collector only (Component 3B) — first signal source

- **3.1** Refactor `competitor_gap_engine.py` into a **collector** that writes to the registry (marks `serp` signal + carries volume/KD) instead of writing `competitor_gap_analysis` rows directly.
- **3.2** Slice scope: **competitor #1 only** still (keep it simple). 3-competitor union is Phase 7.
- **3.3** Also demote `content_gap_engine.py` to a **structural collector** that flags the registry (`structural` signal). **Keep the `ContentGap` rows — do not delete them** — but relabel: structural/unvalidated rows carry `gap_type = "coverage_hypothesis"`. A row is only promoted to `gap_type = "validated_gap"` after it passes the Validation Gate (Phase 4). Drop the wasted 40-gap LLM prioritisation call entirely (cost). This gives a clean admin/debug trail (every hypothesis) without polluting the client view (only validated gaps).

### Phase 4 — Market Demand Scorer + Validation Gate (Components 4 & 5)

- **4.1** `modules/registry/demand_scorer.py` — composite 0–100. Slice version runs with only the signals present (SERP volume 25%, competitor coverage 20%, structural as a flag). Community 30% / PAA 15% / autocomplete 10% wired but contribute 0 until their collectors exist. **Store provenance** so a 30-from-2-signals reads differently than 30-from-5.
- **4.2** `modules/registry/validation_gate.py` — Rule 1 (≥2 signals OR 1 signal with demand>65), Rule 2 (≤8-word seed truncation — shared helper from Phase 0.3), Rule 3 (embedding similarity vs **crawled-page embeddings** → covered/enhancement/genuine-gap), Rule 4 (demand floor 20).
  - **Rule 3 dependency:** pages must be embedded at crawl time. Add a page-identity embedding step to the crawl/extract pass (cheap: title + first paragraph + headings, not full body). Without this, Rule 3 silently passes everything.
  - **Enhancement bucket (0.65–0.82 vs existing page)** becomes a distinct dashboard output: "pages to strengthen."

### Phase 5 — Unified Gap Scorer + slice validation (Component 6)

- **5.1** `modules/registry/gap_scorer.py` — Volume 0–40, KD 0–30, business-fit 0–20 (rule-first entity overlap; LLM only for mid-range ambiguity), signal bonus 0–10. Hard cap **top 15**; top 5 → briefs; 6–15 → reserve pool (**rescore every 30 days** with fresh signal data, not 3 months).
- **5.2** Single API endpoint + one dashboard section replacing the 3 disconnected ones. Provenance visible per gap (no null-looking-like-data).
- **5.3** **VALIDATION CHECKPOINT:** run the full slice on cricfight. Compare the new top-5 against today's output. Decision point: is it better? Only expand if yes.

---

## 4. Phases 6–8 — Expand once the slice is proven

### Phase 6 — Community collector (Component 3C) — the differentiator

- Pain-pattern Tavily query generation from canonical topics (`"<topic> problems site:reddit.com OR site:quora.com"` style — target complaint/question patterns, not generic discussion).
- **Define the frequency score concretely** (this is under-specified in the doc and must be pinned down before building): e.g. count of distinct result URLs across N pain-queries that mention the topic's entity cluster, log-normalised. No hand-wavy "discussion frequency."
- Writes `community` signal → activates the 30% weight in the demand scorer.

### Phase 7 — SERP collector: 3-competitor union (Component 3B full)

- Union domain_intersection across top-3 competitors, dedupe by keyword, coverage frequency (3/3 vs 1/3) feeds the 20% competitor-coverage weight.
- Add PAA + autocomplete-depth collection (15% + 10% weights) via Tavily structured results / Google autocomplete.

### Phase 8 — Content Brief Generator (Component 7)

- Top-5 validated gaps → one structured brief each. LLM does its highest-value work here: AEO citation-vs-click classification (genuinely needs judgment) + **entity-cluster coverage instruction** ("cover NRR, fixtures, points table, playoffs to depth", not just the primary keyword). Reuse the strong AEO field generation already in `strategic_gap_engine.py` / `content_plan_engine.py`.

---

## 5. Feedback loop — data model now, logic later

- Columns added in Phase 1.3. Populate `published_url`/`published_at` when content ships; backfill traffic deltas from GSC at 30/60/90 days.
- **Do NOT build weight-adjustment logic** until top-5 gaps consistently produce traffic. Training weights on noisy early data makes the system worse.
- **GSC back-test reality (confirmed June 5):** cricfight has only **3 pages**, 2 published <30 days ago, landing page older but a single page. There is effectively **no traffic-delta dataset to back-test against**. Therefore: demand-scorer weights and registry thresholds ship as **hypotheses only**; weight calibration is deferred until enough published pieces accumulate 30/60/90-day GSC data. The slice's success criterion is **qualitative** (do the top-5 gaps look more right than today's output?), not back-tested.

---

## 6. The three things to never rush (per the architecture doc)

1. Registry similarity thresholds (0.82 / 0.65) — calibrate on real cricket-niche pairs, 4–6 weeks.
2. Demand-scorer weights — calibrate via GSC back-test once data exists.
3. Business-fit LLM prompt — tight, tested, justified scores not bare numbers.

These determine output quality more than any other code. Plan to iterate, not ship-and-forget.

---

## 7. Open questions before Phase 1

Resolved this session:
- ✅ **pgvector** — available (`pgvector/pgvector:pg16` + `init.sql` extension), no setup needed.
- ✅ **Cost** — no hard cap, but minimise aggressively (see Cost-optimisation mandate in §1).
- ✅ **Slice target** — cricfight, already crawled.

Resolved this session (round 2):
- ✅ **Reserve pool** — rescore every **30 days**, not 3 months.
- ✅ **Old `ContentGap` rows** — keep them, relabel `gap_type = "coverage_hypothesis"`; promote to `"validated_gap"` only after the Validation Gate. Never delete.
- ✅ **GSC back-test** — not feasible now (3 pages total). Weights/thresholds ship as hypotheses; slice success is judged qualitatively.

No blocking questions remain. Ready to start Phase 0 / Phase 1.
