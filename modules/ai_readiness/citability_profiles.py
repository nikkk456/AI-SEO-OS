"""
Citability profiles — page-type-aware scoring rubrics.

The original citability score judged EVERY page on one blog/article rubric (FAQ
schema, author byline, Article/HowTo schema, original research, ...). That is wrong
for navigational/transactional/utility pages: a `/get-app` download page has no
business having an FAQ or an author byline, yet it was penalised for both.

This module resolves a page to a PROFILE and defines, per profile, exactly which
citability signals apply and how they are weighted (weights sum to 100 per profile,
so the breakdown sums to the score). Signals not in a profile are not scored and
not shown as failures. Mirrors the page-type philosophy of the restructure engine.

Zero cost: profiles are resolved from the deterministic `page_classification` +
`intent` already computed at crawl time — no LLM call.
"""

from __future__ import annotations

import re
from urllib.parse import urlparse

# Profiles
INFORMATIONAL = "informational"   # blog/guide/FAQ — the canonical AI-citation target
COMMERCIAL = "commercial"         # service / solution / offering pages
NAVIGATIONAL = "navigational"     # homepage / about / download / app landing
TRANSACTIONAL = "transactional"   # pricing / product / signup
EXCLUDED = "excluded"             # legal / contact / login / cart — not a citation target

ALL_PROFILES = {INFORMATIONAL, COMMERCIAL, NAVIGATIONAL, TRANSACTIONAL, EXCLUDED}

# Per-profile signal weights. Each profile's weights sum to 100 → breakdown == score.
# "schema" is a profile-aware schema-credit signal (see PROFILE_SCHEMA_TYPES);
# informational keeps the original faq_schema + content_schema split for parity.
PROFILE_WEIGHTS: dict[str, dict[str, int]] = {
    INFORMATIONAL: {
        "answer_first": 15, "faq_schema": 12, "content_schema": 8,
        "question_headings": 10, "citable_blocks": 10, "comparison": 5,
        "word_count": 5, "author": 10, "authority_links": 5, "freshness": 5,
        "original_data": 10, "meta_desc": 5,
    },
    COMMERCIAL: {
        "answer_first": 22, "citable_blocks": 15, "schema": 15,
        "question_headings": 10, "meta_desc": 10, "freshness": 10,
        "authority_links": 10, "comparison": 5, "word_count": 3,
    },
    NAVIGATIONAL: {
        "answer_first": 30, "schema": 25, "meta_desc": 20,
        "citable_blocks": 15, "freshness": 10,
    },
    TRANSACTIONAL: {
        "answer_first": 25, "schema": 25, "citable_blocks": 20,
        "meta_desc": 15, "freshness": 15,
    },
}

# Which schema @types earn the profile-aware "schema" signal.
PROFILE_SCHEMA_TYPES: dict[str, set[str]] = {
    COMMERCIAL: {"Organization", "LocalBusiness", "Product", "Service",
                 "BreadcrumbList", "SoftwareApplication"},
    NAVIGATIONAL: {"Organization", "LocalBusiness", "WebSite",
                   "SoftwareApplication", "BreadcrumbList"},
    TRANSACTIONAL: {"Product", "Offer", "AggregateOffer",
                    "SoftwareApplication", "Organization"},
}

# Human-readable, per-profile description of what the score is based on (for the UI).
PROFILE_LABELS: dict[str, str] = {
    INFORMATIONAL: "Informational page — scored on full AI-citation rubric",
    COMMERCIAL: "Commercial page — scored on offering-relevant signals",
    NAVIGATIONAL: "Navigational page — scored on landing-page signals (clear value + schema)",
    TRANSACTIONAL: "Transactional page — scored on conversion-page signals",
    EXCLUDED: "Not an AI-citation target — excluded from scoring",
}

# classification → profile (classification comes from modules/classification/classifier.py)
_CLASSIFICATION_PROFILE: dict[str, str] = {
    "homepage": NAVIGATIONAL,
    "about": NAVIGATIONAL,
    "team": NAVIGATIONAL,
    "hiring": NAVIGATIONAL,
    "portfolio": NAVIGATIONAL,
    "download": NAVIGATIONAL,
    "blog": INFORMATIONAL,
    "case_study": INFORMATIONAL,
    "faq": INFORMATIONAL,
    # Vertical landing pages describe the offering for a segment — they are
    # commercial pages, not articles; demanding FAQ/author/original-data is wrong.
    "industry": COMMERCIAL,
    "service": COMMERCIAL,
    "solution": COMMERCIAL,
    "pricing": TRANSACTIONAL,
    "contact": EXCLUDED,
    "legal": EXCLUDED,
    "utility": EXCLUDED,
}

