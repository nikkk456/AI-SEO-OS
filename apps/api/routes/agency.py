"""
Agency routes — the multi-client surface.

GET /api/v1/agency/portfolio   — every client site, scored, plus the attention feed
GET /api/v1/agency/usage       — pooled monthly quota meters
GET /api/v1/agency/clients     — client folders with their site counts

All of these are ORGANIZATION-scoped: they read `ctx.org_id` from the access
layer and never take an org id from the caller. There is deliberately no
`/agency/{org_id}/...` route shape — an id in the URL is an id someone can
change, and the whole point of AGENCY_MODE_BUILD_PLAN.md §5 is that the server
decides what you can see, not the request.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.access import AccessContext, require_context
from core.database import get_db
from core.database.models import Client, ROLE_CLIENT_VIEWER, Website
from core.logging import get_logger
from modules.agency.portfolio import build_portfolio
from modules.billing import quotas
from modules.billing.entitlements import (
    has_feature_for_tier,
    seat_limit_for_tier,
    website_limit_for_tier,
)

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/agency", tags=["agency"])


def require_agency(feature: str = "agency_portfolio"):
    """Dependency: the caller's ORG must be on a plan that unlocks `feature`.

    Separate from `resolve_website` because these endpoints are about the org,
    not about one website — there is no website_id to scope by.
    """

    async def _guard(ctx: AccessContext = Depends(require_context())) -> AccessContext:
        # No admin bypass here, unlike resolve_website. These endpoints are
        # "my organization's …", and an admin session belongs to no
        # organization — letting it through produced an empty portfolio with a
        # 1,000,000-site limit instead of an honest error.
        if ctx.org is None:
            raise HTTPException(status_code=404, detail="No organization")
        if not has_feature_for_tier(ctx.tier, feature):
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "upgrade_required",
                    "feature": feature,
                    "current_tier": ctx.tier,
                    "message": "Agency features require an agency plan.",
                },
            )
        return ctx

    return _guard


def _client_scope(ctx: AccessContext, requested: uuid.UUID | None) -> uuid.UUID | None:
    """Which client folder this caller may look at.

    A `client_viewer` is pinned to their own folder no matter what they ask for.
    Enforced here as well as in the website predicate because this endpoint
    aggregates across sites rather than resolving one, so it never passes
    through `resolve_website`.
    """
    if ctx.role == ROLE_CLIENT_VIEWER:
        return ctx.client_id
    return requested


@router.get("/portfolio")
async def get_portfolio(
    client_id: uuid.UUID | None = Query(
        None, description="Narrow to a single client folder."
    ),
    ctx: AccessContext = Depends(require_agency()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Every client site with its score, trend, crawl state, gaps and visibility,
    plus the ranked attention feed and the headline totals."""
    portfolio = await build_portfolio(
        db, ctx.org_id, client_id=_client_scope(ctx, client_id)
    )
    payload = portfolio.as_dict()
    payload["limits"] = {
        "websites": website_limit_for_tier(ctx.tier),
        "seats": seat_limit_for_tier(ctx.tier),
    }
    return payload


@router.get("/usage")
async def get_usage(
    ctx: AccessContext = Depends(require_agency()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Pooled monthly quota meters for the billing screen."""
    return {
        "period_start": quotas.calendar_period_start().isoformat(),
        "tier": ctx.tier,
        "metrics": await quotas.summary(db, ctx.org_id, ctx.tier),
    }


@router.get("/clients")
async def list_clients(
    include_archived: bool = Query(False),
    ctx: AccessContext = Depends(require_agency("clients")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Client folders in this org, each with its live site count.

    The count excludes pitch sites — a prospect audit is not a client site and
    must not look like one on the screen that reflects the paid allowance.
    """
    stmt = select(Client).where(Client.org_id == ctx.org_id)
    if not include_archived:
        stmt = stmt.where(Client.archived_at.is_(None))
    if ctx.role == ROLE_CLIENT_VIEWER and ctx.client_id:
        stmt = stmt.where(Client.id == ctx.client_id)
    clients = (await db.execute(stmt.order_by(Client.name))).scalars().all()

    counts = dict(
        (
            await db.execute(
                select(Website.client_id, func.count(Website.id))
                .where(
                    Website.org_id == ctx.org_id,
                    Website.is_pitch.is_(False),
                    Website.client_id.isnot(None),
                )
                .group_by(Website.client_id)
            )
        ).all()
    )

    return {
        "clients": [
            {
                "id": str(c.id),
                "name": c.name,
                "contact_email": c.contact_email,
                "notes": c.notes,
                "archived": c.archived_at is not None,
                "site_count": int(counts.get(c.id, 0)),
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
            for c in clients
        ],
    }
