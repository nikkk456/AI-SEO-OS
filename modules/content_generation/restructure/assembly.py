"""
Stage 4 — Deterministic Assembly + Schema (NO LLM).

Mechanically assembles the final restructured page from the original outline and the
Stage-3 generation units. Assembly by code (not LLM) is what guarantees preserved
sections are carried forward byte-for-byte — no transition "smoothing", no drift.

Produces three artifacts:
  - restructured_sections : the tagged section list the frontend already renders
  - rendered_html         : a minimal HTML render so Stage 5 can re-audit with the
                            SAME ai_readiness extractors (which take HTML)
  - schema_jsonld         : deterministic template-fill from the locked decisions
"""

from __future__ import annotations

import html as _html
import json
import re
from datetime import datetime, timezone

from core.logging import get_logger

from .outline import split_sections
from .validators import validate_section

logger = get_logger(__name__)

# Reading-order weight for inserted (new) blocks.
_TOP_ORDER = {"answer_first": 0, "summary_block": 1}
_END_ORDER = {
    "original_data": 0, "comparison_section": 1, "faq": 2,
    "author_signal": 3, "authority_links": 4,
}


def assemble(ctx, units: list[dict], decisions: dict) -> dict:
    """Assemble the restructured page.

    Returns {sections, rendered_html, schema_jsonld, meta_description}.
    """
    base = _base_sections(ctx)

    # meta units are page-level artifacts, not sections.
    meta_description = next(
        (u.get("text") for u in units if u.get("op") == "meta" and u.get("text")), None
    )

    modify_units = {u["target_section_idx"]: u for u in units
                    if u["op"] == "modify" and u["target_section_idx"] is not None}
    top_inserts = sorted(
        [u for u in units if u["op"] == "insert" and u["position"] == "top"],
        key=lambda u: _TOP_ORDER.get(u["fix"], 99),
    )
    end_inserts = sorted(
        [u for u in units if u["op"] == "insert" and u["position"] == "end"],
        key=lambda u: _END_ORDER.get(u["fix"], 99),
    )

    # 1) apply modifications in place
    for idx, unit in modify_units.items():
        if 0 <= idx < len(base):
            sec = dict(unit["section"])
            # carry the original heading/level if the modify unit didn't supply one
            sec["level"] = base[idx].get("level", 2)
            if not sec.get("heading"):
                sec["heading"] = base[idx].get("heading")
            base[idx] = sec

    # 2) top inserts (esp. answer_first) must become the FIRST paragraph so the
    #    deterministic audit sees them. Only step over a leading heading-only
    #    section (a bare H1 title) so the H1 stays first in reading order.
    if base and base[0].get("level", 0) <= 1 and not base[0].get("content"):
        insert_at = 1
    else:
        insert_at = 0
    assembled = base[:insert_at] + [_prep_insert(u) for u in top_inserts] + base[insert_at:]

    # 3) end inserts: before any trailing conclusion / byline / footer sections —
    #    a new FAQ or comparison appended AFTER "© … All rights reserved" reads
    #    broken to users and to answer engines.
    cut = len(assembled)
    while cut > 0 and (
        assembled[cut - 1].get("type") == "conclusion"
        or _is_trailer(assembled[cut - 1])
    ):
        cut -= 1
    assembled = assembled[:cut] + [_prep_insert(u) for u in end_inserts] + assembled[cut:]

    schema_jsonld = _build_schema(ctx, units, decisions)
    rendered_html = _render_html(assembled, schema_jsonld)
    sections = [s for s in (validate_section(_strip(a)) for a in assembled) if s]

    return {
        "sections": sections,
        "rendered_html": rendered_html,
        "schema_jsonld": schema_jsonld,
        "meta_description": meta_description,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Base sections from the original page
# ─────────────────────────────────────────────────────────────────────────────

def _base_sections(ctx) -> list[dict]:
    """Original page sections, every one tagged 'preserved'. Index-aligned to the outline."""
    raw = split_sections(ctx.raw_html or "")
    if not raw:
        return [{
            "type": "introduction", "heading": None, "level": 0,
            "content": (ctx.extracted_text or "")[:8000], "items": None,
            "change_type": "preserved", "change_note": None,
        }]
    base: list[dict] = []
    for s in raw:
        level = s.get("level", 0)
        base.append({
            "type": "introduction" if level == 0 else "heading_section",
            "heading": s.get("heading"),
            "level": level,
            "content": s.get("text") or None,
            "items": None,
            "change_type": "preserved",
            "change_note": None,
        })
    return base


def _prep_insert(unit: dict) -> dict:
    sec = dict(unit["section"])
    sec.setdefault("level", 2)
    return sec


# Trailing boilerplate sections (author bio, copyright, footer) — short blocks at
# the very end of the page that new content must be inserted ABOVE.
_TRAILER_RE = re.compile(
    r"^\s*(written by|about the author|made with)", re.IGNORECASE
)
_FOOTER_RE = re.compile(r"©|&copy;|all rights reserved", re.IGNORECASE)


def _is_trailer(sec: dict) -> bool:
    heading = (sec.get("heading") or "").strip()
    content = (sec.get("content") or "").strip()
    if not heading and not content:
        return True  # empty trailing section — step over it
    words = len(f"{heading} {content}".split())
    return words <= 120 and bool(
        _TRAILER_RE.match(content)
        or _TRAILER_RE.match(heading)
        or re.match(r"^\s*(about the )?author\b", heading, re.IGNORECASE)
        or _FOOTER_RE.search(f"{heading} {content}")
    )


def _strip(sec: dict) -> dict:
    """Drop internal-only fields (level) before validating to the frontend shape."""
    return {k: v for k, v in sec.items() if k != "level"}


# ─────────────────────────────────────────────────────────────────────────────
# HTML render (for Stage 5 re-audit)
# ─────────────────────────────────────────────────────────────────────────────

def _render_html(sections: list[dict], schema_jsonld: dict | None) -> str:
    parts: list[str] = ["<html><body><main>"]
    for s in sections:
        level = s.get("level", 2)
        heading = s.get("heading")
        if s.get("type") == "faq":
            parts.append("<h2>Frequently Asked Questions</h2>")
            for item in (s.get("items") or []):
                parts.append(f"<h3>{_esc(item.get('question', ''))}</h3>")
                parts.append(f"<p>{_esc(item.get('answer', ''))}</p>")
            continue
        if heading:
            tag = f"h{min(max(level or 2, 1), 4)}"
            parts.append(f"<{tag}>{_esc(heading)}</{tag}>")
        content = s.get("content")
        if content:
            parts.extend(_render_content(str(content)))
    if schema_jsonld:
        parts.append(
            '<script type="application/ld+json">'
            + json.dumps(schema_jsonld, ensure_ascii=False)
            + "</script>"
        )
    parts.append("</main></body></html>")
    return "\n".join(parts)


# Generated content is markdown (the frontend renders it with a Markdown component).
# The re-audit must see the SAME structures the user sees — links must become <a>,
# lists <ul>/<ol>, tables <table> — or scored signals the writer delivered
# (authority_links, comparison) would be invisible to the validator.
_MD_LINK = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+)\)")
_MD_UL = re.compile(r"^[-*•]\s+")
_MD_OL = re.compile(r"^\d+[.)]\s+")
_MD_TABLE_SEP = re.compile(r"^:?-{2,}:?$")


