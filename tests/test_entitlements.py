"""
Entitlements v2 guards — Phase 2 of AGENCY_MODE_BUILD_PLAN.md.

Two things are being protected here.

**The tier comes from the organization.** An agency's staff member has no plan
of their own. If entitlements were read from their user row, a strategist at a
Network-tier agency would get whatever their personal row happened to say.

**Pooled quotas are atomic.** "40 articles a month across all your sites" is
only true if concurrent requests cannot all pass the same check. The naive
read-then-write races, so `reserve()` does it in one statement and these tests
fire real concurrent calls at a real database to prove it.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import date

import pytest
from sqlalchemy import select, text

from core.database.models import Organization
from core.database.session import async_session_factory
from modules.billing import quotas
from modules.billing.entitlements import (
    ALL_QUOTAS,
    FEATURE_MIN_TIER,
    MONTHLY_QUOTAS,
    PAGE_LIMITS,
    RECOMMENDATION_LIMITS,
    SEAT_LIMITS,
    TIER_RANK,
    WEBSITE_LIMITS,
    has_feature_for_tier,
    monthly_quota_for_tier,
    org_tier,
    resolve_tier,
    seat_limit_for_tier,
    website_limit_for_tier,
)

AGENCY_SLABS = ("agency_studio", "agency_pro", "agency_network")


# ---------------------------------------------------------------------------
# Table integrity — a tier missing from a map silently resolves to the default,
# which is how an agency account quietly gets a 1-website cap.
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "table,name",
    [
        (RECOMMENDATION_LIMITS, "RECOMMENDATION_LIMITS"),
        (WEBSITE_LIMITS, "WEBSITE_LIMITS"),
        (SEAT_LIMITS, "SEAT_LIMITS"),
        (PAGE_LIMITS, "PAGE_LIMITS"),
    ],
)
def test_every_tier_appears_in_every_limit_table(table, name):
    # `free` is intentionally absent from PAGE_LIMITS — the free crawl cap comes
    # from settings.free_tier_max_pages at the call site.
    expected = set(TIER_RANK) - ({"free"} if name == "PAGE_LIMITS" else set())
    missing = expected - set(table)
    assert not missing, f"{name} is missing tiers: {sorted(missing)}"


def test_agency_slabs_increase_monotonically():
    """Each slab must beat the one below it, or the pricing page lies."""
    for i in range(len(AGENCY_SLABS) - 1):
        lo, hi = AGENCY_SLABS[i], AGENCY_SLABS[i + 1]
        assert TIER_RANK[hi] > TIER_RANK[lo]
        assert WEBSITE_LIMITS[hi] > WEBSITE_LIMITS[lo], f"{hi} sites <= {lo}"
        assert (PAGE_LIMITS[hi] or 10**9) >= (PAGE_LIMITS[lo] or 0)
        assert (SEAT_LIMITS[hi] or 10**9) > (SEAT_LIMITS[lo] or 0), f"{hi} seats <= {lo}"
        for metric in ALL_QUOTAS:
            a = monthly_quota_for_tier(lo, metric)
            b = monthly_quota_for_tier(hi, metric)
            assert (b if b is not None else 10**9) >= (a if a is not None else 0), (
                f"{hi} gets less {metric} than {lo}"
            )


def test_legacy_agency_tier_still_resolves():
    """Rows created before the three slabs must keep working, at Studio level."""
    assert TIER_RANK["agency"] == TIER_RANK["agency_studio"]
    assert WEBSITE_LIMITS["agency"] >= 10
    assert MONTHLY_QUOTAS["agency"] == MONTHLY_QUOTAS["agency_studio"]


def test_every_feature_min_tier_is_a_real_tier():
    """A typo here silently makes a feature free for everyone."""
    bad = {f: t for f, t in FEATURE_MIN_TIER.items() if t not in TIER_RANK}
    assert not bad, f"FEATURE_MIN_TIER references unknown tiers: {bad}"


# ---------------------------------------------------------------------------
# Feature gating
# ---------------------------------------------------------------------------

def test_agency_features_are_closed_to_single_site_plans():
    """The agency surfaces are the thing being sold; Growth must not get them."""
    agency_only = [
        "agency_portfolio", "clients", "team",
        "white_label", "client_portal", "pitch_mode",
    ]
    for feature in agency_only:
        for tier in ("free", "audit", "starter", "pro"):
            assert not has_feature_for_tier(tier, feature), (
                f"{tier} unexpectedly has {feature}"
            )
        assert has_feature_for_tier("agency_studio", feature)


def test_bulk_and_benchmarking_start_at_the_middle_slab():
    for feature in ("bulk_actions", "benchmarking", "api_access"):
        assert not has_feature_for_tier("agency_studio", feature)
        assert has_feature_for_tier("agency_pro", feature)
        assert has_feature_for_tier("agency_network", feature)


def test_admin_tier_passes_every_gate():
    for feature in FEATURE_MIN_TIER:
        assert has_feature_for_tier("admin", feature)
    assert website_limit_for_tier("admin") > 1000
    assert seat_limit_for_tier("admin") is None


def test_inactive_subscription_falls_back_to_free():
    """A lapsed agency keeps the teaser, loses the unlock."""
    for status in ("pending_payment", "past_due", "cancelled", None):
        assert resolve_tier("agency_pro", status) == "free"
    assert resolve_tier("agency_pro", "active") == "agency_pro"


# ---------------------------------------------------------------------------
# Tier resolution comes from the ORG
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_org_tier_is_independent_of_the_user_row(agency):
    """The org's plan governs, not whatever a member's own row says."""
    from core.database.models import User

    async with async_session_factory() as s:
        org = (await s.execute(
            select(Organization).where(Organization.id == agency["org_id"])
        )).scalar_one()
        assert org_tier(org) == "agency"

        # Corrupt a staff member's user row; the org must be unaffected.
        staff = (await s.execute(
            select(User).where(User.id == agency["staff_id"])
        )).scalar_one()
        staff.plan_tier = "free"
        await s.commit()

    async with async_session_factory() as s:
        org = (await s.execute(
            select(Organization).where(Organization.id == agency["org_id"])
        )).scalar_one()
        assert org_tier(org) == "agency", (
            "org tier was polluted by a member's user row"
        )


@pytest.mark.asyncio
async def test_gate_uses_org_tier_not_user_tier(client, agency):
    """End-to-end: a staff member whose USER row says free still gets the
    agency's entitlements, because the org is what is billed."""
    from core.database.models import User

    async with async_session_factory() as s:
        staff = (await s.execute(
            select(User).where(User.id == agency["staff_id"])
        )).scalar_one()
        staff.plan_tier = "free"
        staff.subscription_status = "active"
        await s.commit()

    # `authority` needs audit+ — a free user would be refused.
    resp = await client.get(
        f"/api/v1/websites/{agency['website_ids'][0]}/authority",
        headers={"Authorization": f"Bearer {agency['staff_token']}"},
    )
    assert resp.status_code == 200, (
        f"staff member was judged on their own user row, not the org's plan: "
        f"{resp.status_code} {resp.text[:200]}"
    )


