"""
AI Citability Score (spec Module 5.1).

Rule-based, zero-API-cost score out of 100 that predicts how likely a page is to be
cited by AI answer engines. Operates purely on signals already extracted by the
crawler + schema/structure analysis. No LLM call.

Input `page_data` is expected to contain (all optional, safely defaulted):
    has_answer_first_format, first_paragraph_word_count,
    has_faq_schema, has_article_schema, has_howto_schema,
    question_headings_count, avg_section_word_count, word_count,
    has_author_byline, outbound_authority_links, last_modified_date,
    has_original_data, meta_description_length
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from core.logging import get_logger

logger = get_logger(__name__)


def _parse_date(value) -> datetime | None:
    """Parse a date from a datetime, ISO string, or common date string."""
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    text = str(value).strip()
    # ISO 8601 (handles "...Z" and offsets) covers most meta-tag dates.
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00"))
    except (ValueError, TypeError):
        pass
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%d-%m-%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(text[:10], fmt)
        except (ValueError, TypeError):
            continue
    return None


def calculate_citability_score(page_data: dict) -> dict:
    """
    Compute the AI Citability Score (0-100) with a per-signal breakdown and band.

    Returns {score, band, breakdown}.
    """
    score = 0
    breakdown: dict[str, int] = {}

    # Answer-first format (15 pts)
    if page_data.get("has_answer_first_format") and page_data.get("first_paragraph_word_count", 0) >= 20:
        breakdown["answer_first"] = 15
    else:
        breakdown["answer_first"] = 0

    # FAQ schema (15 pts)
    breakdown["faq_schema"] = 15 if page_data.get("has_faq_schema") else 0

    # Article / HowTo schema (10 pts)
    breakdown["content_schema"] = (
        10 if (page_data.get("has_article_schema") or page_data.get("has_howto_schema")) else 0
    )

    # Question-format headings (10 / 5 / 0)
    qh = page_data.get("question_headings_count", 0)
    breakdown["question_headings"] = 10 if qh >= 2 else 5 if qh == 1 else 0

    # Citable blocks — avg section word count (10 / 5 / 0)
    avg_section = page_data.get("avg_section_word_count")
    if avg_section is None:
        breakdown["citable_blocks"] = 0
    elif avg_section <= 400:
        breakdown["citable_blocks"] = 10
    elif avg_section <= 600:
        breakdown["citable_blocks"] = 5
    else:
        breakdown["citable_blocks"] = 0

    # Word count optimal range 600–2500 (5 pts)
    wc = page_data.get("word_count", 0) or 0
    breakdown["word_count"] = 5 if 600 <= wc <= 2500 else 0

    # Author byline (10 pts)
    breakdown["author"] = 10 if page_data.get("has_author_byline") else 0

    # External authority links (5 pts)
    breakdown["authority_links"] = 5 if page_data.get("outbound_authority_links", 0) >= 2 else 0

    # Content freshness — modified within 12 months (5 pts)
    modified = _parse_date(page_data.get("last_modified_date"))
    if modified is not None:
        if modified.tzinfo is None:
            modified = modified.replace(tzinfo=timezone.utc)
        twelve_months_ago = datetime.now(timezone.utc) - timedelta(days=365)
        breakdown["freshness"] = 5 if modified > twelve_months_ago else 0
    else:
        breakdown["freshness"] = 0

    # Original data detected (10 pts)
    breakdown["original_data"] = 10 if page_data.get("has_original_data") else 0

    # Meta description completeness 140–160 chars (5 pts)
    meta_len = page_data.get("meta_description_length", 0) or 0
    breakdown["meta_desc"] = 5 if 140 <= meta_len <= 160 else 0

    score = sum(breakdown.values())

    band = (
        "highly_citable" if score >= 80
        else "partially_citable" if score >= 55
        else "needs_work" if score >= 30
        else "not_ai_ready"
    )

    return {"score": score, "band": band, "breakdown": breakdown}
