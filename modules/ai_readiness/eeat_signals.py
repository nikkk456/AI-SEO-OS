"""
E-E-A-T trust signals (spec Modules 1.3 + 10.1).

Two layers, both rule-based / zero API cost:
  1. extract_page_eeat_signals  — per-page signals derived during analysis.
  2. aggregate_site_eeat        — roll per-page signals + page metadata into a
                                  site-wide signal dict.
  3. calculate_eeat_score       — turn the site-wide signals into a 0-100 score
                                  with a breakdown and band.
"""

from __future__ import annotations

import re

try:
    from bs4 import BeautifulSoup
except ImportError:
    BeautifulSoup = None  # type: ignore[assignment,misc]

from core.logging import get_logger

logger = get_logger(__name__)

# URL/title patterns that identify special page roles.
_ABOUT_RE = re.compile(r"/about|about-us|our-story|who-we-are", re.I)
_TEAM_RE = re.compile(r"/team|our-team|leadership|people|staff", re.I)
_CONTACT_RE = re.compile(r"/contact", re.I)
_PRIVACY_RE = re.compile(r"privacy", re.I)
_TERMS_RE = re.compile(r"/terms|terms-of|terms-and|tos\b", re.I)
_AUTHOR_PAGE_RE = re.compile(r"/author/|/authors/|/contributor", re.I)

# Credential keywords that suggest expertise signalling on a page.
_CREDENTIAL_RE = re.compile(
    r"\b(ph\.?d|m\.?d\b|md,|certified|licensed|accredited|cfa|cpa|"
    r"years of experience|board[- ]certified|registered)\b",
    re.I,
)

# Address heuristic: street + city or postal-code-ish patterns.
# Handles both Western (US/UK) and South Asian (India/UAE) address formats.
_ADDRESS_RE = re.compile(
    # Western: "123 Main Street", "456 Oak Avenue", "Suite 200"
    r"\d{1,5}\s+\w+(\s+\w+){0,3}\s+(street|st\.|avenue|ave\.|road|rd\.|"
    r"blvd|lane|ln\.|drive|dr\.|suite|floor)\b"
    # US ZIP code: 5 digits, optionally +4
    r"|\b\d{5}(-\d{4})?\b"
    # Indian PIN code: exactly 6 digits
    r"|\b\d{6}\b"
    # Indian geographic markers followed by a number: "Sector 142", "Phase 5", "Block 3"
    r"|\b(sector|phase|nagar|block|colony)\s+\d+\b",
    re.I,
)


def _extract_footer_text(raw_html: str) -> str:
    """Extract plain text from <footer> and <address> tags in raw HTML."""
    if not BeautifulSoup or not raw_html:
        return ""
    try:
        soup = BeautifulSoup(raw_html, "lxml")
        parts: list[str] = []
        for tag in soup.find_all(["footer", "address"]):
            parts.append(tag.get_text(separator=" ", strip=True))
        return " ".join(parts)
    except Exception:
        return ""


def extract_page_eeat_signals(
    classification: str | None,
    url: str,
    title: str | None,
    extracted_text: str | None,
    has_author_byline: bool,
    raw_html: str | None = None,
) -> dict:
    """
    Per-page E-E-A-T signals. Cheap to compute, aggregated later across the site.
    """
    haystack = f"{url} {title or ''}"
    # Check full extracted text (footer is stripped by content extractor, so no
    # need to truncate — the content is already short enough).
    text_sample = extracted_text or ""

    # Address detection must also scan the raw HTML footer/address elements
    # because ContentExtractor removes <footer> as boilerplate before storing
    # extracted_text, so a physical address in the footer is never in text_sample.
    footer_text = _extract_footer_text(raw_html or "")
    has_address = bool(_ADDRESS_RE.search(text_sample)) or bool(_ADDRESS_RE.search(footer_text))

    return {
        "is_about_page": classification == "about" or bool(_ABOUT_RE.search(haystack)),
        "is_team_page": bool(_TEAM_RE.search(haystack)),
        "is_contact_page": classification == "contact" or bool(_CONTACT_RE.search(haystack)),
        "is_privacy_page": bool(_PRIVACY_RE.search(haystack)),
        "is_terms_page": bool(_TERMS_RE.search(haystack)),
        "is_author_page": bool(_AUTHOR_PAGE_RE.search(haystack)),
        "has_author_bio": has_author_byline,
        "has_credentials": bool(_CREDENTIAL_RE.search(text_sample)),
        "has_address": has_address,
        "word_count": len((extracted_text or "").split()),
    }


