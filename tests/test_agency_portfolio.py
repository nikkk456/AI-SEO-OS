"""
Portfolio guards — Phase 3 of AGENCY_MODE_BUILD_PLAN.md.

The portfolio is the agency's home screen, so two properties matter:

**It must not be O(sites).** The natural implementation is a loop that fetches
each site's score, crawl, gaps and visibility — 5 queries per site, 300 round
trips for a Network-tier agency, and it degrades silently as customers grow.
`test_portfolio_query_count_is_constant` pins the count so that regression
cannot merge.

**It must not leak across organizations.** It aggregates across sites rather
than resolving one, so it never passes through `resolve_website` — the
isolation sweep in test_tenant_isolation.py does not cover it. It needs its
own cross-tenant assertions.
"""

from __future__ import annotations

import time
import uuid

import pytest
from sqlalchemy import event, select

from core.database.models import (
    AnalysisSnapshot,
    Organization,
    Website,
)
from core.database.session import async_engine, async_session_factory
from modules.agency.portfolio import (
    SCORE_DROP_ALERT,
    build_portfolio,
)
from tests.conftest import TEST_MARKER


# ---------------------------------------------------------------------------
# Scaling
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_portfolio_query_count_is_constant(agency):
    """Five queries for two sites; five queries for sixty.

    Counted on the sync engine underneath the async one, which is where
    SQLAlchemy emits its `before_cursor_execute` event.
    """
    org_id = agency["org_id"]

    async def count_queries() -> int:
        seen: list[str] = []

        def record(conn, cursor, statement, params, context, executemany):
            seen.append(statement)

        event.listen(async_engine.sync_engine, "before_cursor_execute", record)
        try:
            async with async_session_factory() as s:
                await build_portfolio(s, org_id)
        finally:
            event.remove(async_engine.sync_engine, "before_cursor_execute", record)
        # Ignore connection setup chatter (SET, BEGIN, ROLLBACK, version probes).
        return len([
            q for q in seen
            if q.lstrip().upper().startswith("SELECT")
            and "pg_catalog.version" not in q
            and "current_schema" not in q
        ])

    before = await count_queries()

    # Grow the org to 30 sites and re-measure.
    async with async_session_factory() as s:
        for n in range(28):
            s.add(Website(
                domain=f"scale{n}-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test",
                root_url=f"https://scale{n}.{TEST_MARKER}.test",
                org_id=org_id,
            ))
        await s.commit()

    after = await count_queries()

    assert after == before, (
        f"query count grew from {before} to {after} as sites went 2 -> 30. "
        "The portfolio has become O(sites) — something is fetching per-site "
        "inside the loop instead of in a bulk query."
    )
    assert after <= 6, f"expected ~5 bulk queries, got {after}"


@pytest.mark.asyncio
async def test_portfolio_renders_sixty_sites_quickly(agency):
    """AGENCY_MODE_BUILD_PLAN.md §16: 60 sites in under 500ms.

    The threshold here is deliberately loose (2s) because CI machines are slow
    and a flaky perf test gets deleted. It is a smoke alarm for an accidental
    N+1, not a benchmark — the query-count test above is the precise guard.
    """
    org_id = agency["org_id"]
    async with async_session_factory() as s:
        for n in range(58):
            s.add(Website(
                domain=f"perf{n}-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test",
                root_url=f"https://perf{n}.{TEST_MARKER}.test",
                org_id=org_id,
            ))
        await s.commit()

    async with async_session_factory() as s:
        start = time.perf_counter()
        portfolio = await build_portfolio(s, org_id)
        elapsed = time.perf_counter() - start

    assert len(portfolio.sites) == 60
    assert elapsed < 2.0, f"portfolio took {elapsed*1000:.0f}ms for 60 sites"


# ---------------------------------------------------------------------------
# Isolation — this endpoint bypasses resolve_website, so it needs its own cover
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_portfolio_only_contains_this_orgs_sites(tenants, agency):
    async with async_session_factory() as s:
        portfolio = await build_portfolio(s, agency["org_id"])

    returned = {s_.website_id for s_ in portfolio.sites}
    assert returned == set(agency["website_ids"])
    assert tenants["a"]["website_id"] not in returned
    assert tenants["b"]["website_id"] not in returned


