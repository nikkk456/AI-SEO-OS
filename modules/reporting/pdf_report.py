"""
PDF report builder — compiles every dashboard section a user can access into a
single, beautifully structured PDF.

Design:
  * We reuse the existing API route handlers as the data source so the PDF always
    mirrors exactly what each dashboard tab renders. They are plain async
    functions (the FastAPI `Depends(...)` defaults only fire when FastAPI itself
    calls them), so we can invoke them directly with `(website_id, scope, db)`,
    passing the `WebsiteScope` the export route already resolved. Each is wrapped in a guard that returns None on any failure — a missing
    dataset or an entitlement gap simply omits that section, mirroring the
    frontend's `Promise.allSettled` + `canAccess` behaviour.
  * The collected context is rendered through a Jinja2 HTML template and turned
    into a PDF by WeasyPrint, which gives us real page breaks, running
    headers/footers, page numbers and print-grade typography — none of which the
    browser's Ctrl+P produces cleanly.

WeasyPrint and its system libraries (Pango/Cairo) are present in the Docker
image; the import is deferred to call time so importing this module never fails
on a host without those libs.
"""

from __future__ import annotations

import base64
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable

from sqlalchemy.ext.asyncio import AsyncSession

from core.logging import get_logger
from modules.billing.entitlements import has_feature_for_tier

logger = get_logger(__name__)

_TEMPLATE_DIR = Path(__file__).parent / "templates"

# The OPSYRA "knot" glyph — the same vector path the app renders inline
# (Frontend .../components/LogoMark.tsx, sourced from public/animated_logo.svg).
# Embedded as vector so the brand mark stays crisp at any zoom in the PDF.
_OPSYRA_LOGO_PATH = (
    "M 196.00 141.00 L 129.00 140.00 L 133.04 144.15 L 130.78 103.73 L 130.78 103.73 "
    "L 130.39 100.07 L 129.63 96.45 L 128.51 92.91 L 127.04 89.48 L 125.23 86.21 "
    "L 123.11 83.12 L 120.70 80.24 L 118.02 77.62 L 115.10 75.27 L 111.98 73.22 "
    "L 108.67 71.49 L 105.22 70.10 L 101.67 69.06 L 98.04 68.39 L 94.39 68.08 "
    "L 90.74 68.15 L 87.13 68.60 L 83.61 69.41 L 80.21 70.59 L 76.96 72.11 "
    "L 73.89 73.96 L 71.05 76.13 L 68.46 78.59 L 66.14 81.31 L 64.13 84.27 "
    "L 62.43 87.43 L 61.08 90.77 L 60.08 94.24 L 59.44 97.82 L 59.17 101.46 "
    "L 59.28 105.13 L 59.76 108.78 L 60.60 112.39 L 61.81 115.91 L 63.36 119.30 "
    "L 65.24 122.54 L 67.43 125.58 L 69.90 128.40 L 72.64 130.96 L 75.61 133.24 "
    "L 78.78 135.22 L 82.13 136.87 L 85.60 138.18 L 89.18 139.13 L 92.81 139.72 "
    "L 92.81 139.72 L 133.04 144.15 L 129.00 140.00 L 129.00 206.00 L 133.84 199.29 "
    "L 87.99 203.10 L 87.99 203.10 L 84.02 203.63 L 80.11 204.55 L 76.29 205.86 "
    "L 72.59 207.54 L 69.07 209.57 L 65.75 211.93 L 62.67 214.60 L 59.86 217.55 "
    "L 57.34 220.75 L 55.16 224.17 L 53.31 227.78 L 51.84 231.52 L 50.74 235.38 "
    "L 50.04 239.31 L 49.74 243.26 L 49.84 247.20 L 50.34 251.08 L 51.23 254.87 "
    "L 52.52 258.53 L 54.18 262.02 L 56.19 265.31 L 58.54 268.36 L 61.20 271.13 "
    "L 64.15 273.61 L 67.36 275.77 L 70.78 277.57 L 74.39 279.02 L 78.15 280.08 "
    "L 82.03 280.75 L 85.97 281.03 L 89.95 280.91 L 93.91 280.38 L 97.83 279.47 "
    "L 101.65 278.17 L 105.35 276.50 L 108.87 274.47 L 112.20 272.11 L 115.28 269.45 "
    "L 118.10 266.50 L 120.62 263.30 L 122.81 259.89 L 124.66 256.29 L 126.14 252.54 "
    "L 127.24 248.68 L 127.95 244.76 L 127.95 244.76 L 133.84 199.29 L 129.00 206.00 "
    "L 196.00 141.00 L 189.19 145.80 L 235.53 138.87 L 235.53 138.87 L 239.42 138.09 "
    "L 243.24 136.92 L 246.94 135.38 L 250.49 133.47 L 253.85 131.23 L 257.00 128.67 "
    "L 259.88 125.82 L 262.49 122.71 L 264.78 119.36 L 266.74 115.82 L 268.35 112.12 "
    "L 269.59 108.29 L 270.45 104.38 L 270.92 100.43 L 270.99 96.47 L 270.66 92.55 "
    "L 269.95 88.70 L 268.85 84.97 L 267.37 81.39 L 265.53 78.00 L 263.36 74.84 "
    "L 260.86 71.92 L 258.07 69.30 L 255.02 66.98 L 251.73 65.01 L 248.25 63.38 "
    "L 244.60 62.13 L 240.82 61.26 L 236.95 60.79 L 233.03 60.72 L 229.10 61.04 "
    "L 225.20 61.76 L 221.36 62.87 L 217.64 64.35 L 214.06 66.20 L 210.67 68.39 "
    "L 207.49 70.90 L 204.56 73.71 L 201.91 76.78 L 199.56 80.09 L 197.55 83.61 "
    "L 195.88 87.28 L 194.58 91.09 L 193.66 94.99 L 193.13 98.94 L 193.13 98.94 "
    "L 189.19 145.80 Z"
)


