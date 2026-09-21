"""
Tenant access layer — THE gate for every website-scoped endpoint.

Before this module existed, each route re-implemented (or, in several cases,
simply forgot) its own ownership check. That produced a live IDOR: any caller
who knew a website UUID could read another customer's strategy, gap analysis
and AEO audit. See AGENCY_MODE_BUILD_PLAN.md §5.

The rule from here on, with no exceptions:

    Every endpoint that takes a `website_id` depends on `resolve_website(...)`.
    No route module may query `Website` by primary key on its own.

`tests/test_tenant_isolation.py` enforces that mechanically — an AST guard
fails the build if a route takes `website_id` without the dependency, and a
live sweep hits every registered `{website_id}` route with a foreign token and
asserts 404. Discipline does not scale; those two tests do.

Why 404 and not 403
-------------------
A 403 on someone else's website confirms that the UUID exists. That is an
information leak in its own right (it lets an attacker enumerate valid ids).
A caller who may not see a website is told it does not exist.

What "ownership" means
----------------------
A website is visible when its owning ORGANIZATION has the caller as an active
member (Phase 1). A `client_viewer` is narrowed further to the single client
folder their membership names.

That definition moved from `websites.user_id` to org membership without a single
route call site changing — the whole point of funnelling access through one
module. Entitlements followed the same path in Phase 2: the tier gate now reads
`ctx.tier` (the organization's plan) instead of the calling user's copy.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy import Select, and_, or_, select
from sqlalchemy import false as sa_false
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import noload

from core.config import settings
from core.database import get_db
from core.database.models import (
    ROLE_CLIENT_VIEWER,
    Client,
    OrgMember,
    Organization,
    User,
    Website,
)
from modules.agency import permissions
from modules.billing.entitlements import (
    ADMIN_TIER,
    effective_tier,
    has_feature_for_tier,
    org_tier,
)

_bearer = HTTPBearer(auto_error=False)
_ALGORITHM = "HS256"


# ---------------------------------------------------------------------------
# Context objects
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class AccessContext:
    """Who is calling, which organization they are acting in, and as what.

    `user is None` together with `is_admin is True` means a valid admin-panel
    session (the hardened httpOnly cookie). Admin callers bypass both ownership
    and tier gating — the admin UI reuses these client endpoints to inspect any
    site. Route code that needs the user object must treat `None` as
    "admin, full access", which is the same contract `require_feature` has
    always had.
    """

    user: User | None
    is_admin: bool
    org: Organization | None = None
    member: OrgMember | None = None

    @property
    def user_id(self) -> uuid.UUID | None:
        return self.user.id if self.user else None

    @property
    def org_id(self) -> uuid.UUID | None:
        return self.org.id if self.org else None

    @property
    def role(self) -> str | None:
        return self.member.role if self.member else None

    @property
    def client_id(self) -> uuid.UUID | None:
        """The single client folder a `client_viewer` is pinned to (else None)."""
        return self.member.client_id if self.member else None

    @property
    def tier(self) -> str:
        """Effective plan tier — the single input to every entitlement check.

        Read from the ORGANIZATION, because that is what is being billed. An
        agency's staff member has no plan of their own; judging them on their
        user row would have given a strategist at a Network-tier agency the
        entitlements of whatever their personal row happened to say.

        The user fallback covers an account with no org row at all (created by
        a pre-org build, or restored from an older dump) — it must resolve to
        its real tier rather than silently dropping to free. It disappears with
        `users.plan_tier` in Migration C.

        Admins are reported as `admin`, which every cap treats as uncapped.
        """
        if self.is_admin:
            return ADMIN_TIER
        if self.org is not None:
            return org_tier(self.org)
        return effective_tier(self.user) if self.user else "free"


@dataclass(frozen=True)
class WebsiteScope:
    """A website the caller has been *proven* allowed to touch."""

    website: Website
    ctx: AccessContext

    @property
    def website_id(self) -> uuid.UUID:
        return self.website.id

    @property
    def user(self) -> User | None:
        """The calling user, or None for an admin session.

        Route bodies alias this to their old `current_user` variable, so the
        existing entitlement helpers (`recommendation_limit(current_user)` etc.)
        keep working unchanged — they already handle `None` as "admin".
        """
        return self.ctx.user

    @property
    def is_admin(self) -> bool:
        return self.ctx.is_admin

    @property
    def tier(self) -> str:
        """The owning organization's effective plan tier."""
        return self.ctx.tier

    @property
    def org_id(self) -> uuid.UUID | None:
        return self.ctx.org_id


