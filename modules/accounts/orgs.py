"""
Organization helpers — creating orgs, resolving membership, and the dual-write
that keeps `users` and `organizations` in agreement during the rollout.

See AGENCY_MODE_BUILD_PLAN.md §3, §6, §13.

Two rules this module exists to enforce:

1. **Never assign `plan_tier` / `subscription_status` directly.** Billing state
   now lives on the organization, but `users.plan_tier` and
   `users.subscription_status` are still written so the release can be rolled
   back. Two copies drift the moment someone sets one of them by hand, so every
   change goes through `set_plan()`.

2. **Every account has an organization.** `ensure_personal_org()` is the safety
   net for any account that somehow reaches the app without one (a row created
   by an older build, or a restore from a pre-migration dump). It is cheap and
   idempotent, so call it rather than assuming.
"""

from __future__ import annotations

import re
import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database.models import (
    KIND_PERSONAL,
    OrgMember,
    Organization,
    ROLE_OWNER,
    User,
)
from core.logging import get_logger

logger = get_logger(__name__)


# ---------------------------------------------------------------------------
# Slugs
# ---------------------------------------------------------------------------

async def unique_slug(db: AsyncSession, name: str) -> str:
    """A URL-safe, collision-free handle for an organization.

    Uniqueness beats prettiness: two customers called "Acme" must not collide,
    so a short random suffix is appended when the base is taken. Mirrors
    `_slugify` in the organization_layer migration — keep the two in step.
    """
    base = re.sub(r"[^a-z0-9]+", "-", (name or "org").lower()).strip("-")[:40] or "org"
    slug = base
    for _ in range(10):
        exists = (
            await db.execute(select(Organization.id).where(Organization.slug == slug))
        ).scalar_one_or_none()
        if exists is None:
            return slug
        slug = f"{base}-{uuid.uuid4().hex[:6]}"
    # Astronomically unlikely; fall back to something that cannot collide.
    return f"{base}-{uuid.uuid4().hex[:12]}"


# ---------------------------------------------------------------------------
# Creation
# ---------------------------------------------------------------------------

async def create_org_for_user(
    db: AsyncSession,
    user: User,
    *,
    name: str | None = None,
    kind: str = KIND_PERSONAL,
    plan_tier: str | None = None,
    subscription_status: str | None = None,
) -> Organization:
    """Create an organization owned by `user`.

    Flushes but does NOT commit — the caller owns the transaction, so signup
    stays a single atomic unit.
    """
    org_name = (name or user.company_name or user.email or "My workspace").strip()
    org = Organization(
        name=org_name,
        slug=await unique_slug(db, org_name),
        kind=kind,
        plan_tier=plan_tier if plan_tier is not None else user.plan_tier,
        subscription_status=(
            subscription_status
            if subscription_status is not None
            else user.subscription_status
        ),
    )
    db.add(org)
    await db.flush()

    db.add(OrgMember(org_id=org.id, user_id=user.id, role=ROLE_OWNER, status="active"))
    await db.flush()

    logger.info(
        "Organization created",
        org_id=str(org.id), slug=org.slug, kind=kind, user_id=str(user.id),
    )
    return org


async def ensure_personal_org(db: AsyncSession, user: User) -> Organization:
    """Return the user's organization, creating a personal one if absent.

    Idempotent safety net for accounts that predate the org layer or arrive
    from a restored dump. Cheap: one indexed lookup on the common path.
    """
    org = await primary_org(db, user.id)
    if org is not None:
        return org
    logger.warning("User had no organization; creating one", user_id=str(user.id))
    return await create_org_for_user(db, user)


# ---------------------------------------------------------------------------
# Lookup
# ---------------------------------------------------------------------------