@pytest.mark.asyncio
async def test_portfolio_endpoint_is_agency_gated(client, tenants):
    """A single-site plan must not reach the agency surface at all."""
    from core.database.models import User

    async with async_session_factory() as s:
        user = (await s.execute(
            select(User).where(User.id == tenants["a"]["user_id"])
        )).scalar_one()
        user.plan_tier = "pro"
        org = (await s.execute(
            select(Organization).where(Organization.id == tenants["a"]["org_id"])
        )).scalar_one()
        org.plan_tier = "pro"
        await s.commit()

    resp = await client.get(
        "/api/v1/agency/portfolio",
        headers={"Authorization": f"Bearer {tenants['a']['token']}"},
    )
    assert resp.status_code == 403
    assert resp.json()["detail"]["error"] == "upgrade_required"


@pytest.mark.asyncio
async def test_portfolio_endpoint_returns_sites_for_an_agency(client, agency):
    resp = await client.get(
        "/api/v1/agency/portfolio",
        headers={"Authorization": f"Bearer {agency['owner_token']}"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["totals"]["total_sites"] == 2
    assert {s["website_id"] for s in body["sites"]} == {
        str(i) for i in agency["website_ids"]
    }
    assert body["limits"]["websites"] >= 10


@pytest.mark.asyncio
async def test_portfolio_requires_authentication(client):
    assert (await client.get("/api/v1/agency/portfolio")).status_code == 401


# ---------------------------------------------------------------------------
# Content of the rows and the attention feed
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_score_delta_and_drop_alert(agency):
    """Two snapshots produce a delta; a big fall produces a high alert."""
    website_id = agency["website_ids"][0]

    async with async_session_factory() as s:
        s.add(AnalysisSnapshot(
            website_id=website_id, snapshot_type="baseline",
            metrics={"avg_citability_score": 70.0, "eeat_score": 60,
                     "total_pages_scored": 10},
        ))
        await s.commit()
        # Second snapshot must sort later than the first.
        s.add(AnalysisSnapshot(
            website_id=website_id, snapshot_type="update",
            metrics={"avg_citability_score": 70.0 - SCORE_DROP_ALERT - 1,
                     "eeat_score": 55, "total_pages_scored": 10},
        ))
        await s.commit()

    async with async_session_factory() as s:
        portfolio = await build_portfolio(s, agency["org_id"])

    row = next(r for r in portfolio.sites if r.website_id == website_id)
    assert row.aeo_score == 64.0
    assert row.score_delta == -6.0
    assert row.eeat_score == 55

    drops = [a for a in portfolio.alerts
             if a.kind == "score_drop" and a.website_id == website_id]
    assert drops and drops[0].severity == "high"


@pytest.mark.asyncio
async def test_never_analysed_site_is_flagged_not_crashed(agency):
    """A freshly added site has no snapshot at all — the portfolio must report
    it, not fall over on the missing row."""
    async with async_session_factory() as s:
        portfolio = await build_portfolio(s, agency["org_id"])

    assert all(r.aeo_score is None for r in portfolio.sites)
    assert {a.kind for a in portfolio.alerts} == {"never_analysed"}
    assert portfolio.totals()["analysed_sites"] == 0
    assert portfolio.totals()["avg_aeo_score"] is None


@pytest.mark.asyncio
async def test_pitch_sites_are_excluded_from_totals_and_alerts(agency):
    """A prospect audit is not a client site: it must not consume a paid slot
    in the headline count, nor generate work in the attention feed."""
    async with async_session_factory() as s:
        s.add(Website(
            domain=f"prospect-{uuid.uuid4().hex[:6]}.{TEST_MARKER}.test",
            root_url=f"https://prospect.{TEST_MARKER}.test",
            org_id=agency["org_id"],
            is_pitch=True,
        ))
        await s.commit()

    async with async_session_factory() as s:
        portfolio = await build_portfolio(s, agency["org_id"])

    totals = portfolio.totals()
    assert totals["total_sites"] == 2, "pitch site counted against the site allowance"
    assert totals["pitch_sites"] == 1
    assert len(portfolio.sites) == 3
    assert all(not a.domain.startswith("prospect-") for a in portfolio.alerts)
