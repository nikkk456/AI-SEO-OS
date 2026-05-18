"""
SEO Strategy Engine — Phase 3 Sprint 4 (plain Python orchestration).

Synthesises signals from all three Phase 3 engines into a prioritised
action plan.  One GPT-4o-mini call across the entire site.

LangGraph upgrade is scheduled for Sprint 6.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from infrastructure.llm.openai_client import OpenAIClient
from core.logging import get_logger

logger = get_logger(__name__)

# How many items from each source to include in the LLM context
MAX_AUTHORITY_ITEMS = 5
MAX_GAP_ITEMS = 10
MAX_LINK_ITEMS = 5

STRATEGY_SYSTEM = """You are a senior SEO strategist.
Given signals from topical authority analysis, content gap detection, and internal link analysis,
produce a prioritised action plan for improving the website's organic search performance.

Return ONLY valid JSON — no markdown, no extra text:
{
  "strategic_summary": "2–3 sentence executive summary of the SEO situation",
  "focus_areas": ["area1", "area2", "area3"],
  "priority_actions": [
    {
      "action": "concise action title",
      "type": "content_gap|internal_link|authority|funnel|refresh",
      "priority": "critical|high|medium|low",
      "reason": "1–2 sentence business justification",
      "payload": {}
    }
  ]
}

Rules:
- Return 8–15 priority_actions
- Order by priority (critical first)
- type must match one of the enum values exactly
- payload can hold any structured metadata relevant to the action"""


class SeoStrategyEngine:
    """Combine authority, gap, and link signals into a prioritised SEO strategy."""

    def __init__(self):
        self.llm = OpenAIClient()

    def generate(
        self,
        session: Session,
        website_id: uuid.UUID,
        business_context: str,
    ) -> dict:
        """
        Generate SEO strategy recommendations.

        Returns a dict with keys:
            strategic_summary, focus_areas, priority_actions (list of dicts)
        """
        context = self._build_context(session, website_id)

        prompt = f"""Website analysis summary
========================
Business context: {business_context}

{context}

Based on the above signals, produce a prioritised SEO action plan."""

        try:
            result = self.llm.chat_json(prompt, system=STRATEGY_SYSTEM)
            # Validate minimal structure
            if not isinstance(result.get("priority_actions"), list):
                raise ValueError("LLM response missing priority_actions list")
            return result
        except Exception as exc:
            logger.error("Strategy LLM call failed", error=str(exc), website_id=str(website_id))
            return {
                "strategic_summary": "Strategy generation encountered an error.",
                "focus_areas": [],
                "priority_actions": [],
            }

    # ------------------------------------------------------------------
    # Context builder
    # ------------------------------------------------------------------

    def _build_context(self, session: Session, website_id: uuid.UUID) -> str:
        from core.database.models import (
            TopicalAuthorityScore,
            ContentGap,
            InternalLinkSuggestion,
            Page,
        )

        lines: list[str] = []

        # --- Topical authority ---
        scores = (
            session.query(TopicalAuthorityScore)
            .filter(TopicalAuthorityScore.website_id == website_id)
            .order_by(TopicalAuthorityScore.overall_score)          # weakest first
            .limit(MAX_AUTHORITY_ITEMS)
            .all()
        )
        if scores:
            lines.append("TOPICAL AUTHORITY (weakest topics):")
            for s in scores:
                missing = ", ".join((s.missing_subtopics or [])[:3])
                lines.append(
                    f"  • {s.topic_name}: overall={s.overall_score:.0f}/100, "
                    f"coverage={s.coverage_score:.0f}, depth={s.depth_score:.0f} | "
                    f"missing: {missing or 'none'}"
                )

        # --- Content gaps ---
        gaps = (
            session.query(ContentGap)
            .filter(
                ContentGap.website_id == website_id,
                ContentGap.is_addressed.is_(False),
            )
            .order_by(ContentGap.created_at.desc())
            .limit(MAX_GAP_ITEMS)
            .all()
        )
        if gaps:
            lines.append("\nCONTENT GAPS (top priority unaddressed):")
            for g in gaps:
                sub = f"/{g.subtopic}" if g.subtopic else ""
                lines.append(
                    f"  • [{g.priority}] {g.topic}{sub} | "
                    f"{g.gap_type} | {g.funnel_stage} | {g.intent}"
                )

        # --- Internal link opportunities ---
        # Join through pages to filter by website
        link_rows = (
            session.query(InternalLinkSuggestion, Page)
            .join(Page, InternalLinkSuggestion.source_page_id == Page.id)
            .filter(
                Page.website_id == website_id,
                InternalLinkSuggestion.status == "pending",
            )
            .order_by(InternalLinkSuggestion.relevance_score.desc())
            .limit(MAX_LINK_ITEMS)
            .all()
        )
        if link_rows:
            lines.append("\nINTERNAL LINK OPPORTUNITIES (highest relevance):")
            for suggestion, src_page in link_rows:
                lines.append(
                    f"  • {src_page.url} → (relevance {suggestion.relevance_score:.2f}) "
                    f"anchor: '{suggestion.anchor_text[:40]}'"
                )

        return "\n".join(lines)
