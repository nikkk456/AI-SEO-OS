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
from core.database.models import BusinessUnderstanding, Page, Topic, Website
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
- "business_context": a KEYWORD-SPECIFIC object (not a generic company blurb) with
  EXACTLY these keys:
    "brand": the company/brand name,
    "product": the specific product or feature this keyword maps to,
    "relevant_features": [the product features that matter for THIS keyword],
    "conversion_goal": the single action this article should drive (e.g. "start free trial"),
    "cta_url": choose the BEST-matching URL from the CANDIDATE PAGES provided and copy
      it EXACTLY; if none genuinely fits this keyword's intent, return the literal "HOMEPAGE",
    "workflow_example": one concrete sentence showing the product doing this keyword's task,
    "brand_angle": one sentence on how the product is relevant to THIS specific keyword
      (NOT a generic pitch — it must reference the keyword's job-to-be-done),
    "usp": one sentence stating the SINGLE unique selling point most relevant to THIS
      keyword's reader, drawn from the business's REAL value propositions / competitive
      positioning above. It must be specific and true (e.g. "UK-accredited certification
      with global placement support", "AI tools that save teachers 10+ hours a week").
      Do NOT invent a USP, do NOT default to a generic "we're the best", and do NOT claim
      it is free unless THIS keyword's offer is genuinely free,
    "offer_is_free": boolean — true ONLY if the specific product/offer this keyword maps
      to is genuinely free to the user. Many businesses are mixed-model (paid core offers
      plus a few free tools); a free tool does NOT make a paid offer free. When unsure,
      return false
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
        # Real value propositions + competitive positioning come from the audited
        # Business Intelligence (stored in raw_analysis). They are the ground-truth
        # USP material the LLM must select from per keyword — so a mixed-model
        # business is described accurately, not with a blanket 'free' claim.
        raw = bu.raw_analysis if isinstance(bu.raw_analysis, dict) else {}
        value_props = [str(v).strip() for v in (raw.get("value_propositions") or []) if str(v).strip()][:6]
        positioning = (raw.get("competitive_positioning") or "").strip()
        parts = [
            f"Business: {bu.business_model or 'unknown'}",
            f"Audience: {bu.target_audience or 'unknown'}",
            f"Core offers: {', '.join((bu.core_offers or [])[:6])}",
            f"Monetization: {bu.monetization_model or 'unknown'}",
        ]
        if value_props:
            parts.append("Real value propositions: " + " | ".join(value_props))
        if positioning:
            parts.append(f"Competitive positioning: {positioning}")
        return "; ".join(p for p in parts if p)

    def _pages_and_homepage(self) -> tuple[list[dict], str]:
        """Crawled pages (url + title) that the brief LLM picks a per-topic
        cta_url from, plus the homepage as the deterministic fallback."""
        website = self.db.query(Website).filter(Website.id == self.website_id).first()
        homepage = ""
        if website:
            homepage = (website.root_url or f"https://{website.domain}").rstrip("/")
        rows = (
            self.db.query(Page.url, Page.title)
            .filter(Page.website_id == self.website_id)
            .limit(60)
            .all()
        )
        pages = [{"url": r.url, "title": r.title or ""} for r in rows if r.url]
        return pages, homepage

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
        pages, homepage = self._pages_and_homepage()
        page_urls = {p["url"] for p in pages}
        pages_str = (
            "\n".join(f"  - {p['url']}  ({p['title'] or 'untitled'})" for p in pages)
            or "  (no crawled pages — use HOMEPAGE for cta_url)"
        )
        import json
        prompt = (
            f"Business context: {self._business_context()}\n"
            f"Homepage: {homepage or '(unknown)'}\n\n"
            f"CANDIDATE PAGES — pick each gap's cta_url from these EXACT URLs (or HOMEPAGE):\n"
            f"{pages_str}\n\n"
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

            # Validate the LLM-picked cta_url against the REAL crawled pages.
            # Anything not an actual page URL (the literal "HOMEPAGE", an empty
            # value, or a hallucinated path) deterministically falls back to the
            # homepage — so every brief always carries a real, on-site CTA.
            bc = brief.get("business_context")
            if isinstance(bc, dict):
                url = (bc.get("cta_url") or "").strip()
                bc["cta_url"] = url if url in page_urls else homepage
                brief["business_context"] = bc

            # Merge — preserve Phase-0 intelligence blocks (content_type,
            # serp_intelligence, etc.) that SerpIntelligence wrote BEFORE this
            # stage; never clobber them with a full replace.
            merged = dict(topic.content_brief or {})
            merged.update(brief)
            topic.content_brief = merged
            written += 1

        if commit:
            self.db.commit()
        logger.info("content_briefs_generated", website_id=str(self.website_id), briefs=written)
        return {"briefs": written}

    def generate_one(self, gap_context: dict, existing_brief: dict | None = None) -> dict | None:
        """Single-item core: write ONE structured brief for the given context and
        merge it onto existing_brief (preserving Phase-0 intelligence blocks).
        Returns the merged brief, or None on failure. No DB access — the caller
        persists. Shared by StrategyBriefBuilder (strategy pieces have no gap Topic).

        gap_context shape mirrors _gap_context(): {topic, intent, search_volume,
        keyword_difficulty, data_confidence, signals, demand_score, ...}.
        """
        import json
        pages, homepage = self._pages_and_homepage()
        page_urls = {p["url"] for p in pages}
        pages_str = (
            "\n".join(f"  - {p['url']}  ({p['title'] or 'untitled'})" for p in pages)
            or "  (no crawled pages — use HOMEPAGE for cta_url)"
        )
        directive = gap_context.get("strategy_directive") or {}
        directive_block = ""
        if directive.get("planned_title"):
            rivals = directive.get("named_competitors") or []
            directive_block = (
                "\nSTRATEGY DIRECTIVE — this piece was already planned by the SEO strategy. "
                "Your brief must serve THIS exact piece, not a generic article on the keyword:\n"
                f"  Planned title (binding): {directive.get('planned_title')}\n"
                f"  Angle: {directive.get('recommended_angle') or '(none)'}\n"
                f"  Audience segment: {directive.get('target_segment') or '(none)'}\n"
                f"  Why this piece: {directive.get('reason') or '(none)'}\n"
                f"  Funnel stage: {directive.get('funnel_stage') or '(none)'}\n"
                + (f"  Named competitors to compare head-to-head: {', '.join(rivals)}\n" if rivals else "")
                + "The answer_first_opening, entity_cluster, brand_angle, and conversion_logic "
                  "must all fit the planned title and angle"
                + (" — including the head-to-head comparison framing.\n" if rivals else ".\n")
            )
        prompt = (
            f"Business context: {self._business_context()}\n"
            f"Homepage: {homepage or '(unknown)'}\n"
            f"{directive_block}\n"
            f"CANDIDATE PAGES — pick the gap's cta_url from these EXACT URLs (or HOMEPAGE):\n"
            f"{pages_str}\n\n"
            f"Validated content gaps (write one brief each):\n"
            + json.dumps([gap_context], indent=2)
        )

        try:
            data = self._client.chat_json(prompt, system=BRIEF_SYSTEM, model=settings.model_premium)
            briefs = data.get("briefs") or []
        except Exception as exc:
            logger.warning("brief_generate_one_failed", error=str(exc), website_id=str(self.website_id))
            return None

        brief = briefs[0] if briefs and isinstance(briefs[0], dict) else None
        if brief is None:
            return None

        # Stamp the validated metrics (same as generate()).
        brief.setdefault("primary_keyword", gap_context.get("topic"))
        brief["search_volume"] = gap_context.get("search_volume")
        brief["keyword_difficulty"] = gap_context.get("keyword_difficulty")
        brief["data_confidence"] = brief.get("data_confidence") or gap_context.get("data_confidence")

        # Validate the LLM-picked cta_url against the REAL crawled pages.
        bc = brief.get("business_context")
        if isinstance(bc, dict):
            url = (bc.get("cta_url") or "").strip()
            bc["cta_url"] = url if url in page_urls else homepage
            brief["business_context"] = bc

        # Merge — preserve Phase-0 intelligence blocks already on the brief.
        merged = dict(existing_brief or {})
        merged.update(brief)
        return merged


def _aligned(briefs: list, n: int) -> list:
    """Pad/truncate the LLM brief list to exactly n items."""
    out = list(briefs[:n])
    out.extend([None] * (n - len(out)))
    return out