# ---------------------------------------------------------------------------
# Pooled quotas
# ---------------------------------------------------------------------------

@pytest.fixture
def period() -> date:
    """A period far in the past, so these tests never collide with real usage."""
    return date(2001, 1, 1)


async def _clear(org_id: uuid.UUID, period: date) -> None:
    async with async_session_factory() as s:
        await s.execute(
            text("DELETE FROM org_usage_counters "
                 "WHERE org_id = :o AND period_start = :p"),
            {"o": org_id, "p": period},
        )
        await s.commit()


@pytest.mark.asyncio
async def test_reserve_counts_up_and_then_refuses(agency, period):
    org_id = agency["org_id"]
    await _clear(org_id, period)
    limit = monthly_quota_for_tier("agency_studio", quotas.QUOTA_PITCH_AUDITS)
    assert limit == 3

    async with async_session_factory() as s:
        for expected in range(1, limit + 1):
            taken = await quotas.reserve(
                s, org_id, "agency_studio", quotas.QUOTA_PITCH_AUDITS,
                period_start=period,
            )
            # Phase 7: reserve() returns what it took, so release() can refund
            # the right pot (monthly counter vs a bought credit).
            assert taken.used == expected and taken.from_credit is False
        await s.commit()

    async with async_session_factory() as s:
        with pytest.raises(quotas.QuotaExceeded) as exc:
            await quotas.reserve(
                s, org_id, "agency_studio", quotas.QUOTA_PITCH_AUDITS,
                period_start=period,
            )
        assert exc.value.limit == limit
        assert exc.value.used == limit

    await _clear(org_id, period)


