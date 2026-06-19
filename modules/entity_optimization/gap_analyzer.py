"""
Entity Gap Analyzer (spec Module 3.1) — Phase 3.

Compares the entities already extracted from the site against the entities a
business of this type/industry SHOULD cover, and returns two buckets:
  - missing_entities       — should exist on the site but don't
  - weakly_defined_entities — exist but only superficially mentioned

Model: gpt-4.1-mini (structured tier)
Calls: 1
"""
from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)


_SYSTEM = """You are an expert in topical authority and entity-based SEO for AI search engines.

Given a business profile and the entities already extracted from its website,
identify entity gaps that prevent the site from being seen as a complete authority
on its topic.

Return ONLY valid JSON with this exact structure:
{
  "missing_entities": [
    {
      "entity_name": "specific entity that should exist but doesn't",
      "entity_type": "product | service | feature | competitor | use_case | integration | concept",
      "why_it_matters": "ONE sentence — why a SoftwareApplication in this industry must cover this entity",
      "suggested_page_type": "dedicated page | section on existing page | FAQ entry | blog post",
      "priority": "high | medium | low"
    }
  ],
  "weakly_defined_entities": [
    {
      "entity_name": "entity that's mentioned but not well-defined",
      "current_state": "ONE sentence — how it's currently treated on the site",
      "what_to_add": "ONE sentence — what content/depth would make it a real authority signal",
      "priority": "high | medium | low"
    }
  ],
  "summary": "ONE sentence — overall entity-coverage health for this business"
}

Rules:
- Return 4-8 missing_entities and 2-5 weakly_defined_entities (cap totals reasonable).
- Be industry-specific. A cricket scoring SaaS needs entities like "live scorecard", "DLS method", "tournament bracket" — not generic SaaS entities.
- Prioritise: high = blocks topical authority; medium = strengthens depth; low = nice-to-have.
- If the site already covers entities well, return fewer items rather than padding."""


class EntityGapAnalyzer:
    def __init__(self):
        self.client = OpenAIClient()

    def analyze(
        self,
        *,
        business_model: str | None,
        industry_vertical: str | None,
        entity_type: str | None,
        core_offers: list[str] | None,
        existing_entities: list[dict],
    ) -> dict:
        """
        Args:
            existing_entities: list of dicts with at least entity_name, entity_type
                               (from the `entities` table).

        Returns:
            {"missing_entities": [...], "weakly_defined_entities": [...], "summary": "..."}
            On failure: empty buckets.
        """
        # Group existing entities by type for the prompt (compact)
        by_type: dict[str, list[str]] = {}
        for e in existing_entities[:200]:  # cap to keep prompt small
            t = e.get("entity_type") or "other"
            n = e.get("entity_name") or ""
            if n:
                by_type.setdefault(t, []).append(n)

        existing_summary = "\n".join(
            f"- {t} ({len(names)}): {', '.join(sorted(set(names))[:15])}"
            for t, names in sorted(by_type.items())
        ) or "(no entities extracted yet)"

        offers = ", ".join((core_offers or [])[:10]) or "unknown"

        prompt = f"""Business profile:
- Business model: {business_model or 'unknown'}
- Industry / vertical: {industry_vertical or 'unknown'}
- Schema.org entity type: {entity_type or 'unknown'}
- Core offers: {offers}

Entities already on the website ({len(existing_entities)} total):
{existing_summary}

Identify entity gaps. Return JSON only."""

        try:
            result = self.client.chat_json(
                prompt,
                system=_SYSTEM,
                model=settings.model_structured,
                max_tokens=settings.openai_max_tokens_entity,
            )
            missing = result.get("missing_entities") or []
            weak = result.get("weakly_defined_entities") or []
            summary = result.get("summary") or ""

            # Light validation
            valid_priority = {"high", "medium", "low"}
            missing = [
                {
                    "entity_name": str(m.get("entity_name", ""))[:200],
                    "entity_type": str(m.get("entity_type", "concept"))[:32],
                    "why_it_matters": str(m.get("why_it_matters", ""))[:400],
                    "suggested_page_type": str(m.get("suggested_page_type", ""))[:64],
                    "priority": (m.get("priority") or "medium").lower()
                    if (m.get("priority") or "").lower() in valid_priority else "medium",
                }
                for m in missing
                if m.get("entity_name")
            ]
            weak = [
                {
                    "entity_name": str(w.get("entity_name", ""))[:200],
                    "current_state": str(w.get("current_state", ""))[:400],
                    "what_to_add": str(w.get("what_to_add", ""))[:400],
                    "priority": (w.get("priority") or "medium").lower()
                    if (w.get("priority") or "").lower() in valid_priority else "medium",
                }
                for w in weak
                if w.get("entity_name")
            ]

            logger.info(
                "Entity gap analysis complete",
                missing=len(missing),
                weak=len(weak),
                model=settings.model_structured,
            )
            return {
                "missing_entities": missing,
                "weakly_defined_entities": weak,
                "summary": summary,
            }
        except Exception as exc:
            logger.warning("Entity gap analysis failed", error=str(exc))
            return {"missing_entities": [], "weakly_defined_entities": [], "summary": ""}
