"""
Stage 5 — Post-Generation Validation.

Re-runs the EXACT deterministic AEO audit (the same ai_readiness functions used at
crawl time) against the assembled page and compares it to the original. This replaces
the model's self-assessment with an evidence-based signal: the audit doesn't know what
the model intended, only what the page now contains.

Both audits run on the page's REAL profile (and the same freshness rule the site was
scored with), so the before score matches what the user sees and the after score is
the number their page would re-audit to.

Per approved fix we decide verified vs failed:
  - SCORED fixes (mapped to rubric signals via the scoreboard) are verified by their
    signal's earned points increasing — the same judge that grades the user's page.
  - UNSCORED structural fixes (summary_block, entity_enrichment) are confirmed by the
    presence of their generated block in the output.

Failed fixes trigger a single surgical retry in the pipeline (that fix only).
"""

from __future__ import annotations

from core.logging import get_logger
from modules.ai_readiness.citability import calculate_citability_score
from modules.ai_readiness.content_structure import extract_content_structure
from modules.ai_readiness.schema_extractor import extract_schema_data

from .scoreboard import FIX_SIGNALS

logger = get_logger(__name__)

# Fixes with no rubric signal — verified by block presence, not by points.
_PRESENCE_FIXES = {"summary_block", "entity_enrichment"}


def validate(ctx, assembled: dict, decisions: dict, units: list[dict]) -> dict:
    """Re-audit the assembled page and grade each approved fix.

    Returns {fix_verified, fix_failed, before_audit, after_audit, ai_extractability}.
    """
    audit_raw = (ctx.audit or {}).get("raw") or {}
    profile = audit_raw.get("citability_profile") or "informational"
    if profile == "excluded":
        # Excluded pages return score=None — fall back to the article rubric so the
        # before/after delta stays a usable number.
        profile = "informational"
    # Mirror the site-level rule the page was originally scored with: if freshness
    # was redistributed away, keep it out of both audits here too.
    breakdown = audit_raw.get("citability_breakdown") or {}
    freshness_detectable = ("freshness" in breakdown) if breakdown else True

    before_meta_len = len(ctx.meta_description or "")
    after_meta_len = len(assembled.get("meta_description") or "") or before_meta_len

    before_schema, before_structure, before_wc = _extract(
        ctx.raw_html, extracted_text=ctx.extracted_text, headings=ctx.headings
    )
    after_schema, after_structure, after_wc = _extract(
        assembled.get("rendered_html", ""), extracted_text=None, headings=None
    )
    # PARITY: the before-audit sees the full original page (head metas, byline
    # markup, existing JSON-LD); the after render is body-only. Page-level signals
    # the restructure PRESERVES (it never strips authorship, dates, or existing
    # schema) must carry over, or the after score drops for losses that won't
    # happen on the real published page.
    _inherit_preserved_signals(after_schema, after_structure, before_schema, before_structure)

    before = _score(before_schema, before_structure, before_wc, before_meta_len,
                    profile, freshness_detectable)
    after = _score(after_schema, after_structure, after_wc, after_meta_len,
                   profile, freshness_detectable)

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


def _signal_points(audit: dict, signals) -> int:
    return sum(int((audit.get("citability_breakdown") or {}).get(s) or 0) for s in signals)


def _is_verified(fix: str, before: dict, after: dict, generated_fixes: set[str]) -> bool:
    if fix in _PRESENCE_FIXES:
        return fix in generated_fixes

    # Scored fixes: the rubric is the judge — verified iff the fix's signals earn
    # more points after than before (the exact delta the user's score would gain).
    signals = FIX_SIGNALS.get(fix)
    if signals:
        return _signal_points(after, signals) > _signal_points(before, signals)

    return fix in generated_fixes


def _extract(html: str, extracted_text, headings) -> tuple[dict, dict, int]:
    """Run the SAME ai_readiness extractors over one HTML doc."""
    schema = extract_schema_data(html or "")
    structure = extract_content_structure(html or "", extracted_text=extracted_text, headings=headings)
    # Freshness lives in meta tags OR JSON-LD — same coalescing as the engine.
    structure["published_date"] = (
        structure["published_date"] or schema.get("schema_date_published")
    )
    structure["last_modified_date"] = (
        structure["last_modified_date"] or schema.get("schema_date_modified")
    )
    word_count = len((extracted_text or _text_from_html(html)).split())
    return schema, structure, word_count


# Schema booleans the published page keeps regardless of what the restructure adds.
_SCHEMA_FLAGS = (
    "has_faq_schema", "has_article_schema", "has_howto_schema",
    "has_breadcrumb_schema", "has_product_schema", "has_organization_schema",
)


def _inherit_preserved_signals(
    after_schema: dict, after_structure: dict,
    before_schema: dict, before_structure: dict,
) -> None:
    """Carry page-level signals the restructure preserves into the after-audit."""
    # Authorship is page chrome, not a content section — preserved verbatim.
    after_structure["has_author_byline"] = (
        after_structure["has_author_byline"] or before_structure["has_author_byline"]
    )
    after_structure["author_name"] = (
        after_structure["author_name"] or before_structure["author_name"]
    )
    # Original meta/JSON-LD dates remain on the published page.
    after_structure["published_date"] = (
        after_structure["published_date"] or before_structure["published_date"]
    )
    after_structure["last_modified_date"] = (
        after_structure["last_modified_date"] or before_structure["last_modified_date"]
    )
    # Existing JSON-LD stays — the restructure only ADDS schema.
    after_schema["schema_types_found"] = sorted(
        set(after_schema["schema_types_found"]) | set(before_schema["schema_types_found"])
    )
    for flag in _SCHEMA_FLAGS:
        after_schema[flag] = after_schema[flag] or before_schema[flag]


def _score(
    schema: dict,
    structure: dict,
    word_count: int,
    meta_description_length: int,
    profile: str,
    freshness_detectable: bool,
) -> dict:
    citability = calculate_citability_score(
        {
            **schema,
            **structure,
            "word_count": word_count,
            "meta_description_length": meta_description_length,
        },
        profile=profile,
        freshness_detectable=freshness_detectable,
    )
    return {
        "has_h1": structure["has_h1"],
        "has_answer_first_format": structure["has_answer_first_format"],
        "has_faq_section": structure["has_faq_section"],
        "question_headings_count": structure["question_headings_count"],
        "has_author_byline": structure["has_author_byline"],
        "has_table": structure["has_table"],
        "has_numbered_list": structure["has_numbered_list"],
        "outbound_authority_links": structure["outbound_authority_links"],
        "has_original_data": structure["has_original_data"],
        "schema_types_found": schema["schema_types_found"],
        "citability_score": citability["score"],
        "citability_band": citability["band"],
        "citability_breakdown": citability["breakdown"],
        "citability_profile": citability["profile"],
    }


def _text_from_html(html: str) -> str:
    try:
        from bs4 import BeautifulSoup
        return BeautifulSoup(html or "", "lxml").get_text(" ", strip=True)
    except Exception:  # noqa: BLE001
        return ""
