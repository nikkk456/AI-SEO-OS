"""
Content structure analysis (spec Module 1.2).

Pure HTML/text parsing — zero API cost. Extracts the structural signals that
determine whether a page is easy for an AI answer engine to quote: answer-first
opening, question headings, citable block sizes, tables/lists, author byline,
freshness dates, and outbound authority links.
"""

from __future__ import annotations

import re
from urllib.parse import urlparse

from bs4 import BeautifulSoup

from core.logging import get_logger

logger = get_logger(__name__)

# Domains treated as authoritative outbound citations (spec: .gov, .edu, wikipedia)
_AUTHORITY_HOST_SUFFIXES = (".gov", ".edu", ".gov.uk", ".ac.uk", ".edu.au", ".gov.au")
_AUTHORITY_HOST_SUBSTRINGS = ("wikipedia.org", "who.int", "nih.gov", "europa.eu")

# Phrases that signal a weak, non-answer-first opening.
_HEDGE_OPENERS = re.compile(
    r"^\s*(in this (article|post|guide|blog)|today we|we will discuss|"
    r"have you ever|welcome to|let'?s (talk|explore|dive)|imagine )",
    re.IGNORECASE,
)

_BYLINE_PATTERNS = re.compile(
    r"\b(by|author|written by|reviewed by)\b[:\s]", re.IGNORECASE
)


def _is_authority_link(href: str) -> bool:
    try:
        host = (urlparse(href).hostname or "").lower()
    except ValueError:
        return False
    if not host:
        return False
    if any(host == s.lstrip(".") or host.endswith(s) for s in _AUTHORITY_HOST_SUFFIXES):
        return True
    return any(sub in host for sub in _AUTHORITY_HOST_SUBSTRINGS)


def _extract_author(soup: BeautifulSoup) -> str | None:
    """Best-effort author name from common markup patterns."""
    # rel=author / meta author
    meta = soup.find("meta", attrs={"name": re.compile(r"^author$", re.I)})
    if meta and meta.get("content"):
        return meta["content"].strip()[:256]
    # itemprop / class-based bylines
    el = soup.find(attrs={"itemprop": "author"}) or soup.find(
        class_=re.compile(r"author|byline", re.I)
    )
    if el:
        text = el.get_text(" ", strip=True)
        if text:
            return text[:256]
    return None


def _extract_dates(soup: BeautifulSoup) -> tuple[str | None, str | None]:
    """Return (published_date, last_modified_date) as ISO-ish strings if present."""
    published = None
    modified = None

    for prop in ("article:published_time", "datePublished"):
        tag = soup.find("meta", attrs={"property": prop}) or soup.find(
            "meta", attrs={"itemprop": "datePublished"}
        )
        if tag and tag.get("content"):
            published = tag["content"].strip()[:64]
            break

    for prop in ("article:modified_time", "dateModified", "og:updated_time"):
        tag = soup.find("meta", attrs={"property": prop}) or soup.find(
            "meta", attrs={"itemprop": "dateModified"}
        )
        if tag and tag.get("content"):
            modified = tag["content"].strip()[:64]
            break

    # <time datetime="..."> fallback for published
    if not published:
        time_tag = soup.find("time", attrs={"datetime": True})
        if time_tag:
            published = time_tag["datetime"].strip()[:64]

    return published, modified


