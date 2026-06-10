"""
Competitor Extractor — Phase 0, Steps 3-4 of the business-asset article pipeline.

Runs right after SerpIntelligence (Step 1-2), on the top-5 brief topics ONLY.
For each topic it reads the competitor URLs the SERP pass already stored, pulls
the full cleaned page bodies via Tavily `extract` (one batched call per topic —
cost mandate), then:

  Step 3 — Competitor content extraction. Tavily returns TEXT, not structure, so
           a single `model_structured` pass turns the concatenated competitor
           bodies into structured `competitor_intelligence`:
             all_headings, all_entities, all_statistical_claims,
             all_questions_answered, content_formats_used, cta_patterns_used,
             average_word_count (computed deterministically, not by the LLM).
           This also backfills the two fields SerpIntelligence deferred:
           serp_intelligence.top_competitor_headings + average_competitor_word_count.

  Step 4 — Information-gain analysis. A second `model_structured` pass over the
           extracted intelligence identifies what the WHOLE competitive landscape
           does NOT cover -> `information_gain_report`:
             universally_covered_topics, partially_covered_topics,
             uncovered_angles, unique_opportunities.
           uncovered_angles + unique_opportunities become required sections in the
           brief (the reason the article deserves to exist beyond out-writing the
           incumbents).

Best-effort: a topic with no competitor URLs, or a failed extraction, simply
keeps whatever brief it had. Both blocks merge onto Topic.content_brief.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import Topic
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

# Bounds (cost mandate).
MAX_URLS = 6              # top competitor pages to extract per topic (5-10 band)
PAGE_CHAR_CAP = 3000     # per-page text fed to the extraction LLM
MAX_HEADINGS_ON_SERP = 15  # how many headings to mirror onto serp_intelligence

_EXTRACT_SYSTEM = """You analyse competitor pages that currently rank for a keyword and
distil them into structured intelligence. You are extracting what EXISTS on those
pages — do not invent, do not improve, just report what is actually there.

From the competitor page texts, return STRICT JSON with EXACTLY these keys:
- "all_headings": [section headings/H2-H3 used across the pages]
- "all_entities": [specific named entities, tools, concepts repeatedly covered]
- "all_statistical_claims": [specific numeric/statistical claims, each as a short string]
- "all_questions_answered": [questions these pages explicitly answer]
- "content_formats_used": [formats seen, e.g. listicle, comparison_table, how_to_steps, tool, faq, case_study]
- "cta_patterns_used": [the kinds of calls-to-action seen, e.g. "free trial signup", "download template", "book demo"]
Every value is a list of short strings. Deduplicate. Cap each list at ~20 items."""

_INFOGAIN_SYSTEM = """You find the INFORMATION GAIN opportunity for a new article: what the
existing top-ranking competitors collectively FAIL to cover, so the new piece has a
genuine reason to exist beyond being a better-written copy.

