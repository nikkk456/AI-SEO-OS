"""
Content Planning Engine — Phase 3 Sprint 5.

Converts SEO recommendations and content gaps into a sequenced weekly
publishing schedule.  Output = content briefs and outlines only (no full drafts).

Algorithm:
  Week 1  — Highest-priority TOFU pillar page gap
  Week 2  — Supporting subtopic pages for Week 1's topic
  Week 3  — Highest-priority MOFU/commercial gap
  Week 4  — FAQ cluster for the same topic
  Repeat cycle, interleaving BOFU pages

One GPT-4o-mini call for final sequencing, title refinement, and rationale.
Keyword research (Google Autocomplete + pytrends) runs before the LLM call so
the LLM writes titles that target real search queries.
"""

from __future__ import annotations

import uuid
from collections import defaultdict

from sqlalchemy.orm import Session

from infrastructure.llm.openai_client import OpenAIClient
from core.logging import get_logger

logger = get_logger(__name__)

MAX_WEEKS = 12          # plan horizon
MAX_ITEMS_PER_WEEK = 2  # content pieces per week

# Minimum search volume a keyword must have to be included in the plan
MIN_SEARCH_VOLUME = 100

# KD ceiling by site size (page count tiers)
# Small sites need easy wins; larger sites can compete on harder keywords
KD_TIERS = [
    (15,  20),   # < 15 pages  → KD <= 20
    (50,  28),   # 15–49 pages → KD <= 28
    (999, 35),   # 50+ pages   → KD <= 35
]

PLAN_SYSTEM = """You are a content strategist and AEO/GEO planner (Answer Engine Optimisation).
Given a list of content items — each with a target keyword, monthly volume, KD, CPC — you must:
  1. Assign each item a week_number and write a click-worthy headline naturally including the keyword.
  2. Produce per-piece AEO fields that tell the writer EXACTLY what to ship.

Return ONLY a valid JSON object — `{ "plan": [...] }` — where each item is:
{
  "week_number": 1,
  "content_title": "SEO headline that targets the keyword",
  "content_type": "pillar | supporting | faq | comparison | case_study",
  "target_topic": "parent topic name",
  "target_funnel_stage": "TOFU | MOFU | BOFU",
  "target_intent": "informational | commercial | transactional | navigational",
  "priority": 1,
  "rationale": "one sentence: keyword, monthly volume, and why it matters",

  "aeo_content_format": "comparison | research | how_to | case_study | opinion | local | data_driven | news | guide | faq",
  "zero_click_risk": "high | medium | low",
  "schema_to_implement": ["Article | FAQPage | HowTo | Product | Review | NewsArticle  — pick 1-3 most relevant"],
  "answer_first_opening_suggestion": "the EXACT first paragraph of the article (40–80 words, answer-first, no fluff)",
  "faq_questions_to_include": [
    {"question": "real searchable question?", "answer": "1-2 sentence direct answer"}
  ],
  "author_signal_needed": true,
  "author_signal_reason": "ONE sentence — why this topic needs E-E-A-T author signal (e.g. YMYL, expert opinion)",
  "estimated_citability_score_target": 78
}

Rules:
- Title MUST include or closely match the target keyword — make it click-worthy.
- High-volume, low-difficulty keywords get earlier weeks (1–4).
- High CPC (>$2) → MOFU/BOFU placement.
- week_number must be 1–12; priority is an integer (1 = highest) within each week.
- Distribute TOFU/MOFU/BOFU across weeks to build a complete funnel.

AEO RULES (Phase 3 — non-negotiable):
- answer_first_opening_suggestion MUST be a complete, ready-to-paste paragraph that opens with a direct answer.
  Bad: "In this article we'll discuss..."  Good: "Cricket scoring on mobile takes 4 steps: enter the over, log each ball..."
- faq_questions_to_include MUST be 2–3 questions a real user would type into Google in this niche, each with a 1–2 sentence answer.
- author_signal_needed = true for YMYL / expert topics / opinion / case studies; false for purely instructional/factual.
- estimated_citability_score_target should be 65+ for citation-aimed pieces; 40-65 for click-protected pieces.
- schema_to_implement MUST pair with the format: HowTo for how_to, FAQPage for faq, NewsArticle for news, Product for product reviews, etc.
- zero_click_risk='high' is acceptable IF the format is built to be cited (research, how-to, data-driven). It is NOT acceptable for a generic guide."""


