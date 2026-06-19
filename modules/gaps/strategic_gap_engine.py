"""
Strategic Content Gap Engine (spec Module 8) — Phase 3 AEO/GEO.

One gpt-5.4-mini call that uses every Phase 3 signal we have (Business Analysis
AEO fields + Topical Authority zones + existing pages) to return THREE
strategic gap lists:

  1. ai_citation_gaps  — topics AI cites competitors for; build to get cited.
  2. click_worthy_gaps — topics with low zero-click risk (comparisons, case
                          studies, local guides, opinion) that still earn clicks.
  3. quick_win_gaps    — page-level fixes inside existing URLs (add a section,
                          not a new page).

This is additive on top of the rule-based ContentGapEngine — it returns
strategic, AI-search-aware gaps rather than mechanical funnel/subtopic gaps.

Model:    gpt-5.4-mini (premium tier — open-ended creative judgment)
Calls:    1 per analysis
Max tokens: settings.openai_max_tokens_content_gaps (2500)
"""
from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)


_SYSTEM = """You are a strategic content expert for the AI search era.
You understand which content gets cited by AI engines (Google AI Overviews,
ChatGPT, Perplexity) vs which content drives clicks because AI cannot fully
answer the query.

You will receive a business profile, AI query patterns for the industry,
topical authority zones (per-cluster classification A/B/C/D), and the site's
existing page titles. Produce THREE strategic gap lists.

Return ONLY this exact JSON shape:
{
  "summary": "ONE sentence — overall content strategy direction across the three buckets",

  "ai_citation_gaps": [
    {
      "topic": "specific topic — sounds like a real Google search query",
      "why_ai_cites_this": "ONE sentence — why AI engines cite content on this in this industry",
      "recommended_format": "FAQ article | how-to guide | definition piece | research study | comparison piece",
      "schema_to_use": ["FAQPage", "Article", "HowTo"],
      "citability_potential": "high | medium",
      "priority": "high | medium | low"
    }
  ],

  "click_worthy_gaps": [
    {
      "topic": "specific topic — a real Google search query",
      "why_this_drives_clicks": "ONE sentence — why AI cannot fully answer this so users click",
      "zero_click_risk": "low | medium",
      "recommended_format": "comparison | case study | tool/calculator | local guide | opinion piece | original research",
      "priority": "high | medium | low",
      "keyword_data": null
    }
  ],

  "quick_win_gaps": [
    {
      "existing_page_url": "exact URL from the provided page list",
      "gap_within_page": "ONE sentence — what specific section is missing from this existing page",
      "fix": "ONE-TWO sentences — exact content to add (a heading + a paragraph idea, or a list of FAQ Q's)",
      "effort": "low"
    }
  ]
}

Rules:
- 4–8 items in ai_citation_gaps. Topics MUST be ones AI engines actually cite — avoid pricing, comparisons, transactional queries.
- 4–8 items in click_worthy_gaps. Topics MUST be ones AI cannot fully answer — comparisons, case studies, local-specific, brand-specific, opinion.
- 3–5 items in quick_win_gaps. Each MUST reference an existing_page_url from the input list — do NOT invent URLs.
- keyword_data MUST be null (DataForSEO placeholder).
- Be specific to THIS industry — generic gaps are rejected.
- Topics across the three buckets MUST NOT duplicate each other."""


def _norm_priority(value: str) -> str:
    v = (value or "").strip().lower()
    return v if v in {"high", "medium", "low"} else "medium"


def _norm_citability(value: str) -> str:
    v = (value or "").strip().lower()
    return v if v in {"high", "medium"} else "medium"


def _norm_zero_click(value: str) -> str:
    v = (value or "").strip().lower()
    return v if v in {"low", "medium"} else "medium"


def _norm_effort(value: str) -> str:
    v = (value or "").strip().lower()
    return v if v in {"low", "medium", "high"} else "low"