Given the target keyword and the structured intelligence extracted from the pages
that currently rank, return STRICT JSON with EXACTLY these keys:
- "universally_covered_topics": [covered by essentially everyone — table stakes the article must still include]
- "partially_covered_topics": [covered by some, shallowly — room to go deeper]
- "uncovered_angles": [genuinely missing angles/subtopics none of them address]
- "unique_opportunities": [specific, concrete opportunities to win — original data, a workflow, a perspective, a format no competitor uses]
Every value is a list of short, specific strings (not vague). uncovered_angles and
unique_opportunities are the most important — be concrete and useful."""


class CompetitorExtractor:
    def __init__(
        self,
        db: Session,
        website_id: uuid.UUID,
        client: OpenAIClient | None = None,
        tavily=None,
    ) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()
        self._tavily = tavily

    # ------------------------------------------------------------------
    def _tavily_tool(self):
        if self._tavily is None:
            from tools.web_search.tavily import TavilySearchTool
            self._tavily = TavilySearchTool()
        return self._tavily

    def enrich_top5(self) -> dict:
        topics = (
            self.db.query(Topic)
            .filter(Topic.website_id == self.website_id, Topic.gap_tier == "brief")
            .order_by(Topic.gap_rank)
            .all()
        )
        if not topics:
            logger.info("competitor_extractor_no_top5", website_id=str(self.website_id))
            return {"topics": 0, "extracted": 0, "info_gain": 0}

        extracted = 0
        info_gain = 0
        for topic in topics:
            try:
                did_extract, did_ig = self._enrich_topic(topic)
                extracted += int(did_extract)
                info_gain += int(did_ig)
            except Exception as exc:
                logger.warning(
                    "competitor_extractor_topic_failed",
                    website_id=str(self.website_id),
                    topic=topic.canonical_name or topic.name,
                    error=str(exc),
                )

        self.db.commit()
        logger.info(
            "competitor_extractor_complete",
            website_id=str(self.website_id),
            topics=len(topics),
            extracted=extracted,
            info_gain=info_gain,
        )
        return {"topics": len(topics), "extracted": extracted, "info_gain": info_gain}

    # ------------------------------------------------------------------
    def _enrich_topic(self, topic: Topic) -> tuple[bool, bool]:
        keyword = (
            (topic.content_brief or {}).get("primary_keyword")
            or topic.canonical_name or topic.name or ""
        ).strip()
        brief, did_extract, did_ig = self.enrich_one(dict(topic.content_brief or {}), keyword)
        if did_extract:
            topic.content_brief = brief
        return did_extract, did_ig

    def enrich_one(self, brief: dict, keyword: str) -> tuple[dict, bool, bool]:
        """Single-item core: extract competitor intelligence + information gain from
        the competitor URLs already stored on the brief's serp_intelligence block.
        Returns (brief, did_extract, did_ig). No DB access — the caller persists.
        Shared by the gap loop and StrategyBriefBuilder."""
        keyword = (keyword or "").strip()
        si = dict(brief.get("serp_intelligence") or {})
        urls = [u for u in (si.get("top_competitor_urls") or []) if u][:MAX_URLS]
        if not urls:
            logger.info("competitor_extractor_no_urls", topic=keyword)
            return brief, False, False

        pages = self._tavily_tool().extract(urls)
        pages = [p for p in pages if (p.get("content") or "").strip()]
        if not pages:
            logger.warning("competitor_extractor_no_pages", topic=keyword)
            return brief, False, False

        # Deterministic depth signal — the MEDIAN word count over the real bodies.
        # Median, not mean: competitor SERPs routinely include one outlier (a giant
        # Wikipedia entry, e.g. 30k words for "cricket team management") that
        # skews a plain mean and inflates downstream word-count targets.
        import statistics
        word_counts = [len((p["content"]).split()) for p in pages]
        avg_wc = round(statistics.median(word_counts)) if word_counts else None

        ci = self._extract_structured(keyword, pages)
        if ci is None:
            return brief, False, False
        ci["average_word_count"] = avg_wc

        ig = self._information_gain(keyword, ci) or {}

        # Backfill the two fields SerpIntelligence deferred to this step.
        si["top_competitor_headings"] = (ci.get("all_headings") or [])[:MAX_HEADINGS_ON_SERP]
        si["average_competitor_word_count"] = avg_wc

        brief["serp_intelligence"] = si
        brief["competitor_intelligence"] = ci
        brief["information_gain_report"] = ig
        return brief, True, bool(ig)

    # ------------------------------------------------------------------
    def _extract_structured(self, keyword: str, pages: list[dict]) -> dict | None:
        blocks = []
        for p in pages:
            body = (p.get("content") or "")[:PAGE_CHAR_CAP]
            blocks.append(f"### SOURCE: {p.get('url')}\n{body}")
        prompt = (
            f"Target keyword: {keyword}\n\n"
            f"Competitor pages currently ranking ({len(pages)}):\n\n"
            + "\n\n".join(blocks)
        )
        try:
            data = self._client.chat_json(
                prompt, system=_EXTRACT_SYSTEM, model=settings.model_structured
            )
        except Exception as exc:
            logger.warning("competitor_extract_llm_failed", keyword=keyword, error=str(exc))
            return None
        return _coerce_lists(data, [
            "all_headings", "all_entities", "all_statistical_claims",
            "all_questions_answered", "content_formats_used", "cta_patterns_used",
        ])

    def _information_gain(self, keyword: str, ci: dict) -> dict | None:
        import json
        summary = {
            "headings": ci.get("all_headings"),
            "entities": ci.get("all_entities"),
            "questions_answered": ci.get("all_questions_answered"),
            "formats_used": ci.get("content_formats_used"),
            "statistical_claims": ci.get("all_statistical_claims"),
        }
        prompt = (
            f"Target keyword: {keyword}\n\n"
            f"What the ranking competitors collectively cover:\n{json.dumps(summary, indent=2)}\n\n"
            f"Identify the information-gain opportunity."
        )
        try:
            data = self._client.chat_json(
                prompt, system=_INFOGAIN_SYSTEM, model=settings.model_structured
            )
        except Exception as exc:
            logger.warning("competitor_infogain_llm_failed", keyword=keyword, error=str(exc))
            return None
        return _coerce_lists(data, [
            "universally_covered_topics", "partially_covered_topics",
            "uncovered_angles", "unique_opportunities",
        ])


def _coerce_lists(data: dict, keys: list[str]) -> dict:
    """Guarantee each expected key is a list of strings (LLMs occasionally return
    a string or omit a key)."""
    out: dict = {}
    src = data or {}
    for k in keys:
        v = src.get(k)
        if isinstance(v, list):
            out[k] = [str(x).strip() for x in v if str(x).strip()]
        elif v:
            out[k] = [str(v).strip()]
        else:
            out[k] = []
    return out