class ContentPlanEngine:
    """Generate a keyword-enriched sequenced content publishing plan from gaps."""

    def __init__(self):
        self.llm = OpenAIClient()

    def plan(
        self,
        session: Session,
        website_id: uuid.UUID,
        business_context: str,
    ) -> list[dict]:
        """
        Returns a list of ContentPlan dicts ready for DB insertion.
        Only includes gaps that have verified search volume and pass the
        dynamic KD threshold for this site's size.
        """
        items = self._build_raw_items(session, website_id)

        if not items:
            logger.warning("No content items to plan", website_id=str(website_id))
            return []

        logger.info(
            "Raw content items assembled",
            count=len(items),
            website_id=str(website_id),
        )

        items = self._enrich_with_keywords(items)

        kd_ceiling = _compute_kd_ceiling(session, website_id)
        items = _filter_by_opportunity(items, kd_ceiling)

        logger.info(
            "Items after keyword opportunity filter",
            count=len(items),
            kd_ceiling=kd_ceiling,
            min_volume=MIN_SEARCH_VOLUME,
            website_id=str(website_id),
        )

        if not items:
            logger.warning(
                "No items passed keyword filter — plan will be empty",
                website_id=str(website_id),
            )
            return []

        planned = self._call_llm(items, business_context)
        return planned

    # ------------------------------------------------------------------
    # Raw item assembly
    # ------------------------------------------------------------------

    def _build_raw_items(self, session: Session, website_id: uuid.UUID) -> list[dict]:
        from core.database.models import ContentGap

        priority_rank = {"high": 0, "medium": 1, "low": 2}
        funnel_rank = {"BOFU": 0, "MOFU": 1, "TOFU": 2}

        gaps = (
            session.query(ContentGap)
            .filter(
                ContentGap.website_id == website_id,
                ContentGap.is_addressed.is_(False),
            )
            .all()
        )

        if not gaps:
            return []

        gaps.sort(
            key=lambda g: (
                priority_rank.get(g.priority, 9),
                funnel_rank.get(g.funnel_stage, 9),
            )
        )

        items: list[dict] = []
        cycle = ["TOFU_pillar", "TOFU_supporting", "MOFU", "FAQ"]
        cycle_index = 0
        week = 1
        week_count = defaultdict(int)

        for gap in gaps:
            if week > MAX_WEEKS:
                break
            if week_count[week] >= MAX_ITEMS_PER_WEEK:
                week += 1
                if week > MAX_WEEKS:
                    break

            slot = cycle[cycle_index % len(cycle)]
            content_type = _slot_to_content_type(slot, gap.gap_type)
            cycle_index += 1

            items.append(
                {
                    "week_number": week,
                    "content_title": _draft_title(gap),
                    "content_type": content_type,
                    "target_topic": gap.topic,
                    "_subtopic": gap.subtopic,         # private — stripped before LLM
                    "target_funnel_stage": gap.funnel_stage,
                    "target_intent": gap.intent,
                    "priority": week_count[week] + 1,
                    "rationale": gap.reason or f"Gap: {gap.topic} / {gap.subtopic}",
                    # keyword fields — populated by _enrich_with_keywords
                    "target_keyword": None,
                    "search_volume": None,
                    "keyword_difficulty": None,
                    "cpc": None,
                    "trend_score": None,
                    "related_keywords": [],
                    "keyword_source": None,
                }
            )
            week_count[week] += 1

        return items

    # ------------------------------------------------------------------
    # Keyword enrichment  (cost-optimised — 3 API calls max per run)
    # ------------------------------------------------------------------

    def _enrich_with_keywords(self, items: list[dict]) -> list[dict]:
        """
        3-phase cost-optimised keyword enrichment:

        Phase 1 — FREE: Google Autocomplete for every unique gap (no API cost).
        Phase 2 — CHEAP: ONE DataForSEO batch volume lookup for all candidates
                         (~$0.0075 / 1000 keywords, negligible cost).
        Phase 3 — EXPENSIVE, CAPPED: DataForSEO Labs suggestions for the top 3
                         BOFU / high-priority gaps only ($0.025 each → max $0.075).

        Total cost per run: ~$0.08 vs ~$0.60 before.
        """
        from modules.keywords.keyword_research_engine import (
            _build_seeds, _gather_autocomplete, _opportunity, _pick_best,
        )

        # Lazy-init DataForSEO client once
        dfs = None
        try:
            from infrastructure.dataforseo.client import DataForSEOClient
            dfs = DataForSEOClient()
        except Exception as exc:
            logger.warning("DataForSEO unavailable — autocomplete only", error=str(exc))

        # ── Phase 1: Autocomplete (free) for every unique gap ──────────────
        unique_keys: list[tuple] = []
        gap_candidates: dict[tuple, list[str]] = {}

        for item in items:
            key = (
                item["target_topic"],
                item.get("_subtopic"),
                item["target_funnel_stage"],
                item["target_intent"],
            )
            if key not in gap_candidates:
                unique_keys.append(key)
                seeds = _build_seeds(
                    item["target_topic"],
                    item.get("_subtopic"),
                    item["target_intent"],
                    item["target_funnel_stage"],
                )
                gap_candidates[key] = _gather_autocomplete(seeds)

        # ── Phase 2: ONE batch volume lookup for all autocomplete hits ─────
        all_candidates: list[str] = []
        for candidates in gap_candidates.values():
            all_candidates.extend(candidates)
        all_candidates = list(dict.fromkeys(all_candidates))[:300]  # dedupe, cap

        volume_map: dict[str, dict] = {}
        if dfs and all_candidates:
            try:
                volume_map = dfs.get_search_volumes(all_candidates, location_code=2356)  # India
                logger.info(
                    "Batch volume lookup complete (India)",
                    queried=len(all_candidates),
                    found=len(volume_map),
                )
            except Exception as exc:
                logger.warning("Batch volume lookup failed", error=str(exc))

        # ── Phase 3: Labs suggestions for top-3 BOFU/high-priority gaps ───
        # Sorted so BOFU + volume-bearing candidates come first
        bofu_keys = [k for k in unique_keys if k[2] == "BOFU"][:3]
        labs_best: dict[tuple, dict] = {}
        if dfs:
            # DataForSEO Labs returns 0 results for long topic-cluster labels
            # (e.g. "Cricket Community and Networking"). Shorten to a 2-4 word
            # keyword seed first — same helper the strategy engine uses.
            from modules.strategy.seo_strategy_engine import _shorten_seed

            for key in bofu_keys:
                topic, subtopic, funnel, intent = key
                seed = _shorten_seed((subtopic or topic).strip())
                try:
                    suggestions = dfs.get_keyword_suggestions(seed, limit=15)
                    if suggestions:
                        labs_best[key] = _pick_best(suggestions)
                        logger.info(
                            "Labs suggestion selected",
                            seed=seed,
                            keyword=labs_best[key]["keyword"],
                            volume=labs_best[key].get("search_volume"),
                            difficulty=labs_best[key].get("keyword_difficulty"),
                        )
                except Exception as exc:
                    logger.warning("Labs suggestion failed", seed=seed, error=str(exc))

        # ── Assign best keyword to every item ─────────────────────────────
        resolved: dict[tuple, dict] = {}

        for item in items:
            key = (
                item["target_topic"],
                item.get("_subtopic"),
                item["target_funnel_stage"],
                item["target_intent"],
            )
            if key in resolved:
                r = resolved[key]
            elif key in labs_best:
                b = labs_best[key]
                # Use free autocomplete candidates as related — no second Labs call
                candidates = gap_candidates.get(key, [])
                related = [c for c in candidates if c != b["keyword"]][:8]
                r = {
                    "target_keyword": b["keyword"],
                    "search_volume": b.get("search_volume"),
                    "keyword_difficulty": b.get("keyword_difficulty"),
                    "cpc": b.get("cpc"),
                    "trend_score": None,
                    "related_keywords": related,
                    "keyword_source": "dataforseo_labs_IN",
                }
            else:
                candidates = gap_candidates.get(key, [])
                if candidates and volume_map:
                    best_kw = max(candidates, key=lambda k: _opportunity(volume_map.get(k, {})))
                    v = volume_map.get(best_kw, {})
                    r = {
                        "target_keyword": best_kw,
                        "search_volume": v.get("search_volume") or None,
                        "keyword_difficulty": None,
                        "cpc": v.get("cpc") or None,
                        "trend_score": None,
                        "related_keywords": [c for c in candidates if c != best_kw][:8],
                        "keyword_source": "autocomplete+volume" if v.get("search_volume") else "autocomplete",
                    }
                elif candidates:
                    r = {
                        "target_keyword": candidates[0],
                        "search_volume": None,
                        "keyword_difficulty": None,
                        "cpc": None,
                        "trend_score": None,
                        "related_keywords": candidates[1:8],
                        "keyword_source": "autocomplete",
                    }
                else:
                    base = item.get("_subtopic") or item["target_topic"]
                    r = {
                        "target_keyword": base,
                        "search_volume": None,
                        "keyword_difficulty": None,
                        "cpc": None,
                        "trend_score": None,
                        "related_keywords": [],
                        "keyword_source": "fallback",
                    }
            resolved[key] = r
            item.update(r)

        # Sort by opportunity before handing to LLM
        items.sort(key=_item_opportunity, reverse=True)

        logger.info(
            "Keyword enrichment complete",
            items=len(items),
            with_volume=sum(1 for i in items if i.get("search_volume")),
            labs_calls=len(labs_best),
            batch_volume_hits=len(volume_map),
        )
        return items

    # ------------------------------------------------------------------
    # LLM sequencing + title refinement
    # ------------------------------------------------------------------

    def _call_llm(self, items: list[dict], business_context: str) -> list[dict]:
        """One GPT call to write keyword-targeted titles and confirm sequencing."""
        cap = min(len(items), MAX_WEEKS * MAX_ITEMS_PER_WEEK)
        batch = items[:cap]

        # Strip internal-only fields before sending to LLM
        clean_batch = [{k: v for k, v in it.items() if not k.startswith("_")} for it in batch]

        prompt = f"""Business context: {business_context}

Content items to sequence and refine ({len(clean_batch)} total):
{_format_items(clean_batch)}

For each item write a keyword-targeted title, assign week numbers 1–{MAX_WEEKS},
and write a one-sentence rationale that mentions the keyword, monthly search volume,
and why this piece will drive organic traffic.
Return a JSON object with key "plan" containing {len(clean_batch)} items."""

        try:
            result = self.llm.chat_json(prompt, system=PLAN_SYSTEM)

            # Unwrap {"plan": [...]} or any single-key dict wrapping the array
            if isinstance(result, dict):
                for v in result.values():
                    if isinstance(v, list):
                        result = v
                        break

            if isinstance(result, list) and len(result) == len(clean_batch):
                validated = _validate_plan(result)
                # Merge all keyword fields back (LLM doesn't return them)
                for i, item in enumerate(validated):
                    src = clean_batch[i]
                    item["target_keyword"] = src.get("target_keyword")
                    item["search_volume"] = src.get("search_volume")
                    item["keyword_difficulty"] = src.get("keyword_difficulty")
                    item["cpc"] = src.get("cpc")
                    item["trend_score"] = src.get("trend_score")
                    item["related_keywords"] = src.get("related_keywords") or []
                    item["keyword_source"] = src.get("keyword_source")
                return validated

            logger.warning(
                "LLM returned unexpected plan length — using algorithm output",
                expected=len(clean_batch),
                got=len(result) if isinstance(result, list) else "non-list",
            )
            return clean_batch

        except Exception as exc:
            logger.warning("Content plan LLM call failed — using raw items", error=str(exc))
            return clean_batch


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _slot_to_content_type(slot: str, gap_type: str) -> str:
    if gap_type == "faq":
        return "faq"
    mapping = {
        "TOFU_pillar": "pillar",
        "TOFU_supporting": "supporting",
        "MOFU": "supporting",
        "FAQ": "faq",
    }
    return mapping.get(slot, "supporting")