def extract_content_structure(
    html: str,
    extracted_text: str | None = None,
    headings: dict | None = None,
) -> dict:
    """
    Analyze a page's structural citation signals.

    Args:
        html: raw HTML of the page.
        extracted_text: clean main-content text (already computed by the crawler).
        headings: optional {h1: [...], h2: [...]} dict already parsed by the fetcher.

    Returns a dict of structure metrics (see spec 1.2).
    """
    empty = {
        "first_paragraph_text": None,
        "first_paragraph_word_count": 0,
        "question_headings_count": 0,
        "has_answer_first_format": False,
        "has_faq_section": False,
        "has_h1": False,
        "has_table": False,
        "has_numbered_list": False,
        "avg_section_word_count": 0,
        "has_author_byline": False,
        "author_name": None,
        "published_date": None,
        "last_modified_date": None,
        "outbound_authority_links": 0,
        "has_original_data": False,
    }
    if not html:
        return empty

    try:
        soup = BeautifulSoup(html, "lxml")
    except Exception:
        return empty

    # --- First paragraph (answer-first signal) ---
    first_para_text = ""
    main = soup.find("main") or soup.find("article") or soup.body or soup
    for p in main.find_all("p"):
        text = p.get_text(" ", strip=True)
        if len(text.split()) >= 8:  # skip tiny utility paragraphs
            first_para_text = text
            break
    first_para_words = len(first_para_text.split())
    # Answer-first = substantive opening that doesn't start with a hedge/filler phrase.
    has_answer_first = first_para_words >= 20 and not _HEDGE_OPENERS.match(first_para_text)

    # --- Headings analysis ---
    if headings:
        all_headings = [h for level in headings.values() for h in (level or [])]
        has_h1 = bool(headings.get("h1"))
    else:
        all_headings = [
            h.get_text(" ", strip=True)
            for level in ("h1", "h2", "h3", "h4")
            for h in soup.find_all(level)
        ]
        has_h1 = soup.find("h1") is not None
    question_headings = sum(1 for h in all_headings if "?" in h)

    # --- FAQ section heuristic (no schema needed) ---
    has_faq_section = any(
        re.search(r"\bfaq\b|frequently asked questions", h, re.IGNORECASE)
        for h in all_headings
    )
    if not has_faq_section:
        # 2+ question headings is a strong FAQ-like signal
        has_faq_section = question_headings >= 2

    # --- Tables / numbered lists ---
    has_table = soup.find("table") is not None
    has_numbered_list = soup.find("ol") is not None

    # --- Avg section word count (words between H2s) ---
    avg_section_words = _avg_section_word_count(soup, extracted_text)

    # --- Author / dates ---
    author_name = _extract_author(soup)
    has_byline = bool(author_name) or bool(
        _BYLINE_PATTERNS.search((extracted_text or "")[:600])
    )
    published, modified = _extract_dates(soup)

    # --- Outbound authority links ---
    authority_links = 0
    for a in soup.find_all("a", href=True):
        if _is_authority_link(a["href"]):
            authority_links += 1

    # --- Original data signal (numbers / stats / percentages) ---
    sample = extracted_text or main.get_text(" ", strip=True)
    has_original_data = bool(
        re.search(
            r"\d+(\.\d+)?\s?%"
            r"|\d+\s+out of\s+\d+"
            # plain or abbreviated counts: "40,000 users", "40M+ users", "10k downloads"
            r"|\d+(,\d{3})*(\.\d+)?\s*[kmb]?\+?\s*(users|customers|companies|respondents|participants|players|teams|matches|downloads|schools|students)"
            # ratings: "4.6+ rating", "4.8 stars"
            r"|\d\.\d\s*\+?\s*(stars?|ratings?)\b",
            sample,
            re.IGNORECASE,
        )
    )

    return {
        "first_paragraph_text": first_para_text[:200] or None,
        "first_paragraph_word_count": first_para_words,
        "question_headings_count": question_headings,
        "has_answer_first_format": has_answer_first,
        "has_faq_section": has_faq_section,
        "has_h1": has_h1,
        "has_table": has_table,
        "has_numbered_list": has_numbered_list,
        "avg_section_word_count": avg_section_words,
        "has_author_byline": has_byline,
        "author_name": author_name,
        "published_date": published,
        "last_modified_date": modified,
        "outbound_authority_links": authority_links,
        "has_original_data": has_original_data,
    }


def _avg_section_word_count(soup: BeautifulSoup, extracted_text: str | None) -> int:
    """Average words per section, splitting on H2 boundaries."""
    h2s = soup.find_all("h2")
    total_words = len((extracted_text or soup.get_text(" ", strip=True)).split())
    if not h2s:
        return total_words
    # Sections ≈ number of H2s (+1 for intro before first H2)
    sections = len(h2s) + 1
    return total_words // max(sections, 1)
