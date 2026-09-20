"""
White-labelling — Phase 6 of AGENCY_MODE_BUILD_PLAN.md.

What these protect, in order of how much damage the failure does:

1. **Injection through branding.** The accent hex lands in a CSS block and the
   agency's name lands in HTML emails and a PDF stylesheet. Anything looser
   than a strict `#RRGGBB` is a CSS-injection path; an unescaped name is HTML
   injection into mail we send.
2. **The uploaded logo.** It must be re-encoded (no EXIF, no smuggled payload),
   SVG must be refused (script on our origin), and a decompression bomb must
   be rejected before it is decoded.
3. **Who may change it.** Branding is the agency's face to its clients — only
   `manage_branding` roles may edit it, and a lapsed/downgraded plan must stop
   applying it without anyone clearing settings.
4. **OPSYRA leaking into a white-labelled session** — the invite email and the
   PDF a client downloads must not carry our name.
5. **Unreadable colours.** Contrast is computed, so every accent must come out
   readable on both themes.
6. **The PDF export itself.** Phase 0 changed the route handlers' signature and
   the PDF builder kept calling the old one; every section failed silently for
   months. `test_pdf_context_sections_are_populated` pins that.
"""

from __future__ import annotations

import base64
import io
import uuid

import pytest
from sqlalchemy import select

from core.database.models import (
    Client,
    OrgMember,
    Organization,
    User,
    Website,
)
from core.database.session import async_session_factory
from modules.agency import branding
from tests.conftest import TEST_MARKER

HEAD = "Authorization"


def auth(token: str) -> dict:
    return {HEAD: f"Bearer {token}"}


def _png(size=(40, 20), color=(26, 115, 232, 255), exif: bool = False, mode="RGBA") -> bytes:
    from PIL import Image

    img = Image.new(mode, size, color if mode == "RGBA" else 0)
    out = io.BytesIO()
    kwargs = {}
    if exif:
        ex = Image.Exif()
        ex[0x010F] = "SecretCameraMaker"     # Make — stands in for GPS/serials
        kwargs["exif"] = ex.tobytes()
    img.save(out, format="PNG", **kwargs)
    return out.getvalue()


def _b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode()


async def _set_tier(org_id, tier: str, status: str = "active") -> None:
    async with async_session_factory() as s:
        org = await s.get(Organization, org_id)
        org.plan_tier = tier
        org.subscription_status = status
        await s.commit()


# ---------------------------------------------------------------------------
# 1. Validation — the injection boundary
# ---------------------------------------------------------------------------

def test_accent_accepts_only_strict_hex():
    assert branding.normalize_accent("#1A73E8") == "#1a73e8"
    assert branding.normalize_accent(None) is None
    assert branding.normalize_accent("") is None
    for bad in ("red", "#fff", "1a73e8", "#1a73e8ff", "#1a73e8;}body{x:y",
                "url(javascript:x)", "#1a73e8 !important", "#gggggg"):
        with pytest.raises(branding.BrandingError):
            branding.normalize_accent(bad)


def test_brand_name_is_collapsed_and_capped():
    assert branding.normalize_brand_name("  Brightwave \n  Digital ") == "Brightwave Digital"
    assert branding.normalize_brand_name("   ") is None
    with pytest.raises(branding.BrandingError):
        branding.normalize_brand_name("x" * 200)


# ---------------------------------------------------------------------------
# 5. Contrast is computed
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("accent", [
    "#00d97e", "#1a73e8", "#0b1f3a", "#ffeb3b", "#ffffff", "#000000",
    "#e91e63", "#7c3aed", "#9e9e9e", "#fde68a",
])
def test_every_accent_is_readable_on_both_themes(accent):
    pal = branding.derive_palette(accent)
    dark_bg, light_bg = (10, 10, 10), (255, 255, 255)
    for theme, bg in (("dark", dark_bg), ("light", light_bg)):
        fill = branding._parse(pal[theme]["--shell-green"])
        assert branding.contrast(fill, bg) >= 4.5, (theme, accent, pal[theme])
        # The ink chosen for ON the accent is the better of the two options.
        ink = branding._parse(pal[theme]["--on-green"])
        other = branding._parse("#ffffff" if pal[theme]["--on-green"] != "#ffffff" else "#03130b")
        assert branding.contrast(fill, ink) >= branding.contrast(fill, other)


def test_a_readable_accent_is_left_untouched():
    """Contrast correction must not repaint an agency colour that already works."""
    assert branding.derive_palette("#00d97e")["dark"]["--shell-green"] == "#00d97e"
    assert branding.derive_palette("#1a73e8")["light"]["--shell-green"] == "#1a73e8"