def _draft_title(gap) -> str:
    if gap.subtopic:
        return f"Complete Guide to {gap.subtopic}"
    return f"Everything You Need to Know About {gap.topic}"


def _compute_kd_ceiling(session: Session, website_id: uuid.UUID) -> int:
    """Return the max acceptable KD based on how many pages the site has."""
    from core.database.models import Page
    page_count = session.query(Page).filter(Page.website_id == website_id).count()
    for threshold, ceiling in KD_TIERS:
        if page_count < threshold:
            return ceiling
    return KD_TIERS[-1][1]


def _filter_by_opportunity(items: list[dict], kd_ceiling: int) -> list[dict]:
    """
    Drop items that have no confirmed search demand or are too competitive.

    Rules:
      - keyword_source == "fallback" → always drop (no real keyword found)
      - search_volume < MIN_SEARCH_VOLUME → drop
      - keyword_difficulty > kd_ceiling AND keyword_difficulty is not None → drop
    """
    kept = []
    for item in items:
        source = item.get("keyword_source") or ""
        if source == "fallback":
            continue
        vol = item.get("search_volume")
        if not vol or vol < MIN_SEARCH_VOLUME:
            continue
        kd = item.get("keyword_difficulty")
        if kd is not None and kd > kd_ceiling:
            continue
        kept.append(item)
    return kept


