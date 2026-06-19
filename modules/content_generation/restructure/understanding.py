"""
Stage 1a — Page Understanding.

A cheap, focused classification pass (model_structured) that determines what the
page is and, critically, its ``target_query`` — which Stage 1d needs to fetch
competitor citations. Stage 2 consumes this as locked input rather than
re-deriving it.

This is the only generation that happens inside Stage 1; everything else in
context assembly is data collection.
"""

from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

from .validators import validate_analysis

logger = get_logger(__name__)

_SYSTEM = """You are a senior SEO strategist classifying a webpage for an AI-citation audit.

Determine what the page IS and the single query it should be cited for. Do not
recommend changes — only classify. Judge each page on its own merits; a blog article
is not a homepage.

Return ONLY valid JSON:
{
  "page_type": "homepage | blog_listing | blog_article | feature_page | pricing_page | about_page | contact_page | documentation_page | comparison_page | category_page | landing_page | local_business_page | other",
  "primary_intent": "informational | navigational | transactional | commercial_investigation | content_discovery | support_documentation",
  "primary_topic": "the single core topic the page covers",
  "target_query": "the main search query this page should rank for / answer",
  "content_quality": "poor | fair | good | excellent",
  "existing_structure_quality": "poor | fair | good | excellent"
}"""


def understand_page(
    *,
    page_title: str,
    page_url: str,
    headings: dict | None,
    content_sample: str,
    business_model: str = "",
    target_audience: str = "",
) -> dict:
    """Classify the page → validated page_analysis dict (always returns a valid shape)."""
    heading_lines = _format_headings(headings)
    prompt = f"""Classify this webpage.

PAGE:
  Title: {page_title}
  URL: {page_url}

HEADINGS:
{heading_lines}

BUSINESS CONTEXT:
  Business model: {business_model or 'unknown'}
  Target audience: {target_audience or 'unknown'}

CONTENT SAMPLE (opening of the page):
{content_sample[:3000]}

Return ONLY the JSON object."""

    try:
        llm = OpenAIClient()
        raw = llm.chat_json(prompt, system=_SYSTEM, model=settings.model_structured)
    except Exception as exc:  # noqa: BLE001 — never let classification crash the run
        logger.warning("understanding_failed", page_url=page_url, error=str(exc))
        raw = {}
    return validate_analysis(raw)


def _format_headings(headings: dict | None) -> str:
    if not headings:
        return "  (none captured)"
    lines: list[str] = []
    for level in ("h1", "h2", "h3"):
        for h in (headings.get(level) or [])[:20]:
            lines.append(f"  {level}: {h}")
    return "\n".join(lines) or "  (none captured)"