class StrategicGapEngine:
    """Produce the three strategic gap buckets in a single gpt-5.4-mini call."""

    def __init__(self):
        self.client = OpenAIClient()

    def generate(
        self,
        *,
        business_model: str | None,
        industry_vertical: str | None,
        entity_type: str | None,
        ai_search_query_types: list[str] | None,
        ai_protected_query_types: list[str] | None,
        topical_zones: list[dict],
        existing_pages: list[dict],
    ) -> dict:
        """
        Args:
            topical_zones: list of dicts with keys:
                topic_name, coverage_score, zone (A/B/C/D or None), citability_potential
            existing_pages: list of dicts with keys: url, title, page_classification

        Returns:
            {"summary": str, "ai_citation_gaps": [...], "click_worthy_gaps": [...],
             "quick_win_gaps": [...]}.  Empty lists on failure.
        """
        zones_block = self._zones_block(topical_zones)
        pages_block = self._pages_block(existing_pages)
        industry_block = self._industry_block(
            business_model, industry_vertical, entity_type,
            ai_search_query_types, ai_protected_query_types,
        )

        prompt = (
            f"{industry_block}\n\n"
            f"Topical authority zones ({len(topical_zones)} clusters):\n{zones_block}\n\n"
            f"Existing pages on the site ({len(existing_pages)}):\n{pages_block}\n\n"
            "Produce the three strategic gap lists. Return JSON only."
        )

        try:
            result = self.client.chat_json(
                prompt,
                system=_SYSTEM,
                model=settings.model_premium,
                max_tokens=settings.openai_max_tokens_content_gaps,
            )
        except Exception as exc:
            logger.warning("Strategic gap engine LLM call failed", error=str(exc))
            return {
                "summary": "",
                "ai_citation_gaps": [],
                "click_worthy_gaps": [],
                "quick_win_gaps": [],
            }

        # Validate + clip
        existing_urls = {p.get("url") for p in existing_pages if p.get("url")}

        ai_citation_gaps = [
            {
                "topic": str(g.get("topic", ""))[:256],
                "why_ai_cites_this": str(g.get("why_ai_cites_this", ""))[:400],
                "recommended_format": str(g.get("recommended_format", ""))[:64],
                "schema_to_use": [str(s)[:32] for s in (g.get("schema_to_use") or []) if s][:5],
                "citability_potential": _norm_citability(g.get("citability_potential")),
                "priority": _norm_priority(g.get("priority")),
            }
            for g in (result.get("ai_citation_gaps") or [])
            if g.get("topic")
        ][:10]

        click_worthy_gaps = [
            {
                "topic": str(g.get("topic", ""))[:256],
                "why_this_drives_clicks": str(g.get("why_this_drives_clicks", ""))[:400],
                "zero_click_risk": _norm_zero_click(g.get("zero_click_risk")),
                "recommended_format": str(g.get("recommended_format", ""))[:64],
                "priority": _norm_priority(g.get("priority")),
                "keyword_data": None,  # DataForSEO placeholder (spec Rule 3)
            }
            for g in (result.get("click_worthy_gaps") or [])
            if g.get("topic")
        ][:10]

        # Quick-win URLs MUST exist on the site
        quick_win_gaps = []
        for g in (result.get("quick_win_gaps") or []):
            url = g.get("existing_page_url")
            if not url or url not in existing_urls:
                continue
            quick_win_gaps.append({
                "existing_page_url": url,
                "gap_within_page": str(g.get("gap_within_page", ""))[:400],
                "fix": str(g.get("fix", ""))[:600],
                "effort": _norm_effort(g.get("effort")),
            })
        quick_win_gaps = quick_win_gaps[:8]

        # Priority sort: high > medium > low
        order = {"high": 0, "medium": 1, "low": 2}
        ai_citation_gaps.sort(key=lambda g: order.get(g["priority"], 9))
        click_worthy_gaps.sort(key=lambda g: order.get(g["priority"], 9))

        logger.info(
            "Strategic gaps generated",
            ai_citation=len(ai_citation_gaps),
            click_worthy=len(click_worthy_gaps),
            quick_wins=len(quick_win_gaps),
            model=settings.model_premium,
        )
        return {
            "summary": str(result.get("summary", ""))[:600],
            "ai_citation_gaps": ai_citation_gaps,
            "click_worthy_gaps": click_worthy_gaps,
            "quick_win_gaps": quick_win_gaps,
        }

    # ------------------------------------------------------------------

    def _industry_block(
        self,
        business_model: str | None,
        industry_vertical: str | None,
        entity_type: str | None,
        ai_search_query_types: list[str] | None,
        ai_protected_query_types: list[str] | None,
    ) -> str:
        lines = [
            "Business profile:",
            f"- Business model: {business_model or 'unknown'}",
            f"- Industry: {industry_vertical or 'unknown'}",
            f"- Schema.org entity type: {entity_type or 'unknown'}",
        ]
        if ai_search_query_types:
            lines.append("- AI-Overview-triggering query patterns in this industry:")
            lines.extend(f"    • {q}" for q in ai_search_query_types[:6])
        if ai_protected_query_types:
            lines.append("- Click-safe query patterns AI cannot fully answer:")
            lines.extend(f"    • {q}" for q in ai_protected_query_types[:6])
        return "\n".join(lines)

    def _zones_block(self, zones: list[dict]) -> str:
        if not zones:
            return "(no topical zones available — base recommendations on industry alone)"
        lines = []
        for z in zones[:30]:
            tag = f"Zone {z.get('zone') or '?'}"
            cit = z.get("citability_potential") or "?"
            cov = z.get("coverage_score", 0)
            lines.append(f"- {z.get('topic_name', '?')}: {tag}, citability={cit}, coverage={cov}/100")
        return "\n".join(lines)

    def _pages_block(self, pages: list[dict]) -> str:
        if not pages:
            return "(no pages crawled)"
        # Cap to keep prompt small; favour pages with titles
        lines = []
        for p in pages[:60]:
            url = p.get("url") or ""
            title = (p.get("title") or "(untitled)").strip()[:90]
            cls = p.get("page_classification") or "?"
            lines.append(f"- [{cls}] {title} — {url}")
        if len(pages) > 60:
            lines.append(f"... and {len(pages) - 60} more pages")
        return "\n".join(lines)
