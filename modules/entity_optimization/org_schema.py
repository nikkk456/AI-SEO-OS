"""
Homepage Organization Schema generator (spec Module 3.3) — Phase 3, zero API cost.

Builds a ready-to-paste JSON-LD block for the homepage using the entity_type
detected by Business Analysis (Module 1) + crawl data. Returns the same shape
as the existing schema_generator module (schema_type, jsonld, html_snippet, notes)
so the FE can reuse the SchemaCodeBlock component.
"""
from __future__ import annotations

import json
from urllib.parse import urlparse


_PLACEHOLDER_LOGO = "REPLACE_WITH_LOGO_URL"


# Entity types where a SoftwareApplication-style schema is more appropriate
# than a generic Organization. We always include Organization as the parent type.
_TYPES_WITH_APP_SHAPE = {"SoftwareApplication", "MobileApplication", "WebApplication"}


def build_homepage_org_schema(
    *,
    entity_type: str | None,
    brand_name: str,
    homepage_url: str,
    description: str | None,
    contact_page_url: str | None = None,
    same_as: list[str] | None = None,
) -> dict:
    """
    Build a homepage Organization (or app-typed) JSON-LD block.

    Returns:
        {
          "schema_type": "Organization" | "SoftwareApplication" | etc.,
          "jsonld": dict,
          "html_snippet": str,
          "notes": list[str],
        }
    """
    schema_type = (entity_type or "Organization").strip() or "Organization"
    site_root = _site_root(homepage_url)

    jsonld: dict = {
        "@context": "https://schema.org",
        "@type": schema_type,
        "name": brand_name or _domain_name(homepage_url),
        "url": site_root,
        "logo": _PLACEHOLDER_LOGO,
    }
    if description:
        jsonld["description"] = description[:500]

    if contact_page_url:
        jsonld["contactPoint"] = {
            "@type": "ContactPoint",
            "contactType": "customer support",
            "url": contact_page_url,
        }

    # sameAs links — if any provided, list them; otherwise leave placeholders the
    # site owner must fill (the brand_planner's sameAs_links_to_add tells them which).
    if same_as:
        jsonld["sameAs"] = [s for s in same_as if s][:10]
    else:
        jsonld["sameAs"] = [
            "REPLACE_WITH_LINKEDIN_URL",
            "REPLACE_WITH_TWITTER_URL",
        ]

    # App-typed entities get a couple of extra fields Google expects.
    if schema_type in _TYPES_WITH_APP_SHAPE:
        jsonld.setdefault("applicationCategory", "REPLACE_WITH_APP_CATEGORY (e.g. SportsApplication)")
        jsonld.setdefault("operatingSystem", "REPLACE_WITH_OS (e.g. Android, iOS, Web)")

    notes: list[str] = [
        "Place this inside the <head> of your homepage only — exactly one Organization-type schema per site.",
        f"Set logo to an absolute URL to your logo (PNG/SVG, ≥ 112×112 px) — currently '{_PLACEHOLDER_LOGO}'.",
    ]
    if not same_as:
        notes.append(
            "sameAs is the strongest brand-entity signal — fill with your real social profile URLs "
            "(LinkedIn, Twitter/X, YouTube, Crunchbase, GitHub). Remove any you don't have."
        )
    if not contact_page_url:
        notes.append("Add contactPoint once you have a public contact page or support email.")
    if schema_type in _TYPES_WITH_APP_SHAPE:
        notes.append("applicationCategory and operatingSystem are required by Google for app-typed schemas.")

    html_snippet = (
        '<script type="application/ld+json">\n'
        + json.dumps(jsonld, indent=2, ensure_ascii=False)
        + "\n</script>"
    )

    return {
        "schema_type": schema_type,
        "jsonld": jsonld,
        "html_snippet": html_snippet,
        "notes": notes,
    }


def _domain_name(url: str) -> str:
    netloc = urlparse(url).netloc.lower()
    if netloc.startswith("www."):
        netloc = netloc[4:]
    return netloc.split(".")[0].title() if netloc else "Site"


def _site_root(url: str) -> str:
    p = urlparse(url)
    return f"{p.scheme}://{p.netloc}" if p.scheme and p.netloc else url
