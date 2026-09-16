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
from core.database.models import User, Website
from core.database.session import async_engine, async_session_factory

# Anything created by the suite carries this marker so teardown can find it
# even if a previous run crashed half-way.
TEST_MARKER = "pytest-isolation"


def make_token(user_id: uuid.UUID) -> str:
    """A valid client bearer token for `user_id` (mirrors routes/auth.py)."""
    exp = datetime.now(timezone.utc) + timedelta(minutes=30)
    return jwt.encode(
        {"sub": str(user_id), "exp": exp}, settings.jwt_secret, algorithm="HS256"
    )


async def _purge() -> None:
    """Remove every row this suite may have created, past or present."""
    async with async_session_factory() as s:
        user_ids = (
            await s.execute(select(User.id).where(User.email.like(f"%{TEST_MARKER}%")))
        ).scalars().all()
        if user_ids:
            await s.execute(delete(Website).where(Website.user_id.in_(user_ids)))
            await s.execute(delete(User).where(User.id.in_(user_ids)))
        # Websites whose owner was already gone.
        await s.execute(delete(Website).where(Website.domain.like(f"%{TEST_MARKER}%")))
        await s.commit()


@pytest_asyncio.fixture(autouse=True)
async def _fresh_connection_pool() -> AsyncGenerator[None, None]:
    """Dispose the app's global engine after every test.

    `core.database.session.async_engine` is created once at import and its
    connections bind to whichever event loop first used them. pytest-asyncio
    gives each test a NEW loop, so a pooled connection carried over from the
    previous test raises "attached to a different loop". Disposing between
    tests forces fresh connections on the current loop.
    """
    yield
    await async_engine.dispose()


@pytest_asyncio.fixture
async def tenants() -> AsyncGenerator[dict, None]:
    """Two fully separate tenants, each with one website.

    Returns {"a": {"user", "website", "token"}, "b": {...}} — the raw material
    for every cross-tenant assertion.
    """
    await _purge()
    made: dict[str, dict] = {}
    async with async_session_factory() as s:
        for key in ("a", "b"):
            user = User(
                email=f"{key}-{uuid.uuid4().hex[:8]}-{TEST_MARKER}@example.com",
                password_hash="x",
                company_name=f"Tenant {key.upper()}",
                # Top paid tier so a 403 can never be confused with a 404 —
                # these users are entitled to every feature.
                subscription_status="active",
                plan_tier="agency",
            )
            s.add(user)
            await s.flush()
            website = Website(
                domain=f"{key}-{uuid.uuid4().hex[:8]}.{TEST_MARKER}.test",
                root_url=f"https://{key}.{TEST_MARKER}.test",
                user_id=user.id,
            )
            s.add(website)
            await s.flush()
            made[key] = {
                "user": user,
                "website": website,
                "user_id": user.id,
                "website_id": website.id,
                "token": make_token(user.id),
            }
        await s.commit()

    yield made
    await _purge()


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
