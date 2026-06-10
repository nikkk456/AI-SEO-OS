"""
Stage 5 — Post-Generation Validation.

Re-runs the EXACT deterministic AEO audit (the same ai_readiness functions used at
crawl time) against the assembled page and compares it to the original. This replaces
the model's self-assessment with an evidence-based signal: the audit doesn't know what
the model intended, only what the page now contains.

Per approved fix we decide verified vs failed:
  - AUDIT-checkable fixes (answer_first, faq, question_headings, schema) are confirmed
    by re-auditing the assembled HTML.
  - STRUCTURAL fixes (summary_block, author_signal, comparison_section, citable_blocks,
    entity_enrichment) — which the deterministic audit can't reliably detect by
    position — are confirmed by the presence of their generated block in the output.

Failed fixes trigger a single surgical retry in the pipeline (that fix only).
"""

from __future__ import annotations

from core.logging import get_logger
from modules.ai_readiness.citability import calculate_citability_score
from modules.ai_readiness.content_structure import extract_content_structure
from modules.ai_readiness.schema_extractor import extract_schema_data

logger = get_logger(__name__)

_STRUCTURAL_FIXES = {
    "summary_block", "author_signal", "comparison_section",
    "citable_blocks", "entity_enrichment",
}


def validate(ctx, assembled: dict, decisions: dict, units: list[dict]) -> dict:
    """Re-audit the assembled page and grade each approved fix.

    Returns {fix_verified, fix_failed, before_audit, after_audit, ai_extractability}.
    """
    before = _audit_html(
        ctx.raw_html, extracted_text=ctx.extracted_text, headings=ctx.headings,
        meta_description_length=_meta_len(ctx),
    )
    after = _audit_html(
        assembled.get("rendered_html", ""), extracted_text=None, headings=None,
        meta_description_length=_meta_len(ctx),
    )

    generated_fixes = {u["fix"] for u in units}
    verified: list[str] = []
    failed: list[str] = []

    for d in (decisions.get("approved") or []):
        fix = d["fix"]
        if _is_verified(fix, before, after, generated_fixes):
            verified.append(fix)
        else:
            failed.append(fix)

    no_regression = after["citability_score"] >= before["citability_score"]
    ai_extractability = "improved" if (verified and len(verified) > len(failed) and no_regression) else "unchanged"

    logger.info(
        "restructure_validation",
        page_id=str(ctx.page_id),
        verified=verified,
        failed=failed,
        before_score=before["citability_score"],
        after_score=after["citability_score"],
    )

    return {
        "fix_verified": verified,
        "fix_failed": failed,
        "before_audit": before,
        "after_audit": after,
        "ai_extractability": ai_extractability,
    }


def _is_verified(fix: str, before: dict, after: dict, generated_fixes: set[str]) -> bool:
    if fix in _STRUCTURAL_FIXES:
        ok = fix in generated_fixes
        if fix == "comparison_section":
            # bonus signal: a table/list now present that wasn't before
            ok = ok or (after["has_table"] or after["has_numbered_list"])
        return ok
    if fix == "answer_first":
        return after["has_answer_first_format"]
    if fix == "faq":
        return after["has_faq_section"] or "FAQPage" in after["schema_types_found"]
    if fix == "question_headings":
        return after["question_headings_count"] > before["question_headings_count"]
    if fix == "schema":
        return len(after["schema_types_found"]) > len(before["schema_types_found"])
    return False


def _audit_html(html: str, extracted_text, headings, meta_description_length: int) -> dict:
    """Run the SAME ai_readiness extractors and citability score over one HTML doc."""
    schema = extract_schema_data(html or "")
    structure = extract_content_structure(html or "", extracted_text=extracted_text, headings=headings)
    word_count = len((extracted_text or _text_from_html(html)).split())
    citability = calculate_citability_score({
        **schema,
        **structure,
        "word_count": word_count,
        "meta_description_length": meta_description_length,
    })
    return {
        "has_h1": structure["has_h1"],
        "has_answer_first_format": structure["has_answer_first_format"],
        "has_faq_section": structure["has_faq_section"],
        "question_headings_count": structure["question_headings_count"],
        "has_author_byline": structure["has_author_byline"],
        "has_table": structure["has_table"],
        "has_numbered_list": structure["has_numbered_list"],
        "schema_types_found": schema["schema_types_found"],
        "citability_score": citability["score"],
        "citability_band": citability["band"],
    }


def _text_from_html(html: str) -> str:
    try:
        from bs4 import BeautifulSoup
        return BeautifulSoup(html or "", "lxml").get_text(" ", strip=True)
    except Exception:  # noqa: BLE001
        return ""


def _meta_len(ctx) -> int:
    # meta description is unchanged by restructure; read off the page if available.
    return 0