@pytest.mark.asyncio
async def test_concurrent_reserves_cannot_exceed_the_cap(agency, period):
    """The race the naive read-then-write loses.

    Twenty simultaneous callers, an allowance of three. Exactly three may win.
    """
    org_id = agency["org_id"]
    await _clear(org_id, period)
    limit = monthly_quota_for_tier("agency_studio", quotas.QUOTA_PITCH_AUDITS)

    async def attempt() -> bool:
        async with async_session_factory() as s:
            try:
                await quotas.reserve(
                    s, org_id, "agency_studio", quotas.QUOTA_PITCH_AUDITS,
                    period_start=period,
                )
                await s.commit()
                return True
            except quotas.QuotaExceeded:
                await s.rollback()
                return False

    results = await asyncio.gather(*(attempt() for _ in range(20)))
    granted = sum(results)

    assert granted == limit, (
        f"{granted} callers got quota but the cap is {limit} — "
        "the check-and-increment is not atomic"
    )

    async with async_session_factory() as s:
        used = await quotas.usage(
            s, org_id, quotas.QUOTA_PITCH_AUDITS, period_start=period
        )
    assert used == limit, f"counter says {used}, expected {limit}"

    await _clear(org_id, period)


@pytest.mark.asyncio
async def test_unlimited_quota_still_counts(agency, period):
    """Network has no cap but usage must still be recorded — the spend ceiling
    and the usage meters both need the number."""
    org_id = agency["org_id"]
    await _clear(org_id, period)
    assert monthly_quota_for_tier("agency_network", quotas.QUOTA_PITCH_AUDITS) is None

    async with async_session_factory() as s:
        for expected in range(1, 4):
            taken = await quotas.reserve(
                s, org_id, "agency_network", quotas.QUOTA_PITCH_AUDITS,
                period_start=period,
            )
            assert taken.used == expected
        await s.commit()

    await _clear(org_id, period)


@pytest.mark.asyncio
async def test_non_agency_tiers_have_no_pooled_quota(agency, period):
    """Pooling is an agency benefit. A Growth account must not be limited twice
    — it already has per-website caps."""
    async with async_session_factory() as s:
        for tier in ("free", "audit", "starter", "pro"):
            assert await quotas.reserve(
                s, agency["org_id"], tier, quotas.QUOTA_ARTICLES,
                period_start=period,
            ) is None


@pytest.mark.asyncio
async def test_release_refunds_and_never_goes_negative(agency, period):
    org_id = agency["org_id"]
    await _clear(org_id, period)

    async with async_session_factory() as s:
        await quotas.reserve(
            s, org_id, "agency_studio", quotas.QUOTA_ARTICLES, period_start=period
        )
        await quotas.release(s, org_id, quotas.QUOTA_ARTICLES, period_start=period)
        await s.commit()
        assert await quotas.usage(
            s, org_id, quotas.QUOTA_ARTICLES, period_start=period
        ) == 0

        # A double release must not mint quota out of nothing.
        await quotas.release(s, org_id, quotas.QUOTA_ARTICLES, period_start=period)
        await s.commit()
        assert await quotas.usage(
            s, org_id, quotas.QUOTA_ARTICLES, period_start=period
        ) == 0

    await _clear(org_id, period)


@pytest.mark.asyncio
async def test_summary_reports_remaining(agency, period):
    org_id = agency["org_id"]
    await _clear(org_id, period)

    async with async_session_factory() as s:
        await quotas.reserve(
            s, org_id, "agency_studio", quotas.QUOTA_ARTICLES, period_start=period
        )
        await s.commit()
        report = await quotas.summary(s, org_id, "agency_studio", period_start=period)

    assert report[quotas.QUOTA_ARTICLES]["used"] == 1
    assert report[quotas.QUOTA_ARTICLES]["limit"] == 40
    assert report[quotas.QUOTA_ARTICLES]["remaining"] == 39
    # A tier without pooled quotas reports nothing rather than zeroes.
    async with async_session_factory() as s:
        assert await quotas.summary(s, org_id, "pro", period_start=period) == {}

    await _clear(org_id, period)