def aggregate_site_eeat(
    page_signals: list[dict],
    *,
    is_https: bool,
    organization_schema_on_homepage: bool,
    total_outbound_authority_links: int,
    broken_links_count: int = 0,
    all_known_urls: set[str] | None = None,
) -> dict:
    """
    Combine per-page signals + site-level facts into the site-wide signal dict
    consumed by `calculate_eeat_score`.

    `all_known_urls` is a union of internal links seen across crawled pages and
    sitemap URLs. It is used as a fallback to detect trust pages (privacy, terms,
    about, contact, team) that were skipped during the crawl (e.g. footer-only
    pages excluded from the 500-page limit).
    """
    if not page_signals:
        page_signals = []

    about_pages = [p for p in page_signals if p.get("is_about_page")]
    about_word_count = max((p.get("word_count", 0) for p in about_pages), default=0)

    # Signals derived from crawled-page content
    has_about = bool(about_pages)
    has_team = any(p.get("is_team_page") for p in page_signals)
    has_author_pages = any(p.get("is_author_page") for p in page_signals)
    has_contact = any(p.get("is_contact_page") for p in page_signals)
    has_privacy = any(p.get("is_privacy_page") for p in page_signals)
    has_terms = any(p.get("is_terms_page") for p in page_signals)

    # Fallback: check all known URLs (internal links union sitemap) for pages
    # that were skipped during crawl (privacy/terms are often in footer links
    # but excluded from the crawl queue via SKIP_PATTERNS).
    if all_known_urls:
        if not has_privacy:
            has_privacy = any(_PRIVACY_RE.search(u) for u in all_known_urls)
        if not has_terms:
            has_terms = any(_TERMS_RE.search(u) for u in all_known_urls)
        if not has_about:
            has_about = any(_ABOUT_RE.search(u) for u in all_known_urls)
        if not has_team:
            has_team = any(_TEAM_RE.search(u) for u in all_known_urls)
        if not has_contact:
            has_contact = any(_CONTACT_RE.search(u) for u in all_known_urls)
        if not has_author_pages:
            has_author_pages = any(_AUTHOR_PAGE_RE.search(u) for u in all_known_urls)

    return {
        "has_about_page": has_about,
        "about_page_word_count": about_word_count,
        "has_team_page": has_team,
        "has_author_pages": has_author_pages,
        "has_contact_page": has_contact,
        "has_privacy_policy": has_privacy,
        "has_terms_page": has_terms,
        "pages_with_author_bio": sum(1 for p in page_signals if p.get("has_author_bio")),
        "pages_with_credentials": sum(1 for p in page_signals if p.get("has_credentials")),
        "has_address_mentioned": any(p.get("has_address") for p in page_signals),
        "organization_schema_on_homepage": organization_schema_on_homepage,
        "total_outbound_authority_links": total_outbound_authority_links,
        "is_https": is_https,
        "broken_links_count": broken_links_count,
    }


def calculate_eeat_score(site_data: dict) -> dict:
    """
    Rule-based E-E-A-T score out of 100 (spec 10.1).

    Returns {score, band, breakdown, max}.
    """
    score = 0
    breakdown: dict[str, int] = {}

    checks = [
        ("about_page_quality",
         site_data.get("has_about_page") and site_data.get("about_page_word_count", 0) >= 300, 10),
        ("team_page", site_data.get("has_team_page"), 8),
        ("author_bylines", site_data.get("pages_with_author_bio", 0) >= 3, 10),
        ("author_pages", site_data.get("has_author_pages"), 8),
        ("contact_page", site_data.get("has_contact_page"), 5),
        ("privacy_policy", site_data.get("has_privacy_policy"), 5),
        ("terms_page", site_data.get("has_terms_page"), 5),
        ("authority_citations", site_data.get("total_outbound_authority_links", 0) >= 5, 8),
        ("org_schema_homepage", site_data.get("organization_schema_on_homepage"), 10),
        ("date_visibility", site_data.get("pages_with_author_bio", 0) >= 5, 5),
        ("credentials_mentioned", site_data.get("pages_with_credentials", 0) >= 2, 8),
        ("https", site_data.get("is_https"), 5),
        ("no_broken_links", site_data.get("broken_links_count", 0) == 0, 5),
        ("physical_address", site_data.get("has_address_mentioned"), 4),
    ]

    for key, condition, points in checks:
        awarded = points if condition else 0
        breakdown[key] = awarded
        score += awarded

    band = (
        "strong" if score >= 80
        else "moderate" if score >= 55
        else "weak" if score >= 30
        else "critical"
    )
    return {"score": score, "band": band, "breakdown": breakdown, "max": 100}
