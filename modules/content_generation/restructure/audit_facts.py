"""
Stage 1c — Audit Facts.

No computation. Reads the deterministic audit columns already persisted on the Page
by ``AIReadinessEngine`` (the rule-based, zero-cost pass) and turns them into
ground-truth statements for the fix-evaluation prompt. These are facts, not
suggestions ("No FAQ section found"), and they are the SAME signals Stage 5 will
re-check after generation.
"""

from __future__ import annotations


def collect_audit_facts(page) -> dict:
    """Return {facts: [str], raw: {...}} from the page's persisted audit columns."""
    schema_types = page.schema_types_found or []
    raw = {
        "has_h1":                  bool(page.has_h1),
        "has_answer_first_format": bool(page.has_answer_first_format),
        "has_faq_section":         bool(page.has_faq_section),
        "has_faq_schema":          bool(page.has_faq_schema),
        "question_headings_count": page.question_headings_count or 0,
        "has_author_byline":       bool(page.has_author_byline),
        "has_table":               bool(page.has_table),
        "has_numbered_list":       bool(page.has_numbered_list),
        "has_original_data":       bool(page.has_original_data),
        "avg_section_word_count":  page.avg_section_word_count or 0,
        "schema_types_found":      schema_types,
        "outbound_authority_links": page.outbound_authority_links or 0,
        "meta_description_length": len(page.meta_description or ""),
        "published_date":          page.published_date,
        "last_modified_date":      page.last_modified_date,
        "citability_score":        page.citability_score or 0,
        "citability_band":         page.citability_band,
        "citability_breakdown":    page.citability_breakdown or {},
        "citability_profile":      page.citability_profile,
    }

    facts: list[str] = []
    facts.append("H1 present." if raw["has_h1"] else "No H1 found.")
    facts.append(
        "Answer-first opening present." if raw["has_answer_first_format"]
        else "No answer-first opening (page does not directly answer its query up top)."
    )
    facts.append(
        "FAQ section present." if raw["has_faq_section"] else "No FAQ section found."
    )
    facts.append(
        f"Schema present: {', '.join(schema_types)}." if schema_types
        else "No structured schema (JSON-LD) found."
    )
    facts.append(
        f"{raw['question_headings_count']} question-format heading(s)."
        if raw["question_headings_count"] else "No question-format headings."
    )
    facts.append(
        "Author byline present." if raw["has_author_byline"] else "No author signal found."
    )
    facts.append(
        "Comparison table / list present." if (raw["has_table"] or raw["has_numbered_list"])
        else "No comparison table or structured list."
    )
    facts.append(
        "Original data / statistics detected." if raw["has_original_data"]
        else "No original data or statistics detected."
    )
    facts.append(
        f"{raw['outbound_authority_links']} outbound authority link(s) (Wikipedia/.gov/.edu)."
        if raw["outbound_authority_links"]
        else "No outbound links to authoritative sources (Wikipedia/.gov/.edu)."
    )
    meta_len = raw["meta_description_length"]
    facts.append(
        f"Meta description present ({meta_len} chars)." if meta_len
        else "No meta description."
    )
    facts.append(
        f"Freshness date detectable (published: {raw['published_date'] or '—'}, "
        f"modified: {raw['last_modified_date'] or '—'})."
        if (raw["published_date"] or raw["last_modified_date"])
        else "No machine-readable published/modified date."
    )
    facts.append(f"Current citability score: {raw['citability_score']}/100 ({raw['citability_band'] or 'unscored'}).")

    return {"facts": facts, "raw": raw}


def format_for_prompt(audit: dict) -> str:
    """Render audit facts as a bulleted ground-truth block."""
    return "\n".join(f"  - {f}" for f in (audit.get("facts") or [])) or "  (no audit data)"