async def _safe(coro: Awaitable[Any], section: str) -> Any | None:
    """Await a handler coroutine, swallowing any failure (returns None)."""
    try:
        return await coro
    except Exception as exc:  # noqa: BLE001 — a failed section must not kill the report
        logger.info("report section skipped", section=section, error=str(exc))
        return None


def _gated(scope: Any, feature: str) -> bool:
    """Same gate the dashboard applies: the ORGANIZATION's plan, admin passes.

    Calling a route handler directly skips its `Depends(resolve_website(
    feature=...))`, so each section's feature must be checked here — and with
    the same key the route itself declares, or the PDF and the dashboard
    disagree about what a plan includes.
    """
    return scope.is_admin or has_feature_for_tier(scope.tier, feature)


async def build_report_context(scope: Any, db: AsyncSession) -> dict[str, Any]:
    """Gather every accessible dashboard dataset into one render context.

    `scope` is the `WebsiteScope` the export route resolved — the handlers take
    exactly that object in place of their `resolve_website` dependency. (Until
    Phase 6 this passed `(website_id, user, db)`, the pre-Phase-0 signature;
    every call raised, `_safe` swallowed it, and the PDF shipped nearly empty.
    `tests/test_branding.py` now pins that the sections are populated.)

    Imports of the route handlers are deferred to avoid an import cycle
    (routes → reporting → routes).
    """
    from apps.api.routes.ai_readiness import get_ai_readiness
    from apps.api.routes.ai_visibility import get_ai_visibility
    from apps.api.routes.content_calendar import get_content_calendar
    from apps.api.routes.entity_optimization import get_entity_optimization
    from apps.api.routes.strategy import (
        get_authority_scores,
        get_content_roadmap,
        get_funnel_risk,
        get_seo_strategy,
        get_strategic_content_gaps,
        get_validated_gaps,
    )
    from apps.api.routes.websites import get_intelligence, get_website_summary
    from core.database.models import Organization
    from modules.agency import branding

    website_id = scope.website_id

    # Always-available core (no entitlement gate beyond ownership, checked upstream).
    summary = await _safe(get_website_summary(website_id, scope, db), "summary")
    ai_readiness = await _safe(get_ai_readiness(website_id, scope, db), "ai_readiness")
    intelligence = None
    if _gated(scope, "intelligence"):   # the dashboard's tab gate; route has none
        intelligence = await _safe(get_intelligence(website_id, scope, db), "intelligence")
    # Brand-entity plan feeds the "Critical Actions" list (same as the dashboard).
    entity_optimization = await _safe(
        get_entity_optimization(website_id, scope, db), "entity_optimization"
    )

    authority = None
    if _gated(scope, "authority"):
        authority = await _safe(get_authority_scores(website_id, scope, db), "authority")

    validated_gaps = strategic_gaps = None
    if _gated(scope, "gaps_view"):
        validated_gaps = await _safe(
            get_validated_gaps(website_id, scope, db), "validated_gaps"
        )
        strategic_gaps = await _safe(
            get_strategic_content_gaps(website_id, scope, db), "strategic_gaps"
        )

    ai_visibility = None
    if _gated(scope, "ai_visibility_view"):
        ai_visibility = await _safe(get_ai_visibility(website_id, scope, db), "ai_visibility")

    strategy = roadmap = funnel_risk = None
    if _gated(scope, "strategy"):
        funnel_risk = await _safe(get_funnel_risk(website_id, scope, db), "funnel_risk")
        strategy = await _safe(
            get_seo_strategy(website_id, scope, None, None, None, db), "strategy"
        )
        roadmap = await _safe(get_content_roadmap(website_id, scope, db), "roadmap")

    calendar = None
    if _gated(scope, "calendar"):
        calendar = await _safe(get_content_calendar(website_id, scope, db), "calendar")

    domain = (summary or {}).get("website", {}).get("domain") or "your website"
    generated = datetime.now(timezone.utc)

    business_understanding = (intelligence or {}).get("business_understanding")
    priorities = _compute_priorities(
        funnel_risk, entity_optimization, ai_readiness, business_understanding
    )
    quick_wins = _compute_quick_wins(strategic_gaps)

    # Branding follows the WEBSITE's organization, not the caller's session —
    # so an admin exporting an agency client's report still gets the agency's
    # PDF, exactly what that client would download.
    org = (
        await db.get(Organization, scope.website.org_id)
        if scope.website.org_id else None
    )
    brand = await _pdf_brand(db, org, branding)

    return {
        "domain": domain,
        "logo_path": _OPSYRA_LOGO_PATH,
        "brand": brand,
        # A white-labelled report is handed to the agency's client, who has no
        # business seeing which of our plans the agency is on.
        "tier": None if brand else ("admin" if scope.is_admin else scope.tier),
        "generated_at": generated,
        "generated_label": generated.strftime("%d %B %Y, %H:%M UTC"),
        "summary": summary,
        "intelligence": intelligence,
        "ai_readiness": ai_readiness,
        "ai_visibility": ai_visibility,
        "authority": authority,
        "validated_gaps": validated_gaps,
        "funnel_risk": funnel_risk,
        "strategy": strategy,
        "roadmap": roadmap,
        "calendar": calendar,
        "priorities": priorities,
        "quick_wins": quick_wins,
    }


