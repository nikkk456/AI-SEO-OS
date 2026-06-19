"""
Stage 1b — Page Outline.

An ordered list of every section with its heading and a one-sentence summary —
full structure visibility WITHOUT sending the whole page body to the LLM. Built
deterministically from ``raw_html`` (split at h1–h3 boundaries) + one cheap batched
summary pass, then cached on ``Page.page_outline``.

Stage 3 fetches the *raw text of only the sections it modifies* via
``get_section_text`` — the generator never sees the whole page.
"""

from __future__ import annotations

from datetime import datetime, timezone

from bs4 import BeautifulSoup

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

_BLOCK_TAGS = ["h1", "h2", "h3", "h4", "p", "ul", "ol", "table", "blockquote", "pre"]
_HEADING_TAGS = {"h1", "h2", "h3"}
_MAX_SECTIONS = 60
_SUMMARY_SAMPLE = 220  # chars of section text sent to the summarizer


def get_or_build_outline(db, page) -> list[dict]:
    """Return the cached outline, or build + cache it. Returns [{idx, heading, level, summary}]."""
    if page.page_outline:
        return page.page_outline

    sections = split_sections(page.raw_html or "")
    if not sections:
        # Fall back to a single synthetic section from extracted_text so downstream
        # stages always have something to anchor on.
        sections = [{"idx": 0, "heading": page.title or None, "level": 1,
                     "text": (page.extracted_text or "")[:4000]}]

    summaries = _summarize_sections(sections)
    outline = [
        {"idx": s["idx"], "heading": s["heading"], "level": s["level"],
         "summary": summaries.get(s["idx"], "")}
        for s in sections
    ]

    try:
        page.page_outline = outline
        page.page_outline_generated_at = datetime.now(timezone.utc)
        db.commit()
    except Exception as exc:  # noqa: BLE001 — caching is best-effort, never fatal
        db.rollback()
        logger.warning("outline_cache_failed", page_id=str(page.id), error=str(exc))

    return outline


def get_section_text(raw_html: str, idx: int) -> str:
    """Deterministically re-slice the raw text of one section by its outline index."""
    sections = split_sections(raw_html or "")
    for s in sections:
        if s["idx"] == idx:
            return s["text"]
    return ""


def split_sections(raw_html: str) -> list[dict]:
    """Split a page into ordered sections at h1–h3 boundaries.

    Returns [{idx, heading, level, text}]. Content before the first heading is an
    intro section (level 0). Deterministic — the single source of truth for both
    outline building and section-text retrieval.
    """
    if not raw_html:
        return []
    try:
        soup = BeautifulSoup(raw_html, "lxml")
    except Exception:  # noqa: BLE001
        return []

    main = soup.find("main") or soup.find("article") or soup.body or soup
    sections: list[dict] = []
    cur = {"heading": None, "level": 0, "parts": []}

    def _flush() -> None:
        text = "\n".join(p for p in cur["parts"] if p).strip()
        if cur["heading"] or text:
            sections.append({
                "idx": len(sections),
                "heading": cur["heading"],
                "level": cur["level"],
                "text": text[:8000],
            })

    for b in main.find_all(_BLOCK_TAGS):
        # Skip lists nested inside list items (avoid double-counting their text).
        if b.name in ("ul", "ol") and b.find_parent("li") is not None:
            continue
        if b.name in _HEADING_TAGS:
            _flush()
            cur = {
                "heading": b.get_text(" ", strip=True)[:256] or None,
                "level": int(b.name[1]),
                "parts": [],
            }
        else:
            t = b.get_text(" ", strip=True)
            if t:
                cur["parts"].append(t)
    _flush()

    return sections[:_MAX_SECTIONS]


def _summarize_sections(sections: list[dict]) -> dict[int, str]:
    """One batched LLM call → {idx: one-sentence summary}. Degrades to {} on failure."""
    listing = "\n".join(
        f"[{s['idx']}] heading: {s['heading'] or '(intro)'} | text: {s['text'][:_SUMMARY_SAMPLE]}"
        for s in sections
    )
    prompt = f"""Summarize each section of a webpage in ONE short sentence describing what it
covers. Be factual; do not invent content.

SECTIONS:
{listing}

Return ONLY valid JSON: {{"summaries": [{{"idx": 0, "summary": "..."}}, ...]}}"""

    try:
        llm = OpenAIClient()
        raw = llm.chat_json(
            prompt,
            system="You summarize webpage sections concisely. Respond with valid JSON only.",
            model=settings.model_classification,
        )
        out: dict[int, str] = {}
        for item in (raw.get("summaries") or []):
            if isinstance(item, dict) and "idx" in item:
                try:
                    out[int(item["idx"])] = str(item.get("summary") or "")[:300]
                except (ValueError, TypeError):
                    continue
        return out
    except Exception as exc:  # noqa: BLE001
        logger.warning("outline_summarize_failed", error=str(exc))
        return {}
