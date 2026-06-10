# AISEO — Business-Asset Article Generation: Build Plan

> Written: 2026-06-06
> Companion to: `ARTICLE_GENERATION_FLOW.md` (current-state, single-shot generator) and `ARCHITECTURE_BUILD_PLAN.md` (the 9-component Signal-Validated Gap pipeline this builds on top of).
> Governing principle: **every article is a business asset before it is an SEO asset.** Traffic that does not convert is overhead.
> Sequencing decision: **thin vertical slice first** (one keyword, end-to-end, on cricfight), then expand — same discipline that worked for the gap rebuild.

---

## Build status

- **Foundation — Content-Type Rulebook: DONE (2026-06-06).** `modules/content_generation/content_type_rulebook.py` — all 12 rulebooks (11 types; Type 1 splits 1A quick-answer / 1B deep-learning), typed (`ContentTypeRule` + `Check`), imports clean. Each rule drives all six downstream consumers from one place. Improvements added on top of the spec: every audit check tagged to a Phase-5 score axis (structural/citability/coverage/business) + a per-check hard-gate flag; `business_integration_level` (soft/moderate/core) so the publish gate is type-aware; machine `prerequisite` flags for Phase-1 asset gating; explicit `reroute_to` + `DISAMBIGUATION` pairs for self-correcting classification; `legacy_format` map for back-compat with `ContentPlan.aeo_content_format`. Verified: 12 types load; hard-gate counts scale with integration level (core types 3-4, soft types 1-2).
- **Build unit 0a (Phase 0 Steps 1-2 — content-type classification + SERP intelligence): DONE & VERIFIED ON CRICFIGHT (2026-06-06).**
  - `infrastructure/dataforseo/client.py` — new `get_serp()` (live `/v3/serp/google/organic/live/advanced`): organic results, People-Also-Ask, related searches, SERP features, featured snippet. Defensive parsing, degrades to an empty shape on failure. Helpers `_empty_serp` / `_dedup_keep_order` added.
  - `modules/content_generation/serp_intelligence.py` — `SerpIntelligence.enrich_top5()`: for the top-5 brief topics ONLY (cost mandate — one SERP task + one batched volume call per run), fetches the SERP, stores a `serp_intelligence` block on `Topic.content_brief`, then classifies the keyword into one of the 12 rulebooks using a menu built from the rulebook + the `DISAMBIGUATION` pairs. Writes the four foundation fields; primary/secondary conversion filled deterministically from the chosen rule's defaults. Unclassified → left unset (no blog default; Phase-1 Check 3 holds it).
  - Wired into `apps/worker/tasks/gaps.py` `_run_demand_and_gate`, AFTER the Unified Gap Scorer and BEFORE `BriefGenerator`, best-effort/non-fatal. `BriefGenerator` changed to MERGE into `content_brief` (was a full replace) so the Phase-0 blocks survive the brief LLM.

  - **VERIFIED on cricfight (website b3401e67…, real top-5, live DataForSEO + OpenAI).** Final deterministic result vector `[7,5,5,4,7]`, every classification citing real SERP composition, mapping cleanly to cricfight's product surfaces: cricket team management → 7 Category; create tournament schedule → 5 Tool; bracket maker → 5 Tool; score match digitally → 4 Landing; lineup & score tracking → 7 Category.
  - **3 real bugs found & fixed by the verification (the class isolated tests miss):**
    1. **Empty-SERP hallucination.** When DataForSEO failed (initially an IP-whitelist block — env, user fixed), `get_serp` correctly returned empty, but the LLM still confidently guessed a type from the bare keyword. Added a guard: no organic results → leave unclassified (Phase-1 holds it), never guess.
    2. **int-vs-string content_type.** The classifier non-deterministically returns the id as a JSON number (`7`) or string (`"7"`); `is_valid_type(7)` failed silently → everything rejected as unclassified. Fixed by normalising to `str(...).strip().upper()`.
    3. **Tool(5)↔Template(11) confusion.** `bracket maker` (SERP = `bracketmaker.app`, `edit.org`, `score7.io` — interactive tools) was mis-tagged Template. Added `5↔11`, `2↔5`, `4↔5` disambiguation rules + an app-store/downloadable-file nuance in the classifier prompt.
  - **Calibration decisions (transparent deviations):** (a) classifier uses `model_structured` (gpt-4.1-mini), NOT nano — content-type is the hard gate everything branches on, nano flip-flopped on clear-cut Tool SERPs, and it runs on the top-5 only (5 calls/site, negligible cost); (b) `temperature=0` — two consecutive runs were identical after this, vs 2/5 adjacent-cluster flips at 0.1. Justified by the doc's #1 never-rush item (classification accuracy).
  - **Honest residual caveats (calibration-window, not blockers):** (1) `keyword_volume` came back only for "cricket team management" (50); the other 4 are low-volume long-tail community topics with no Google-Ads volume — expected, not a bug. `keyword_difficulty` stays null (the Ads endpoint doesn't return KD). (2) `top_competitor_headings` + `average_competitor_word_count` intentionally empty — Step 3 (competitor extraction) fills them from the pages. (3) 1A↔1B depth split not exercised (no informational-guide topic in this top-5); validate when one appears. (4) The two genuinely-mixed SERPs (#2 schedule, #4 score) sit on a Tool/Template/Landing boundary; temp=0 makes them deterministic now, but a real SERP shift could legitimately move them — that's the gate responding to evidence, by design.
- **Build unit 0b (Phase 0 Steps 3-4 — competitor content extraction + information-gain): DONE & VERIFIED ON CRICFIGHT (2026-06-06).**
  - `tools/web_search/tavily.py` — new `extract(urls)` wrapper (batched Tavily `extract`, returns `{url,title,content}` full page bodies; `search()` only gave snippets).
  - `modules/content_generation/competitor_extractor.py` — `CompetitorExtractor.enrich_top5()`: for the top-5 only, reads the competitor URLs SerpIntelligence stored (cap 6/topic), Tavily-extracts the full bodies in one batched call, then TWO `model_structured` passes: (Step 3) structured `competitor_intelligence` (all_headings, all_entities, all_statistical_claims, all_questions_answered, content_formats_used, cta_patterns_used) + a deterministic MEDIAN `average_word_count`; (Step 4) `information_gain_report` (universally/partially covered, uncovered_angles, unique_opportunities). Backfills the two fields 0a deferred (`serp_intelligence.top_competitor_headings` + `average_competitor_word_count`). `_coerce_lists` guarantees list-of-strings shape. Best-effort per topic.
  - Wired into `apps/worker/tasks/gaps.py` after SerpIntelligence, before `BriefGenerator`, non-fatal.
  - **VERIFIED on cricfight:** all 5 topics extracted real, rich structure (headings 12-43, entities 20-32, stats 5-11, questions 7-15, formats 8-14, CTAs 7-12) from the actual ranking pages (BCCI/ICC, Playpass, Round-Robin/Swiss, CricHeroes/OBS/VMix, Vtrakit). Information-gain is concrete and on-strategy, e.g. bracket maker → "auto-update brackets from live Cricinfo data", "multi-division templates for age/skill groups"; schedule → "downloadable Sheets templates with formulas", "rain-delay rescheduling". This is the real "reason to exist beyond out-writing incumbents."
  - **Real finding & fix:** plain-mean word count was skewed by SERP outliers — "cricket team management" read 7867 words because the Wikipedia BCCI entry sits in that SERP. Switched to MEDIAN: 7867 → 1153, others 713-2734 (realistic depth targets). 
  - **Honest caveats:** (1) the extractor faithfully reports mixed-intent SERP noise — e.g. "Wankhede Stadium"/"Mumbai" surface as entities for the team-management topic because that SERP is dominated by the pro-cricket Wikipedia meaning; that's an UPSTREAM mixed-SERP issue (seen in 0a too), not an extraction bug. (2) Cost per run = 5 Tavily extract calls (≤6 URLs each) + 10 mini calls — bounded to the top-5, acceptable. (3) `all_statistical_claims` quality varies with page type (tool pages have few real stats); fine, it's a signal not a requirement.
- **Build unit 0c (Phase 0 Steps 5-6 — FAQ intelligence + keyword-specific business context): DONE & VERIFIED ON CRICFIGHT (2026-06-06).**
  - `modules/content_generation/faq_intelligence.py` — `FaqIntelligence.enrich_top5()` (Step 5): merges FAQ candidates from PAA + competitor-questions + question-form autocomplete, deduplicates near-identical questions and ranks by relevance to the keyword — DETERMINISTIC (one embed batch + cosine per topic, no LLM), source-priority tie-break (PAA > competitor > autocomplete). Stores top-10 `faq_candidates` (question + source + relevance). Replaces the hard-coded empty FAQ list.
  - `modules/content_generation/brief_generator.py` (Step 6 redesign): the brief LLM now also returns a KEYWORD-SPECIFIC `business_context` {brand, product, relevant_features, conversion_goal, cta_url, workflow_example, brand_angle}. `cta_url` is chosen by the LLM from the website's REAL crawled `Page` URLs (passed in as candidates) and then **validated deterministically in code** — anything not an actual page URL (the literal "HOMEPAGE", empty, or hallucinated) falls back to `Website.root_url`. So every brief carries a real on-site CTA.
  - Wired into `apps/worker/tasks/gaps.py`: FaqIntelligence after CompetitorExtractor, before the (now business-context-aware) BriefGenerator.
  - **VERIFIED on cricfight:** Step 5 produced 10 ranked/deduped candidates per topic with real PAA surfacing (bracket maker → "Is there an app for tournament brackets?", "How to create a 16 team bracket?"). Step 6 produced genuinely keyword-specific context — `product` varies correctly (squad mgmt / tournament mgmt / scoring app), `brand`=CricFight, `brand_angle` concrete and non-generic (bracket maker → "should do more than draw a tree; keep the knockout operational first round to final"). **cta_url proven both ways:** `score cricket match digitally` matched a real crawled blog page (`/blog/the-only-cricket-scoring-app…`), the rest fell back to homepage.
  - **Honest caveats:** (1) mixed-intent FAQ noise for #1/#5 (BCCI officials, cricket-prediction questions) — upstream mixed-SERP, relevant questions still rank top. (2) cricfight has only ~3 crawled pages, so cta_url options are limited (mechanism proven by #4; richer page sets give better matches). (3) cosmetic www vs non-www between homepage fallback and crawled page URLs — both valid cricfight URLs; normalise later if needed.

- **PHASE 0 COMPLETE & VERIFIED END-TO-END ON CRICFIGHT.** Each top-5 `content_brief` now carries: content_type + 4 foundation fields, serp_intelligence, competitor_intelligence, information_gain_report, faq_candidates, business_context (+ the original strategic brief fields). This is the evidence-grounded brief the generation phases consume.
- **Phase 1 (Pre-Generation Checks): DONE & VERIFIED ON CRICFIGHT (2026-06-06).**
  - `modules/content_generation/pregeneration_checks.py` — `PreGenerationChecks.run(draft, topic, subject)` runs Check 3 (content-type confirmation, gap drafts only) + Check 1 (article-level semantic dedup vs the subjects of this site's `ready` drafts, excluding the draft's own plan); `is_zombie(draft)` for Check 2.
  - Wired: Checks 1+3 into `article_draft_generator.generate_and_save()` (topic load hoisted; a blocked draft stops as `status="failed"` with a `"BLOCKED: ..."` reason — pragmatic until the Phase-5 review status/UI). Check 2 into BOTH API create endpoints (`content_generation.py`): a `generating` draft younger than 5 min is LIVE (return it, don't restart — kills double-generation); stale-generating or failed → delete + restart.
  - **VERIFIED on cricfight:** Check 2 — recent→not-zombie, 10-min-stale→zombie, ready→not-zombie. Check 3 — all 5 real top-5 pass (valid content_type); a simulated missing type BLOCKS ("needs review; not defaulting to blog"). Check 1 — self-match correctly excluded by content_plan_id; an exact duplicate scores 1.000 → blocks.
  - **Calibration finding (real):** cricfight's distinct-but-related cricket topics sit at **0.56–0.77** mutual similarity — comfortably below the **0.92** article-dedup threshold — so the gate does NOT over-block a single-niche site (the same compression that pushed the registry's 0.82 into trouble; at article scope 0.92 has healthy margin: 0.77 distinct vs 1.0 duplicate). Threshold stays a calibration-window hypothesis as more drafts accumulate.
  - **Honest caveats:** (1) blocks reuse `status="failed"` + reason (no dedicated review status/UI until Phase 5). (2) prerequisite-asset gating (Tool/Template need a confirmed asset) is NOT enforced here — there's no asset-existence signal in the data model yet; deferred to Phase 3 where Tool/Template generation actually needs it. (3) DUP_THRESHOLD validated on a small sample (3 ready + 5 topics) — clear separation, but keep watching.
- **Phases 2 + 3 (research assembly + multi-stage generation): DONE & VERIFIED ON CRICFIGHT (2026-06-07).** Built together (Phase 2 is plumbing whose only consumer is Phase 3).
  - Migration `c8d9e0f1a2b3` — adds `article_drafts.{outline, research_context, audit_report, publish_score, publish_recommendation}` (all nullable; audit_report/publish_score/recommendation reserved for Phase 4/5). Applied + verified.
  - `modules/content_generation/research_assembler.py` (Phase 2) — `ResearchAssembler.assemble(topic, brief)`: Tavily live-stats search + an LLM extraction pass that keeps a `{claim, source_url}` ONLY if the URL is a real result URL (no hallucinated citations); folds the Phase-0 brief (competitor headings, required entities, PAA, faq_candidates, info-gain, business_context) into ONE `research_context`. Degrades for legacy drafts.
  - `modules/content_generation/outline_generator.py` (Call 1) — `OutlineGenerator.generate_and_audit()`: outline LLM (model_premium) + a DETERMINISTIC audit (entity coverage >= 85%, info-gain represented, business presence by integration level, FAQ minimum, H1+CTA-url, content-type structure expectation e.g. How-To needs a steps section). Regenerates up to 2× naming the failures.
  - `modules/content_generation/article_writer.py` (Calls 2 + 3) — draft prose (model_article_draft) strictly following the approved outline + attributing every stat to the sourced evidence + CTA to the exact cta_url; then a separate cheaper metadata call (title/meta/slug only).
  - `modules/content_generation/article_draft_generator.py` — REWRITTEN to a thin orchestrator (research -> outline+audit -> draft -> metadata -> programmatic schema). **DELETED the single-shot `_build_prompt` + one-call `generate()` and the LLM self-assessed `estimated_citability_score`** (citability is deterministic in Phase 4). Persists article + outline + research_context + schema; word count computed deterministically.
  - **VERIFIED on cricfight** ("score cricket match digitally", Landing/4): full run succeeded — research_context assembled (25 entities, 12 info-gain, 1 URL-validated sourced stat), outline PASSED audit on attempt 0 (8 question-headings with table+steps sections, all business-integrated, cta_url = real blog page), 1783-word draft with answer-first intro, 10 FAQs from real competitor questions, and the **CTA url verifiably present in the conclusion**; programmatic schema `@type: Product`; metadata clean. The audit-regen loop verified deterministically (a bad outline yields 7 named failures → would regenerate; a good one passes).
  - **Honest findings/caveats:** (1) the Landing draft ran 1783 words vs the type's 1200 max — added a section-count nudge to the outline prompt; word-count is enforced deterministically by Phase 4 (`word_count_in_range`) + the Phase 5 gate, so this is measured/gated, not silent. Did NOT re-run the full premium generation just to confirm the nudge (cost) — flagged as a calibration item. (2) The regen loop did not fire on the live run (outline passed first try) — failure→regen proven by unit check, not yet by live data. (3) Live-stats yield is keyword-dependent (1 stat for this product keyword); the mechanism + URL validation work. (4) Legacy drafts (no content_type) fall back to the 1B guide rulebook with sparse business_context — functional; the slice is gap-originated.
- **Phase 4 (Post-generation deterministic audits): DONE & VERIFIED ON CRICFIGHT (2026-06-07).**
  - `modules/content_generation/post_audit.py` — `audit(article, research, rule, schema)`: ALL deterministic, no LLM. Computes entity_coverage_pct + question_coverage_pct, the 6 core structural binaries, the 6 core business binaries, a deterministic citability_score block (answer-first + question-heading ratio + entity% + question% + schema + sourced-claims → final 0-100), and evaluates the CONTENT-TYPE rule's own `scoring_rubric` via a ~70-key proxy registry (keyword/section/regex/count). axis_scores {structural, business, coverage, citability} for Phase 5; type-aware hard_gate_failures (rubric hard-gates + core business minimum by integration level); unverifiable asset hard-gates surfaced as `pending_manual` (not auto-failed).
  - Wired into `generate_and_save()` after generation: stores `audit_report` + sets `estimated_citability_score` from the deterministic final_score (the LLM self-score is fully gone).
  - **VERIFIED on cricfight, two real articles:** (a) DIRECT audit on the Landing #4 article — correctly flagged `word_count_in_range=False` (1783 vs 1200), entity/question coverage 100%, all 6 business binaries True, citability 90, passed_hard_gates=True. (b) WIRED regeneration of the Tool #3 article — audit stored, citability 99, and the Tool asset hard-gate `tool_or_embed_confirmed_present` correctly surfaced as `pending_manual` (not blocking). hard-gate logic produced zero false failures.
  - **Key finding (generation calibration, NOT a Phase-4 bug):** short content types overshoot their word_max (Landing 1783/1200, Tool 1137/800) — the LLM over-writes information-rich topics despite the outline section-count nudge. Phase 4 catches it deterministically; Phase 5 will route such drafts to "review". Decision for the calibration window: tighten generation length OR relax the rulebook word-maxes (a 1137-word bracket Tool page with comparison+FAQ is arguably fine). 
  - **Honest caveats:** (1) some structural checks use keyword heuristics and can miss (e.g. `has_instructions_section` on #3) — non-hard-gate, acceptable. (2) `has_sourced_claims` depends on whether the writer actually cited the stat (varied). (3) citability runs high (90-99) on well-formed articles — weighting needs tuning once weaker articles appear; it does discriminate (sourced True/False moved it). (4) unverifiable asset hard-gates (Tool/Template) need an asset-existence signal we don't have — `pending_manual`, deferred (consistent with the Phase-1 note).
- **Phase 5 (Publish scoring gate): DONE & VERIFIED ON CRICFIGHT (2026-06-07).**
  - `modules/content_generation/publish_score.py` — `score(audit_report)`: composite = weighted blend (citability .30 / coverage .25 / business .25 / structural .20) of the four Phase-4 axes; business integration is a HARD MINIMUM (not just a weighted term). Blockers (failed business hard-gate, business axis < 70 floor, or unverified asset `pending_manual`) cap the verdict at "review"; composite < 60 or business < 30 → "regenerate"; else composite >= 80 + no blockers → "publish". Weights/floors are calibration hypotheses.
  - Wired into `generate_and_save` (stores `publish_score` + `publish_recommendation`); exposed in both API GET endpoints (`publish_score`, `publish_recommendation`, `audit_report`).
  - Frontend: `ArticleDraftModal.tsx` now renders a **publish gate** at the top of a ready draft — composite ring (green/amber/red by verdict), the 4 axis bars (Business tagged "hard min"), the blocker list, and for review/regenerate an **"Acknowledge & proceed"** that gates the Copy actions until clicked. `api.ts` typed (`PublishScore`/`PublishRecommendation`). `tsc --noEmit` clean.
  - **VERIFIED:** gate logic exercised on real + crafted cases — Landing #4 → PUBLISH (94, soft word-miss not blocking); Tool #3 → REVIEW (pending tool-asset); business hard-gate fail @ comp 88 → REVIEW; brand-empty (biz 8) → REGENERATE (the "perfect coverage + zero brand goes back" rule); weak comp 58 → REGENERATE. Full-pipeline wired run (Category #5) persisted composite 95 → PUBLISH with publish_score + recommendation + audit_report all stored.
  - **Honest caveats:** (1) the business-integration hard minimum is PROVEN (high composite cannot publish with weak business). (2) word-overruns persist across types (Category 2092/2000) but are soft structural misses — they don't block a strong article; whether to tighten generation or relax word-maxes is a calibration call. (3) Frontend gate is type-checked + data-flow-verified end-to-end in Docker; the VISUAL render is not browser-verified here (user can confirm). (4) thresholds (80/60, floor 70) + axis weights are hypotheses for the calibration window.

- **CORE PIPELINE (Phases 0-5) COMPLETE & VERIFIED END-TO-END ON CRICFIGHT.** A gap topic now flows: Phase 0 evidence-grounded brief → Phase 1 gates → Phase 2 research_context → Phase 3 audited multi-stage article → Phase 4 deterministic audit → Phase 5 publish gate, with the verdict surfaced in the UI.
- **Phase 6 (Post-publish intelligence): DONE & VERIFIED (logic) ON CRICFIGHT (2026-06-07).**
  - Migration `d9e0f1a2b3c4` — `article_drafts.{published_url, published_at, needs_refresh, refresh_reasons}` + new `article_performance` table (per-article GSC snapshot at 30/60/90 days, unique per (draft, interval)). Applied + verified.
  - `apps/worker/tasks/article_performance.py` — `sync_website_article_performance` (injectable GSC client): for each published draft, at each due milestone pulls the page's GSC rows (one call per interval, cached across drafts), `aggregate_page` sums them (weighted avg position + ctr, URL-normalised matching), stores a snapshot, and mirrors clicks onto the gap Topic's `traffic_delta_30/60/90`. `evaluate_refresh_triggers` sets `needs_refresh` + reasons (90-day review, position drop >=5, traffic decline >=20%). `performance_correlation` joins publish-time properties with outcomes (the future weight-learning dataset — no learning yet, per plan). Celery: `sync_article_performance` (per-site) + `sync_all_article_performance` (daily 04:00 beat).
  - Refresh engine: `generate_and_save(refresh_from_article=...)` + `refresh_article()` re-run the SAME Phase 0-5 pipeline in refresh mode (existing-article-aware outline/draft prompts) — "not a separate system". Celery `refresh_article_draft` + API `POST /drafts/{plan}/refresh`. `time_limit` raised 120→360s for the multi-stage pipeline.
  - API: `POST /drafts/{plan}/publish` (sets published_url/at, mirrors to Topic, starts the clock); `GET /drafts/{plan}/performance` (snapshots + refresh status). Wired into celery_app (include + route + beat) and the worker `-I` list.
  - **VERIFIED (deterministic, injected fake GSC — cricfight has no live traffic):** aggregate (clicks 15 / weighted pos 5.3 / norm URL match), 3 milestone snapshots captured, triggers fired correctly (position_dropped_by_6.0 + traffic_declined_40pct/33pct + 90_day_review), Topic deltas mirrored (50/30/20), correlation row joined (props + outcomes), refresh note threaded into the prompt; all test state restored afterward.
  - **Honest caveats:** (1) a REAL GSC pull is NOT verified — cricfight has no traffic and GSC isn't connected; the injectable-client design verifies all logic and it will work on a traffic-connected site (exactly the plan's acknowledged reality). (2) Two architecture triggers — `new_paa_questions_detected` + `competitor_content_updated` — are NOT implemented (they need fresh SERP/competitor re-pulls = API cost); the three GSC-derived triggers are. (3) Weight-learning deliberately not built (needs accumulated data); `performance_correlation` is the data tap for when it's time. (4) The worker must be RESTARTED to register the new tasks + activate the daily beat (compose `-I` + `conf.include` updated); verification used direct function calls.

- **🎉 ENTIRE PIPELINE (Phases 0-6) COMPLETE & VERIFIED ON CRICFIGHT.** The article system now: classifies content type from SERP → enriches the brief with competitor/info-gain/FAQ/business evidence → gates pre-generation → assembles a research_context → writes an audited multi-stage article → deterministically audits it → gates publish on a composite + business hard-minimum → (post-publish) ingests GSC, flags refreshes, and accrues the correlation dataset. Old single-shot generator + LLM self-score deleted.
- As each phase ships, **old single-shot code is deleted in the same change** — no dead branches left behind (user mandate). The "Old-code removal log" at the bottom tracks every deletion.

> Update protocol (per phase): append a dated entry under "Build status" stating what was built, what was deleted, what was verified on cricfight, and any honest caveats. Never mark a phase done without a real Docker run against real data.

---

## 0. The one decision that frames everything

The new architecture's **"Phase 0 — Pre-Generation Intelligence Layer"** says it runs *"at topic validation time, not at article generation time."*

In this codebase, **"topic validation time" already exists**: it is the `detect_content_gaps` Celery pipeline (`apps/worker/tasks/gaps.py`), which ends by picking the top-5 gaps (`gap_tier="brief"`) and running `BriefGenerator` (`modules/content_generation/brief_generator.py`) to write `Topic.content_brief`.

**So Phase 0 is not a new pipeline — it is an enrichment of the brief stage that already runs.** The expensive Phase-0 work (live SERP pull, competitor extraction, information-gain analysis) runs **only on the top-5 brief topics** (optionally the 10 reserve), never on all ~124 validated topics. This is the cost mandate applied: signal collection is cheap and broad; deep intelligence is narrow and late.

This single framing decision determines where every Phase-0 component lands: inside or immediately around `BriefGenerator`, writing into the existing `Topic.content_brief` JSON column. Nothing new needs its own table.

---

## 1. Current-state reality (verified in code, 2026-06-06)

| What the new architecture needs | Status in repo today | Verdict |
|---|---|---|
| Topic identity + semantic dedup (embeddings) | `Topic.embedding` + `TopicRegistry.upsert()` cosine dedup (SAME ≥0.82) — **at topic level**, in `modules/registry/`. | **Reuse.** But dedup-vs-existing-articles (Phase 1 Check 1) does NOT exist — that's article-title/H1/slug dedup, a new check. |
| SERP intelligence (PAA, autocomplete, SERP features, competitor URLs/headings/word-count) | DataForSEO client has **only** `get_search_volumes`, `get_keyword_suggestions`, `get_competitor_keyword_gap`. **No SERP / PAA / autocomplete / SERP-features endpoint.** | **Build from scratch** (new DataForSEO methods + storage block in `content_brief`). |
| Content-type classification from SERP | `BriefGenerator` infers a `content_format` (how_to/comparison/guide) from intent via LLM. **Not** read from SERP signals, **not** a hard gate, **not** the 9-type set (Blog/How-To/Comparison/Landing/Tool/Glossary/Category/Pillar/Case-Study). | **Build from scratch** as a hard gate (Phase 0 Step 1). |
| Competitor content extraction (headings, entities, claims, questions, CTAs) | Tavily client (`tools/web_search/tavily.py`) is built + working; used only for community pain-mining and strategy research. **No competitor-content extraction pass.** | **Build from scratch** (reuse Tavily transport + the `embed`/cosine pattern from `community_collector.py`). |
| Information-gain analysis | Does not exist. | **Build from scratch.** |
| FAQ intelligence merge (PAA + autocomplete + competitor questions) | `faq_questions_to_include` is hardcoded to `[]` in `_brief_to_plan_fields` (`apps/api/routes/content_generation.py:126`). FAQ section is currently LLM-invented at draft time. | **Build from scratch** (merge + dedup + rank → `content_brief.faq_candidates`). |
| Keyword-specific business context (brand_angle, cta_url, product, workflow_example) | Global `BusinessUnderstanding` (`business_model`, `target_audience`, `core_offers`, `pain_points`) + a per-brief `conversion_logic` sentence. **No brand_angle / cta_url / workflow_example / relevant_features.** | **Redesign** `BriefGenerator` business block + confirm a source for `cta_url`. |
| Zombie-draft detection | API deletes ANY non-ready existing draft on a new POST (`content_generation.py:77`). No time-based (>5 min stuck-`generating`) sweep. | **Light add** (time-based guard). |
| Multi-stage generation (outline → audit → draft → metadata) | **Single** LLM call producing meta+article in one shot (`article_draft_generator.py` `generate()`), schema built programmatically after. | **Redesign** into 3 calls + outline audit loop. Keep the programmatic schema builder. |
| Post-generation deterministic audits (entity/question/structural/business coverage) | Do not exist. `estimated_citability_score` is an **LLM self-assessment** (violates the new non-negotiable). | **Build from scratch**; **delete** the LLM self-score. |
| Publish scoring gate (composite, business-integration hard minimum) | Does not exist. Draft flips straight to `status="ready"`. | **Build from scratch** (new `ArticleDraft` columns + UI gate). |
| Post-publish intelligence (GSC 30/60/90, correlation, refresh triggers) | GSC plumbing exists (`gsc_sync`, `gsc_insights`, `GSCClient.get_search_analytics`). `Topic` already has `published_url/at`, `traffic_delta_30/60/90`, `confirmed_valuable` columns (built, no logic). **No per-article ingestion, correlation, or refresh engine.** | **Build from scratch**, on existing plumbing. Lowest priority. |
| Async draft pipeline (202 + Celery + poll) | Fully built and working (`draft_generation.py`, `ArticleDraftModal.tsx`). | **Reuse as the spine.** The 3-stage generator slots inside `generate_and_save()`. |
| Programmatic JSON-LD schema | Built + correct (`_build_schema_jsonld`). | **Reuse.** Aligns with new "schema is code, not LLM". |

**Bottom line:** the gap/registry half of the system is mature and directly reusable. The *generation* half is where almost all new work is — it is currently a one-shot prompt with an LLM self-score and zero post-checks.

---

## 2. Cost-optimisation mandate (applies to EVERY phase — inherited from the gap rebuild)

- **Deep Phase-0 enrichment runs on the top-5 brief topics only** (optionally 6–15 reserve when promoted), never on all validated topics. SERP pulls, competitor extraction, info-gain = top-5.
- **DataForSEO:** SERP/PAA/autocomplete is one task per keyword — so 5 keywords max per run. Batch volume lookups stay ≤300/call. Truncate seeds to ≤8 words (shared helper) so calls don't silently 0-out.
- **Tavily:** competitor extraction bounded (top 5–10 URLs); live-stats research bounded (3–5 sources). Reuse the bounded pattern already in `community_collector.py` (8 queries × 8 results).
- **LLM tiers stay disciplined:** `gpt-4.1-nano` for classification (content-type, entity NER-ish extraction), `gpt-4.1-mini` (`model_structured`) for info-gain + FAQ merge + competitor-text structuring, `gpt-5.4-mini` (`model_premium`/`model_article_draft`) ONLY for the outline + draft + metadata calls on a topic the user actually chose to generate.
- **Generation-time research (Phase 2) runs once, at generate time, for the one article being written** — not pre-computed for everything.
- **All scoring is deterministic (Phases 4–5): zero LLM cost, zero LLM self-assessment.**
- **Reserve pool (6–15):** stored, not deep-enriched, until promoted.

---

## 3. Where each new piece lives (module map)

```
modules/content_generation/
  content_type_rulebook.py  DONE 12 rulebooks (11 types; 1 splits 1A/1B) — single source of truth
  serp_intelligence.py      DONE Phase 0 Steps 1-2: content-type classify + SERP storage (verified on cricfight)
  competitor_extractor.py   DONE Phase 0 Steps 3-4: Tavily extract + information-gain (verified on cricfight)
  faq_intelligence.py       DONE Phase 0 Step 5: PAA+autocomplete+competitor-Q merge (verified)
  brief_generator.py        DONE Phase 0 Step 6: keyword-specific business context + cta_url (verified)
  pregeneration_checks.py   DONE Phase 1: article-dedup, zombie sweep, type confirmation (verified)
  research_assembler.py     DONE Phase 2: live-stats Tavily + research-context object (verified)
  outline_generator.py      DONE Phase 3 Call 1 + outline audit/regen loop (verified)
  article_writer.py         DONE Phase 3 Call 2 (draft) + Call 3 (metadata) (verified)
  article_draft_generator.py  DONE thin orchestrator; single-shot _build_prompt + self-score DELETED
  post_audit.py             DONE Phase 4: deterministic entity/question/structural/business audits (verified)
  publish_score.py          DONE Phase 5: composite publish gate (verified) + UI gate in ArticleDraftModal.tsx
infrastructure/dataforseo/client.py  EXTEND  add live SERP / PAA / autocomplete methods
apps/worker/tasks/
  draft_generation.py       REUSE spine; calls the new multi-stage path
  article_performance.py    DONE Phase 6: GSC 30/60/90 ingestion + refresh triggers + correlation (verified)
```

Data lands in existing JSON columns wherever possible: Phase 0 → `Topic.content_brief`; Phase 4/5 → new `ArticleDraft` columns.

---

## 4. The phased build plan

Each phase lists: **Build / Redesign / Reuse / Delete**, and its slice acceptance check.

### Phase 0 — Pre-Generation Intelligence Layer (enriches `Topic.content_brief` for top-5)

Runs inside/around `BriefGenerator` in the gap pipeline. Order matters: classify → store SERP → extract competitors → info-gain → FAQ merge → business context → write brief.

**Step 1 — Content-type classification (hard gate).** `serp_intelligence.py` → selects a rulebook from `content_type_rulebook.py` (**DONE**).
- Build: pull top-10 SERP for the primary keyword (new DataForSEO method), read dominant format + intent signals + SERP features + avg word count, classify into one of the **12 rulebooks** (11 types; Type 1 splits 1A quick-answer / 1B deep-learning) with `model_classification` (nano), using each rule's `serp_signals`/`when_to_use`/`disqualifiers` + the `DISAMBIGUATION` pairs (1A↔1B, 1A↔6, 3↔7). Store the four foundation fields (`content_type`, `search_intent`, `business_intent`, `primary_conversion`, `secondary_conversion`) + `content_type_evidence` in `content_brief`.
- This **supersedes** the loose `content_format` the brief LLM currently guesses. The selected rule then drives all six downstream consumers — brief template, generation prompt structure, schema type(s), CTA pattern, Phase-4 audit rubric, Phase-5 thresholds/business-gate — straight from the rulebook, no scattered conditionals.

**Step 2 — SERP intelligence storage.** `serp_intelligence.py` + DataForSEO extension.
- Build new DataForSEO method(s): live SERP (organic results, PAA, related/autocomplete, SERP-feature flags, per-result ranking). Store the full block in `content_brief.serp_intelligence` (paa_questions, autocomplete_queries, top_competitor_urls/titles/headings, serp_features, keyword_volume, keyword_difficulty, dominant_content_format, average_competitor_word_count). **Collected once, owned by the topic.**
- Reuse: existing volume/KD already on `Topic.signal_payload.serp` — don't re-pull what's there.

**Step 3 — Competitor content extraction.** `competitor_extractor.py`.
- Build: for top 5–10 SERP URLs, Tavily-fetch cleaned text, then a `model_structured` extraction pass → `competitor_intelligence` (all_headings, all_entities, all_statistical_claims, all_questions_answered, content_formats_used, cta_patterns_used, average_word_count). Tavily gives text, not structure — the LLM/NER pass is mandatory (the doc's explicit constraint).
- Reuse: Tavily transport + bounded-search + embed-batch pattern from `community_collector.py`.

**Step 4 — Information-gain analysis.** `competitor_extractor.py`.
- Build: from `competitor_intelligence`, a `model_structured` call → `information_gain_report` (universally_covered, partially_covered, uncovered_angles, unique_opportunities). `uncovered_angles` + `unique_opportunities` become **required sections** in the brief.

**Step 5 — FAQ intelligence merge.** `faq_intelligence.py`.
- Build: merge PAA + autocomplete (Step 2) + competitor questions (Step 3), dedup (embedding cosine — reuse `embed`), rank by relevance, store top N as `content_brief.faq_candidates`. **Replaces** the hardcoded empty `faq_questions_to_include: []`.

**Step 6 — Keyword-specific business context.** `brief_generator.py` redesign.
- Redesign: extend the brief's business block from a single `conversion_logic` sentence to `{brand, product, relevant_features, conversion_goal, cta_url, workflow_example, brand_angle}`, derived per-keyword from `BusinessUnderstanding`. `brand_angle` is the load-bearing field — "how is the product relevant to THIS keyword."
- **`cta_url` (RESOLVED):** the LLM picks the best-matching crawled page **per topic** — matched to the article's intent/content from the website's already-crawled `Page` URLs — so every article gets its own CTA, never one shared default. **Fallback = the website homepage** only when the LLM finds no intent-matching page. Phase 4's `cta_url_correct` audit verifies the chosen URL is actually present in the article.
- Delete: nothing yet; the old conversion_logic field folds into the richer block.

**Slice check:** run the gap pipeline on cricfight; inspect `Topic.content_brief` for the top-5 — every block present, content_type sensible, competitor headings real, info-gain non-empty, faq_candidates populated, brand_angle keyword-specific.

### Phase 1 — Pre-Generation Checks (gates, in `generate_and_save` / API). `pregeneration_checks.py`

- **Check 1 — Article-level semantic dedup (NEW).** Before generation, embed the topic's title/H1-intent and cosine-compare against existing `ArticleDraft` titles/slugs (and `Topic.published_url` titles). Over threshold → block + flag for human review. Distinct from the registry's topic-level dedup.
- **Check 2 — Zombie-draft sweep (light add).** Any `ArticleDraft` with `status="generating"` and `created_at` > 5 min → treat as failed/clear, allow restart. Add to the API create path (currently it blindly deletes any non-ready draft — refine to the time-based rule).
- **Check 3 — Content-type confirmation.** Require a valid `content_type` from Phase 0 Step 1 before routing to generation. Missing/ambiguous → human review. **Never default to blog.**

**Slice check:** re-clicking generate on a stuck draft restarts cleanly; a near-duplicate topic blocks; a brief missing content_type refuses to route.

### Phase 2 — Research collection at generation time (in `generate_and_save`). `research_assembler.py`

- **Research Step 1 — Live statistics.** Tavily search for current stats/studies for the keyword; 3–5 high-quality sources; store as structured `{claim, source_url}` pack (not raw text).
- **Research Step 2 — SERP context assembly.** Pull `Topic.content_brief` (Phase 0) forward + the live-stats pack into ONE `research_context` object: `{competitor_headings, required_entities, paa_questions, information_gain_opportunities, sourced_statistics[], business_context}`.
- Redesign: replace the current ad-hoc `content_brief` merge in `generate_and_save` (`article_draft_generator.py:349-370`) with this assembled object.

**Slice check:** the assembled `research_context` for one cricfight keyword contains real competitor headings, real entities, ≥3 sourced stats with URLs.

### Phase 3 — Multi-stage generation (replaces single-shot). `outline_generator.py`, `article_writer.py`, thin `article_draft_generator.py`

- **Call 1 — Outline** (`outline_generator.py`, `model_premium`): research_context + brief + content_type → H2/H3 outline with section purposes, per-section entity assignments, info-gain section placement, business/CTA placement, FAQ section.
- **Outline audit + regen loop (deterministic):** all required entities assigned, every info-gain opportunity has a section, business context in ≥2 sections, format matches content_type, FAQ present. Fail → regenerate with gaps named (max N retries). **This is the cost win — fix structure before 1,400 words are written.**
- **Call 2 — Draft** (`article_writer.py`, `model_article_draft`): approved outline + research_context → prose only (answer-first, question H2s, ≥1 list/table, natural brand, all PAA in FAQ, every stat attributed, CTA at conclusion). No metadata, no scores in this call.
- **Call 3 — Metadata** (`article_writer.py`, `model_structured` is enough): finished article → title_tag, meta_description, slug only.
- **Schema:** keep programmatic `_build_schema_jsonld` (reuse as-is).
- **Delete:** the entire single-shot `_build_prompt` + one-call `generate()` path in `article_draft_generator.py`, including the `estimated_citability_score` self-assessment in the output schema.

**Slice check:** one cricfight article generated through 3 calls; outline audit catches at least one injected gap and regenerates; final prose covers all assigned entities and PAA.

### Phase 4 — Post-generation audit layer (deterministic, no LLM). `post_audit.py`

Runs after the 3 calls, before status can become `ready`.
- **Entity coverage:** each `required_entities` present in text? → coverage %.
- **Question coverage:** each PAA/FAQ candidate answered in the FAQ section? → coverage %.
- **Structural integrity (binary):** answer-first opening, question-format H2s, has list/table, has FAQ, word-count in range, schema matches content_type.
- **Business integration (binary):** brand_mentioned, product_mentioned, relevant_feature_referenced, workflow_example_present, cta_present, cta_url_correct. **Any failure here fails the draft regardless of other scores.**
- **Citability score (deterministic):** computed from the above counts/binaries — replaces the deleted LLM self-score.

**Slice check:** audits run on the cricfight draft; numbers are countable and match a manual read; a deliberately CTA-stripped draft fails business integration.

### Phase 5 — Publish scoring gate. `publish_score.py` + `ArticleDraft` columns + UI

- Composite `publish_score = {coverage, citability, structural, business_integration, composite, recommendation}`. Business-integration is a **hard minimum, not averaged** — perfect coverage + zero brand integration cannot reach publish.
- Thresholds: ≥80 publish · 60–79 review · <60 regenerate.
- DB: add `publish_score` (JSON) + `publish_recommendation` (String) to `ArticleDraft`; migration.
- UI: surface the score as a **gate that requires acknowledgment** before the publish button activates (redesign `ArticleDraftModal.tsx`), not a decorative badge.

**Slice check:** a strong draft scores ≥80; a brand-empty draft is forced to `regenerate`/`review` even with high coverage; UI blocks publish until acknowledged.

### Phase 6 — Post-publish intelligence (lowest priority, existing GSC plumbing). `article_performance.py`

- **Signal ingestion:** per-article GSC pull at 30/60/90 days → `performance_at_90_days` etc. Reuse `GSCClient.get_search_analytics`; populate the existing `Topic.traffic_delta_*` columns (and/or new `ArticleDraft` perf columns).
- **Performance correlation:** store publish-time article properties (word count, entity coverage, citability, format, business-integration) alongside outcomes — the dataset that answers "does X predict ranking."
- **Refresh triggers:** 90-day review, position-drop ≥5, traffic-decline ≥20%, new PAA, competitor updated → flag for refresh. The refresh engine = the same Phase 0→5 pipeline with a mode flag + existing-article context. **Not a separate system.**
- **Do NOT build weight-adjustment logic yet** — cricfight has ~3 pages, no traffic-delta dataset (same constraint as the gap rebuild). Ship as data-collection + triggers only.

---

## 5. Data model changes (all additive, nullable, migrated)

- `Topic.content_brief` (JSON, **exists**) — extend its shape with: `content_type`, `content_type_evidence`, `serp_intelligence{}`, `competitor_intelligence{}`, `information_gain_report{}`, `faq_candidates[]`, `business_context{brand,product,relevant_features,conversion_goal,cta_url,workflow_example,brand_angle}`. No migration needed (JSON), but a documented schema is.
- `ArticleDraft` (**new columns + migration**): `outline` (JSON), `research_context` (JSON, audit trail), `audit_report` (JSON — Phase 4), `publish_score` (JSON — Phase 5), `publish_recommendation` (String), optional `performance` (JSON — Phase 6). **Delete reliance on** `estimated_citability_score` as an LLM value (keep column, repopulate from deterministic audit, or drop in the migration — decide at Phase 4).
- `Topic` feedback columns (`published_url/at`, `traffic_delta_30/60/90`, `confirmed_valuable`) — **already exist**, wire up in Phase 6.

---

## 6. Old-code removal log (update as we delete)

Track every deletion here so files stay clean (user mandate). Nothing deleted until its replacement is verified on cricfight.

- [x] `article_draft_generator.py` — single-shot `_build_prompt()` + one-call `generate()` → DELETED, replaced by the multi-stage orchestrator. DONE 2026-06-07.
- [x] `article_draft_generator.py` — `estimated_citability_score` LLM self-assessment → DELETED (generation sets it None; deterministic citability is Phase 4). DONE 2026-06-07.
- [x] `content_generation.py` `_brief_to_plan_fields` — hardcoded `faq_questions_to_include: []` is now DEAD: the multi-stage generator reads `faq_candidates`/PAA from `research_context`, not the plan field. (Write left in place — harmless, fully unread; cosmetic delete later.) DONE 2026-06-07.
- [x] API create path — blind "delete any non-ready draft" → refined to the Phase-1 zombie-sweep rule (live <5min generating draft is returned, not restarted). DONE 2026-06-06.
- [x] Draft-time FAQ invention — GONE: FAQ is sourced from PAA + competitor questions (Phase 0 Step 5 → research_context) and audited for coverage in Phase 4. DONE 2026-06-07.

---

## 7. Sequencing — DECIDED: doc order, Phase 0 → 6 (slice-first WITHIN each phase)

**Decision (2026-06-06, user deferred the call to me):** build in document order, Phase 0 → 1 → 2 → 3 → 4 → 5 → 6. Within each phase, slice-first: build for cricfight's top-5, verify on real data in Docker, record honest findings, then move on — exactly the cadence that delivered the gap rebuild.

**Why doc order (changed from an earlier "Phase 3 first" idea):**
1. **Hard dependency.** Phase 3's outline/draft, Phase 4's audit rubric, and Phase 5's thresholds all key off `content_type`, which is produced by **Phase 0 Step 1**. The generator cannot run "as designed" without it — so Phase 0 comes first regardless.
2. **The architecture's own thesis.** *"Research is collected before writing begins. The LLM writes from evidence, not pretraining."* Building the generator first would feed it today's thin briefs (GIGO) and we'd misjudge the generator when the real gap is input quality.
3. **Each Phase 0 step is independently verifiable** on the top-5 (is the content_type right? are competitor headings real? is info-gain non-empty?) — crisp, checkable milestones, like the gap collectors.
4. **Lower-risk first, risky-central-part on solid inputs.** Phase 0 is "more data collection" (we already do similar in the gap pipeline). By the time we reach the novel, complex Phase 3–5 machinery, it consumes real evidence, so what we're judging is the machinery itself, not starved inputs.

**Build units (each = one reviewable chunk + Docker verification + doc update):**
- 0a. DataForSEO live-SERP method + Phase 0 Steps 1–2 (content-type classify + SERP-intelligence storage). ✅ DONE — verified on cricfight (result `[7,5,5,4,7]`, 3 bugs fixed).
- 0b. Phase 0 Step 3 (competitor extraction) + Step 4 (information-gain). ✅ DONE — verified on cricfight (median word-count fix).
- 0c. Phase 0 Step 5 (FAQ merge) + Step 6 (keyword-specific business context, `BriefGenerator` redesign). ✅ DONE — verified on cricfight. **Phase 0 complete.**
- 1.  Phase 1 pre-generation checks. ✅ DONE — verified on cricfight (dedup 0.92 holds for single-niche).
- 2.  Phase 2 research assembler. ✅ DONE — verified on cricfight (built with Phase 3).
- 3.  Phase 3 multi-stage generation (+ delete single-shot path). ✅ DONE — verified on cricfight (real 1783-word evidence-grounded article).
- 4.  Phase 4 deterministic audits (+ delete LLM self-score). ✅ DONE — verified on cricfight (caught the word-count overrun; Tool asset gate -> pending_manual).
- 5.  Phase 5 publish gate (+ ArticleDraft migration + UI). ✅ DONE — verified on cricfight (business hard-minimum proven; UI gate + acknowledgment).
- 6.  Phase 6 post-publish intelligence (ingestion + triggers; defer weights). ✅ DONE — verified on cricfight (injected GSC; real-traffic pull pending a connected site).

---

## 8. The things to never rush (per the new architecture's non-negotiables)

1. **Content-type classification accuracy** — the wrong type makes every downstream step irrelevant. Calibrate the 9-type classifier on real cricket-niche SERPs before trusting the gate.
2. **Business-integration audit + hard gate** — this is what makes an article a business asset. A false "pass" here is the worst failure mode. Deterministic, tested, no LLM leniency.
3. **Outline audit loop** — getting structure right pre-prose is the cost and quality win; over-aggressive regen burns the premium model. Tune retry ceiling.
4. **`brand_angle` per keyword** — generic business context produces generic brand mentions. Keyword-specific is the difference between conversion and overhead.

---

## 9. Open questions before Phase 3

- ✅ **`cta_url` source (RESOLVED):** LLM picks the best intent-matching crawled `Page` URL per topic; homepage fallback when none matches. No new client setting needed — reuse the crawled pages.
- ✅ **Content-type branch definitions (RESOLVED — built):** all 12 rulebooks (11 types, Type 1 → 1A/1B) live in `modules/content_type_rulebook.py` as the single source of truth. Each carries structure requirements, word-count range, schema types, CTA pattern, FAQ minimum, internal-linking rules, a deterministic scoring rubric (every check tagged to a Phase-5 axis + hard-gate flag), `business_integration_level`, machine `prerequisite` flags, disqualifiers + `reroute_to`. Two types hard-block on a missing asset (Tool→`tool_embed`, Template→`template_asset`); Case Study needs `real_outcome_data`, Programmatic needs `genuine_variation`.
- **Outline audit retry ceiling** (cost vs quality) — start at 2, calibrate.
- **Article-dedup threshold** (Phase 1 Check 1) — reuse the registry's 0.82 as a hypothesis; calibrate on real near-duplicate article pairs.
- **Phase 6 trigger thresholds** (position-drop 5, traffic −20%) — ship as hypotheses; no data to validate yet (3 pages).

---

## 10. What this buys us (old vs new)

- **OLD:** one LLM call → meta+article+LLM-guessed citability → straight to `ready`. No evidence, no competitor awareness, no entity/question/business checks, no publish gate. An article that ranks but never converts ships silently.
- **NEW:** evidence-grounded brief → article-dedup + type gate → assembled research context → outline (audited) → draft → metadata → deterministic entity/question/structural/business audits → composite publish gate with a business-integration hard minimum → (later) GSC feedback + refresh. An article that doesn't convert cannot pass.