async def _pdf_brand(db: AsyncSession, org: Any, branding: Any) -> dict[str, Any] | None:
    """The agency's white-label for the PDF, or None to render as OPSYRA.

    The logo is embedded as a data: URI so WeasyPrint never makes a network
    request while rendering.
    """
    brand = branding.resolve(org)
    if not brand.active:
        return None
    logo_uri = None
    if brand.logo_url:
        from sqlalchemy import select
        from core.database.models import Organization

        png = (await db.execute(
            select(Organization.brand_logo_png).where(Organization.id == org.id)
        )).scalar_one_or_none()
        if png:
            logo_uri = "data:image/png;base64," + base64.b64encode(png).decode("ascii")
    return {
        "name": brand.name,
        "logo_uri": logo_uri,
        # No accent set → the stock palette, still without OPSYRA marks.
        "palette": branding.pdf_palette(brand.accent_hex) if brand.accent_hex else None,
    }


def _compute_priorities(
    funnel_risk: Any, entity_optimization: Any, ai_readiness: Any, bu: Any
) -> list[dict[str, Any]]:
    """The dashboard's "Critical Actions" list, computed server-side.

    Ported from PrioritiesGrid.collectCritical so the PDF and the live Overview
    tab surface the exact same highest-leverage fixes.
    """
    out: list[dict[str, Any]] = []
    fr = funnel_risk or {}
    stats = fr.get("stats") or {}

    if (stats.get("high_risk_tofu_pages") or 0) > 0:
        out.append({
            "label": f"{stats['high_risk_tofu_pages']} TOFU pages are losing clicks and not being cited",
            "detail": "Add unique data or rebuild as comparisons.",
            "severity": "critical",
        })
    if (stats.get("tofu_neither_citable_nor_click_worthy") or 0) > 0:
        out.append({
            "label": f"{stats['tofu_neither_citable_nor_click_worthy']} pages are neither citable nor click-worthy",
            "detail": "Consolidate or remove.",
            "severity": "high",
        })

    brand = (entity_optimization or {}).get("brand_plan") or {}
    recs = brand.get("recommendations") or []
    if brand.get("strength") == "weak" and recs:
        top = next((r for r in recs if r.get("priority") == "critical"), recs[0])
        out.append({
            "label": "Brand entity strength is weak",
            "detail": top.get("action"),
            "severity": "critical",
        })
    elif (bu or {}).get("brand_entity_strength") == "weak":
        out.append({
            "label": "Brand entity strength is weak",
            "detail": (bu or {}).get("brand_entity_strength_reason")
            or "Add Organization schema on your homepage (name, logo, contact, sameAs links, "
               "founding date) so AI engines recognise your brand.",
            "severity": "critical",
        })

    very_low = ((ai_readiness or {}).get("citability_summary") or {}).get("pages_below_30") or 0
    if very_low > 5:
        out.append({
            "label": f"{very_low} pages have AI Citability below 30",
            "detail": "These pages cannot be cited in AI Overviews — review the per-page fix plans.",
            "severity": "high",
        })

    if fr.get("mofu_bofu_protection_score") == "low":
        out.append({
            "label": "MOFU / BOFU protection is low",
            "detail": "Few commercial / transactional pages exist — revenue is exposed to AI cannibalisation.",
            "severity": "high",
        })

    return out[:5]


