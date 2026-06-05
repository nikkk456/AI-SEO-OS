"""
Content Brief Generator — Component 7 of the Signal-Validated Gap Architecture.

The final stage. Takes ONLY the top-5 scored gaps (gap_tier="brief") and writes
one structured brief per gap. This is where the LLM does its highest-value work —
strategic reasoning, AEO classification, content structuring — on a small set of
fully validated, fully enriched opportunities. Per the cost mandate, this is the
only place the premium model (gpt-5.4-mini) is used in the gap pipeline, and all
5 briefs are produced in ONE call.

Each brief contains:
  - canonical topic + its entity cluster (the entities the content MUST cover)
  - primary keyword + volume + difficulty + data confidence (high = DataForSEO,
    medium = community-inferred, low = none)
  - intent + the content format it implies
  - AEO classification: citation (answer-first, dense facts, FAQPage) vs
    click_protection (comparison, case study, opinion) — genuine LLM judgment
  - an answer-first opening paragraph (40-80 words, ready to paste)
  - schema type to implement
  - funnel stage + conversion logic
  - an explicit entity-cluster coverage instruction (the bridge between SEO and
    AEO — cover the whole cluster, not just the primary keyword)
  - a one-paragraph rationale (why this piece, why now)
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import BusinessUnderstanding, Topic
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

BRIEF_SYSTEM = """You are a senior AEO/GEO content strategist. For each validated
content gap you receive, write ONE structured content brief. These gaps have
already passed market-demand validation and business-fit scoring — your job is to
turn each into a precise, ready-to-execute brief, not to second-guess it.

For each gap return an object with EXACTLY these fields:
- "topic": the canonical topic
- "entity_cluster": 3-6 specific sub-entities/concepts the content MUST cover to
  establish topical authority across the whole cluster (not just the keyword)
- "primary_keyword": the keyword to target (<= 8 words)
- "data_confidence": "high" | "medium" | "low" (echo what the input indicates)
- "content_format": the format the intent implies (how_to, comparison, guide,
  listicle, case_study, faq, glossary, calculator/tool page, ...)
- "aeo_classification": {"type": "citation" | "click_protection", "reason": "..."}
    citation        = answer-first, dense facts, likely cited by AI engines (FAQ/HowTo)
    click_protection = comparison/case-study/opinion that still earns the click
- "answer_first_opening": a complete 40-80 word opening paragraph that leads with
  the direct answer (ready to paste). NOT "In this article we'll discuss...".
- "schema_to_implement": one of Article, FAQPage, HowTo, Product, Review,
  BreadcrumbList, Organization, ItemList
- "funnel_stage": "TOFU" | "MOFU" | "BOFU"
- "conversion_logic": one sentence on how this piece moves the reader toward the product
- "entity_cluster_coverage_instruction": one explicit sentence naming the entities
  above and instructing the writer to cover all of them to depth
- "rationale": why THIS piece, why NOW, what is lost if skipped (2-3 sentences)

Return JSON: {"briefs": [ ... one per gap, in the same order ... ]}."""


class BriefGenerator:
    def __init__(self, db: Session, website_id: uuid.UUID, client: OpenAIClient | None = None) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()

    def _business_context(self) -> str:
        bu = (
            self.db.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == self.website_id)
            .first()
        )
        if not bu:
            return ""
        parts = [
            f"Business: {bu.business_model or 'unknown'}",
            f"Audience: {bu.target_audience or 'unknown'}",
            f"Core offers: {', '.join((bu.core_offers or [])[:4])}",
        ]
        return "; ".join(p for p in parts if p)

    @staticmethod
    def _gap_context(t: Topic) -> dict:
        payload = t.signal_payload or {}
        serp = payload.get("serp") or {}
        community = payload.get("community") or {}
        structural = payload.get("structural") or {}
        if serp.get("search_volume"):
            confidence = "high"
        elif community.get("mentions"):
            confidence = "medium"
        else:
            confidence = "low"
        return {
            "rank": t.gap_rank,
            "topic": t.canonical_name or t.name,
            "intent": t.intent,
            "demand_score": t.market_demand_score,
            "signals": [k for k, v in (t.signals or {}).items() if v],
            "search_volume": serp.get("search_volume"),
            "keyword_difficulty": serp.get("keyword_difficulty"),
            "community_mentions": community.get("mentions"),
            "funnel_hint": structural.get("funnel_stage"),
            "data_confidence": confidence,
        }

    def generate(self, commit: bool = True) -> dict:
        topics = (
            self.db.query(Topic)
            .filter(
                Topic.website_id == self.website_id,
                Topic.gap_tier == "brief",
            )
            .order_by(Topic.gap_rank)
            .all()
        )
        if not topics:
            logger.info("brief_generator_no_top5", website_id=str(self.website_id))
            return {"briefs": 0}

        contexts = [self._gap_context(t) for t in topics]
        import json
        prompt = (
            f"Business context: {self._business_context()}\n\n"
            f"Validated content gaps (top {len(contexts)}, write one brief each):\n"
            + json.dumps(contexts, indent=2)
        )

        try:
            data = self._client.chat_json(
                prompt, system=BRIEF_SYSTEM, model=settings.model_premium
            )
            briefs = data.get("briefs") or []
        except Exception as exc:
            logger.warning("brief_generation_failed", error=str(exc), website_id=str(self.website_id))
            return {"briefs": 0, "error": str(exc)}

        written = 0
        for topic, ctx, brief in zip(topics, contexts, _aligned(briefs, len(topics))):
            if not isinstance(brief, dict):
                continue
            # Stamp the validated metrics onto the brief so nothing downstream
            # has to re-derive them, and confidence reflects real provenance.
            brief.setdefault("primary_keyword", ctx["topic"])
            brief["search_volume"] = ctx["search_volume"]
            brief["keyword_difficulty"] = ctx["keyword_difficulty"]
            brief["data_confidence"] = brief.get("data_confidence") or ctx["data_confidence"]
            brief["unified_score"] = topic.unified_score
            brief["gap_rank"] = topic.gap_rank
            topic.content_brief = brief
            written += 1

        if commit:
            self.db.commit()
        logger.info("content_briefs_generated", website_id=str(self.website_id), briefs=written)
        return {"briefs": written}


def _aligned(briefs: list, n: int) -> list:
    """Pad/truncate the LLM brief list to exactly n items."""
    out = list(briefs[:n])
    out.extend([None] * (n - len(out)))
    return out
