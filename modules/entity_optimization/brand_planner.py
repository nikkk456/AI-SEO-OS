"""
Brand Entity Optimisation Planner (spec Module 3.2) — Phase 3.

Produces a prioritised list of brand-entity strengthening actions, tailored to
the site's current state and brand_entity_strength rating from Module 1.

Model: gpt-4.1-mini (structured tier)
Calls: 1
"""
from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)


_SYSTEM = """You are an expert in brand entity SEO — how Google builds its Knowledge Graph
and how AI engines (ChatGPT, Perplexity, Google AI Overviews) decide whether a brand
is a real, trusted entity worth citing.

Given a brand's current state, return a prioritised plan to strengthen its entity signals.

Return ONLY valid JSON:
{
  "strength": "weak | medium | strong",
  "summary": "ONE sentence — top reason this brand is at this strength level",
  "recommendations": [
    {
      "action": "imperative — exact thing to do",
      "category": "schema | sameAs | about_page | knowledge_graph | external_mentions | content",
      "priority": "critical | high | medium | low",
      "reason": "ONE sentence — why this strengthens the brand as an entity",
      "implementation": "ONE-TWO sentences — concrete step-by-step",
      "effort": "low | medium | high"
    }
  ],
  "sameAs_links_to_add": [
    "concrete URL patterns the site should add — e.g. 'LinkedIn company page', 'Twitter/X handle', 'Crunchbase profile', 'YouTube channel'"
  ]
}

Rules:
- 4-7 recommendations. No filler.
- Be specific. "Improve About page" is bad. "Add a 400+ word founding-story section to About page mentioning year, founders, mission, and team size" is good.
- Order recommendations by priority (critical first).
- If brand is already strong, focus on widening reach rather than basics."""


class BrandEntityPlanner:
    def __init__(self):
        self.client = OpenAIClient()

    def plan(
        self,
        *,
        brand_entity_strength: str | None,
        brand_entity_strength_reason: str | None,
        entity_type: str | None,
        business_model: str | None,
        industry_vertical: str | None,
        has_about_page: bool,
        about_page_word_count: int,
        has_team_page: bool,
        has_contact_page: bool,
        has_organization_schema_on_homepage: bool,
    ) -> dict:
        """Return a brand-entity strengthening plan."""
        strength = (brand_entity_strength or "weak").lower()
        if strength not in {"weak", "medium", "strong"}:
            strength = "weak"

        signals = (
            f"- has_about_page: {has_about_page} (word_count={about_page_word_count})\n"
            f"- has_team_page: {has_team_page}\n"
            f"- has_contact_page: {has_contact_page}\n"
            f"- organization_schema_on_homepage: {has_organization_schema_on_homepage}"
        )

        prompt = f"""Brand state:
- Schema.org entity type: {entity_type or 'unknown'}
- Business model: {business_model or 'unknown'}
- Industry: {industry_vertical or 'unknown'}
- Brand entity strength: {strength}
- Reason for this strength: {brand_entity_strength_reason or 'not provided'}

Current trust signals on the site:
{signals}

Produce the brand-entity optimisation plan. Return JSON only."""

        try:
            result = self.client.chat_json(
                prompt,
                system=_SYSTEM,
                model=settings.model_structured,
                max_tokens=settings.openai_max_tokens_entity,
            )

            valid_priority = {"critical", "high", "medium", "low"}
            valid_effort = {"low", "medium", "high"}
            valid_category = {"schema", "sameAs", "about_page", "knowledge_graph", "external_mentions", "content"}

            recs = []
            for r in (result.get("recommendations") or []):
                if not r.get("action"):
                    continue
                cat = (r.get("category") or "content").strip()
                if cat not in valid_category:
                    cat = "content"
                pri = (r.get("priority") or "medium").lower()
                if pri not in valid_priority:
                    pri = "medium"
                eff = (r.get("effort") or "medium").lower()
                if eff not in valid_effort:
                    eff = "medium"
                recs.append({
                    "action": str(r.get("action"))[:300],
                    "category": cat,
                    "priority": pri,
                    "reason": str(r.get("reason", ""))[:400],
                    "implementation": str(r.get("implementation", ""))[:600],
                    "effort": eff,
                })

            # Sort: critical → high → medium → low
            order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
            recs.sort(key=lambda r: order.get(r["priority"], 9))

            same_as = [
                str(s)[:200] for s in (result.get("sameAs_links_to_add") or []) if s
            ][:10]

            logger.info(
                "Brand entity plan generated",
                strength=strength,
                recommendations=len(recs),
                model=settings.model_structured,
            )
            return {
                "strength": strength,
                "summary": str(result.get("summary", ""))[:400],
                "recommendations": recs,
                "sameAs_links_to_add": same_as,
            }
        except Exception as exc:
            logger.warning("Brand entity plan failed", error=str(exc))
            return {
                "strength": strength,
                "summary": "",
                "recommendations": [],
                "sameAs_links_to_add": [],
            }
