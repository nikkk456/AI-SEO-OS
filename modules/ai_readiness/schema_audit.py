"""
Schema Audit Report (spec Module 13.1) and per-page schema recommendation
(used by 13.1 priority list and 5.2 fix instructions). Rule-based, zero API cost.

Operates on lightweight page dicts (already-extracted AI-readiness fields), so it
can run off DB rows without re-parsing HTML.
"""

from __future__ import annotations


def recommend_schema_for_page(page: dict) -> list[str]:
    """Suggest the most relevant schema.org types for a page given its signals."""
    recs: list[str] = []
    classification = (page.get("page_classification") or "").lower()

    if page.get("has_faq_section") and not page.get("has_faq_schema"):
        recs.append("FAQPage")

    if not page.get("has_article_schema") and (page.get("word_count") or 0) > 500:
        if classification in ("blog", "article", "guide", "news"):
            recs.append("Article")
        elif page.get("has_numbered_list"):
            recs.append("HowTo")
        else:
            recs.append("Article")

    if classification in ("product", "pricing") and not page.get("has_product_schema"):
        recs.append("Product")
    if classification == "homepage" and not page.get("has_organization_schema"):
        recs.append("Organization")

    # De-dupe, preserve order
    seen: set[str] = set()
    return [r for r in recs if not (r in seen or seen.add(r))]


def generate_schema_audit_report(pages: list[dict]) -> dict:
    """
    Site-wide schema coverage report (spec 13.1).

    `pages` items should carry: url, page_classification, word_count,
    schema_types_found (list), has_faq_schema, has_faq_section,
    has_article_schema, schema_errors (list), citability_score.
    """
    total = len(pages)
    if total == 0:
        return {
            "summary": {
                "total_pages": 0,
                "pages_with_valid_schema": 0,
                "pages_needing_faq_schema": 0,
                "pages_needing_article_schema": 0,
                "schema_coverage_percent": 0,
            },
            "pages_with_schema_errors": [],
            "priority_pages_to_fix": [],
        }

    with_schema = [p for p in pages if p.get("schema_types_found")]

    pages_with_errors = [
        {"url": p.get("url"), "errors": p.get("schema_errors")}
        for p in pages
        if p.get("schema_errors")
    ]

    # Highest-potential pages with no schema at all, richest content first.
    no_schema_pages = [
        p for p in pages
        if not p.get("schema_types_found") and (p.get("word_count") or 0) > 500
    ]
    no_schema_pages.sort(key=lambda p: (p.get("citability_score") or 0), reverse=True)
    priority = [
        {
            "url": p.get("url"),
            "page_classification": p.get("page_classification"),
            "citability_score": p.get("citability_score"),
            "recommended_schema": recommend_schema_for_page(p),
            "schema_code_available": True,
        }
        for p in no_schema_pages[:10]
    ]

    return {
        "summary": {
            "total_pages": total,
            "pages_with_valid_schema": len(with_schema),
            "pages_needing_faq_schema": sum(
                1 for p in pages if not p.get("has_faq_schema") and p.get("has_faq_section")
            ),
            "pages_needing_article_schema": sum(
                1 for p in pages
                if not p.get("has_article_schema") and (p.get("word_count") or 0) > 500
            ),
            "schema_coverage_percent": round((len(with_schema) / total) * 100),
        },
        "pages_with_schema_errors": pages_with_errors,
        "priority_pages_to_fix": priority,
    }
