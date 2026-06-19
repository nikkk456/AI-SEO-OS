"""
JSON-LD schema markup detection (spec Module 1.1).

Pure HTML parsing — zero API cost. Parses all <script type="application/ld+json">
blocks, flattens @graph containers, and reports which schema.org types are present
plus basic validation errors (missing required fields).
"""

from __future__ import annotations

import json

from bs4 import BeautifulSoup

from core.logging import get_logger
from modules.ai_readiness.citability_profiles import normalize_schema_type

logger = get_logger(__name__)

# Required-field expectations per schema type for lightweight validation.
# Only the most citation-relevant types are checked; others pass through.
_REQUIRED_FIELDS: dict[str, list[str]] = {
    "Article": ["headline"],
    "NewsArticle": ["headline"],
    "BlogPosting": ["headline"],
    "FAQPage": ["mainEntity"],
    "HowTo": ["name", "step"],
    "Product": ["name"],
    "Organization": ["name"],
    "LocalBusiness": ["name"],
    "BreadcrumbList": ["itemListElement"],
}


def _iter_types(type_value) -> list[str]:
    """@type may be a string or a list of strings."""
    if isinstance(type_value, str):
        return [type_value]
    if isinstance(type_value, list):
        return [t for t in type_value if isinstance(t, str)]
    return []


def _flatten_schemas(parsed) -> list[dict]:
    """
    Flatten a parsed JSON-LD payload into a list of schema dicts.

    Handles three shapes:
      - a single object
      - a list of objects
      - an object with an "@graph" array (common in WordPress/Yoast)
    """
    out: list[dict] = []
    if isinstance(parsed, list):
        for item in parsed:
            out.extend(_flatten_schemas(item))
    elif isinstance(parsed, dict):
        if isinstance(parsed.get("@graph"), list):
            for item in parsed["@graph"]:
                out.extend(_flatten_schemas(item))
        else:
            out.append(parsed)
    return out


def _validate_schemas(schemas: list[dict]) -> list[dict]:
    """Return a list of {type, missing_fields} for schemas missing required fields."""
    errors: list[dict] = []
    for schema in schemas:
        for stype in _iter_types(schema.get("@type")):
            required = _REQUIRED_FIELDS.get(stype)
            if not required:
                continue
            missing = [f for f in required if not schema.get(f)]
            if missing:
                errors.append({"type": stype, "missing_fields": missing})
    return errors


def extract_schema_data(html: str) -> dict:
    """
    Detect JSON-LD schema markup in a page.

    Returns a dict of schema flags used by the Citability score, schema audit,
    and zero-cost analysis. `schema_raw` is intentionally omitted from storage by
    callers that only need flags — it can be large.
    """
    empty = {
        "schema_types_found": [],
        "has_faq_schema": False,
        "has_article_schema": False,
        "has_howto_schema": False,
        "has_breadcrumb_schema": False,
        "has_product_schema": False,
        "has_organization_schema": False,
        "schema_date_published": None,
        "schema_date_modified": None,
        "schema_raw": [],
        "schema_errors": [],
    }
    if not html:
        return empty

    try:
        soup = BeautifulSoup(html, "lxml")
    except Exception:
        return empty

    scripts = soup.find_all("script", attrs={"type": "application/ld+json"})
    schemas: list[dict] = []
    parse_errors: list[dict] = []
    for script in scripts:
        raw = script.string or script.get_text() or ""
        raw = raw.strip()
        if not raw:
            continue
        try:
            parsed = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            # Malformed JSON-LD — recorded as a validation error, not a crash.
            parse_errors.append({"type": "parse_error", "detail": "Invalid JSON-LD syntax"})
            continue
        schemas.extend(_flatten_schemas(parsed))

    types: list[str] = []
    date_published = None
    date_modified = None
    for schema in schemas:
        types.extend(_iter_types(schema.get("@type")))
        # Many sites expose freshness ONLY in JSON-LD (no meta tags) — capture it
        # here so the freshness signal doesn't false-negative on correct markup.
        if not date_published and isinstance(schema.get("datePublished"), str):
            date_published = schema["datePublished"].strip()[:64]
        if not date_modified and isinstance(schema.get("dateModified"), str):
            date_modified = schema["dateModified"].strip()[:64]

    type_set = {t for t in types}
    # Resolve schema.org subtypes (EducationalOrganization, BlogPosting, Restaurant,
    # ...) to the parent types the flags ask about — exact matching denied credit
    # for perfectly valid markup.
    normalized = type_set | {normalize_schema_type(t) for t in type_set}

    return {
        "schema_types_found": sorted(type_set),
        "has_faq_schema": "FAQPage" in normalized,
        "has_article_schema": bool(
            normalized & {"Article", "NewsArticle", "BlogPosting"}
        ),
        "has_howto_schema": "HowTo" in normalized,
        "has_breadcrumb_schema": "BreadcrumbList" in normalized,
        "has_product_schema": "Product" in normalized,
        "has_organization_schema": bool(
            normalized & {"Organization", "LocalBusiness"}
        ),
        "schema_date_published": date_published,
        "schema_date_modified": date_modified,
        "schema_raw": schemas,
        "schema_errors": parse_errors + _validate_schemas(schemas),
    }