def _render_inline(text: str) -> str:
    out: list[str] = []
    pos = 0
    for m in _MD_LINK.finditer(text):
        out.append(_esc(text[pos:m.start()]))
        out.append(f'<a href="{_esc(m.group(2))}">{_esc(m.group(1))}</a>')
        pos = m.end()
    out.append(_esc(text[pos:]))
    return "".join(out)


def _render_content(content: str) -> list[str]:
    parts: list[str] = []
    lines = content.split("\n")
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if not line:
            i += 1
            continue
        if _MD_UL.match(line):
            items = []
            while i < len(lines) and _MD_UL.match(lines[i].strip()):
                items.append(_MD_UL.sub("", lines[i].strip(), count=1))
                i += 1
            parts.append("<ul>" + "".join(f"<li>{_render_inline(t)}</li>" for t in items) + "</ul>")
            continue
        if _MD_OL.match(line):
            items = []
            while i < len(lines) and _MD_OL.match(lines[i].strip()):
                items.append(_MD_OL.sub("", lines[i].strip(), count=1))
                i += 1
            parts.append("<ol>" + "".join(f"<li>{_render_inline(t)}</li>" for t in items) + "</ol>")
            continue
        if line.startswith("|") and line.endswith("|") and len(line) > 2:
            rows: list[list[str]] = []
            while i < len(lines):
                row_line = lines[i].strip()
                if not (row_line.startswith("|") and row_line.endswith("|") and len(row_line) > 2):
                    break
                cells = [c.strip() for c in row_line[1:-1].split("|")]
                if not all(_MD_TABLE_SEP.fullmatch(c) for c in cells):
                    rows.append(cells)
                i += 1
            parts.append(
                "<table>"
                + "".join(
                    "<tr>" + "".join(f"<td>{_render_inline(c)}</td>" for c in r) + "</tr>"
                    for r in rows
                )
                + "</table>"
            )
            continue
        parts.append(f"<p>{_render_inline(line)}</p>")
        i += 1
    return parts


