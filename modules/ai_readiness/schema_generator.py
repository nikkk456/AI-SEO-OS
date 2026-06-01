"""
Schema Code Generator (spec Module 13.2) — Phase 2, zero API cost.

Given a page's metadata + classification + missing schema types, generate
ready-to-paste JSON-LD markup. Pure templating — no LLM call.

For each recommended schema type the generator returns:
  - schema_type:  "Article" | "FAQPage" | "Organization" | "Product" | "HowTo" | "BreadcrumbList"
  - jsonld:       Python dict of the JSON-LD payload (ready for json.dumps + <script> wrap)
  - html_snippet: full <script type="application/ld+json">...</script> string
  - notes:        any placeholder values the site owner must fill in

The generator deliberately uses safe defaults and clearly-marked placeholders
(e.g. "REPLACE_WITH_AUTHOR_NAME") so the site owner edits before shipping.
"""

from __future__ import annotations

import json
import re
from urllib.parse import urlparse


PLACEHOLDER_AUTHOR = "REPLACE_WITH_AUTHOR_NAME"
PLACEHOLDER_LOGO = "REPLACE_WITH_LOGO_URL"
PLACEHOLDER_ORG_DESC = "REPLACE_WITH_ORGANIZATION_DESCRIPTION"
PLACEHOLDER_DATE = "REPLACE_WITH_ISO_DATE"


def generate_schema_for_page(page: dict, recommended_types: list[str]) -> list[dict]:
    """
    Generate JSON-LD code blocks for each recommended schema type on a page.

    Args:
        page: dict with at least url, title, page_classification, word_count,
              meta_description, first_paragraph_text, author_name, published_date,
              last_modified_date, headings (optional dict of h2/h3 lists).
        recommended_types: schema types to generate (from recommend_schema_for_page).

    Returns:
        List of {schema_type, jsonld, html_snippet, notes} dicts.
    """
    blocks: list[dict] = []
    for stype in recommended_types:
        builder = _BUILDERS.get(stype)
        if not builder:
            continue
        try:
            jsonld, notes = builder(page)
        except Exception:
            continue
        if not jsonld:
            continue
        blocks.append({
            "schema_type": stype,
            "jsonld": jsonld,
            "html_snippet": _wrap_html(jsonld),
            "notes": notes,
        })
    return blocks


def _wrap_html(jsonld: dict) -> str:
    body = json.dumps(jsonld, indent=2, ensure_ascii=False)
    return f'<script type="application/ld+json">\n{body}\n</script>'


# ------------------------------------------------------------------ Article ---

def _build_article(page: dict) -> tuple[dict, list[str]]:
    url = page.get("url") or ""
    title = page.get("title") or _slug_to_title(url)
    description = (
        page.get("meta_description")
        or (page.get("first_paragraph_text") or "")[:160]
    )
    author = page.get("author_name") or PLACEHOLDER_AUTHOR
    published = page.get("published_date") or PLACEHOLDER_DATE
    modified = page.get("last_modified_date") or published

    notes: list[str] = []
    if not page.get("author_name"):
        notes.append(f"Set author.name to the real author — currently '{PLACEHOLDER_AUTHOR}'.")
    if not page.get("published_date"):
        notes.append(f"Set datePublished to the article's publish date (ISO 8601) — currently '{PLACEHOLDER_DATE}'.")

    jsonld = {
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": title[:110],
        "description": description,
        "url": url,
        "author": {
            "@type": "Person",
            "name": author,
        },
        "publisher": {
            "@type": "Organization",
            "name": _domain_name(url),
            "logo": {"@type": "ImageObject", "url": PLACEHOLDER_LOGO},
        },
        "datePublished": published,
        "dateModified": modified,
        "mainEntityOfPage": {"@type": "WebPage", "@id": url},
    }
    notes.append(f"Set publisher.logo.url to your site's logo URL — currently '{PLACEHOLDER_LOGO}'.")
    return jsonld, notes


# ----------------------------------------------------------------- FAQPage ---

_QUESTION_RE = re.compile(r"^(what|why|how|when|where|who|can|do|does|is|are|should)\b", re.IGNORECASE)


def _build_faqpage(page: dict) -> tuple[dict, list[str]]:
    """Build an FAQPage schema from any question-style H2/H3 headings on the page."""
    headings = page.get("headings") or {}
    questions: list[str] = []
    for level in ("h2", "h3"):
        for h in (headings.get(level) or []):
            text = (h or "").strip()
            if not text:
                continue
            if _QUESTION_RE.match(text) or text.endswith("?"):
                questions.append(text if text.endswith("?") else text + "?")

    # Cap to keep markup reasonable
    questions = questions[:10]

    if not questions:
        # Fall back to a single placeholder question so the schema is at least valid.
        questions = ["REPLACE_WITH_QUESTION_TEXT?"]

    jsonld = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {
                "@type": "Question",
                "name": q,
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": "REPLACE_WITH_ANSWER_TEXT_FOR_" + _safe_slug(q),
                },
            }
            for q in questions
        ],
    }
    notes = [
        f"Detected {len(questions)} question heading(s) — provide a short answer for each (under acceptedAnswer.text).",
        "Each Q/A should also appear visibly on the page (Google requires this).",
    ]
    return jsonld, notes


