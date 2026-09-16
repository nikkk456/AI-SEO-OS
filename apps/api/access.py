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

Forward compatibility (agency mode)
-----------------------------------
Today ownership means `websites.user_id == user.id`. In Phase 1 it becomes
"the website's organization has this user as a member". That change happens
entirely inside `_visible_website_predicate()` and `_load_context()` — every
call site in every route stays byte-for-byte identical. That is the whole point
of funnelling access through one module.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import noload

from core.config import settings
from core.database import get_db
from core.database.models import User, Website
from modules.billing.entitlements import effective_tier, has_feature

_bearer = HTTPBearer(auto_error=False)
_ALGORITHM = "HS256"


# ---------------------------------------------------------------------------
# Context objects
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class AccessContext:
    """Who is calling, and what their plan allows.

    `user is None` together with `is_admin is True` means a valid admin-panel
    session (the hardened httpOnly cookie). Admin callers bypass both ownership
    and tier gating — the admin UI reuses these client endpoints to inspect any
    site. Route code that needs the user object must treat `None` as
    "admin, full access", which is the same contract `require_feature` has
    always had.
    """

    user: User | None
    is_admin: bool

    @property
    def user_id(self) -> uuid.UUID | None:
        return self.user.id if self.user else None

    @property
    def tier(self) -> str:
        """Effective plan tier. Admins are reported as `admin` (uncapped)."""
        if self.is_admin:
            return "admin"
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

    Admin session cookie wins over a bearer token — the admin panel is
    same-origin and may also carry a stale client token in localStorage.
    """
    from modules.admin import security as admin_sec

    admin_payload = await admin_sec.verify_session(
        request.cookies.get(admin_sec.ADMIN_SESSION_COOKIE)
    )
    if admin_payload:
        return AccessContext(user=None, is_admin=True)

    if not creds:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(
            creds.credentials, settings.jwt_secret, algorithms=[_ALGORITHM]
        )
        user_id = uuid.UUID(payload["sub"])
    except (JWTError, KeyError, ValueError, TypeError):
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    user = (
        await db.execute(select(User).where(User.id == user_id))
    ).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return AccessContext(user=user, is_admin=False)


# ---------------------------------------------------------------------------
# Visibility predicate — the ONE place ownership is defined
# ---------------------------------------------------------------------------

def _visible_website_predicate(stmt: Select, ctx: AccessContext) -> Select:
    """Narrow a `select(Website)` to the rows this caller may see.

    Phase 0: ownership is `websites.user_id`.
    Phase 1 will replace the body with an organization-membership join. No
    caller of this function changes.
    """
    if ctx.is_admin:
        return stmt
    return stmt.where(Website.user_id == ctx.user_id)


async def visible_websites(ctx: AccessContext, db: AsyncSession) -> list[Website]:
    """Every website this caller may see. Used by /me and the (future) portfolio."""
    stmt = _visible_website_predicate(select(Website).options(noload("*")), ctx)
    return list((await db.execute(stmt)).scalars().all())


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
            if not has_feature(ctx.user, feature):
                raise HTTPException(
                    status_code=403,
                    detail={
                        "error": "upgrade_required",
                        "feature": feature,
                        "current_tier": effective_tier(ctx.user),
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

        # `write` is enforced here once roles land (Phase 5). Until then an
        # owner may do anything to their own site, so there is nothing to deny.
        _ = write

        return WebsiteScope(website=website, ctx=ctx)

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