class WebsiteNotVisible(HTTPException):
    """Raised as a 404 so a caller can never confirm a foreign website exists."""

    def __init__(self) -> None:
        super().__init__(status_code=404, detail="Website not found")


# ---------------------------------------------------------------------------
# Identity
# ---------------------------------------------------------------------------

async def _load_context(
    request: Request,
    creds: HTTPAuthorizationCredentials | None,
    db: AsyncSession,
) -> AccessContext:
    """Resolve the caller to an AccessContext, or raise 401.

    **A valid bearer token wins; the admin cookie is used only without one.**

    The admin panel never sends a bearer token (see `adminHeaders()` in
    Frontend/.../adminApi.ts) — it authenticates purely by its httpOnly cookie.
    So a request that DOES carry a valid token is, unambiguously, a customer's
    own session, even when the same browser also holds an admin cookie.

    This used to be the other way round, and that broke in two ways for anyone
    signed into the admin panel in the same browser as a customer account:
      - org-scoped screens (the agency portfolio) resolved to an admin with no
        organization and rendered empty, with a 1,000,000-site limit;
      - every per-site entitlement check resolved to tier "admin", so a Starter
        account showed every paid feature unlocked — the paywall could not be
        tested at all.
    """
    from modules.admin import security as admin_sec

    user: User | None = None
    payload: dict = {}
    if creds:
        try:
            payload = jwt.decode(
                creds.credentials, settings.jwt_secret, algorithms=[_ALGORITHM]
            )
            user = (
                await db.execute(
                    select(User).where(User.id == uuid.UUID(payload["sub"]))
                )
            ).scalar_one_or_none()
        except (JWTError, KeyError, ValueError, TypeError):
            user = None

    if user is None:
        # No usable customer session. The admin panel is the only other caller.
        admin_payload = await admin_sec.verify_session(
            request.cookies.get(admin_sec.ADMIN_SESSION_COOKIE)
        )
        if admin_payload:
            return AccessContext(user=None, is_admin=True)
        if not creds:
            raise HTTPException(status_code=401, detail="Not authenticated")
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    # Resolve the organization this caller is acting in. The token carries an
    # `org` claim, but it is NOT trusted as authorisation — it only selects
    # which membership to load, and the membership itself is what grants
    # access. A forged or stale org claim therefore yields no membership and
    # degrades to "sees nothing", never to "sees someone else's org".
    org, member = await _load_org(db, user, payload.get("org"))
    return AccessContext(user=user, is_admin=False, org=org, member=member)


async def _load_org(
    db: AsyncSession, user: User, claimed_org: str | None
) -> tuple[Organization | None, OrgMember | None]:
    """The (organization, membership) pair this user is acting under.

    The `org` claim is a *preference*, never a grant: it picks which of the
    user's own memberships to act under. Every query below is filtered by
    `OrgMember.user_id == user.id`, so a claim naming an organization the user
    does not belong to simply finds nothing and we fall back to their default
    org — they keep their own context rather than losing it.

    That fallback matters beyond tidiness. The resolved org supplies
    `ctx.tier`, `ctx.role` and `ctx.client_id`. Returning None for a foreign
    claim would silently strip a caller's role and plan; honouring the claim
    would hand them someone else's. Neither is acceptable, so we ignore it.
    """
    base = (
        select(Organization, OrgMember)
        .join(OrgMember, OrgMember.org_id == Organization.id)
        .where(OrgMember.user_id == user.id, OrgMember.status == "active")
    )

    if claimed_org:
        try:
            claimed_id = uuid.UUID(claimed_org)
        except (ValueError, TypeError):
            claimed_id = None  # malformed claim → fall through to the default
        if claimed_id is not None:
            row = (
                await db.execute(base.where(Organization.id == claimed_id).limit(1))
            ).first()
            if row is not None:
                return row[0], row[1]

    row = (
        await db.execute(base.order_by(Organization.created_at).limit(1))
    ).first()
    if row is None:
        # No membership at all. Legitimate only for accounts created before the
        # org layer; the legacy arm of _visible_website_predicate keeps them
        # working until the backfill catches up.
        return None, None
    return row[0], row[1]