def _compute_quick_wins(strategic_gaps: Any) -> list[dict[str, Any]]:
    """The dashboard's "Quick Wins" list (page-level fixes), computed server-side."""
    gaps = (strategic_gaps or {}).get("quick_win_gaps") or []
    return [
        {
            "title": g.get("gap_within_page"),
            "url": g.get("existing_page_url"),
            "effort": g.get("effort"),
        }
        for g in gaps[:5]
    ]


def render_report_pdf(context: dict[str, Any]) -> bytes:
    """Render the gathered context to PDF bytes via Jinja2 + WeasyPrint."""
    from weasyprint import HTML

    html = render_report_html(context)
    return HTML(string=html, base_url=str(_TEMPLATE_DIR)).write_pdf()


def render_report_html(context: dict[str, Any]) -> str:
    """The report as HTML — the PDF's source, and what tests assert against."""
    from jinja2 import Environment, FileSystemLoader, select_autoescape

    env = Environment(
        loader=FileSystemLoader(str(_TEMPLATE_DIR)),
        autoescape=select_autoescape(["html", "xml"]),
    )
    env.filters["fmt_int"] = _fmt_int
    env.filters["pct"] = _pct
    env.filters["titleize"] = _titleize
    env.filters["r0"] = _round0
    env.filters["r1"] = _round1
    env.filters["css_str"] = _css_str

    return env.get_template("report.html").render(**context)


# ---------------------------------------------------------------------------
# Jinja filters
# ---------------------------------------------------------------------------

def _css_str(value: Any) -> Any:
    """Make text safe inside a CSS string literal (the @page footer).

    HTML autoescaping is the wrong tool there: `&#34;` inside a <style> block is
    not decoded, so a quote in an agency's name would print as entity soup, and
    a backslash would still escape the closing quote. CSS hex escapes are
    correct in both respects, and escaping `<` keeps `</style>` from ever
    appearing in the output.
    """
    from markupsafe import Markup

    out = []
    for ch in str(value or ""):
        if ch in '"\\<>&\'' or ord(ch) < 0x20:
            out.append(f"\\{ord(ch):x} ")
        else:
            out.append(ch)
    return Markup("".join(out))


def _fmt_int(value: Any) -> str:
    try:
        return f"{int(value):,}"
    except (TypeError, ValueError):
        return "—"


def _pct(value: Any, digits: int = 0) -> str:
    try:
        return f"{float(value) * 100:.{digits}f}%"
    except (TypeError, ValueError):
        return "—"


def _titleize(value: Any) -> str:
    if not value:
        return ""
    return str(value).replace("_", " ").replace("-", " ").strip().title()


def _round0(value: Any) -> Any:
    """Round to a whole number, coercing strings; '—' if not numeric.

    Some scores arrive as strings (or None) from the model layer, so a bare
    Jinja `|round` would crash. This makes every numeric cell render-safe.
    """
    try:
        return int(round(float(value)))
    except (TypeError, ValueError):
        return "—"


def _round1(value: Any) -> Any:
    """Round to one decimal place, coercing strings; '—' if not numeric."""
    try:
        return f"{float(value):.1f}"
    except (TypeError, ValueError):
        return "—"