def test_palette_emits_only_colour_values():
    """Everything the CSS block receives is a computed colour, never input text."""
    import re

    ok = re.compile(r"^(#[0-9a-f]{6}|rgba\(\d{1,3},\d{1,3},\d{1,3},0?\.\d+\))$")
    for theme in branding.derive_palette("#123456").values():
        for value in theme.values():
            assert ok.match(value), value
    for value in branding.pdf_palette("#123456").values():
        assert ok.match(value), value


# ---------------------------------------------------------------------------
# 2. The logo
# ---------------------------------------------------------------------------

def test_logo_is_reencoded_without_metadata():
    from PIL import Image

    raw = _png(exif=True)
    assert b"SecretCameraMaker" in raw          # the fixture really carries EXIF
    out = branding.process_logo(raw)
    assert out.startswith(b"\x89PNG")
    assert b"SecretCameraMaker" not in out
    assert not Image.open(io.BytesIO(out)).getexif()


def test_svg_logo_is_refused():
    svg = b'<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    with pytest.raises(branding.BrandingError) as exc:
        branding.process_logo(svg)
    assert exc.value.code == "logo_svg_unsupported"
    with pytest.raises(branding.BrandingError):
        branding.process_logo(b"   <svg onload='alert(1)'/>")


def test_non_image_and_oversize_logos_are_refused():
    with pytest.raises(branding.BrandingError) as exc:
        branding.process_logo(b"MZ\x90\x00 definitely not an image")
    assert exc.value.code == "logo_unreadable"
    with pytest.raises(branding.BrandingError) as exc:
        branding.process_logo(b"\x89PNG" + b"\x00" * (branding.MAX_LOGO_UPLOAD_BYTES + 1))
    assert exc.value.code == "logo_too_large"


def test_decompression_bomb_is_refused_before_decoding():
    # 5000 × 4000 = 20M pixels: a few KB as a 1-bit PNG, ~80 MB once decoded.
    raw = _png(size=(5000, 4000), mode="1")
    assert len(raw) < branding.MAX_LOGO_UPLOAD_BYTES
    with pytest.raises(branding.BrandingError) as exc:
        branding.process_logo(raw)
    assert exc.value.code == "logo_dimensions"


def test_large_logo_is_downscaled():
    from PIL import Image

    out = branding.process_logo(_png(size=(2400, 600)))
    assert max(Image.open(io.BytesIO(out)).size) <= branding.MAX_LOGO_EDGE