# ---------------------------------------------------------------------------
# Visibility predicate — the ONE place ownership is defined
# ---------------------------------------------------------------------------

def _visible_website_predicate(stmt: Select, ctx: AccessContext) -> Select:
    """Narrow a `select(Website)` to the rows this caller may see.

    Ownership is organization membership: a website is visible if its owning
    org has this user as an active member. A `client_viewer` is narrowed
    further to the single client folder their membership names — that is the
    whole enforcement for the client portal (AGENCY_MODE_BUILD_PLAN.md §8).

    The legacy `user_id` arm is a transitional safety net for the dual-write
    window: a website created by the previous build (or restored from a
    pre-migration dump) has `org_id IS NULL` and would otherwise become
    invisible to its own owner. Migration C removes that arm along with the
    column. It can never widen access — it still requires `user_id` to match.
    """
    if ctx.is_admin:
        return stmt

    member_orgs = select(OrgMember.org_id).where(
        OrgMember.user_id == ctx.user_id,
        OrgMember.status == "active",
    )
    visible = Website.org_id.in_(member_orgs)

    if ctx.role == ROLE_CLIENT_VIEWER:
        # A client viewer with no client_id can see nothing — failing closed is
        # the only safe reading of an incomplete membership row.
        if ctx.client_id is None:
            return stmt.where(sa_false())
        # Archiving a client ends the engagement: their portal login stops
        # working, while the agency keeps the history. Leaving it open would
        # mean a former client still watching their reports indefinitely, which
        # is not what "archive this client" reads as.
        live_client = select(Client.id).where(
            Client.id == ctx.client_id, Client.archived_at.is_(None)
        )
        return stmt.where(
            visible,
            Website.client_id == ctx.client_id,
            Website.client_id.in_(live_client),
        )

    legacy = and_(Website.org_id.is_(None), Website.user_id == ctx.user_id)
    return stmt.where(or_(visible, legacy))


async def visible_websites(ctx: AccessContext, db: AsyncSession) -> list[Website]:
    """Every website this caller may see. Used by /me and the (future) portfolio."""
    stmt = _visible_website_predicate(select(Website).options(noload("*")), ctx)
    return list((await db.execute(stmt)).scalars().all())


async def authorise_website(
    website_id: uuid.UUID, ctx: AccessContext, db: AsyncSession,
) -> Website:
    """Authorise a website the caller named INDIRECTLY — via a child row.

    `resolve_website()` covers the `{website_id}` routes. Some endpoints take a
    page, a content-plan item or a calendar item instead, and the site follows
    from that row. Those used to guess with
    `select(Website).where(Website.user_id == user.id).scalar_one_or_none()`,
    which is wrong twice on an agency account: `user_id` records whoever ADDED
    a site rather than the payer, and `scalar_one_or_none()` RAISES the moment
    an account owns two sites — every agency after their second client.

    Same rules as the gate: 404 (never 403) when the caller may not see it, so
    a foreign id can never be confirmed to exist.
    """
    stmt = _visible_website_predicate(
        select(Website).where(Website.id == website_id).options(noload("*")), ctx
    )
    website = (await db.execute(stmt)).scalar_one_or_none()
    if website is None:
        raise WebsiteNotVisible()
    return website


# ---------------------------------------------------------------------------
# The gate
# ---------------------------------------------------------------------------