def _esc(text: str) -> str:
    return _html.escape(str(text or ""))


# ─────────────────────────────────────────────────────────────────────────────
# Deterministic schema generation (template-fill, NOT an LLM task)
# ─────────────────────────────────────────────────────────────────────────────

_ARTICLE_TYPES = {"blog_article", "documentation_page", "comparison_page"}


def _build_schema(ctx, units: list[dict], decisions: dict) -> dict | None:
    """Build JSON-LD from the locked decisions + generated FAQ items. None if unwarranted."""
    approved_fixes = {d["fix"] for d in (decisions.get("approved") or [])}
    graph: list[dict] = []

    # FAQPage — only if an FAQ was actually generated (real Q&A items).
    faq_items: list[dict] = []
    for u in units:
        if u["fix"] == "faq":
            faq_items = u["section"].get("items") or []
    if faq_items:
        graph.append({
            "@type": "FAQPage",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": it.get("question", ""),
                    "acceptedAnswer": {"@type": "Answer", "text": it.get("answer", "")},
                }
                for it in faq_items if it.get("question")
            ],
        })

    # Article — when schema (or freshness, whose vehicle is dated Article JSON-LD)
    # was approved and the page is article-like.
    analysis = ctx.page_analysis or {}
    wants_article = bool({"schema", "freshness"} & approved_fixes)
    if wants_article and analysis.get("page_type") in _ARTICLE_TYPES:
        article: dict = {
            "@type": "Article",
            "headline": (ctx.page_title or "")[:110],
            "url": ctx.page_url,
        }
        if analysis.get("primary_topic"):
            article["about"] = analysis["primary_topic"]
        # Freshness: the restructure IS a content update — stamp it so answer
        # engines (and the deterministic audit) can read a modified date.
        audit_raw = (ctx.audit or {}).get("raw") or {}
        published = audit_raw.get("published_date")
        if published:
            article["datePublished"] = str(published)[:64]
        article["dateModified"] = datetime.now(timezone.utc).date().isoformat()
        graph.append(article)
    elif "freshness" in approved_fixes:
        # Non-article pages still need a JSON-LD vehicle for the modified date.
        graph.append({
            "@type": "WebPage",
            "name": (ctx.page_title or "")[:110],
            "url": ctx.page_url,
            "dateModified": datetime.now(timezone.utc).date().isoformat(),
        })

    if not graph:
        return None
    if len(graph) == 1:
        return {"@context": "https://schema.org", **graph[0]}
    return {"@context": "https://schema.org", "@graph": graph}
