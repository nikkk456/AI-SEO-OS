"""
Shared constants + output validators for the restructure pipeline.

These were the validation helpers of the original single-call engine, lifted here
so every stage (understanding, fix evaluation, generation, assembly) shares ONE
definition of the fix keys, section types, enums and normalizers — no drift.
"""

from __future__ import annotations

# Potential AEO fixes the strategist evaluates. Every one must EARN its place.
# The last four exist because they are SCORED citability signals — the audit told
# the user to fix them, so the restructure must be able to deliver them.
FIX_KEYS = {
    "answer_first",
    "faq",
    "question_headings",
    "citable_blocks",
    "entity_enrichment",
    "author_signal",
    "schema",
    "comparison_section",
    "summary_block",
    "authority_links",
    "original_data",
    "meta_desc",
    "freshness",
}

# How each restructured section relates to the original content.
CHANGE_TYPES = {"preserved", "modified", "new", "reordered"}

VALID_SECTION_TYPES = {"introduction", "heading_section", "faq", "conclusion", "schema_note"}

PAGE_TYPES = {
    "homepage", "blog_listing", "blog_article", "feature_page", "pricing_page",
    "about_page", "contact_page", "documentation_page", "comparison_page",
    "category_page", "landing_page", "local_business_page", "other",
}
INTENTS = {
    "informational", "navigational", "transactional",
    "commercial_investigation", "content_discovery", "support_documentation",
}
QUALITY = {"poor", "fair", "good", "excellent"}


def _pick(val, allowed: set[str], fallback: str) -> str:
    v = str(val or "").strip().lower()
    return v if v in allowed else fallback


def validate_analysis(raw: dict) -> dict:
    """Normalize the Stage 1a page-understanding output."""
    raw = raw or {}
    return {
        "page_type":                  _pick(raw.get("page_type"), PAGE_TYPES, "other"),
        "primary_intent":             _pick(raw.get("primary_intent"), INTENTS, "informational"),
        "primary_topic":              str(raw.get("primary_topic") or "")[:200] or None,
        "target_query":               str(raw.get("target_query") or "")[:200] or None,
        "content_quality":            _pick(raw.get("content_quality"), QUALITY, "fair"),
        "existing_structure_quality": _pick(raw.get("existing_structure_quality"), QUALITY, "fair"),
    }


def validate_changes(raw: list, with_status: bool) -> list[dict]:
    """Filter recommended/skipped fix rows to valid FIX_KEYS; normalize status."""
    out = []
    for c in raw or []:
        if not isinstance(c, dict):
            continue
        fix = str(c.get("fix") or "").strip().lower()
        if fix not in FIX_KEYS:
            continue
        row = {"fix": fix, "reason": str(c.get("reason") or "")[:400]}
        if with_status:
            status = str(c.get("status") or "").strip().lower()
            row["status"] = status if status in {"apply", "optional"} else "optional"
        # scoreboard stakes (additive, frontend shows "+N pts" / "forfeits N pts")
        if isinstance(c.get("points_at_stake"), int):
            row["points_at_stake"] = c["points_at_stake"]
        if c.get("escalated"):
            row["escalated"] = True
        out.append(row)
    return out


def validate_impact(raw: dict) -> dict:
    raw = raw or {}
    return {
        "ai_extractability":  _pick(raw.get("ai_extractability"), {"improved", "unchanged"}, "unchanged"),
        "seo_risk":           _pick(raw.get("seo_risk"), {"none", "low", "medium", "high"}, "none"),
        "citation_potential": _pick(raw.get("citation_potential"), {"higher", "unchanged"}, "unchanged"),
        "effort":             _pick(raw.get("effort"), {"low", "medium", "high"}, "low"),
        "summary":            str(raw.get("summary") or "")[:300] or None,
    }


def validate_section(s: dict) -> dict | None:
    """Normalize a single restructured section. Returns None for non-dict input."""
    if not isinstance(s, dict):
        return None
    stype = s.get("type", "heading_section")
    if stype not in VALID_SECTION_TYPES:
        stype = "heading_section"
    ctype = str(s.get("change_type") or "preserved").strip().lower()
    if ctype not in CHANGE_TYPES:
        ctype = "preserved"
    items = None
    if stype == "faq":
        items = []
        seen_questions: set[str] = set()
        for i in (s.get("items") or []):
            if not isinstance(i, dict):
                continue
            question = str(i.get("question", ""))[:400]
            # PAA feeds often repeat near-identical questions — dedupe.
            key = "".join(ch for ch in question.lower() if ch.isalnum())
            if not key or key in seen_questions:
                continue
            seen_questions.add(key)
            items.append({
                "question": question,
                "answer":   str(i.get("answer", ""))[:800],
            })
        items = items[:10]
    return {
        "type":        stype,
        "heading":     str(s.get("heading") or "")[:256] or None,
        "content":     str(s.get("content") or "")[:8000] or None,
        "items":       items,
        "change_type": ctype,
        "change_note": str(s.get("change_note") or "")[:400] or None,
    }


def validate_sections(raw: list) -> list[dict]:
    cleaned = []
    for s in raw or []:
        v = validate_section(s)
        if v is not None:
            cleaned.append(v)
    return cleaned


def estimate_word_count(sections: list[dict]) -> int:
    total = 0
    for s in sections:
        if s.get("content"):
            total += len(s["content"].split())
        for item in (s.get("items") or []):
            total += len(item.get("question", "").split())
            total += len(item.get("answer", "").split())
    return total