def resolve_website(
    *,
    feature: str | None = None,
    write: bool = False,
):
    """Dependency factory guarding a `{website_id}` endpoint.

    Usage:

        @router.get("/{website_id}/authority")
        async def get_authority(
            website_id: uuid.UUID,
            scope: WebsiteScope = Depends(resolve_website(feature="authority")),
            db: AsyncSession = Depends(get_db),
        ):
            current_user = scope.user   # None for admin — same as before

    Args:
        feature: optional entitlement key from modules/billing/entitlements.py.
            Replaces a separate `Depends(require_feature(...))` on the route.
        write: True for anything that mutates state or spends money (crawls,
            generation, rebuilds). Reserved for the agency `client_viewer` role
            in Phase 5; today every non-admin owner may write.

    Order of checks matters:
        1. authenticate            → 401
        2. entitlement (feature)   → 403 upgrade_required
        3. visibility              → 404

    The feature check runs before the lookup deliberately: its outcome does not
    depend on the website, so it cannot leak whether that id exists.
    """

    async def _guard(
        request: Request,
        website_id: uuid.UUID,
        creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
        db: AsyncSession = Depends(get_db),
    ) -> WebsiteScope:
        ctx = await _load_context(request, creds, db)

        if feature and not ctx.is_admin:
            # Gated on the ORGANIZATION's plan (ctx.tier), which is where
            # billing now lives. Previously this read the user's copy; an
            # agency's staff member would then have been judged on their own
            # user row rather than the plan the agency actually pays for.
            if not has_feature_for_tier(ctx.tier, feature):
                raise HTTPException(
                    status_code=403,
                    detail={
                        "error": "upgrade_required",
                        "feature": feature,
                        "current_tier": ctx.tier,
                        "message": "Upgrade your plan to unlock this.",
                    },
                )

        # noload("*") is load-bearing, not an optimisation detail: Website
        # declares lazy="selectin" on pages/entities/topics/crawl_jobs, so a
        # plain select(Website) would eagerly pull every page of the site on
        # EVERY guarded request. Route bodies only ever read scalar columns
        # from scope.website; anything needing a relationship must query it
        # explicitly with its own filters.
        stmt = _visible_website_predicate(
            select(Website).where(Website.id == website_id).options(noload("*")), ctx
        )
        website = (await db.execute(stmt)).scalar_one_or_none()
        if website is None:
            raise WebsiteNotVisible()

        # Read-only roles may not mutate anything, spend money, or start work.
        # This is the enforcement behind the client portal: a client_viewer can
        # be handed a login safely because every write path refuses them here,
        # not merely in the UI. Checked AFTER visibility so a viewer probing a
        # site outside their client folder still gets 404 rather than a 403
        # that would confirm the site exists.
        if write and not ctx.is_admin and not permissions.can(
            ctx.role, permissions.CAP_RUN_ANALYSIS
        ):
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "read_only",
                    "your_role": ctx.role,
                    "message": "Your access to this site is read-only.",
                },
            )

        return WebsiteScope(website=website, ctx=ctx)

    return _guard


def require_write_context():
    """Dependency for mutating endpoints that do NOT take a website_id.

    Article generation, page restructure and the GSC connection all act on
    "the account's site" rather than a named one, so they never pass through
    `resolve_website` and its `write=True` check. Without this they would stay
    open to a read-only `client_viewer`, who could start paid generation on the
    agency's behalf.
    """

    async def _guard(
        request: Request,
        creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
        db: AsyncSession = Depends(get_db),
    ) -> AccessContext:
        ctx = await _load_context(request, creds, db)
        if not ctx.is_admin and not permissions.can(
            ctx.role, permissions.CAP_RUN_ANALYSIS
        ):
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "read_only",
                    "your_role": ctx.role,
                    "message": "Your access is read-only.",
                },
            )
        return ctx

    return _guard


def require_context():
    """Dependency for endpoints that need the caller but no specific website."""

    async def _guard(
        request: Request,
        creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
        db: AsyncSession = Depends(get_db),
    ) -> AccessContext:
        return await _load_context(request, creds, db)

    return _guard
