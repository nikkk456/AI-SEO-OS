"""
Stage 1 — Context Assembly (orchestration of 1a–1d).

Gathers everything the pipeline needs before any fix decision is made:

  1a understanding  → page_analysis (incl. target_query)
  1b outline        → cached ordered section outline
  1c audit_facts    → deterministic ground truths off the Page
  1d competitor     → live citation gap for the target_query (graceful)

Nothing here decides fixes or generates content — that is Stage 2+.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from urllib.parse import urlparse

from core.logging import get_logger

from . import audit_facts as audit_facts_mod
from . import competitor as competitor_mod
from .outline import get_or_build_outline
from .understanding import understand_page

logger = get_logger(__name__)


@dataclass
class RestructureContext:
    page_id: uuid.UUID
    page_title: str
    page_url: str
    raw_html: str
    extracted_text: str
    headings: dict | None
    current_citability_score: int

    page_analysis: dict
    outline: list[dict]
    audit: dict                       # {facts: [...], raw: {...}}
    competitor: dict | None           # competitor context or None (degraded)

    # business context (passed through to Stage 2)
    business_model: str = ""
    target_audience: str = ""
    core_offers: str = ""
    eeat_band: str = "unknown"
    meta_description: str = ""
    brand_name: str = ""

    fix_plan: dict = field(default_factory=dict)

    @property
    def target_query(self) -> str | None:
        return (self.page_analysis or {}).get("target_query")


def assemble_context(db, page_id: uuid.UUID) -> RestructureContext:
    """Run Stage 1 end-to-end and return the locked context object."""
    from core.database.models.page import Page
    from core.database.models.business_understanding import BusinessUnderstanding
    from core.database.models.eeat_score import EEATScore

    page = db.query(Page).filter(Page.id == page_id).first()
    if not page:
        raise ValueError(f"Page {page_id} not found")

    original_text = page.extracted_text or page.title or ""
    if not original_text.strip():
        raise ValueError("Page has no extractable content to restructure")

    bu = (
        db.query(BusinessUnderstanding)
        .filter(BusinessUnderstanding.website_id == page.website_id)
        .first()
    )
    eeat = (
        db.query(EEATScore)
        .filter(EEATScore.website_id == page.website_id)
        .first()
    )

    # 1a — understanding (yields target_query)
    page_analysis = understand_page(
        page_title=page.title or page.url,
        page_url=page.url,
        headings=page.headings,
        content_sample=original_text,
        business_model=bu.business_model if bu else "",
        target_audience=bu.target_audience if bu else "",
    )

    # 1b — outline (cached)
    outline = get_or_build_outline(db, page)

    # 1c — audit facts (deterministic, off the Page columns)
    audit = audit_facts_mod.collect_audit_facts(page)

    # 1d — competitor citations for the target query (graceful; never raises)
    competitor = competitor_mod.fetch_competitor_context(
        page_analysis.get("target_query") or "",
        page_summary=_page_summary(page, outline),
    )

    logger.info(
        "restructure_context_assembled",
        page_id=str(page_id),
        page_type=page_analysis.get("page_type"),
        target_query=page_analysis.get("target_query"),
        outline_sections=len(outline),
        competitor=bool(competitor),
    )

    return RestructureContext(
        page_id=page_id,
        page_title=page.title or page.url,
        page_url=page.url,
        raw_html=page.raw_html or "",
        extracted_text=original_text,
        headings=page.headings,
        current_citability_score=page.citability_score or 0,
        page_analysis=page_analysis,
        outline=outline,
        audit=audit,
        competitor=competitor,
        business_model=bu.business_model if bu else "",
        target_audience=bu.target_audience if bu else "",
        core_offers=", ".join((bu.core_offers or [])[:3]) if bu else "",
        eeat_band=eeat.band if eeat else "unknown",
        meta_description=page.meta_description or "",
        brand_name=_brand_name(page.url or "", page.title or ""),
        fix_plan=page.citability_fix_plan or {},
    )


def _brand_name(url: str, title: str) -> str:
    """The site's own brand name — generation must never showcase rivals over it.

    Prefer the brand as it's cased in the page title (e.g. 'CricFight' from
    '… | CricFight'); fall back to the registrable domain label ('cricfight').
    """
    host = (urlparse(url).hostname or "").lower().removeprefix("www.")
    label = host.split(".")[0] if host else ""
    if label and title:
        for word in title.replace("|", " ").replace("-", " ").split():
            word = word.strip(".,!?:;()\"'")
            if word.lower() == label:
                return word
    return label.capitalize() if label else ""


def _page_summary(page, outline: list[dict]) -> str:
    """A short summary of THIS page for the competitor gap diff."""
    parts: list[str] = []
    if page.first_paragraph_text:
        parts.append(page.first_paragraph_text)
    headings = [s["heading"] for s in outline[:8] if s.get("heading")]
    if headings:
        parts.append("Sections: " + "; ".join(headings))
    return " | ".join(parts)[:1500]
