"""
AI Citability Score (spec Module 5.1) — page-type aware.

Rule-based, zero-API-cost score out of 100 that predicts how likely a page is to be
cited by AI answer engines. Operates purely on signals already extracted by the
crawler + schema/structure analysis. No LLM call.

The score is **profile-aware** (see `citability_profiles`): each page type is judged
only on the signals that actually matter for it. A navigational `/get-app` page is no
longer penalised for missing an FAQ, an author byline, or Article schema. Excluded
page types (legal/contact/login) are not scored at all.

Input `page_data` is expected to contain (all optional, safely defaulted):
    has_answer_first_format, first_paragraph_word_count,
    has_faq_schema, has_article_schema, has_howto_schema,
    schema_types_found, question_headings_count, avg_section_word_count, word_count,
    has_author_byline, outbound_authority_links, last_modified_date,
    has_original_data, meta_description_length
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from core.logging import get_logger
from modules.ai_readiness.citability_profiles import (
    COMMERCIAL,
    EXCLUDED,
    INFORMATIONAL,
    NAVIGATIONAL,
    PROFILE_WEIGHTS,
    TRANSACTIONAL,
    is_excluded,
    schema_matches,
)

logger = get_logger(__name__)


def _parse_date(value) -> datetime | None:
    """Parse a date from a datetime, ISO string, or common date string."""
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    text = str(value).strip()
    # ISO 8601 (handles "...Z" and offsets) covers most meta-tag dates.
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00"))
    except (ValueError, TypeError):
        pass
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%d-%m-%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(text[:10], fmt)
        except (ValueError, TypeError):
            continue
    return None


# ─────────────────────────────────────────────────────────────────────────────
# Per-signal evaluators — return an EARNED FRACTION in [0, 1].
# Graded signals (question_headings, citable_blocks) can return 0.5.
# ─────────────────────────────────────────────────────────────────────────────

def _f_answer_first(pd: dict, profile: str) -> float:
    if pd.get("has_answer_first_format") and pd.get("first_paragraph_word_count", 0) >= 20:
        return 1.0
    # Landing/conversion pages open with a short value-prop line, not an article
    # intro — a substantive 12+ word opening is answer-first enough there.
    if profile in (NAVIGATIONAL, TRANSACTIONAL) and pd.get("first_paragraph_word_count", 0) >= 12:
        return 1.0
    return 0.0


def _f_faq_schema(pd: dict, profile: str) -> float:
    return 1.0 if pd.get("has_faq_schema") else 0.0


def _f_content_schema(pd: dict, profile: str) -> float:
    return 1.0 if (pd.get("has_article_schema") or pd.get("has_howto_schema")) else 0.0


def _f_schema(pd: dict, profile: str) -> float:
    """Profile-aware schema credit: any expected @type (or schema.org subtype) present."""
    return 1.0 if schema_matches(pd.get("schema_types_found"), profile) else 0.0


def _f_question_headings(pd: dict, profile: str) -> float:
    qh = pd.get("question_headings_count", 0) or 0
    return 1.0 if qh >= 2 else 0.5 if qh == 1 else 0.0


def _f_citable_blocks(pd: dict, profile: str) -> float:
    avg = pd.get("avg_section_word_count")
    if not avg:  # None OR 0 — an empty page has no citable blocks
        return 0.0
    return 1.0 if avg <= 400 else 0.5 if avg <= 600 else 0.0


def _f_word_count(pd: dict, profile: str) -> float:
    wc = pd.get("word_count", 0) or 0
    return 1.0 if 600 <= wc <= 2500 else 0.0


def _f_author(pd: dict, profile: str) -> float:
    return 1.0 if pd.get("has_author_byline") else 0.0


def _f_authority_links(pd: dict, profile: str) -> float:
    return 1.0 if (pd.get("outbound_authority_links", 0) or 0) >= 2 else 0.0


def _f_freshness(pd: dict, profile: str) -> float:
    # Modified date preferred; published date is an acceptable freshness proxy
    # (most sites never emit article:modified_time).
    date = _parse_date(pd.get("last_modified_date")) or _parse_date(pd.get("published_date"))
    if date is None:
        return 0.0
    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)
    return 1.0 if date > (datetime.now(timezone.utc) - timedelta(days=365)) else 0.0


def _f_original_data(pd: dict, profile: str) -> float:
    return 1.0 if pd.get("has_original_data") else 0.0


def _f_comparison(pd: dict, profile: str) -> float:
    # AI answers for "best/vs/alternative" queries quote comparison structures —
    # a real <table> is the strongest form, an ordered list a serviceable one.
    if pd.get("has_table"):
        return 1.0
    if pd.get("has_numbered_list"):
        return 0.5
    return 0.0


def _f_meta_desc(pd: dict, profile: str) -> float:
    # Graded band: the old exact 140-160 window gave a well-written 170-char
    # meta description zero credit. Full credit for the practical sweet spot,
    # half credit for anything serviceable.
    meta_len = pd.get("meta_description_length", 0) or 0
    if 120 <= meta_len <= 165:
        return 1.0
    if 80 <= meta_len <= 200:
        return 0.5
    return 0.0


_EVALUATORS = {
    "answer_first": _f_answer_first,
    "faq_schema": _f_faq_schema,
    "content_schema": _f_content_schema,
    "schema": _f_schema,
    "question_headings": _f_question_headings,
    "citable_blocks": _f_citable_blocks,
    "word_count": _f_word_count,
    "author": _f_author,
    "authority_links": _f_authority_links,
    "freshness": _f_freshness,
    "original_data": _f_original_data,
    "comparison": _f_comparison,
    "meta_desc": _f_meta_desc,
}


def effective_weights(profile: str, freshness_detectable: bool = True) -> dict[str, int]:
    """The exact signal weights a page of this profile is scored on (sums to 100).

    This is the shared 'scoreboard' contract: the restructure pipeline uses it to
    know how many points each fix is worth, so both layers optimize the same number.
    """
    weights = PROFILE_WEIGHTS.get(profile) or PROFILE_WEIGHTS[INFORMATIONAL]
    if not freshness_detectable:
        weights = _redistribute_weights(weights, "freshness")
    return dict(weights)


# How much each profile counts toward the SITE-level citability average.
# AI engines cite informational/commercial content — a perfectly-structured
# about page must not lift the site score as much as a strong guide does
# (nor should a weak one sink it as hard).
PROFILE_SITE_WEIGHT: dict[str, float] = {
    INFORMATIONAL: 1.0,
    COMMERCIAL: 1.0,
    TRANSACTIONAL: 0.8,
    NAVIGATIONAL: 0.5,
}


def weighted_site_average(score_profile_pairs) -> float:
    """Profile-weighted mean of per-page citability scores (None scores skipped)."""
    num = 0.0
    den = 0.0
    for score, profile in score_profile_pairs:
        if score is None:
            continue
        w = PROFILE_SITE_WEIGHT.get(profile or "", 1.0)
        num += score * w
        den += w
    return round(num / den, 1) if den else 0.0


def _redistribute_weights(weights: dict[str, int], drop: str) -> dict[str, int]:
    """
    Remove a signal and rescale the remaining weights to sum to 100
    (largest-remainder rounding so the breakdown still adds up exactly).
    """
    if drop not in weights:
        return weights
    rest = {k: w for k, w in weights.items() if k != drop}
    total = sum(rest.values())
    if total <= 0:
        return weights
    exact = {k: w * 100.0 / total for k, w in rest.items()}
    floored = {k: int(v) for k, v in exact.items()}
    shortfall = 100 - sum(floored.values())
    for k in sorted(exact, key=lambda k: exact[k] - floored[k], reverse=True)[:shortfall]:
        floored[k] += 1
    return floored


def calculate_citability_score(
    page_data: dict,
    profile: str = INFORMATIONAL,
    freshness_detectable: bool = True,
) -> dict:
    """
    Compute the AI Citability Score (0-100) for a page, judged on its PROFILE's
    applicable signals only.

    `freshness_detectable=False` means no page on the entire site exposes a
    modified/published date — the signal is structurally unwinnable, so its
    weight is redistributed instead of being a flat penalty on every page.

    Returns {score, band, breakdown, profile}. For an excluded profile (utility
    pages that no AI engine will cite), returns score=None, band="not_applicable".
    """
    if is_excluded(profile):
        return {"score": None, "band": "not_applicable", "breakdown": {}, "profile": EXCLUDED}

    weights = effective_weights(profile, freshness_detectable)

    breakdown: dict[str, int] = {}
    for signal, weight in weights.items():
        fraction = _EVALUATORS[signal](page_data, profile)
        breakdown[signal] = round(weight * fraction)

    score = sum(breakdown.values())

    band = (
        "highly_citable" if score >= 80
        else "partially_citable" if score >= 55
        else "needs_work" if score >= 30
        else "not_ai_ready"
    )

    return {"score": score, "band": band, "breakdown": breakdown, "profile": profile}
