"""
Billing — add-ons, top-up credits and quota enforcement (Phase 7).

Every test here guards something that costs money if it breaks:

1. **Capacity is granted by PAYMENT, not by asking.** An add-on row written at
   checkout must not raise the cap until Razorpay confirms it, or anyone could
   mint client sites by opening (and abandoning) a payment form.
2. **Credits are granted exactly once.** The client's verify callback and the
   webhook both fire for the same payment; if granting were not idempotent a
   replayed webhook would hand out free credits forever.
3. **Spending is atomic.** Two concurrent generations must not both take the
   last credit — the same race `quotas.reserve()` was built to survive.
4. **Monthly allowance first, credits second.** Reaching for a paid credit
   while free quota remained is charging for something already owned.
5. **A refund goes back to the pot it came from.** Refunding a credit into the
   monthly counter destroys a paid credit; the reverse mints a free one.
6. **Only `billing` may spend.** Anyone else pressing Buy would be putting
   charges on the agency's card.
7. **The cap and the number shown beside it agree.** "9 / 10" plus a refusal is
   a support ticket every time.
"""

from __future__ import annotations

import asyncio
import uuid

import pytest
from sqlalchemy import delete, select

from core.database.models import (
    ADDON_EXTRA_SEATS,
    ADDON_EXTRA_SITES,
    OrgAddon,
    OrgCreditPurchase,
    OrgCreditWallet,
    Organization,
)
from core.database.session import async_session_factory
from modules.billing import addons, quotas
from modules.billing.entitlements import (
    seat_limit_for_tier,
    website_limit_for_tier,
)

HEAD = "Authorization"


def auth(token: str) -> dict:
    return {HEAD: f"Bearer {token}"}


async def _set_tier(org_id, tier: str) -> None:
    async with async_session_factory() as s:
        org = await s.get(Organization, org_id)
        org.plan_tier = tier
        org.subscription_status = "active"
        await s.commit()


async def _add_addon(org_id, kind: str, quantity: int, status: str = "active",
                     cancel_requested=False) -> uuid.UUID:
    from datetime import datetime, timezone

    async with async_session_factory() as s:
        row = OrgAddon(
            org_id=org_id, kind=kind, quantity=quantity, status=status,
            razorpay_subscription_id=f"sub_test_{uuid.uuid4().hex[:12]}",
            cancel_requested_at=datetime.now(timezone.utc) if cancel_requested else None,
        )
        s.add(row)
        await s.commit()
        return row.id


async def _grant(org_id, metric: str, units: int) -> None:
    """Put paid credits on the wallet the way a real purchase does."""
    async with async_session_factory() as s:
        purchase = OrgCreditPurchase(
            org_id=org_id, metric=metric, packs=1, units=units, amount_paise=1,
            razorpay_order_id=f"order_{uuid.uuid4().hex[:16]}", status="created",
        )
        s.add(purchase)
        await s.flush()
        await addons.grant_purchase(s, purchase)
        await s.commit()


async def _clear_quota(org_id) -> None:
    from sqlalchemy import text

    async with async_session_factory() as s:
        await s.execute(text("DELETE FROM org_usage_counters WHERE org_id = :o"),
                        {"o": org_id})
        await s.execute(delete(OrgCreditWallet).where(OrgCreditWallet.org_id == org_id))
        await s.execute(delete(OrgAddon).where(OrgAddon.org_id == org_id))
        await s.commit()


# ---------------------------------------------------------------------------
# 1 + 7. Capacity follows payment, and the displayed cap agrees with it
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_paid_addons_raise_the_cap_and_unpaid_ones_do_not(agency):
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    base_sites = website_limit_for_tier("agency_pro")
    base_seats = seat_limit_for_tier("agency_pro")

    async with async_session_factory() as s:
        assert await addons.site_limit(s, org_id, "agency_pro") == base_sites

    # Checkout started but never paid — must NOT grant capacity.
    await _add_addon(org_id, ADDON_EXTRA_SITES, 3, status="created")
    async with async_session_factory() as s:
        assert await addons.site_limit(s, org_id, "agency_pro") == base_sites, (
            "an unpaid add-on granted capacity — sites could be minted by "
            "opening a payment form and closing it"
        )

    await _add_addon(org_id, ADDON_EXTRA_SITES, 3, status="active")
    await _add_addon(org_id, ADDON_EXTRA_SEATS, 2, status="active")
    async with async_session_factory() as s:
        assert await addons.site_limit(s, org_id, "agency_pro") == base_sites + 3
        assert await addons.seat_limit(s, org_id, "agency_pro") == base_seats + 2


@pytest.mark.asyncio
async def test_cancelled_addon_keeps_capacity_until_the_cycle_ends(agency):
    """They paid for this cycle. Removing the capacity the moment they cancel
    would strand sites over the cap mid-month."""
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _add_addon(org_id, ADDON_EXTRA_SITES, 2, status="active", cancel_requested=True)
    async with async_session_factory() as s:
        assert await addons.site_limit(s, org_id, "agency_pro") == \
            website_limit_for_tier("agency_pro") + 2

    # Razorpay moves it out of a live state at the period end → capacity drops.
    async with async_session_factory() as s:
        row = (await s.execute(select(OrgAddon).where(OrgAddon.org_id == org_id))).scalars().first()
        row.status = "expired"
        await s.commit()
    async with async_session_factory() as s:
        assert await addons.site_limit(s, org_id, "agency_pro") == \
            website_limit_for_tier("agency_pro")