# URL safety nets (in case page_classification is stale / generic).
_EXCLUDED_URL = re.compile(
    r"/(login|sign-?in|sign-?up-confirm|cart|checkout|search|thank-you|404|logout|account)\b",
    re.IGNORECASE,
)
_APP_URL = re.compile(
    r"/(get-?app|download|app|get-?started|mobile-?app|install)\b", re.IGNORECASE
)
# Video/event landing pages (masterclasses, webinars) — scored as landing pages,
# never on the article rubric (a "how to ..." title must not override the URL).
_EVENT_URL = re.compile(r"/(masterclass(es)?|webinars?|events?)(/|$)", re.IGNORECASE)
# Store/course/product purchase pages — conversion pages, judged transactionally.
_STORE_URL = re.compile(r"/(store|shop)/", re.IGNORECASE)
# Lead-gen booking pages (talk-to-a-mentor, book-a-demo) — like /contact, these
# exist to capture a lead, not to be cited.
_BOOKING_URL = re.compile(
    r"/(talk-to|book-a|book-?demo|request-?demo|schedule-a|get-a-quote)", re.IGNORECASE
)
# Author profile pages — E-E-A-T support, not citation targets. They have no
# rubric they can meaningfully fail OR ace, so they sit outside scoring.
_AUTHOR_URL = re.compile(r"/(authors?|writers?|contributors?)/[^/]+/?$", re.IGNORECASE)

# Listing/index pages: a /blog (or /resources, /news, ...) page is a table of
# contents users click through — no AI engine cites it for information. Scoring
# it on ANY content rubric punishes the site for pages that aren't in the game.
_LISTING_SECTIONS = (
    r"blogs?|insights|news|articles?|resources?|posts?|stories|guides?|"
    r"case-stud(?:y|ies)|success-stories|customer-stories|masterclass(?:es)?|"
    r"webinars?|events?|glossary|topics?|categor(?:y|ies)|archives?|updates?|"
    r"newsletters?|authors?|writers?|contributors?"
)
_LISTING_URL = re.compile(
    rf"^/({_LISTING_SECTIONS})/?$"            # the index itself: /blog, /resources
    rf"|^/({_LISTING_SECTIONS})/page(/\d+)?/?$",  # paginated index: /blog/page/2
    re.IGNORECASE,
)


def is_listing_url(url: str) -> bool:
    """True if the URL is a section index/listing page (e.g. /blog) — never a citation target."""
    path = (urlparse(url or "").path or "").rstrip("/").lower() or "/"
    return bool(_LISTING_URL.match(path))


def resolve_profile(
    classification: str | None,
    intent: str | None = None,
    url: str = "",
    title: str | None = None,
) -> str:
    """Resolve a page to a citability profile. Deterministic, zero-cost."""
    path = (urlparse(url or "").path or "").lower()

    # 1) URL safety nets take precedence (highest precision).
    if _LISTING_URL.match(path.rstrip("/") or "/"):
        return EXCLUDED
    if _EXCLUDED_URL.search(path):
        return EXCLUDED
    if _BOOKING_URL.search(path):
        return EXCLUDED
    if _STORE_URL.search(path):
        return TRANSACTIONAL
    if _APP_URL.search(path):
        return NAVIGATIONAL
    if _EVENT_URL.search(path):
        return NAVIGATIONAL
    if _AUTHOR_URL.search(path):
        return EXCLUDED

    # 2) classification map.
    cls = (classification or "").strip().lower()
    if cls in _CLASSIFICATION_PROFILE:
        return _CLASSIFICATION_PROFILE[cls]

    # 3) ambiguous ("other"/unknown) → fall back to intent.
    it = (intent or "").strip().lower()
    if "navigation" in it:
        return NAVIGATIONAL
    if "transaction" in it:
        return TRANSACTIONAL
    if "commercial" in it:
        return COMMERCIAL
    if "information" in it:
        return INFORMATIONAL

    # 4) final default — treat unknown pages as commercial (don't demand FAQ/author).
    return COMMERCIAL


def is_excluded(profile: str) -> bool:
    return profile == EXCLUDED


def schema_types_for(profile: str) -> set[str]:
    return PROFILE_SCHEMA_TYPES.get(profile, set())


# schema.org subtype → parent resolution. Sites legitimately use subtypes
# (EducationalOrganization, BlogPosting, Restaurant, ...) and must get full
# credit for the parent type the rubric asks for. Exact-string matching
# penalised correct markup.
_LOCAL_BUSINESS_EXTRA = {
    "Restaurant", "Hotel", "Dentist", "Attorney", "Physician", "CafeOrCoffeeShop",
}
_ARTICLE_EXTRA = {"BlogPosting", "LiveBlogPosting", "SocialMediaPosting", "Report"}


def normalize_schema_type(stype: str) -> str:
    """Map a schema.org subtype to the parent type the scoring rubrics use."""
    if not stype:
        return stype
    if stype.endswith("Organization") or stype in {"Corporation", "NGO", "Airline"}:
        return "Organization"
    if stype.endswith(("Business", "Store", "Shop")) or stype in _LOCAL_BUSINESS_EXTRA:
        return "LocalBusiness"
    if stype != "Article" and (stype.endswith("Article") or stype in _ARTICLE_EXTRA):
        return "Article"
    if stype.endswith("Product") or stype.startswith("Product"):
        return "Product"
    return stype


def schema_matches(found_types, profile: str) -> bool:
    """True if any found @type (or its parent type) satisfies the profile's schema signal."""
    expected = schema_types_for(profile)
    if not expected:
        return False
    found = set(found_types or [])
    normalized = {normalize_schema_type(t) for t in found}
    return bool((found | normalized) & expected)
