"""
Admin-cookie precedence guards.

The bug these exist to prevent, found by a user opening the agency portfolio in
the same browser they use for the admin panel:

`_load_context` resolved the admin session cookie BEFORE the bearer token. Any
customer request from a browser that also held an admin cookie was therefore
treated as an admin, which broke two things at once:

  * the agency portfolio resolved to an admin with no organization, rendering
    empty with a 1,000,000-site limit;
  * every per-site entitlement check resolved to tier "admin", so a free
    account saw every paid feature unlocked — the paywall could not be tested.

The rule now: **a valid bearer token always wins.** The admin panel never sends
one (`adminHeaders()` in adminApi.ts has no Authorization header), so a request
carrying a token is unambiguously a customer's own session.

The admin panel's own access must keep working, so these tests assert both
directions — the fix is only correct if it does not lock admins out.
"""

from __future__ import annotations

import pytest

from core.database.models import Organization
from core.database.session import async_session_factory
from modules.admin import security as admin_sec


@pytest.fixture
async def admin_cookie() -> dict[str, str]:
    """A real, live admin session cookie (jti recorded in Redis)."""
    token, _csrf = await admin_sec.make_session(
        "00000000-0000-0000-0000-0000000000ad", "guard@test.local"
    )
    return {admin_sec.ADMIN_SESSION_COOKIE: token}


async def _set_org_tier(org_id, tier: str) -> None:
    async with async_session_factory() as s:
        org = await s.get(Organization, org_id)
        org.plan_tier = tier
        org.subscription_status = "active"
        await s.commit()


# ---------------------------------------------------------------------------
# A customer's token must win over a stale admin cookie
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_portfolio_ignores_admin_cookie_when_a_token_is_present(
    client, agency, admin_cookie
):
    """The exact user-reported symptom: 0 sites and a 1,000,000 limit."""
    headers = {"Authorization": f"Bearer {agency['owner_token']}"}

    plain = await client.get("/api/v1/agency/portfolio", headers=headers)
    withcookie = await client.get(
        "/api/v1/agency/portfolio", headers=headers, cookies=admin_cookie
    )

    assert plain.status_code == 200, plain.text
    assert withcookie.status_code == 200, withcookie.text

    assert withcookie.json()["totals"] == plain.json()["totals"], (
        "an admin cookie changed what the agency sees in its own portfolio"
    )
    assert withcookie.json()["limits"]["websites"] == plain.json()["limits"]["websites"]
    assert withcookie.json()["limits"]["websites"] < 1000, (
        "resolved to the admin 'unlimited' site limit instead of the org's plan"
    )


@pytest.mark.asyncio
async def test_paywall_holds_when_an_admin_cookie_is_present(
    client, tenants, admin_cookie
):
    """A free account must not gain paid features by holding an admin cookie.

    This is the more dangerous half: it silently disables the paywall for
    anyone who has ever signed into the admin panel in that browser.
    """
    await _set_org_tier(tenants["a"]["org_id"], "free")
    headers = {"Authorization": f"Bearer {tenants['a']['token']}"}
    website_id = tenants["a"]["website_id"]

    for path in ("authority", "seo-strategy", "export/pdf"):
        url = f"/api/v1/websites/{website_id}/{path}"
        plain = await client.get(url, headers=headers)
        withcookie = await client.get(url, headers=headers, cookies=admin_cookie)

        assert plain.status_code == 403, f"free tier reached /{path}: {plain.text[:120]}"
        assert withcookie.status_code == 403, (
            f"admin cookie unlocked /{path} for a free account "
            f"({withcookie.status_code}) — the paywall is bypassable"
        )


# ---------------------------------------------------------------------------
# …without locking the admin panel out
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_admin_cookie_alone_still_reaches_any_website(
    client, tenants, admin_cookie
):
    """The admin panel authenticates by cookie only and inspects any site."""
    resp = await client.get(
        f"/api/v1/websites/{tenants['b']['website_id']}/ai-readiness",
        cookies=admin_cookie,
    )
    assert resp.status_code == 200, (
        f"admin panel lost access to a customer site: {resp.status_code} {resp.text[:160]}"
    )


@pytest.mark.asyncio
async def test_admin_cookie_alone_gets_an_honest_error_on_org_endpoints(
    client, admin_cookie
):
    """An admin session belongs to no organization.

    Returning an empty portfolio (with an 'unlimited' limit) looked like a
    broken account; 404 says what is actually true.
    """
    resp = await client.get("/api/v1/agency/portfolio", cookies=admin_cookie)
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_invalid_token_falls_back_to_the_admin_cookie(
    client, tenants, admin_cookie
):
    """A stale customer token must not lock an admin out of the admin panel."""
    resp = await client.get(
        f"/api/v1/websites/{tenants['b']['website_id']}/ai-readiness",
        headers={"Authorization": "Bearer not-a-real-token"},
        cookies=admin_cookie,
    )
    assert resp.status_code == 200, (
        "a garbage bearer token blocked a valid admin session"
    )


@pytest.mark.asyncio
async def test_no_credentials_at_all_is_401(client, tenants):
    resp = await client.get(f"/api/v1/websites/{tenants['a']['website_id']}")
    assert resp.status_code == 401