# ------------------------------------------------------------ Organization ---

def _build_organization(page: dict) -> tuple[dict, list[str]]:
    url = page.get("url") or ""
    site_url = _site_root(url)
    jsonld = {
        "@context": "https://schema.org",
        "@type": "Organization",
        "name": _domain_name(url),
        "url": site_url,
        "logo": PLACEHOLDER_LOGO,
        "description": PLACEHOLDER_ORG_DESC,
        "sameAs": [
            "REPLACE_WITH_LINKEDIN_URL",
            "REPLACE_WITH_TWITTER_URL",
        ],
    }
    notes = [
        "Place this on the homepage only (one Organization schema per site).",
        "Fill logo with an absolute URL to your logo (PNG/SVG, ≥ 112×112 px).",
        "sameAs should list your real social profile URLs — remove any you don't have.",
    ]
    return jsonld, notes


# ----------------------------------------------------------------- Product ---

def _build_product(page: dict) -> tuple[dict, list[str]]:
    url = page.get("url") or ""
    title = page.get("title") or "Product"
    description = (
        page.get("meta_description")
        or (page.get("first_paragraph_text") or "")[:160]
    )
    jsonld = {
        "@context": "https://schema.org",
        "@type": "Product",
        "name": title[:110],
        "description": description,
        "url": url,
        "brand": {"@type": "Brand", "name": _domain_name(url)},
        "offers": {
            "@type": "Offer",
            "url": url,
            "priceCurrency": "REPLACE_WITH_CURRENCY_CODE",
            "price": "REPLACE_WITH_PRICE",
            "availability": "https://schema.org/InStock",
        },
    }
    notes = [
        "Set offers.priceCurrency (e.g. 'USD', 'INR') and offers.price (e.g. '49.00').",
        "If price varies, use AggregateOffer with lowPrice/highPrice instead of Offer.",
    ]
    return jsonld, notes


# ------------------------------------------------------------------- HowTo ---

def _build_howto(page: dict) -> tuple[dict, list[str]]:
    title = page.get("title") or "How-to"
    headings = page.get("headings") or {}
    steps = [s for s in (headings.get("h2") or []) if s and not s.endswith("?")][:8]
    if not steps:
        steps = ["REPLACE_WITH_STEP_1_TEXT", "REPLACE_WITH_STEP_2_TEXT"]

    jsonld = {
        "@context": "https://schema.org",
        "@type": "HowTo",
        "name": title[:110],
        "step": [
            {"@type": "HowToStep", "position": i + 1, "name": s}
            for i, s in enumerate(steps)
        ],
    }
    notes = [
        f"Extracted {len(steps)} step(s) from your H2 headings — review each one and add a 'text' field with the step's full instructions.",
    ]
    return jsonld, notes


# ----------------------------------------------------------- BreadcrumbList ---

def _build_breadcrumbs(page: dict) -> tuple[dict, list[str]]:
    url = page.get("url") or ""
    parsed = urlparse(url)
    parts = [p for p in parsed.path.split("/") if p]
    site_root = f"{parsed.scheme}://{parsed.netloc}"
    items = [{"@type": "ListItem", "position": 1, "name": "Home", "item": site_root}]
    accum = site_root
    for i, segment in enumerate(parts, start=2):
        accum = f"{accum}/{segment}"
        items.append({
            "@type": "ListItem",
            "position": i,
            "name": _slug_to_title(segment),
            "item": accum,
        })
    jsonld = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": items,
    }
    notes = ["Verify each breadcrumb label matches your site's navigation."]
    return jsonld, notes


# ---------------------------------------------------------------- helpers ---

def _domain_name(url: str) -> str:
    netloc = urlparse(url).netloc.lower()
    if netloc.startswith("www."):
        netloc = netloc[4:]
    return netloc.split(".")[0].title() if netloc else "Site"


def _site_root(url: str) -> str:
    p = urlparse(url)
    return f"{p.scheme}://{p.netloc}" if p.scheme and p.netloc else url


def _slug_to_title(text: str) -> str:
    # Take last path segment, strip extension, replace dashes/underscores
    last = (text.rstrip("/").rsplit("/", 1)[-1]) or text
    last = re.sub(r"\.[a-z]+$", "", last, flags=re.IGNORECASE)
    return last.replace("-", " ").replace("_", " ").strip().title() or "Page"


def _safe_slug(text: str) -> str:
    return re.sub(r"[^A-Z0-9_]+", "_", text.upper())[:30] or "QUESTION"


_BUILDERS = {
    "Article": _build_article,
    "FAQPage": _build_faqpage,
    "Organization": _build_organization,
    "Product": _build_product,
    "HowTo": _build_howto,
    "BreadcrumbList": _build_breadcrumbs,
}
