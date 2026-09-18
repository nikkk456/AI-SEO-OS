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

import asyncio

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.access import (
    AccessContext, WebsiteScope, require_context, resolve_website,
)
from core.config import settings
from core.database import get_db
from core.database.models import ROLE_CLIENT_VIEWER, Website
from core.logging import get_logger
from modules.agency import clients as clients_svc
from modules.agency import permissions, team
from modules.agency.portfolio import build_portfolio
from modules.billing import quotas
from modules.billing.entitlements import (
    has_feature_for_tier,
    page_limit_for_tier,
    seat_limit_for_tier,
    website_limit_for_tier,
)
from modules.notifications import EmailError, send_email, templates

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


def require_capability(capability: str, feature: str = "team"):
    """Dependency: the caller's ROLE must hold `capability`.

    Distinct from `require_agency`, which gates on the org's PLAN. Both apply:
    a plan buys the feature, a role decides who inside the org may use it. The
    matrix lives in modules/agency/permissions.py and is mirrored (for UI only)
    in Frontend/src/lib/roles.ts.
    """

    async def _guard(ctx: AccessContext = Depends(require_agency(feature))) -> AccessContext:
        if ctx.is_admin:
            return ctx
        if not permissions.can(ctx.role, capability):
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "insufficient_role",
                    "required": capability,
                    "your_role": ctx.role,
                    "message": "Your role does not allow this.",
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

    A `client_viewer` is pinned to their own folder — they must never learn
    that the agency's other clients exist.
    """
    only = ctx.client_id if ctx.role == ROLE_CLIENT_VIEWER else None
    return {
        "clients": await clients_svc.list_clients(
            db, ctx.org_id, include_archived=include_archived, only_client_id=only,
        ),
        "site_usage": {
            "used": await clients_svc.live_site_count(db, ctx.org_id),
            "limit": website_limit_for_tier(ctx.tier),
        },
    }


class ClientCreateRequest(BaseModel):
    name: str
    contact_email: str | None = None
    notes: str | None = None


class ClientUpdateRequest(BaseModel):
    name: str | None = None
    contact_email: str | None = None
    notes: str | None = None


class AssignClientRequest(BaseModel):
    client_id: uuid.UUID | None = None


class AddSiteRequest(BaseModel):
    url: str
    client_id: uuid.UUID | None = None


@router.post("/clients", status_code=201)
async def create_client(
    body: ClientCreateRequest,
    ctx: AccessContext = Depends(require_capability(permissions.CAP_MANAGE_CLIENTS, "clients")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    try:
        client = await clients_svc.create_client(
            db, ctx.org_id, name=body.name,
            contact_email=body.contact_email, notes=body.notes,
        )
    except clients_svc.ClientError as exc:
        raise HTTPException(status_code=422, detail=exc.as_detail())
    await db.commit()
    return {"id": str(client.id), "name": client.name}


@router.patch("/clients/{client_id}")
async def update_client(
    client_id: uuid.UUID,
    body: ClientUpdateRequest,
    ctx: AccessContext = Depends(require_capability(permissions.CAP_MANAGE_CLIENTS, "clients")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    try:
        client = await clients_svc.update_client(
            db, ctx.org_id, client_id,
            name=body.name, contact_email=body.contact_email, notes=body.notes,
        )
    except clients_svc.ClientError as exc:
        status = 404 if exc.code == "not_found" else 422
        raise HTTPException(status_code=status, detail=exc.as_detail())
    await db.commit()
    return {"id": str(client.id), "name": client.name}


@router.post("/clients/{client_id}/archive")
async def archive_client(
    client_id: uuid.UUID,
    ctx: AccessContext = Depends(require_capability(permissions.CAP_MANAGE_CLIENTS, "clients")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Archive a client. Their history is kept; the site slot is freed."""
    try:
        client = await clients_svc.set_archived(db, ctx.org_id, client_id, True)
    except clients_svc.ClientError as exc:
        raise HTTPException(status_code=404, detail=exc.as_detail())
    await db.commit()
    return {"id": str(client.id), "archived": True}