@pytest.mark.asyncio
async def test_unlimited_plans_stay_unlimited_with_addons(agency):
    """Network has unlimited seats. base + extra must stay unlimited, never a
    number — arithmetic on None is how an unlimited plan silently gains a cap."""
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _add_addon(org_id, ADDON_EXTRA_SEATS, 5, status="active")
    async with async_session_factory() as s:
        assert await addons.seat_limit(s, org_id, "agency_network") is None


@pytest.mark.asyncio
async def test_site_cap_and_displayed_limit_come_from_one_place(client, agency):
    """The Clients screen's number and the refusal must never disagree."""
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _set_tier(org_id, "agency_pro")
    await _add_addon(org_id, ADDON_EXTRA_SITES, 4, status="active")

    shown = (await client.get("/api/v1/agency/clients",
                              headers=auth(agency["owner_token"]))).json()
    async with async_session_factory() as s:
        enforced = await addons.site_limit(s, org_id, "agency_pro")
    assert shown["site_usage"]["limit"] == enforced == website_limit_for_tier("agency_pro") + 4

    portfolio = (await client.get("/api/v1/agency/portfolio",
                                  headers=auth(agency["owner_token"]))).json()
    assert portfolio["limits"]["websites"] == enforced


@pytest.mark.asyncio
async def test_a_bought_seat_actually_lets_another_member_in(client, agency):
    """The cap is only real if the invite it blocks now succeeds."""
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _set_tier(org_id, "agency_studio")            # 3 seats, 2 already used

    emails = [f"seat{i}-{uuid.uuid4().hex[:6]}@pytest-isolation.example.com" for i in range(2)]
    first = await client.post(
        "/api/v1/agency/team/invites", headers=auth(agency["owner_token"]),
        json={"email": emails[0], "role": "strategist"},
    )
    assert first.status_code == 201, first.text          # 3rd of 3 seats

    blocked = await client.post(
        "/api/v1/agency/team/invites", headers=auth(agency["owner_token"]),
        json={"email": emails[1], "role": "strategist"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["detail"]["error"] == "seat_limit_reached"

    await _add_addon(org_id, ADDON_EXTRA_SEATS, 1, status="active")
    allowed = await client.post(
        "/api/v1/agency/team/invites", headers=auth(agency["owner_token"]),
        json={"email": emails[1], "role": "strategist"},
    )
    assert allowed.status_code == 201, allowed.text

    team = (await client.get("/api/v1/agency/team", headers=auth(agency["owner_token"]))).json()
    assert team["seats"]["limit"] == seat_limit_for_tier("agency_studio") + 1


# ---------------------------------------------------------------------------
# 2 + 3. Credits: granted once, spent atomically
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_credits_are_granted_exactly_once(agency):
    org_id = agency["org_id"]
    await _clear_quota(org_id)

    async with async_session_factory() as s:
        purchase = OrgCreditPurchase(
            org_id=org_id, metric=quotas.QUOTA_ARTICLES, packs=1, units=25,
            amount_paise=589900, razorpay_order_id=f"order_{uuid.uuid4().hex[:16]}",
        )
        s.add(purchase)
        await s.flush()
        assert await addons.grant_purchase(s, purchase) is True
        # The webhook arrives for the same payment the client already verified.
        assert await addons.grant_purchase(s, purchase) is False
        await s.commit()

    async with async_session_factory() as s:
        assert await addons.balance(s, org_id, quotas.QUOTA_ARTICLES) == 25


@pytest.mark.asyncio
async def test_concurrent_spends_cannot_overdraw_the_wallet(agency):
    """20 callers, 3 credits. The naive read-then-write lets them all through."""
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _grant(org_id, quotas.QUOTA_ARTICLES, 3)

    async def spend_one():
        async with async_session_factory() as s:
            left = await addons.spend(s, org_id, quotas.QUOTA_ARTICLES)
            await s.commit()
            return left is not None

    results = await asyncio.gather(*(spend_one() for _ in range(20)))
    assert sum(results) == 3, f"{sum(results)} of 20 spends got a credit against a balance of 3"

    async with async_session_factory() as s:
        assert await addons.balance(s, org_id, quotas.QUOTA_ARTICLES) == 0


@pytest.mark.asyncio
async def test_refund_is_clamped(agency):
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _grant(org_id, quotas.QUOTA_ARTICLES, 1)

    async with async_session_factory() as s:
        await addons.spend(s, org_id, quotas.QUOTA_ARTICLES)
        await addons.refund(s, org_id, quotas.QUOTA_ARTICLES)
        await addons.refund(s, org_id, quotas.QUOTA_ARTICLES)   # double refund
        await s.commit()
    async with async_session_factory() as s:
        assert await addons.balance(s, org_id, quotas.QUOTA_ARTICLES) == 1, \
            "a double refund minted credits"


# ---------------------------------------------------------------------------
# 4 + 5. Allowance first, credits second — and refunds go back correctly
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_monthly_allowance_is_spent_before_bought_credits(agency):
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _grant(org_id, quotas.QUOTA_PITCH_AUDITS, 5)
    limit = quotas.monthly_quota_for_tier("agency_studio", quotas.QUOTA_PITCH_AUDITS) \
        if hasattr(quotas, "monthly_quota_for_tier") else 3

    async with async_session_factory() as s:
        for _ in range(limit):
            taken = await quotas.reserve(s, org_id, "agency_studio", quotas.QUOTA_PITCH_AUDITS)
            assert taken.from_credit is False, "a paid credit was spent while free quota remained"
        await s.commit()

    async with async_session_factory() as s:
        assert await addons.balance(s, org_id, quotas.QUOTA_PITCH_AUDITS) == 5

        taken = await quotas.reserve(s, org_id, "agency_studio", quotas.QUOTA_PITCH_AUDITS)
        assert taken.from_credit is True and taken.credits_left == 4
        await s.commit()


@pytest.mark.asyncio
async def test_release_refunds_the_pot_it_came_from(agency):
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _grant(org_id, quotas.QUOTA_ARTICLES, 2)

    async with async_session_factory() as s:
        monthly = await quotas.reserve(s, org_id, "agency_studio", quotas.QUOTA_ARTICLES)
        assert monthly.from_credit is False
        await quotas.release(s, org_id, monthly)
        await s.commit()
        assert await quotas.usage(s, org_id, quotas.QUOTA_ARTICLES) == 0
        assert await addons.balance(s, org_id, quotas.QUOTA_ARTICLES) == 2, \
            "a monthly reservation was refunded into the credit wallet"

    # Exhaust the month so the next reservation must come from credits.
    limit = 40
    async with async_session_factory() as s:
        for _ in range(limit):
            await quotas.reserve(s, org_id, "agency_studio", quotas.QUOTA_ARTICLES)
        await s.commit()

    async with async_session_factory() as s:
        credit = await quotas.reserve(s, org_id, "agency_studio", quotas.QUOTA_ARTICLES)
        assert credit.from_credit is True
        await quotas.release(s, org_id, credit)
        await s.commit()
        assert await addons.balance(s, org_id, quotas.QUOTA_ARTICLES) == 2
        assert await quotas.usage(s, org_id, quotas.QUOTA_ARTICLES) == limit, \
            "a credit refund was written into the monthly counter"


@pytest.mark.asyncio
async def test_quota_exhausted_with_no_credits_is_a_clean_403(client, agency):
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    async with async_session_factory() as s:
        for _ in range(3):
            await quotas.reserve(s, org_id, "agency_studio", quotas.QUOTA_PITCH_AUDITS)
        await s.commit()
        with pytest.raises(quotas.QuotaExceeded) as exc:
            await quotas.reserve(s, org_id, "agency_studio", quotas.QUOTA_PITCH_AUDITS)
    detail = exc.value.as_detail("agency_studio")
    assert detail["error"] == "quota_exceeded"
    assert detail["credits"] == 0
    assert "top-up" in detail["message"]


# ---------------------------------------------------------------------------
# 6. Only `billing` may spend
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_only_the_owner_can_buy(client, agency, monkeypatch):
    """A strategist pressing Buy would be charging the agency's card."""
    called = []
    monkeypatch.setattr(
        "modules.billing.razorpay_client.create_addon_subscription",
        lambda *a, **k: called.append(a) or {"id": "sub_should_not_happen"},
    )
    r = await client.post(
        "/api/v1/agency/billing/addons", headers=auth(agency["staff_token"]),
        json={"kind": "extra_sites", "quantity": 1},
    )
    assert r.status_code == 403
    assert r.json()["detail"]["error"] == "insufficient_role"
    assert not called, "Razorpay was called before the role was checked"

    r = await client.post(
        "/api/v1/agency/billing/credits", headers=auth(agency["staff_token"]),
        json={"metric": "articles", "packs": 1},
    )
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_staff_can_read_billing_but_sees_it_is_read_only(client, agency):
    r = await client.get("/api/v1/agency/billing", headers=auth(agency["staff_token"]))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["can_buy"] is False
    assert body["plan"]["tier"] == "agency"      # fixture tier (legacy alias)
    assert "articles" in body["usage"]
    assert body["catalogue"]["recurring"], "nothing is purchasable"


@pytest.mark.asyncio
async def test_a_non_agency_plan_cannot_reach_agency_billing(client, tenants):
    await _set_tier(tenants["a"]["org_id"], "pro")
    r = await client.get("/api/v1/agency/billing", headers=auth(tenants["a"]["token"]))
    assert r.status_code == 403
    assert r.json()["detail"]["error"] == "upgrade_required"


@pytest.mark.asyncio
async def test_absurd_quantities_are_refused_before_razorpay(client, agency, monkeypatch):
    """A typo in a quantity box must not become a ₹1,00,000 charge."""
    monkeypatch.setattr(
        "modules.billing.razorpay_client.create_addon_subscription",
        lambda *a, **k: pytest.fail("Razorpay called with an invalid quantity"),
    )
    monkeypatch.setattr(
        "modules.billing.razorpay_client.create_order",
        lambda *a, **k: pytest.fail("Razorpay called with an invalid pack count"),
    )
    for body, path in (
        ({"kind": "extra_sites", "quantity": 0}, "addons"),
        ({"kind": "extra_sites", "quantity": 999}, "addons"),
        ({"kind": "nonsense", "quantity": 1}, "addons"),
        ({"metric": "articles", "packs": 0}, "credits"),
        ({"metric": "articles", "packs": 500}, "credits"),
        ({"metric": "nonsense", "packs": 1}, "credits"),
    ):
        r = await client.post(f"/api/v1/agency/billing/{path}",
                              headers=auth(agency["owner_token"]), json=body)
        assert r.status_code == 422, f"{body} was accepted: {r.status_code}"


# ---------------------------------------------------------------------------
# The purchase round trip, with Razorpay stubbed
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_addon_purchase_round_trip(client, agency, monkeypatch):
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _set_tier(org_id, "agency_pro")
    sub_id = f"sub_stub_{uuid.uuid4().hex[:10]}"
    monkeypatch.setattr(
        "modules.billing.razorpay_client.create_addon_subscription",
        lambda kind, quantity, customer_id, notes: {"id": sub_id, "status": "created"},
    )
    monkeypatch.setattr(
        "modules.billing.razorpay_client.create_customer", lambda *a, **k: "cust_stub",
    )

    started = await client.post(
        "/api/v1/agency/billing/addons", headers=auth(agency["owner_token"]),
        json={"kind": "extra_sites", "quantity": 2},
    )
    assert started.status_code == 201, started.text
    assert started.json()["monthly_gross"] == 2359 * 2      # ₹1,999 + 18% each

    # Before payment the cap is unchanged.
    async with async_session_factory() as s:
        assert await addons.site_limit(s, org_id, "agency_pro") == website_limit_for_tier("agency_pro")

    monkeypatch.setattr(
        "modules.billing.razorpay_client.verify_payment_signature", lambda *a, **k: True,
    )
    verified = await client.post(
        "/api/v1/agency/billing/addons/verify", headers=auth(agency["owner_token"]),
        json={"razorpay_payment_id": "pay_x", "razorpay_subscription_id": sub_id,
              "razorpay_signature": "sig"},
    )
    assert verified.status_code == 200, verified.text
    assert verified.json()["limits"]["websites"] == website_limit_for_tier("agency_pro") + 2


@pytest.mark.asyncio
async def test_a_forged_signature_grants_nothing(client, agency, monkeypatch):
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    sub_id = f"sub_stub_{uuid.uuid4().hex[:10]}"
    monkeypatch.setattr(
        "modules.billing.razorpay_client.create_addon_subscription",
        lambda kind, quantity, customer_id, notes: {"id": sub_id, "status": "created"},
    )
    monkeypatch.setattr(
        "modules.billing.razorpay_client.create_customer", lambda *a, **k: "cust_stub",
    )
    await client.post(
        "/api/v1/agency/billing/addons", headers=auth(agency["owner_token"]),
        json={"kind": "extra_sites", "quantity": 2},
    )
    # No monkeypatch of verify_payment_signature → the real HMAC check runs.
    forged = await client.post(
        "/api/v1/agency/billing/addons/verify", headers=auth(agency["owner_token"]),
        json={"razorpay_payment_id": "pay_x", "razorpay_subscription_id": sub_id,
              "razorpay_signature": "not-a-real-signature"},
    )
    assert forged.status_code == 400
    async with async_session_factory() as s:
        assert await addons.site_limit(s, org_id, "agency_pro") == website_limit_for_tier("agency_pro")


@pytest.mark.asyncio
async def test_credit_purchase_round_trip(client, agency, monkeypatch):
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    order_id = f"order_stub_{uuid.uuid4().hex[:10]}"
    monkeypatch.setattr(
        "modules.billing.razorpay_client.create_order",
        lambda amount_paise, receipt, notes: {"id": order_id, "amount": amount_paise},
    )
    started = await client.post(
        "/api/v1/agency/billing/credits", headers=auth(agency["owner_token"]),
        json={"metric": "articles", "packs": 2},
    )
    assert started.status_code == 201, started.text
    assert started.json()["units"] == 50
    assert started.json()["amount"] == 5899 * 2 * 100       # ₹4,999 + 18%, ×2, in paise

    async with async_session_factory() as s:
        assert await addons.balance(s, org_id, "articles") == 0, "credits before payment"

    monkeypatch.setattr(
        "modules.billing.razorpay_client.verify_order_signature", lambda *a, **k: True,
    )
    verified = await client.post(
        "/api/v1/agency/billing/credits/verify", headers=auth(agency["owner_token"]),
        json={"razorpay_order_id": order_id, "razorpay_payment_id": "pay_y",
              "razorpay_signature": "sig"},
    )
    assert verified.status_code == 200, verified.text
    assert verified.json()["granted"] is True and verified.json()["balance"] == 50

    # The webhook for the same payment must not grant a second time.
    again = await client.post(
        "/api/v1/agency/billing/credits/verify", headers=auth(agency["owner_token"]),
        json={"razorpay_order_id": order_id, "razorpay_payment_id": "pay_y",
              "razorpay_signature": "sig"},
    )
    assert again.json()["granted"] is False
    async with async_session_factory() as s:
        assert await addons.balance(s, org_id, "articles") == 50


@pytest.mark.asyncio
async def test_billing_screen_reports_credits_next_to_the_meter(client, agency):
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _grant(org_id, "articles", 25)
    body = (await client.get("/api/v1/agency/billing",
                             headers=auth(agency["owner_token"]))).json()
    meter = body["usage"]["articles"]
    # Credits are reported SEPARATELY, not folded into the monthly limit: a
    # meter reading "0 / 65" cannot be reconciled with the plan the agency bought.
    assert meter["credits"] == 25
    assert meter["limit"] == quotas.monthly_quota_for_tier("agency", "articles")
    assert body["credits"]["articles"] == 25


# ---------------------------------------------------------------------------
# The quota is actually WIRED UP — Phase 2 built reserve() and nothing called it
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_an_exhausted_quota_blocks_the_real_endpoint(client, agency):
    """The meter is only real if the endpoint refuses when it is empty."""
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _set_tier(org_id, "agency_studio")     # 20 pooled manual re-crawls

    limit = quotas.monthly_quota_for_tier("agency_studio", quotas.QUOTA_MANUAL_RECRAWLS)
    async with async_session_factory() as s:
        for _ in range(limit):
            await quotas.reserve(s, org_id, "agency_studio", quotas.QUOTA_MANUAL_RECRAWLS)
        await s.commit()

    r = await client.post(
        f"/api/v1/websites/{agency['website_ids'][0]}/recrawl",
        headers=auth(agency["owner_token"]),
    )
    assert r.status_code == 403, f"re-crawl ran with no quota left ({r.status_code})"
    detail = r.json()["detail"]
    assert detail["error"] == "quota_exceeded"
    assert detail["metric"] == quotas.QUOTA_MANUAL_RECRAWLS

    # Credits do not leak across metrics: article credits must not pay for a
    # re-crawl. Only the metrics we actually SELL a pack for can be topped up
    # (addons.PACKS), and re-crawls are not one of them.
    await _grant(org_id, quotas.QUOTA_ARTICLES, 25)
    r = await client.post(
        f"/api/v1/websites/{agency['website_ids'][0]}/recrawl",
        headers=auth(agency["owner_token"]),
    )
    assert r.status_code == 403, "article credits paid for a re-crawl"
    async with async_session_factory() as s:
        assert await addons.balance(s, org_id, quotas.QUOTA_ARTICLES) == 25


def test_every_paid_action_reserves_quota():
    """Build guard: a new endpoint that spends money must spend quota too.

    Discipline does not scale; this does. Each entry is (file, function) for an
    action that costs real LLM / crawl / answer-engine spend. If someone adds
    another one and forgets `quota_guard.take`, this names it.
    """
    import ast
    from pathlib import Path

    required = {
        "apps/api/routes/content_generation.py": [
            "create_draft", "create_draft_from_topic", "trigger_refresh",
        ],
        "apps/api/routes/page_restructure.py": ["trigger_restructure"],
        "apps/api/routes/ai_visibility.py": ["trigger_ai_visibility_run"],
        "apps/api/routes/websites.py": ["recrawl_website"],
    }
    missing: list[str] = []
    for path, functions in required.items():
        source = Path(path).read_text(encoding="utf-8")
        tree = ast.parse(source)
        found = {
            node.name: ast.get_source_segment(source, node)
            for node in ast.walk(tree)
            if isinstance(node, (ast.AsyncFunctionDef, ast.FunctionDef))
        }
        for fn in functions:
            body = found.get(fn)
            if body is None:
                missing.append(f"{path}::{fn} (not found — was it renamed?)")
            elif "quota_guard.take" not in body:
                missing.append(f"{path}::{fn}")
    assert not missing, "paid actions that do not reserve quota: " + ", ".join(missing)


# ---------------------------------------------------------------------------
# Contact-sales provisioning (Agency / Network slabs)
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_admin_can_provision_a_contact_sales_agency(client):
    """Agency and Network are sold by conversation; this is what turns the
    signed deal into a working account."""
    from core.database.models import KIND_AGENCY, OrgMember, ROLE_OWNER, User
    from modules.admin import security as admin_sec
    from tests.conftest import TEST_MARKER

    token, csrf = await admin_sec.make_session(
        "00000000-0000-0000-0000-0000000000ad", "provision@test.local"
    )
    # Admin mutations are double-submit CSRF protected, like the rest of the panel.
    admin_headers = {"x-csrf-token": csrf}
    email = f"agency-{uuid.uuid4().hex[:6]}-{TEST_MARKER}@example.com"

    r = await client.post(
        "/api/v1/admin/provision-agency",
        cookies={admin_sec.ADMIN_SESSION_COOKIE: token}, headers=admin_headers,
        json={"email": email, "company_name": "Signed Deal Media",
              "plan_tier": "agency_network", "password": "Provision@2026"},
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["plan_tier"] == "agency_network" and body["created_user"] is True

    async with async_session_factory() as s:
        org = await s.get(Organization, uuid.UUID(body["org_id"]))
        assert org.kind == KIND_AGENCY and org.plan_tier == "agency_network"
        assert org.subscription_status == "active"
        user = (await s.execute(select(User).where(User.email == email))).scalar_one()
        member = (await s.execute(select(OrgMember).where(
            OrgMember.org_id == org.id, OrgMember.user_id == user.id))).scalar_one()
        assert member.role == ROLE_OWNER

    # Re-running (e.g. after a plan change) must not create a second agency.
    again = await client.post(
        "/api/v1/admin/provision-agency",
        cookies={admin_sec.ADMIN_SESSION_COOKIE: token}, headers=admin_headers,
        json={"email": email, "company_name": "Signed Deal Media",
              "plan_tier": "agency_pro"},
    )
    assert again.status_code == 201, again.text
    assert again.json()["org_id"] == body["org_id"]
    assert again.json()["plan_tier"] == "agency_pro"


@pytest.mark.asyncio
async def test_provisioning_refuses_a_non_agency_plan(client):
    from modules.admin import security as admin_sec

    token, csrf = await admin_sec.make_session(
        "00000000-0000-0000-0000-0000000000ad", "provision@test.local"
    )
    r = await client.post(
        "/api/v1/admin/provision-agency",
        cookies={admin_sec.ADMIN_SESSION_COOKIE: token}, headers={"x-csrf-token": csrf},
        json={"email": "x@example.com", "company_name": "X", "plan_tier": "pro",
              "password": "Provision@2026"},
    )
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_provisioning_needs_an_admin(client):
    r = await client.post(
        "/api/v1/admin/provision-agency",
        json={"email": "x@example.com", "company_name": "X",
              "plan_tier": "agency_pro", "password": "x"},
    )
    assert r.status_code in (401, 403), "agency provisioning was reachable without an admin session"


# ---------------------------------------------------------------------------
# The webhook — the only path that reports renewals, failures and expiry
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_webhook_tracks_addon_state_and_capacity_follows(client, agency, monkeypatch):
    """Razorpay, not a clock of ours, decides when an add-on stops paying."""
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    await _set_tier(org_id, "agency_pro")
    addon_id = await _add_addon(org_id, ADDON_EXTRA_SITES, 2, status="active")

    async with async_session_factory() as s:
        addon = await s.get(OrgAddon, addon_id)
        sub_id = addon.razorpay_subscription_id
        assert await addons.site_limit(s, org_id, "agency_pro") == \
            website_limit_for_tier("agency_pro") + 2

    monkeypatch.setattr(
        "modules.billing.razorpay_client.verify_webhook_signature", lambda *a, **k: True,
    )
    event = {
        "event": "subscription.completed",
        "payload": {"subscription": {"entity": {"id": sub_id, "status": "completed"}}},
    }
    r = await client.post(
        "/api/v1/billing/webhook", json=event,
        headers={"x-razorpay-event-id": f"evt_{uuid.uuid4().hex[:16]}"},
    )
    assert r.status_code == 200, r.text
    assert r.json().get("kind") == "addon"

    async with async_session_factory() as s:
        assert await addons.site_limit(s, org_id, "agency_pro") == \
            website_limit_for_tier("agency_pro"), "capacity outlived the paid subscription"


@pytest.mark.asyncio
async def test_webhook_grants_credits_when_the_client_callback_never_arrives(
    client, agency, monkeypatch
):
    """A closed tab must not cost the agency the credits they paid for."""
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    order_id = f"order_stub_{uuid.uuid4().hex[:10]}"
    monkeypatch.setattr(
        "modules.billing.razorpay_client.create_order",
        lambda amount_paise, receipt, notes: {"id": order_id, "amount": amount_paise},
    )
    started = await client.post(
        "/api/v1/agency/billing/credits", headers=auth(agency["owner_token"]),
        json={"metric": "articles", "packs": 1},
    )
    assert started.status_code == 201

    monkeypatch.setattr(
        "modules.billing.razorpay_client.verify_webhook_signature", lambda *a, **k: True,
    )
    event = {
        "event": "order.paid",
        "payload": {
            "order": {"entity": {"id": order_id}},
            "payment": {"entity": {"id": "pay_webhook_1", "order_id": order_id}},
        },
    }
    r = await client.post(
        "/api/v1/billing/webhook", json=event,
        headers={"x-razorpay-event-id": f"evt_{uuid.uuid4().hex[:16]}"},
    )
    assert r.status_code == 200 and r.json()["granted"] is True, r.text

    async with async_session_factory() as s:
        assert await addons.balance(s, org_id, "articles") == 25

    # The same event replayed (Razorpay retries) must not grant again.
    replay = await client.post(
        "/api/v1/billing/webhook", json=event,
        headers={"x-razorpay-event-id": f"evt_{uuid.uuid4().hex[:16]}"},
    )
    assert replay.json().get("granted") is False
    async with async_session_factory() as s:
        assert await addons.balance(s, org_id, "articles") == 25


@pytest.mark.asyncio
async def test_a_webhook_with_a_bad_signature_changes_nothing(client, agency):
    """Without a valid signature anyone could post 'this add-on is paid'."""
    org_id = agency["org_id"]
    await _clear_quota(org_id)
    addon_id = await _add_addon(org_id, ADDON_EXTRA_SITES, 5, status="created")
    async with async_session_factory() as s:
        sub_id = (await s.get(OrgAddon, addon_id)).razorpay_subscription_id

    r = await client.post(
        "/api/v1/billing/webhook",
        json={"event": "subscription.activated",
              "payload": {"subscription": {"entity": {"id": sub_id, "status": "active"}}}},
        headers={"x-razorpay-signature": "forged",
                 "x-razorpay-event-id": f"evt_{uuid.uuid4().hex[:16]}"},
    )
    assert r.status_code == 400
    async with async_session_factory() as s:
        assert await addons.site_limit(s, org_id, "agency_pro") == website_limit_for_tier("agency_pro")


@pytest.mark.asyncio
async def test_a_plan_webhook_returns_200_not_500(client, agency, monkeypatch):
    """Regression: the handler logged with `event=`, which is structlog's own
    message key. It raised TypeError AFTER applying the state, so Razorpay saw
    a 500 on every successful subscription webhook and kept retrying — and a
    provider that sees enough 500s disables the endpoint."""
    from core.database.models import Subscription

    async with async_session_factory() as s:
        sub = Subscription(
            user_id=agency["owner_id"], org_id=agency["org_id"],
            plan_tier="agency_studio", billing_period="monthly",
            razorpay_subscription_id=f"sub_hook_{uuid.uuid4().hex[:10]}",
            status="created",
        )
        s.add(sub)
        await s.commit()
        sub_id = sub.razorpay_subscription_id

    monkeypatch.setattr(
        "modules.billing.razorpay_client.verify_webhook_signature", lambda *a, **k: True,
    )
    r = await client.post(
        "/api/v1/billing/webhook",
        json={"event": "subscription.charged",
              "payload": {"subscription": {"entity": {"id": sub_id, "status": "active"}}}},
        headers={"x-razorpay-event-id": f"evt_{uuid.uuid4().hex[:16]}"},
    )
    assert r.status_code == 200, f"webhook 500s back to Razorpay: {r.text[:200]}"
    assert r.json()["status"] == "ok"


# ---------------------------------------------------------------------------
# The paywall must read the ORGANIZATION
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_a_paid_agency_is_not_told_to_pay_again(client, agency):
    """Found in production: an agency paid ₹29,499, Razorpay captured it, the
    ORG went active — and the app still showed "Activate your account".

    Billing lives on the organization, and an agency's plan is deliberately
    never mirrored onto members' user rows (orgs.set_plan), so a paywall that
    reads `users.subscription_status` locks out the customer who just paid.
    """
    from core.database.models import Subscription, User

    org_id = agency["org_id"]
    await _set_tier(org_id, "agency_studio")            # org: paid and active

    async with async_session_factory() as s:
        owner = await s.get(User, agency["owner_id"])
        owner.subscription_status = "pending_payment"   # the row that lied
        owner.plan_tier = "agency_studio"
        s.add(Subscription(
            user_id=owner.id, org_id=org_id, plan_tier="agency_studio",
            billing_period="monthly", status="active",
            razorpay_subscription_id=f"sub_paid_{uuid.uuid4().hex[:10]}",
        ))
        await s.commit()

    r = await client.get("/api/v1/billing/status", headers=auth(agency["owner_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["subscription_status"] == "active", (
        "billing/status reported the USER row, so a paid agency is held on the "
        "activation screen"
    )
    assert r.json()["plan_tier"] == "agency_studio"


@pytest.mark.asyncio
async def test_status_reconciles_a_payment_we_missed(client, agency, monkeypatch):
    """The payer closed the tab, and the webhook is not configured (an empty
    RAZORPAY_WEBHOOK_SECRET rejects every webhook). Without reconciliation the
    money is taken and the account stays locked."""
    from core.database.models import Subscription, Organization, User

    org_id = agency["org_id"]
    sub_id = f"sub_missed_{uuid.uuid4().hex[:10]}"
    async with async_session_factory() as s:
        org = await s.get(Organization, org_id)
        org.plan_tier = "agency_studio"
        org.subscription_status = "pending_payment"
        owner = await s.get(User, agency["owner_id"])
        owner.subscription_status = "pending_payment"
        s.add(Subscription(
            user_id=owner.id, org_id=org_id, plan_tier="agency_studio",
            billing_period="monthly", status="created",
            razorpay_subscription_id=sub_id,
        ))
        await s.commit()

    # Razorpay knows it was paid; we do not.
    monkeypatch.setattr(
        "modules.billing.razorpay_client.fetch_subscription",
        lambda sid: {"id": sid, "status": "active", "current_end": None},
    )
    r = await client.get("/api/v1/billing/status", headers=auth(agency["owner_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["subscription_status"] == "active", "a completed payment stayed invisible"

    async with async_session_factory() as s:
        assert (await s.get(Organization, org_id)).subscription_status == "active"


@pytest.mark.asyncio
async def test_status_survives_razorpay_being_unreachable(client, agency, monkeypatch):
    """Reconciliation is best-effort: a provider outage must not break the
    screen that tells the customer where they stand."""
    from core.database.models import Organization, Subscription, User

    org_id = agency["org_id"]
    async with async_session_factory() as s:
        org = await s.get(Organization, org_id)
        org.subscription_status = "pending_payment"
        owner = await s.get(User, agency["owner_id"])
        s.add(Subscription(
            user_id=owner.id, org_id=org_id, plan_tier="agency_studio",
            billing_period="monthly", status="created",
            razorpay_subscription_id=f"sub_down_{uuid.uuid4().hex[:10]}",
        ))
        await s.commit()

    def boom(_sid):
        raise RuntimeError("razorpay unreachable")

    monkeypatch.setattr("modules.billing.razorpay_client.fetch_subscription", boom)
    r = await client.get("/api/v1/billing/status", headers=auth(agency["owner_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["subscription_status"] == "pending_payment"


@pytest.mark.asyncio
async def test_activation_does_not_500_when_the_account_owns_several_sites(
    client, agency, monkeypatch
):
    """Regression: activation looked up "the user's website" with
    scalar_one_or_none(), which RAISES on a second row. An agency owner owns
    every client site their org added, so paying produced a 500 — for the one
    customer who had just handed over money."""
    from core.database.models import Organization, Subscription, User

    org_id = agency["org_id"]
    sub_id = f"sub_multi_{uuid.uuid4().hex[:10]}"
    async with async_session_factory() as s:
        org = await s.get(Organization, org_id)
        org.plan_tier = "agency_studio"
        org.subscription_status = "pending_payment"
        owner = await s.get(User, agency["owner_id"])
        owner.subscription_status = "pending_payment"
        owner.plan_tier = None                     # "was free" → the crawl branch
        s.add(Subscription(
            user_id=owner.id, org_id=org_id, plan_tier="agency_studio",
            billing_period="monthly", status="created",
            razorpay_subscription_id=sub_id,
        ))
        await s.commit()

    # The fixture's owner already owns two client websites.
    monkeypatch.setattr(
        "modules.billing.razorpay_client.fetch_subscription",
        lambda sid: {"id": sid, "status": "active", "current_end": None},
    )
    r = await client.get("/api/v1/billing/status", headers=auth(agency["owner_token"]))
    assert r.status_code == 200, f"activation blew up on a multi-site account: {r.text[:200]}"
    assert r.json()["subscription_status"] == "active"


# ---------------------------------------------------------------------------
# The WORKER must judge a site by its organization too
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_the_worker_gives_an_agency_site_the_paid_analysis(agency):
    """Reported from production: an agency's client site came back with empty
    Topical Authority and Gap Analysis. The worker logged
    `Analysis tier resolved is_free=True mode=lite` — it had joined
    websites.user_id to a User row, which reads "free" for every agency, so the
    site got the FREE lite analysis (no entities, no topics, no embeddings) for
    work the agency had already paid for.
    """
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session as SyncSession

    from apps.worker.pipeline_state import website_tier
    from core.config import settings
    from core.database.models import User

    org_id = agency["org_id"]
    await _set_tier(org_id, "agency_studio")

    # The user row says "unpaid" — exactly the production state.
    async with async_session_factory() as s:
        owner = await s.get(User, agency["owner_id"])
        owner.subscription_status = "pending_payment"
        owner.plan_tier = None
        await s.commit()

    website_id = str(agency["website_ids"][0])
    engine = create_engine(settings.database_url_sync)
    try:
        with SyncSession(engine) as sync:
            tier = website_tier(sync, website_id)
    finally:
        engine.dispose()

    assert tier == "agency_studio", (
        f"the worker resolved {tier!r} for an agency's client site — that is the "
        f"bug that produced a lite analysis with no entities or topics"
    )
    assert tier != "free"


def test_no_worker_code_resolves_entitlements_through_websites_user_id():
    """Build guard. `websites.user_id` records who ADDED a site, not who pays,
    and it is dropped in Migration C. Any entitlement decision made through it
    is wrong on every agency account."""
    import re
    from pathlib import Path

    offenders: list[str] = []
    joined = re.compile(r"Website\.user_id\s*==\s*User\.id")
    for path in Path("apps/worker").rglob("*.py"):
        lines = path.read_text(encoding="utf-8").splitlines()
        for i, line in enumerate(lines):
            if not joined.search(line):
                continue
            # A join for NOTIFICATIONS is fine — that asks "who do we email",
            # not "what has been paid for". Only a tier decision is a bug.
            window = "\n".join(lines[max(0, i - 12):i + 12])
            if "effective_tier" in window or "resolve_tier" in window:
                offenders.append(f"{path}:{i + 1}")
    assert not offenders, (
        "these resolve a plan through websites.user_id instead of the "
        "organization:\n  " + "\n  ".join(offenders)
    )
