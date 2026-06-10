"""
StrategyBriefBuilder — builds a full Phase-0 content_brief for a strategy-driven
article (a Content Schedule piece), so it can flow through the SAME multi-stage
article pipeline that gap-validated topics use.

Gap topics get their brief during the gap pipeline (the four enrichers loop over the
top-5 brief topics). Strategy pieces have no gap Topic, so this runs the identical
enrichment for ONE keyword on demand, using each enricher's single-item core:

  1. SerpIntelligence.enrich_one   — live SERP + content_type classification
  2. CompetitorExtractor.enrich_one — competitor intelligence + information gain
  3. FaqIntelligence.enrich_one     — ranked FAQ candidates (deterministic)
  4. BriefGenerator.generate_one    — entity cluster, answer-first opening, the
                                      keyword-specific business_context (brand,
                                      product, cta_url, workflow_example, usp, …)

The resulting brief is stored on ContentPlan.content_brief (strategy plans have no
Topic). Every step is best-effort: a failed step leaves whatever the brief already
had, exactly like the gap path — generate_and_save() degrades gracefully and the
content_type falls back to the legacy deep-guide rulebook if classification fails.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import Website
from core.database.models.content_plan import ContentPlan
from core.logging import get_logger

logger = get_logger(__name__)

_DEFAULT_LOCATION = 2356  # India — matches serp_intelligence default
_DEFAULT_LANGUAGE = "en"


class StrategyBriefBuilder:
    def __init__(self, db: Session, website_id: uuid.UUID) -> None:
        self.db = db
        self.website_id = website_id

    def build(self, plan: ContentPlan) -> dict:
        """Run full Phase-0 enrichment for one strategy plan and persist the brief
        onto plan.content_brief. Returns the brief."""
        from modules.content_generation.serp_intelligence import SerpIntelligence
        from modules.content_generation.competitor_extractor import CompetitorExtractor
        from modules.content_generation.faq_intelligence import FaqIntelligence
        from modules.content_generation.brief_generator import BriefGenerator

        keyword = (plan.target_keyword or plan.content_title or "").strip()
        # Seed the brief with what the strategy already knows. The volume/KD the
        # strategy enriched are reused as the SERP signal_payload — no extra Ads call.
        brief: dict = dict(plan.content_brief or {})
        brief["primary_keyword"] = keyword
        signal_payload = {"serp": {
            "search_volume": plan.search_volume,
            "keyword_difficulty": plan.keyword_difficulty,
        }}

        website = self.db.query(Website).filter(Website.id == self.website_id).first()
        loc = getattr(website, "location_code", None) or _DEFAULT_LOCATION
        lang = getattr(website, "language_code", None) or _DEFAULT_LANGUAGE

        # 1 — live SERP + content_type classification
        if settings.dataforseo_login and settings.dataforseo_password:
            try:
                brief, _ = SerpIntelligence(self.db, self.website_id).enrich_one(
                    brief, keyword, location_code=loc, language_code=lang,
                    signal_payload=signal_payload,
                )
            except Exception as exc:
                logger.warning("strategy_brief_serp_failed", keyword=keyword, error=str(exc))
        else:
            logger.info("strategy_brief_serp_skipped_no_dataforseo", website_id=str(self.website_id))

        # 2 — competitor intelligence + information gain (needs SERP URLs from step 1)
        try:
            brief, _, _ = CompetitorExtractor(self.db, self.website_id).enrich_one(brief, keyword)
        except Exception as exc:
            logger.warning("strategy_brief_competitor_failed", keyword=keyword, error=str(exc))

        # 3 — FAQ candidates (deterministic, uses questions gathered in steps 1-2)
        try:
            brief, _ = FaqIntelligence(self.db, self.website_id).enrich_one(brief, keyword)
        except Exception as exc:
            logger.warning("strategy_brief_faq_failed", keyword=keyword, error=str(exc))

        # 4 — premium brief: entity cluster, answer-first opening, business_context
        try:
            merged = BriefGenerator(self.db, self.website_id).generate_one(
                self._gap_context(plan, keyword), existing_brief=brief
            )
            if merged:
                brief = merged
        except Exception as exc:
            logger.warning("strategy_brief_generate_failed", keyword=keyword, error=str(exc))

        plan.content_brief = brief
        self.db.add(plan)
        self.db.commit()
        logger.info(
            "strategy_brief_built",
            website_id=str(self.website_id),
            keyword=keyword,
            content_type=brief.get("content_type"),
            has_business_context=bool(brief.get("business_context")),
            faqs=len(brief.get("faq_candidates") or []),
        )
        return brief

    @staticmethod
    def _gap_context(plan: ContentPlan, keyword: str) -> dict:
        """A gap-context-shaped dict for BriefGenerator.generate_one, built from the
        strategy plan instead of a validated-gap Topic."""
        confidence = "high" if plan.search_volume else "low"
        return {
            "topic": keyword,
            "intent": plan.target_intent or "informational",
            "funnel_hint": plan.target_funnel_stage,
            "search_volume": plan.search_volume,
            "keyword_difficulty": plan.keyword_difficulty,
            "data_confidence": confidence,
            "signals": [],
        }