def _item_opportunity(item: dict) -> float:
    """Sort key: high-volume, low-difficulty items rank first."""
    vol = item.get("search_volume") or 0
    diff = item.get("keyword_difficulty") if item.get("keyword_difficulty") is not None else 50
    return vol / (1 + diff)


def _format_items(items: list[dict]) -> str:
    lines = []
    for i, item in enumerate(items, 1):
        kw = item.get("target_keyword") or "—"
        vol = item.get("search_volume")
        diff = item.get("keyword_difficulty")
        cpc = item.get("cpc")
        vol_str = f"{vol:,}/mo" if vol else "volume: unknown"
        diff_str = f"difficulty: {diff}/100" if diff is not None else "difficulty: unknown"
        cpc_str = f"CPC: ${cpc:.2f}" if cpc else ""
        meta = " | ".join(filter(None, [vol_str, diff_str, cpc_str]))
        lines.append(
            f"{i}. [{item['target_funnel_stage']}] {item['content_title']}"
            f" | {item['content_type']} | week {item['week_number']}"
            f" | keyword: \"{kw}\" ({meta})"
        )
    return "\n".join(lines)


def _validate_plan(items: list[dict]) -> list[dict]:
    """Ensure required fields are present and within bounds."""
    valid_content_types = {"pillar", "supporting", "faq", "comparison", "case_study"}
    valid_funnels = {"TOFU", "MOFU", "BOFU"}
    valid_intents = {"informational", "commercial", "transactional", "navigational"}
    valid_aeo_formats = {
        "comparison", "research", "how_to", "case_study", "opinion",
        "local", "data_driven", "news", "guide", "faq",
    }
    valid_zc_risk = {"high", "medium", "low"}
    valid_schemas = {
        "Article", "FAQPage", "HowTo", "NewsArticle", "Product",
        "Review", "BreadcrumbList", "Organization",
    }

    cleaned = []
    for item in items:
        # --- legacy fields ---
        row: dict = {
            "week_number": max(1, min(int(item.get("week_number", 1)), MAX_WEEKS)),
            "content_title": str(item.get("content_title", "Untitled"))[:512],
            "content_type": item.get("content_type", "supporting")
            if item.get("content_type") in valid_content_types
            else "supporting",
            "target_topic": str(item.get("target_topic", ""))[:256],
            "target_funnel_stage": item.get("target_funnel_stage", "TOFU")
            if item.get("target_funnel_stage") in valid_funnels
            else "TOFU",
            "target_intent": item.get("target_intent", "informational")
            if item.get("target_intent") in valid_intents
            else "informational",
            "priority": max(1, int(item.get("priority", 1))),
            "rationale": str(item.get("rationale", ""))[:2048],
        }

        # --- Phase 3 Module 12 AEO fields ---
        fmt = (item.get("aeo_content_format") or "").strip().lower()
        row["aeo_content_format"] = fmt if fmt in valid_aeo_formats else None

        zc = (item.get("zero_click_risk") or "").strip().lower()
        row["zero_click_risk"] = zc if zc in valid_zc_risk else None

        schemas = item.get("schema_to_implement") or []
        if isinstance(schemas, list):
            row["schema_to_implement"] = [s for s in schemas if s in valid_schemas][:3]
        else:
            row["schema_to_implement"] = []

        row["answer_first_opening_suggestion"] = (
            str(item.get("answer_first_opening_suggestion", ""))[:1200] or None
        )

        faqs = item.get("faq_questions_to_include") or []
        if isinstance(faqs, list):
            clean_faqs = []
            for f in faqs[:5]:
                if not isinstance(f, dict):
                    continue
                q = str(f.get("question", "")).strip()[:400]
                a = str(f.get("answer", "")).strip()[:600]
                if q and a:
                    clean_faqs.append({"question": q, "answer": a})
            row["faq_questions_to_include"] = clean_faqs
        else:
            row["faq_questions_to_include"] = []

        ans = item.get("author_signal_needed")
        row["author_signal_needed"] = bool(ans) if ans is not None else None
        row["author_signal_reason"] = (
            str(item.get("author_signal_reason", ""))[:600] or None
        )

        target = item.get("estimated_citability_score_target")
        try:
            row["estimated_citability_score_target"] = (
                max(0, min(int(target), 100)) if target is not None else None
            )
        except (TypeError, ValueError):
            row["estimated_citability_score_target"] = None

        cleaned.append(row)
    return cleaned
