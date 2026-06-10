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
        "answer_first": 15, "faq_schema": 15, "content_schema": 10,
        "question_headings": 10, "citable_blocks": 10, "word_count": 5,
        "author": 10, "authority_links": 5, "freshness": 5,
        "original_data": 10, "meta_desc": 5,
    },
    COMMERCIAL: {
        "answer_first": 25, "citable_blocks": 15, "schema": 15,
        "question_headings": 10, "meta_desc": 10, "freshness": 10,
        "authority_links": 10, "word_count": 5,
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
    "industry": INFORMATIONAL,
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


def resolve_profile(
    classification: str | None,
    intent: str | None = None,
    url: str = "",
    title: str | None = None,
) -> str:
    """Resolve a page to a citability profile. Deterministic, zero-cost."""
    path = (urlparse(url or "").path or "").lower()

    # 1) URL safety nets take precedence (highest precision).
    if _EXCLUDED_URL.search(path):
        return EXCLUDED
    if _APP_URL.search(path):
        return NAVIGATIONAL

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
