"""
Shared pytest fixtures.

The integration tests here talk to the SAME Postgres the dev stack uses. Every
fixture creates throwaway rows under a recognisable e-mail/domain prefix and
deletes them again in teardown, so running the suite never disturbs real data.
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncGenerator
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from jose import jwt
from sqlalchemy import delete, select

from core.config import settings
from core.database.models import (
    KIND_AGENCY,
    KIND_PERSONAL,
    OrgMember,
    Organization,
    ROLE_OWNER,
    User,
    Website,
)
from core.database.session import async_engine, async_session_factory

# Anything created by the suite carries this marker so teardown can find it
# even if a previous run crashed half-way.
TEST_MARKER = "pytest-isolation"


def make_token(user_id: uuid.UUID, org_id: uuid.UUID | None = None) -> str:
    """A valid client bearer token for `user_id` (mirrors routes/auth.py)."""
    exp = datetime.now(timezone.utc) + timedelta(minutes=30)
    claims: dict = {"sub": str(user_id), "exp": exp}
    if org_id:
        claims["org"] = str(org_id)
    return jwt.encode(claims, settings.jwt_secret, algorithm="HS256")


async def _purge() -> None:
    """Remove every row this suite may have created, past or present."""
    async with async_session_factory() as s:
        org_ids = (
            await s.execute(
                select(Organization.id).where(Organization.slug.like(f"%{TEST_MARKER}%"))
            )
        ).scalars().all()
        if org_ids:
            await s.execute(delete(Website).where(Website.org_id.in_(org_ids)))
        user_ids = (
            await s.execute(select(User.id).where(User.email.like(f"%{TEST_MARKER}%")))
        ).scalars().all()
        if user_ids:
            await s.execute(delete(Website).where(Website.user_id.in_(user_ids)))
            await s.execute(delete(OrgMember).where(OrgMember.user_id.in_(user_ids)))
            await s.execute(delete(User).where(User.id.in_(user_ids)))
        if org_ids:
            await s.execute(delete(Organization).where(Organization.id.in_(org_ids)))
        # Websites whose owner was already gone.
        await s.execute(delete(Website).where(Website.domain.like(f"%{TEST_MARKER}%")))
        await s.commit()


@pytest_asyncio.fixture(autouse=True)
async def _clean_slate() -> AsyncGenerator[None, None]:
    """Purge suite data around every test, and reset the connection pool.

    The purge lives here — NOT in the data fixtures — because a test may ask
    for `tenants` AND `agency` together. If each of those purged on setup, the
    second would delete the first's rows and the test would fail for reasons
    that have nothing to do with the code under test.

    The dispose is separate but equally necessary:
    `core.database.session.async_engine` is created once at import and its
    connections bind to whichever event loop first used them. pytest-asyncio
    gives each test a NEW loop, so a pooled connection carried over from the
    previous test raises "attached to a different loop".
    """
    await _purge()
    yield
    await _purge()
    await async_engine.dispose()


@pytest_asyncio.fixture
async def tenants() -> AsyncGenerator[dict, None]:
    """Two fully separate tenants, each with one website.

    Returns {"a": {"user", "website", "token"}, "b": {...}} — the raw material
    for every cross-tenant assertion.
    """
    made: dict[str, dict] = {}
    async with async_session_factory() as s:
        for key in ("a", "b"):
            user = User(
                email=f"{key}-{uuid.uuid4().hex[:8]}-{TEST_MARKER}@example.com",
                password_hash="x",
                company_name=f"Tenant {key.upper()}",
                # Top paid tier so a 403 can never be confused with a 404 —
                # these users are entitled to every feature, which means they
                # always reach the OWNERSHIP check rather than stopping at the
                # tier gate. Without this the isolation sweep would pass on 403s
                # and prove nothing.
                subscription_status="active",
                plan_tier="agency",
            )
            s.add(user)
            await s.flush()

            org = Organization(
                name=f"Tenant {key.upper()}",
                slug=f"{key}-{uuid.uuid4().hex[:8]}-{TEST_MARKER}",
                kind=KIND_PERSONAL,
                plan_tier="agency",
                subscription_status="active",
            )
            s.add(org)
            await s.flush()
            s.add(OrgMember(
                org_id=org.id, user_id=user.id, role=ROLE_OWNER, status="active"
            ))

            website = Website(
                domain=f"{key}-{uuid.uuid4().hex[:8]}.{TEST_MARKER}.test",
                root_url=f"https://{key}.{TEST_MARKER}.test",
                user_id=user.id,
                org_id=org.id,
            )
            s.add(website)
            await s.flush()
            made[key] = {
                "user": user,
                "org": org,
                "website": website,
                "user_id": user.id,
                "org_id": org.id,
                "website_id": website.id,
                "token": make_token(user.id, org.id),
            }
        await s.commit()

    yield made


@pytest_asyncio.fixture
async def agency() -> AsyncGenerator[dict, None]:
    """One AGENCY org with two staff members and two client websites.

    The shape Phase 1 has to support and the pre-org code could not: a single
    login reaching more than one website.
    """
    async with async_session_factory() as s:
        org = Organization(
            name="Brightwave Digital",
            slug=f"brightwave-{uuid.uuid4().hex[:8]}-{TEST_MARKER}",
            kind=KIND_AGENCY,
            plan_tier="agency",
            subscription_status="active",
        )
        s.add(org)
        await s.flush()

        users = {}
        for key, role in (("owner", ROLE_OWNER), ("staff", "strategist")):
            u = User(
                email=f"{key}-{uuid.uuid4().hex[:8]}-{TEST_MARKER}@example.com",
                password_hash="x",
                company_name="Brightwave Digital",
                subscription_status="active",
                plan_tier="agency",
            )
            s.add(u)
            await s.flush()
            s.add(OrgMember(
                org_id=org.id, user_id=u.id, role=role, status="active"
            ))
            users[key] = u

        sites = []
        for n in range(2):
            w = Website(
                domain=f"client{n}-{uuid.uuid4().hex[:8]}.{TEST_MARKER}.test",
                root_url=f"https://client{n}.{TEST_MARKER}.test",
                user_id=users["owner"].id,
                org_id=org.id,
            )
            s.add(w)
            sites.append(w)
        await s.flush()
        await s.commit()

        result = {
            "org": org,
            "org_id": org.id,
            "websites": sites,
            "website_ids": [w.id for w in sites],
            "owner_token": make_token(users["owner"].id, org.id),
            "staff_token": make_token(users["staff"].id, org.id),
            "owner_id": users["owner"].id,
            "staff_id": users["staff"].id,
        }

    yield result


@pytest_asyncio.fixture
async def client() -> AsyncGenerator[AsyncClient, None]:
    """An httpx client wired straight to the ASGI app (no network)."""
    from apps.api.main import app

    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as c:
        yield c


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"