# ---------------------------------------------------------------------------
# 3. API — who may change it, and when it applies
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_owner_can_brand_and_the_session_picks_it_up(client, agency):
    r = await client.patch(
        "/api/v1/agency/branding", headers=auth(agency["owner_token"]),
        json={"enabled": True, "name": "Brightwave", "accent_hex": "#1A73E8"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["accent_hex"] == "#1a73e8"
    assert body["active"] is True
    assert body["palette"]["light"]["--shell-green"] == "#1a73e8"

    me = await client.get("/api/v1/auth/me", headers=auth(agency["owner_token"]))
    brand = me.json()["org"]["branding"]
    assert brand["active"] is True and brand["name"] == "Brightwave"


@pytest.mark.asyncio
async def test_invalid_accent_is_rejected_and_nothing_is_stored(client, agency):
    r = await client.patch(
        "/api/v1/agency/branding", headers=auth(agency["owner_token"]),
        json={"accent_hex": "#000;}*{display:none"},
    )
    assert r.status_code == 422
    assert r.json()["detail"]["error"] == "invalid_accent"
    async with async_session_factory() as s:
        assert (await s.get(Organization, agency["org_id"])).brand_accent_hex is None


@pytest.mark.asyncio
async def test_strategist_cannot_change_branding(client, agency):
    r = await client.patch(
        "/api/v1/agency/branding", headers=auth(agency["staff_token"]),
        json={"enabled": True},
    )
    assert r.status_code == 403
    assert r.json()["detail"]["error"] == "insufficient_role"
    # …but may read it (the settings screen renders read-only for them).
    r = await client.get("/api/v1/agency/branding", headers=auth(agency["staff_token"]))
    assert r.status_code == 200 and r.json()["can_edit"] is False


@pytest.mark.asyncio
async def test_non_agency_plan_cannot_white_label(client, tenants):
    await _set_tier(tenants["a"]["org_id"], "pro")
    r = await client.patch(
        "/api/v1/agency/branding", headers=auth(tenants["a"]["token"]),
        json={"enabled": True},
    )
    assert r.status_code == 403
    assert r.json()["detail"]["error"] == "upgrade_required"


@pytest.mark.asyncio
async def test_downgrade_switches_branding_off_without_losing_settings(client, agency):
    await client.patch(
        "/api/v1/agency/branding", headers=auth(agency["owner_token"]),
        json={"enabled": True, "accent_hex": "#1a73e8"},
    )
    await _set_tier(agency["org_id"], "pro")
    brand = (await client.get(
        "/api/v1/auth/me", headers=auth(agency["owner_token"])
    )).json()["org"]["branding"]
    assert brand["active"] is False
    assert brand["enabled"] is True and brand["accent_hex"] == "#1a73e8"   # kept

    # A lapsed subscription on an agency plan is the same as a downgrade.
    await _set_tier(agency["org_id"], "agency_pro", status="cancelled")
    brand = (await client.get(
        "/api/v1/auth/me", headers=auth(agency["owner_token"])
    )).json()["org"]["branding"]
    assert brand["active"] is False


@pytest.mark.asyncio
async def test_logo_upload_serve_and_delete(client, agency):
    r = await client.put(
        "/api/v1/agency/branding/logo", headers=auth(agency["owner_token"]),
        json={"data_base64": "data:image/png;base64," + _b64(_png(exif=True))},
    )
    assert r.status_code == 200, r.text
    url = r.json()["logo_url"]
    assert url.startswith(f"/api/v1/branding/{agency['org_id']}/logo?v=")

    # Public — no token — because the invite page and emails load it.
    served = await client.get(url)
    assert served.status_code == 200
    assert served.headers["content-type"] == "image/png"
    assert served.headers["x-content-type-options"] == "nosniff"
    assert b"SecretCameraMaker" not in served.content

    r = await client.delete("/api/v1/agency/branding/logo", headers=auth(agency["owner_token"]))
    assert r.status_code == 200 and r.json()["logo_url"] is None
    assert (await client.get(url)).status_code == 404


@pytest.mark.asyncio
async def test_svg_upload_is_refused_over_the_api(client, agency):
    r = await client.put(
        "/api/v1/agency/branding/logo", headers=auth(agency["owner_token"]),
        json={"data_base64": _b64(b"<svg xmlns='http://www.w3.org/2000/svg'/>")},
    )
    assert r.status_code == 422
    assert r.json()["detail"]["error"] == "logo_svg_unsupported"


@pytest.mark.asyncio
async def test_org_load_does_not_drag_the_logo_bytes():
    """The access layer loads the org on EVERY request; the logo column must
    stay deferred or each request pays for up to 1 MB of image."""
    from sqlalchemy import inspect as sa_inspect

    assert sa_inspect(Organization).attrs["brand_logo_png"].deferred is True


async def _make_client_viewer(client, agency):
    from tests.test_team import _make_client_viewer as make

    return await make(client, agency)


@pytest.mark.asyncio
async def test_client_viewer_sees_branding_but_cannot_edit_it(client, agency):
    await client.patch(
        "/api/v1/agency/branding", headers=auth(agency["owner_token"]),
        json={"enabled": True, "name": "Brightwave", "accent_hex": "#7c3aed"},
    )
    viewer_token, _cid, _site = await _make_client_viewer(client, agency)
    brand = (await client.get(
        "/api/v1/auth/me", headers=auth(viewer_token)
    )).json()["org"]["branding"]
    assert brand["active"] is True and brand["accent_hex"] == "#7c3aed"

    r = await client.patch(
        "/api/v1/agency/branding", headers=auth(viewer_token), json={"enabled": False},
    )
    assert r.status_code == 403


# ---------------------------------------------------------------------------
# 4. No OPSYRA in a white-labelled invite
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_invite_page_and_email_are_white_labelled(client, agency):
    from modules.notifications import templates

    await client.patch(
        "/api/v1/agency/branding", headers=auth(agency["owner_token"]),
        json={"enabled": True, "name": "Brightwave", "accent_hex": "#1a73e8"},
    )
    async with async_session_factory() as s:
        folder = Client(org_id=agency["org_id"], name="Kapoor Jewellers")
        s.add(folder)
        await s.commit()
        folder_id = folder.id
    invite = await client.post(
        "/api/v1/agency/team/invites", headers=auth(agency["owner_token"]),
        json={"email": f"cv-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com",
              "role": "client_viewer", "client_id": str(folder_id)},
    )
    assert invite.status_code == 201, invite.text
    token = invite.json()["accept_url"].split("token=")[1]
    peek = (await client.get("/api/v1/auth/invite", params={"token": token})).json()
    assert peek["branding"]["active"] is True
    assert peek["branding"]["name"] == "Brightwave"

    async with async_session_factory() as s:
        org = await s.get(Organization, agency["org_id"])
    brand = templates.EmailBrand.from_brand(branding.resolve(org))
    subject, html, text = templates.team_invite_email(
        org.name, "client_viewer", "https://x.test/invite?token=t",
        is_client_viewer=True, brand=brand,
    )
    for part in (subject, html, text):
        assert "OPSYRA" not in part
        assert "Brightwave" in part
    assert "#1a73e8" in html


def test_agency_name_is_escaped_in_invite_email():
    from modules.notifications import templates

    evil = 'Evil <img src=x onerror=alert(1)> "Co"'
    brand = templates.EmailBrand(name=evil, logo_url=None, accent="#1a73e8", on_accent="#ffffff")
    for b in (brand, None):
        _subject, html, text = templates.team_invite_email(
            evil, "strategist", "https://x.test/invite?token=t", brand=b,
        )
        assert "<img src=x" not in html
        assert "&lt;img src=x" in html
        assert evil in text          # plain text keeps the real name


# ---------------------------------------------------------------------------
# 6. The PDF
# ---------------------------------------------------------------------------

async def _scope_for(agency, user_key="owner"):
    from apps.api.access import AccessContext, WebsiteScope

    async with async_session_factory() as s:
        user_id = agency[f"{user_key}_id"]
        user = await s.get(User, user_id)
        org = await s.get(Organization, agency["org_id"])
        member = (await s.execute(select(OrgMember).where(
            OrgMember.org_id == org.id, OrgMember.user_id == user_id,
        ))).scalar_one()
        website = await s.get(Website, agency["website_ids"][0])
    return WebsiteScope(website=website, ctx=AccessContext(
        user=user, is_admin=False, org=org, member=member,
    ))


@pytest.mark.asyncio
async def test_pdf_context_sections_are_populated(agency):
    """Regression: the builder called the handlers with a stale signature and
    `_safe` swallowed every TypeError, so the export was nearly empty. On a
    fresh site these handlers all return an (empty) 200 payload — None here
    can only mean the call itself failed."""
    from modules.reporting import build_report_context

    scope = await _scope_for(agency)
    async with async_session_factory() as db:
        ctx = await build_report_context(scope, db)
    for section in ("summary", "ai_readiness", "intelligence", "authority",
                    "validated_gaps", "funnel_risk", "strategy", "roadmap", "calendar"):
        assert ctx[section] is not None, f"{section} failed to load"


@pytest.mark.asyncio
async def test_branded_pdf_has_the_agency_look_and_no_opsyra(client, agency):
    from modules.reporting import build_report_context
    from modules.reporting.pdf_report import render_report_html, render_report_pdf

    await client.patch(
        "/api/v1/agency/branding", headers=auth(agency["owner_token"]),
        json={"enabled": True, "name": 'Bright"wave </style>', "accent_hex": "#7c3aed"},
    )
    await client.put(
        "/api/v1/agency/branding/logo", headers=auth(agency["owner_token"]),
        json={"data_base64": _b64(_png())},
    )

    scope = await _scope_for(agency)
    async with async_session_factory() as db:
        ctx = await build_report_context(scope, db)
    html = render_report_html(ctx)

    assert "OPSYRA" not in html
    assert ctx["tier"] is None                      # plan not shown to their client
    assert branding.pdf_palette("#7c3aed")["accent_ink"] in html
    assert "data:image/png;base64," in html         # logo embedded, no network fetch
    # The name reaches the @page footer as a CSS string: quote and </style>
    # must be CSS-escaped there, not break out of the stylesheet.
    assert html.count("</style>") == html.count("<style>")
    assert 'Bright\\22 wave' in html

    pdf = render_report_pdf(ctx)
    assert pdf.startswith(b"%PDF")

    r = await client.get(
        f"/api/v1/websites/{agency['website_ids'][0]}/export/pdf",
        headers=auth(agency["owner_token"]),
    )
    assert r.status_code == 200, r.text
    assert 'filename="bright-wave-style-report-' in r.headers["content-disposition"]


@pytest.mark.asyncio
async def test_unbranded_pdf_is_unchanged(agency):
    from modules.reporting import build_report_context
    from modules.reporting.pdf_report import render_report_html

    scope = await _scope_for(agency)
    async with async_session_factory() as db:
        ctx = await build_report_context(scope, db)
    assert ctx["brand"] is None
    html = render_report_html(ctx)
    assert "OPSYRA" in html and "Generated by OPSYRA" in html
