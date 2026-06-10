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

from core.logging import get_logger

from .outline import split_sections
from .validators import validate_section

logger = get_logger(__name__)

# Reading-order weight for inserted (new) blocks.
_TOP_ORDER = {"answer_first": 0, "summary_block": 1}
_END_ORDER = {"comparison_section": 0, "faq": 1, "author_signal": 2}


def assemble(ctx, units: list[dict], decisions: dict) -> dict:
    """Assemble the restructured page. Returns {sections, rendered_html, schema_jsonld}."""
    base = _base_sections(ctx)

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

    # 3) end inserts: before a trailing conclusion if present, else appended
    tail = 0
    if assembled and assembled[-1].get("type") == "conclusion":
        tail = 1
    cut = len(assembled) - tail
    assembled = assembled[:cut] + [_prep_insert(u) for u in end_inserts] + assembled[cut:]

    schema_jsonld = _build_schema(ctx, units, decisions)
    rendered_html = _render_html(assembled, schema_jsonld)
    sections = [s for s in (validate_section(_strip(a)) for a in assembled) if s]

    return {"sections": sections, "rendered_html": rendered_html, "schema_jsonld": schema_jsonld}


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
            for para in str(content).split("\n"):
                para = para.strip()
                if para:
                    parts.append(f"<p>{_esc(para)}</p>")
    if schema_jsonld:
        parts.append(
            '<script type="application/ld+json">'
            + json.dumps(schema_jsonld, ensure_ascii=False)
            + "</script>"
        )
    parts.append("</main></body></html>")
    return "\n".join(parts)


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

    # Article — when schema was approved and the page is article-like.
    analysis = ctx.page_analysis or {}
    if "schema" in approved_fixes and analysis.get("page_type") in _ARTICLE_TYPES:
        article: dict = {
            "@type": "Article",
            "headline": (ctx.page_title or "")[:110],
            "url": ctx.page_url,
        }
        if analysis.get("primary_topic"):
            article["about"] = analysis["primary_topic"]
        graph.append(article)

    if not graph:
        return None
    if len(graph) == 1:
        return {"@context": "https://schema.org", **graph[0]}
    return {"@context": "https://schema.org", "@graph": graph}