@router.post("/clients/{client_id}/restore")
async def restore_client(
    client_id: uuid.UUID,
    ctx: AccessContext = Depends(require_capability(permissions.CAP_MANAGE_CLIENTS, "clients")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Un-archive a client.

    Their sites come back with them, so this can push the org over its cap —
    checked here for the same reason adding a site is.
    """
    cap = website_limit_for_tier(ctx.tier)
    try:
        client = await clients_svc.get_client(db, ctx.org_id, client_id)
    except clients_svc.ClientError as exc:
        raise HTTPException(status_code=404, detail=exc.as_detail())

    returning = (await db.execute(
        select(func.count(Website.id)).where(
            Website.client_id == client_id, Website.is_pitch.is_(False)
        )
    )).scalar() or 0
    used = await clients_svc.live_site_count(db, ctx.org_id)
    if used + int(returning) > cap:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "upgrade_required",
                "feature": "additional_website",
                "current_tier": ctx.tier,
                "limit": cap,
                "message": (
                    f"Restoring {client.name} brings back {returning} site"
                    f"{'s' if returning != 1 else ''}, which would exceed your "
                    f"plan's {cap}. Upgrade or archive another client first."
                ),
            },
        )

    await clients_svc.set_archived(db, ctx.org_id, client_id, False)
    await db.commit()
    return {"id": str(client_id), "archived": False}


@router.post("/websites", status_code=201)
async def add_client_site(
    body: AddSiteRequest,
    ctx: AccessContext = Depends(require_capability(permissions.CAP_MANAGE_SITES, "clients")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Add a client's website and start its first crawl.

    The agency's primary onboarding action. Before this existed the only way to
    register a site was the personal signup form, which asks "your website" —
    the wrong question when an agency is adding a CLIENT's site, and one their
    client should never be asked at all.
    """
    try:
        website, crawl_job, existed = await clients_svc.add_client_website(
            db, ctx.org, url=body.url, client_id=body.client_id,
            added_by_user_id=ctx.user_id,
        )
    except clients_svc.ClientError as exc:
        status = 403 if exc.code == "site_limit_reached" else 422
        raise HTTPException(status_code=status, detail=exc.as_detail())

    await db.commit()

    # Dispatch only AFTER the commit: a worker can start instantly, and it must
    # never look for a website row that is still inside an open transaction.
    if crawl_job is not None:
        from apps.worker.tasks.crawl import start_crawl_job
        max_pages = page_limit_for_tier(ctx.tier)
        start_crawl_job.delay(
            str(crawl_job.id), str(website.id), website.root_url, max_pages
        )
        logger.info("Client site crawl dispatched", website_id=str(website.id),
                    crawl_job_id=str(crawl_job.id), max_pages=max_pages)

    return {
        "website_id": str(website.id),
        "domain": website.domain,
        "client_id": str(website.client_id) if website.client_id else None,
        "crawl_job_id": str(crawl_job.id) if crawl_job else None,
        "already_tracked": existed,
        "message": (
            f"{website.domain} is already in your account."
            if existed else f"Added {website.domain} — the first crawl has started."
        ),
    }


@router.patch("/websites/{website_id}/client")
async def assign_website_to_client(
    website_id: uuid.UUID,
    body: AssignClientRequest,
    scope: WebsiteScope = Depends(resolve_website(write=True)),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Move a site into a client folder (or out of one with a null client_id).

    Guarded by resolve_website, so the site must already be visible to the
    caller — this cannot be used to pull a stranger's website into your org.
    """
    if not permissions.can(scope.ctx.role, permissions.CAP_MANAGE_CLIENTS):
        raise HTTPException(
            status_code=403,
            detail={"error": "insufficient_role",
                    "required": permissions.CAP_MANAGE_CLIENTS,
                    "your_role": scope.ctx.role,
                    "message": "Your role does not allow this."},
        )
    try:
        await clients_svc.assign_website(
            db, scope.ctx.org_id, scope.website, body.client_id
        )
    except clients_svc.ClientError as exc:
        raise HTTPException(status_code=404, detail=exc.as_detail())
    await db.commit()
    return {
        "website_id": str(website_id),
        "client_id": str(body.client_id) if body.client_id else None,
    }


# ---------------------------------------------------------------------------
# Team
# ---------------------------------------------------------------------------

class InviteRequest(BaseModel):
    email: str
    role: str
    client_id: uuid.UUID | None = None


class RoleChangeRequest(BaseModel):
    role: str


@router.get("/team")
async def get_team(
    ctx: AccessContext = Depends(require_agency("team")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Members, pending invitations and seat usage.

    Readable by every staff role — knowing who is on the team is not sensitive
    and hiding it just makes the product feel broken. Mutations below need
    `manage_members`.
    """
    limit = seat_limit_for_tier(ctx.tier)
    used = await team.seats_used(db, ctx.org_id)
    return {
        "members": await team.list_members(db, ctx.org_id),
        "invitations": await team.list_invitations(db, ctx.org_id),
        "seats": {
            "used": used,
            "limit": limit,                       # null = unlimited
            "remaining": None if limit is None else max(limit - used, 0),
        },
        "your_role": ctx.role,
        "assignable_roles": sorted(
            permissions.ASSIGNABLE_BY.get(ctx.role or "", frozenset())
        ),
    }


@router.post("/team/invites", status_code=201)
async def invite_member(
    body: InviteRequest,
    ctx: AccessContext = Depends(require_capability(permissions.CAP_MANAGE_MEMBERS)),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Create an invitation and email the link."""
    try:
        invitation, raw_token = await team.create_invitation(
            db, ctx.org,
            actor_role=ctx.role, actor_user_id=ctx.user_id,
            email=body.email, role=body.role, client_id=body.client_id,
        )
    except team.TeamError as exc:
        raise HTTPException(status_code=403 if exc.code == "seat_limit_reached" else 422,
                            detail=exc.as_detail())

    accept_url = f"{settings.public_origin}/invite?token={raw_token}"
    subject, html, text = templates.team_invite_email(
        ctx.org.name, invitation.role, accept_url,
        inviter_email=ctx.user.email if ctx.user else None,
        is_client_viewer=invitation.role == ROLE_CLIENT_VIEWER,
    )
    await db.commit()

    # The invitation is already committed, so a mail failure must NOT roll it
    # back — the link is valid and can be re-sent. Surface it as a warning
    # instead, and hand the URL back so the UI can offer "copy link".
    email_sent = True
    try:
        await asyncio.to_thread(send_email, invitation.email, subject, html, text=text)
    except EmailError as exc:
        email_sent = False
        logger.warning("Invite email failed to send",
                       email=invitation.email, error=str(exc))

    return {
        "id": str(invitation.id),
        "email": invitation.email,
        "role": invitation.role,
        "expires_at": invitation.expires_at.isoformat(),
        "email_sent": email_sent,
        "accept_url": accept_url,
    }


@router.delete("/team/invites/{invitation_id}", status_code=204)
async def cancel_invite(
    invitation_id: uuid.UUID,
    ctx: AccessContext = Depends(require_capability(permissions.CAP_MANAGE_MEMBERS)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    try:
        await team.revoke_invitation(db, ctx.org_id, invitation_id)
    except team.TeamError as exc:
        raise HTTPException(status_code=404, detail=exc.as_detail())
    await db.commit()
    return Response(status_code=204)


@router.patch("/team/members/{user_id}")
async def update_member_role(
    user_id: uuid.UUID,
    body: RoleChangeRequest,
    ctx: AccessContext = Depends(require_capability(permissions.CAP_MANAGE_MEMBERS)),
    db: AsyncSession = Depends(get_db),
) -> dict:
    try:
        member = await team.change_role(
            db, ctx.org,
            actor_role=ctx.role, actor_user_id=ctx.user_id,
            target_user_id=user_id, new_role=body.role,
        )
    except team.TeamError as exc:
        status = 403 if exc.code in {"role_not_assignable", "seat_limit_reached"} else 422
        raise HTTPException(status_code=status, detail=exc.as_detail())
    await db.commit()
    return {"user_id": str(user_id), "role": member.role}


@router.delete("/team/members/{user_id}", status_code=204)
async def remove_team_member(
    user_id: uuid.UUID,
    ctx: AccessContext = Depends(require_capability(permissions.CAP_MANAGE_MEMBERS)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    try:
        await team.remove_member(
            db, ctx.org, actor_user_id=ctx.user_id, target_user_id=user_id,
        )
    except team.TeamError as exc:
        raise HTTPException(status_code=422, detail=exc.as_detail())
    await db.commit()
    return Response(status_code=204)