async def primary_org(db: AsyncSession, user_id: uuid.UUID) -> Organization | None:
    """The organization this user acts in.

    A person belongs to exactly one organization today. The signature returns a
    single org rather than a list so that when multi-org membership arrives
    (a freelancer working for two agencies), the change is confined to this
    function and the `org` claim in the JWT.
    """
    stmt = (
        select(Organization)
        .join(OrgMember, OrgMember.org_id == Organization.id)
        .where(OrgMember.user_id == user_id, OrgMember.status == "active")
        .order_by(Organization.created_at)
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def list_orgs(db: AsyncSession, user_id: uuid.UUID) -> list[tuple]:
    """Every organization this user belongs to, with their role in each.

    A person can legitimately be in several: their own personal org plus any
    agency that invited them. Returned oldest-first so the ordering is stable.
    """
    stmt = (
        select(Organization, OrgMember.role)
        .join(OrgMember, OrgMember.org_id == Organization.id)
        .where(OrgMember.user_id == user_id, OrgMember.status == "active")
        .order_by(Organization.created_at)
    )
    return list((await db.execute(stmt)).all())


async def membership(
    db: AsyncSession, org_id: uuid.UUID, user_id: uuid.UUID
) -> OrgMember | None:
    """This user's active membership row in `org_id`, or None."""
    stmt = select(OrgMember).where(
        OrgMember.org_id == org_id,
        OrgMember.user_id == user_id,
        OrgMember.status == "active",
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def default_website(db: AsyncSession, user: User):
    """The organization's primary website, for endpoints that predate multi-site.

    A few surfaces — Google Search Console, article generation — still act on
    "the account's website" without naming one, because they were written when
    an account could only have one. Their old query was
    `scalar_one_or_none()` on `Website.user_id`, which **raises** the moment an
    account owns two. On an agency account that is immediate, so this is a
    correctness fix, not a tidy-up.

    Returns the oldest non-pitch website in the org: deterministic (never
    arbitrary between requests) and the one a single-site customer means.
    Pitch-mode sites are excluded — a prospect audit must never become the
    account's default.

    These endpoints should take an explicit `website_id` once the agency UI has
    a site switcher (Phase 3). Until then this keeps them coherent instead of
    crashing.
    """
    from core.database.models import Website

    org = await ensure_personal_org(db, user)
    website = (
        await db.execute(
            select(Website)
            .where(Website.org_id == org.id, Website.is_pitch.is_(False))
            .order_by(Website.created_at)
            .limit(1)
        )
    ).scalar_one_or_none()
    return website


async def staff_seat_count(db: AsyncSession, org_id: uuid.UUID) -> int:
    """How many paid seats the org is using.

    Client viewers are deliberately excluded — they are free and unlimited. See
    AGENCY_MODE_BUILD_PLAN.md §8 for why charging for them would backfire.
    """
    from core.database.models import STAFF_ROLES

    stmt = select(func.count(OrgMember.id)).where(
        OrgMember.org_id == org_id,
        OrgMember.status == "active",
        OrgMember.role.in_(STAFF_ROLES),
    )
    return int((await db.execute(stmt)).scalar() or 0)


# ---------------------------------------------------------------------------
# Dual-write (rollout only)
# ---------------------------------------------------------------------------

async def set_plan(
    db: AsyncSession,
    org: Organization,
    *,
    plan_tier: str | None = None,
    subscription_status: str | None = None,
) -> None:
    """Change billing state on the organization AND every member's user row.

    The user-row copy is transitional. `users.plan_tier` /
    `users.subscription_status` are dropped in Migration C, at which point the
    second half of this function is deleted and the signature stays the same —
    so callers never change. Until then, writing only one side would leave the
    two disagreeing and the entitlement checks would give different answers
    depending on which one they happened to read.
    """
    if plan_tier is not None:
        org.plan_tier = plan_tier
    if subscription_status is not None:
        org.subscription_status = subscription_status

    # --- transitional mirror, removed in Migration C ---------------------
    # ONLY for a personal org. A person can belong to several organizations —
    # their own account plus any agency that invited them — and `users` has
    # room for exactly one plan. Mirroring an agency's plan onto its members
    # would overwrite each member's personal account tier: invite a Starter
    # customer into a Network agency and their own account silently becomes
    # Network everywhere `effective_tier(user)` is still read (the worker does).
    # The organization is the source of truth; for an agency there is nothing
    # meaningful to mirror.
    if org.kind == KIND_PERSONAL:
        member_ids = (
            await db.execute(
                select(OrgMember.user_id).where(
                    OrgMember.org_id == org.id, OrgMember.status == "active"
                )
            )
        ).scalars().all()
        if member_ids:
            users = (
                await db.execute(select(User).where(User.id.in_(member_ids)))
            ).scalars().all()
            for u in users:
                if plan_tier is not None:
                    u.plan_tier = plan_tier
                if subscription_status is not None:
                    u.subscription_status = subscription_status
    # ---------------------------------------------------------------------

    await db.flush()
