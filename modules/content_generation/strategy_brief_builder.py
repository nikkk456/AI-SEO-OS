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

import re
import uuid

from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import Website
from core.database.models.content_plan import ContentPlan
from core.logging import get_logger

logger = get_logger(__name__)

_DEFAULT_LOCATION = 2356  # India — matches serp_intelligence default
_DEFAULT_LANGUAGE = "en"

# The strategy's content_format is a deliberate decision (it knows the funnel
# stage, the persona, and the angle); it OVERRIDES the SERP classifier's guess
# for strategy-driven pieces. SERP evidence is still stored — as evidence.
_STRATEGY_FORMAT_TO_TYPE = {
    "comparison": "3",
    "how_to": "2",
    "guide": "1B",
    "listicle": "7",
    "category": "7",
    "case_study": "9",
    "faq": "1A",
    "glossary": "6",
    "landing": "4",
}

# search_intent each forced type implies (rulebook defaults).
_TYPE_INTENT = {"3": "commercial", "7": "commercial", "4": "commercial",
                "9": "commercial", "2": "instructional"}


def _parse_named_competitors(title: str, own_brand: str) -> list[str]:
    """Pull the rival names out of a planned 'X vs Y vs Z' title, excluding our
    own brand. 'Best free app...: Cricfight vs CricHeroes vs STUMPS' ->
    ['CricHeroes', 'STUMPS']. Deterministic — no LLM."""
    if not title or " vs " not in f" {title.lower()} ":
        return []
    # Narrow to the segment that actually contains the vs-chain (iteratively, so
    # 'Cricfight vs CricHeroes: which is better' keeps only the chain part).
    segment = title
    for sep in (":", "—", "–", "|"):
        if sep in segment:
            parts = [p for p in segment.split(sep) if " vs " in f" {p.lower()} "]
            if parts:
                segment = parts[0]
    names = re.split(r"\s+vs\.?\s+", segment, flags=re.IGNORECASE)
    own = re.sub(r"[^a-z0-9]", "", (own_brand or "").lower())
    out = []
    for n in names:
        # Keep the trailing capitalised phrase (drops leading prose like
        # "Best free cricket scoring app for local tournaments").
        n = n.strip(" .,;:!?")
        m = re.search(r"([A-Z][\w&.-]*(?:\s+[A-Z][\w&.-]*)*)$", n)
        cand = (m.group(1) if m else n).strip()
        norm = re.sub(r"[^a-z0-9]", "", cand.lower())
        is_own = bool(own) and (norm == own or own in norm or norm in own)
        if cand and norm and not is_own and len(cand) <= 40:
            out.append(cand)
    # Dedup, cap at 4 rivals.
    seen: set[str] = set()
    return [c for c in out if not (c.lower() in seen or seen.add(c.lower()))][:4]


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

        # The strategy_directive is the piece's identity (planned title, angle,
        # audience, rationale). Plans created before the directive existed don't
        # carry it — rebuild it from the source calendar item so they heal.
        directive = dict(brief.get("strategy_directive") or {})
        if not directive and plan.source_calendar_item_id:
            from core.database.models.content_calendar_item import ContentCalendarItem
            item = self.db.get(ContentCalendarItem, plan.source_calendar_item_id)
            if item is not None:
                directive = {
                    "planned_title": item.title,
                    "recommended_angle": item.recommended_angle,
                    "target_segment": item.target_segment,
                    "reason": item.reason,
                    "estimated_impact": item.estimated_impact,
                    "citation_vs_clicks": item.citation_vs_clicks,
                    "long_tail_variants": item.long_tail_variants or [],
                    "content_format": item.content_format,
                    "funnel_stage": item.funnel_stage,
                }
        if not directive.get("planned_title"):
            directive["planned_title"] = plan.content_title
        directive.setdefault("content_format", plan.aeo_content_format)
        directive.setdefault("funnel_stage", plan.target_funnel_stage)
        directive.setdefault("recommended_angle", plan.rationale)

        website = self.db.query(Website).filter(Website.id == self.website_id).first()

        # Named rivals from an 'X vs Y vs Z' planned title — the comparison the
        # strategy explicitly wants written. Parsed once, used by the researcher,
        # the writer's competitor policy, and the post-audit. Own brand is derived
        # from the domain (cricfight.in -> cricfight) so it is never listed as a rival.
        domain = (getattr(website, "domain", None) or "").lower()
        own_brand = domain.removeprefix("www.").split(".")[0] if domain else ""
        directive["named_competitors"] = _parse_named_competitors(
            directive.get("planned_title") or "", own_brand
        )
        brief["strategy_directive"] = directive

        signal_payload = {"serp": {
            "search_volume": plan.search_volume,
            "keyword_difficulty": plan.keyword_difficulty,
        }}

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

        # 1b — STRATEGY OVERRIDE: the strategy's content_format is authoritative
        # for strategy-driven pieces. The SERP classifier sees only the generic
        # keyword's SERP; the strategy decided 'comparison' knowing the funnel
        # stage, the persona, and the angle. SERP classification stays on the
        # brief as evidence. An 'X vs Y' planned title forces comparison even if
        # the format field is something else.
        forced = _STRATEGY_FORMAT_TO_TYPE.get((directive.get("content_format") or "").lower())
        if directive.get("named_competitors"):
            forced = "3"
        if forced and brief.get("content_type") != forced:
            evidence = dict(brief.get("content_type_evidence") or {})
            evidence["strategy_override"] = {
                "serp_classified_as": brief.get("content_type"),
                "forced_to": forced,
                "basis": f"strategy content_format='{directive.get('content_format')}'"
                         + (", named-competitor title" if directive.get("named_competitors") else ""),
            }
            brief["content_type_evidence"] = evidence
            brief["content_type"] = forced
            brief["search_intent"] = _TYPE_INTENT.get(forced, brief.get("search_intent") or "informational")
            logger.info(
                "strategy_content_type_override",
                keyword=keyword, forced_type=forced,
                serp_type=evidence["strategy_override"]["serp_classified_as"],
            )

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
                self._gap_context(plan, keyword, directive), existing_brief=brief
            )
            if merged:
                brief = merged
        except Exception as exc:
            logger.warning("strategy_brief_generate_failed", keyword=keyword, error=str(exc))

        # The directive and forced type are the strategy's decisions — re-assert
        # them after every merge so no later stage can clobber them.
        brief["strategy_directive"] = directive
        if forced:
            brief["content_type"] = forced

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
    def _gap_context(plan: ContentPlan, keyword: str, directive: dict | None = None) -> dict:
        """A gap-context-shaped dict for BriefGenerator.generate_one, built from the
        strategy plan instead of a validated-gap Topic. The strategy_directive rides
        along so the brief LLM writes the brief for the PLANNED piece (title, angle,
        audience), not a generic article about the bare keyword."""
        confidence = "high" if plan.search_volume else "low"
        return {
            "topic": keyword,
            "intent": plan.target_intent or "informational",
            "funnel_hint": plan.target_funnel_stage,
            "search_volume": plan.search_volume,
            "keyword_difficulty": plan.keyword_difficulty,
            "data_confidence": confidence,
            "signals": [],
            "strategy_directive": directive or {},
        }
