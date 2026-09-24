"""
Team management — members, roles and email invitations.

See AGENCY_MODE_BUILD_PLAN.md §7 and §4.

Three things here are security-relevant rather than merely fiddly:

**The invite token is never stored.** Only its SHA-256 hash goes in the
database, so a leaked DB dump (or a careless log) cannot be replayed into
account access. The raw token exists once, in the email.

**Seat caps are checked at ACCEPTANCE, not just at invite time.** Checking only
when the invite is sent lets an agency on a 3-seat plan send ten invites while
it has room and end up with ten members. The check at acceptance is the one
that counts; the check at invite time exists purely so the UI can fail early
with a clear message.

**The last owner is immovable.** An organization with no owner has nobody who
can pay for it or delete it, and nothing in the product can repair that state,
so demoting or removing the final owner is refused.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database.models import (
    ALL_ROLES,
    OrgInvitation,
    OrgMember,
    Organization,
    ROLE_CLIENT_VIEWER,
    ROLE_OWNER,
    STAFF_ROLES,
    User,
)
from core.logging import get_logger
from modules.agency import branding
from modules.agency.permissions import can_assign, is_staff_role
from modules.billing import addons
from modules.billing.entitlements import seat_limit_for_tier, org_tier

logger = get_logger(__name__)

#: How long an emailed invitation stays valid. Long enough to survive a weekend
#: and a forwarded email; short enough that a stale link in an inbox is not a
#: permanent way in.
INVITE_TTL = timedelta(days=7)


class TeamError(Exception):
    """A team operation the caller is not allowed to perform.

    `code` is stable for the frontend; `str(exc)` is user-facing.
    """

    def __init__(self, code: str, message: str, **extra) -> None:
        self.code = code
        self.extra = extra
        super().__init__(message)

    def as_detail(self) -> dict:
        return {"error": self.code, "message": str(self), **self.extra}


# ---------------------------------------------------------------------------
# Tokens
# ---------------------------------------------------------------------------

def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _new_token() -> tuple[str, str]:
    """(raw, hash). The raw value leaves the process only in the email."""
    raw = secrets.token_urlsafe(32)
    return raw, _hash_token(raw)


# ---------------------------------------------------------------------------
# Reads
# ---------------------------------------------------------------------------

async def seats_used(
    db: AsyncSession,
    org_id: uuid.UUID,
    *,
    exclude_invitation_id: uuid.UUID | None = None,
) -> int:
    """Staff members currently occupying a seat.

    Counts active staff plus *pending* staff invitations. A pending invite is a
    reserved seat: without counting it, an org one seat from its cap could send
    five invites and all five would be accepted.

    `exclude_invitation_id` is required when checking the invite that is being
    redeemed RIGHT NOW. It is still pending at that moment, so counting it
    would make every invitation block its own acceptance — the last seat could
    be reserved but never filled.
    """
    active = (await db.execute(
        select(func.count(OrgMember.id)).where(
            OrgMember.org_id == org_id,
            OrgMember.status == "active",
            OrgMember.role.in_(STAFF_ROLES),
        )
    )).scalar() or 0

    pending_stmt = select(func.count(OrgInvitation.id)).where(
        OrgInvitation.org_id == org_id,
        OrgInvitation.accepted_at.is_(None),
        OrgInvitation.expires_at > datetime.now(timezone.utc),
        OrgInvitation.role.in_(STAFF_ROLES),
    )
    if exclude_invitation_id is not None:
        pending_stmt = pending_stmt.where(OrgInvitation.id != exclude_invitation_id)
    pending = (await db.execute(pending_stmt)).scalar() or 0

    return int(active) + int(pending)


async def list_members(db: AsyncSession, org_id: uuid.UUID) -> list[dict]:
    rows = (await db.execute(
        select(OrgMember, User)
        .join(User, User.id == OrgMember.user_id)
        .where(OrgMember.org_id == org_id)
        .order_by(OrgMember.created_at)
    )).all()
    return [
        {
            "user_id": str(m.user_id),
            "email": u.email,
            "name": u.company_name,
            "role": m.role,
            "status": m.status,
            "client_id": str(m.client_id) if m.client_id else None,
            "consumes_seat": is_staff_role(m.role),
            "joined_at": m.created_at.isoformat() if m.created_at else None,
        }
        for m, u in rows
    ]


async def list_invitations(db: AsyncSession, org_id: uuid.UUID) -> list[dict]:
    """Pending (unaccepted, unexpired) invitations."""
    rows = (await db.execute(
        select(OrgInvitation).where(
            OrgInvitation.org_id == org_id,
            OrgInvitation.accepted_at.is_(None),
            OrgInvitation.expires_at > datetime.now(timezone.utc),
        ).order_by(OrgInvitation.created_at.desc())
    )).scalars().all()
    return [
        {
            "id": str(i.id),
            "email": i.email,
            "role": i.role,
            "client_id": str(i.client_id) if i.client_id else None,
            "consumes_seat": is_staff_role(i.role),
            "expires_at": i.expires_at.isoformat(),
            "created_at": i.created_at.isoformat() if i.created_at else None,
        }
        for i in rows
    ]


# ---------------------------------------------------------------------------
# Invitations
# ---------------------------------------------------------------------------

async def create_invitation(
    db: AsyncSession,
    org: Organization,
    *,
    actor_role: str,
    actor_user_id: uuid.UUID,
    email: str,
    role: str,
    client_id: uuid.UUID | None = None,
) -> tuple[OrgInvitation, str]:
    """Invite `email` to `org` as `role`. Returns (invitation, raw_token)."""
    email = (email or "").strip().lower()
    if not email or "@" not in email:
        raise TeamError("invalid_email", "Enter a valid email address.")
    if role not in ALL_ROLES:
        raise TeamError("invalid_role", "Unknown role.")

    if not can_assign(actor_role, role):
        # An admin trying to mint an owner lands here. Deliberately explicit:
        # silently downgrading the role would be worse than refusing.
        raise TeamError(
            "role_not_assignable",
            f"You cannot grant the {role} role.",
        )

    if role == ROLE_CLIENT_VIEWER and client_id is None:
        raise TeamError(
            "client_required",
            "A client viewer must be attached to a client folder.",
        )
    if role != ROLE_CLIENT_VIEWER and client_id is not None:
        raise TeamError(
            "client_not_allowed",
            "Only client viewers are scoped to a single client.",
        )

    # Already a member?
    existing = (await db.execute(
        select(OrgMember).join(User, User.id == OrgMember.user_id)
        .where(OrgMember.org_id == org.id, User.email == email)
    )).scalars().first()
    if existing:
        raise TeamError("already_member", f"{email} is already in this team.")

    # An unexpired invite for the same address is replaced rather than
    # duplicated, so re-inviting someone resends instead of erroring.
    prior = (await db.execute(
        select(OrgInvitation).where(
            OrgInvitation.org_id == org.id,
            OrgInvitation.email == email,
            OrgInvitation.accepted_at.is_(None),
        )
    )).scalars().all()
    for p in prior:
        await db.delete(p)
    await db.flush()

    if is_staff_role(role):
        await _assert_seat_available(db, org)

    raw, token_hash = _new_token()
    invitation = OrgInvitation(
        org_id=org.id,
        email=email,
        role=role,
        client_id=client_id,
        token_hash=token_hash,
        invited_by=actor_user_id,
        expires_at=datetime.now(timezone.utc) + INVITE_TTL,
    )
    db.add(invitation)
    await db.flush()

    logger.info(
        "Team invitation created",
        org_id=str(org.id), email=email, role=role,
        invited_by=str(actor_user_id),
    )
    return invitation, raw


async def _assert_seat_available(
    db: AsyncSession,
    org: Organization,
    *,
    exclude_invitation_id: uuid.UUID | None = None,
) -> None:
    # Bought seats count: the cap and the "2 / 10" on the Team screen both
    # resolve through addons.seat_limit().
    limit = await addons.seat_limit(db, org.id, org_tier(org))
    if limit is None:
        return
    used = await seats_used(db, org.id, exclude_invitation_id=exclude_invitation_id)
    if used >= limit:
        raise TeamError(
            "seat_limit_reached",
            f"Your plan includes {limit} team seat{'s' if limit != 1 else ''}. "
            "Upgrade to add more, or invite them as a client viewer (always free).",
            limit=limit, used=used, current_tier=org_tier(org),
        )


async def revoke_invitation(
    db: AsyncSession, org_id: uuid.UUID, invitation_id: uuid.UUID
) -> None:
    inv = (await db.execute(
        select(OrgInvitation).where(
            OrgInvitation.id == invitation_id, OrgInvitation.org_id == org_id
        )
    )).scalar_one_or_none()
    if inv is None:
        raise TeamError("not_found", "That invitation no longer exists.")
    await db.delete(inv)
    await db.flush()


async def peek_invitation(db: AsyncSession, raw_token: str) -> dict:
    """What a recipient sees before accepting. Never reveals the org's data."""
    inv = await _load_valid_invitation(db, raw_token)
    org = await db.get(Organization, inv.org_id)
    existing_user = (await db.execute(
        select(User.id).where(User.email == inv.email)
    )).scalar_one_or_none()
    return {
        "email": inv.email,
        "role": inv.role,
        "organization": org.name if org else "",
        # The join page is the agency's first impression on their client, so
        # it is white-labelled too. Only the public brand fields — never data.
        "branding": branding.resolve(org).payload(),
        "expires_at": inv.expires_at.isoformat(),
        # Tells the UI whether to ask for a new password or just to sign in.
        "needs_account": existing_user is None,
    }


async def _load_valid_invitation(db: AsyncSession, raw_token: str) -> OrgInvitation:
    inv = (await db.execute(
        select(OrgInvitation).where(OrgInvitation.token_hash == _hash_token(raw_token or ""))
    )).scalar_one_or_none()
    if inv is None:
        raise TeamError("invalid_invite", "This invitation link is not valid.")
    if inv.accepted_at is not None:
        raise TeamError("already_accepted", "This invitation has already been used.")
    expires = inv.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < datetime.now(timezone.utc):
        raise TeamError("expired_invite", "This invitation has expired. Ask for a new one.")
    return inv


async def accept_invitation(
    db: AsyncSession, raw_token: str, *, password_hash: str | None = None
) -> tuple[User, Organization, OrgMember]:
    """Join the organization named by `raw_token`.

    Creates the user if they do not exist yet (password required in that case),
    otherwise attaches the existing account. The seat check happens HERE — see
    the module docstring for why doing it only at invite time is not enough.
    """
    inv = await _load_valid_invitation(db, raw_token)
    org = await db.get(Organization, inv.org_id)
    if org is None:
        raise TeamError("invalid_invite", "That organization no longer exists.")

    if is_staff_role(inv.role):
        # Exclude THIS invitation: it is still pending until a few lines below,
        # and counting it would make it block its own acceptance.
        await _assert_seat_available(db, org, exclude_invitation_id=inv.id)

    user = (await db.execute(
        select(User).where(User.email == inv.email)
    )).scalar_one_or_none()

    if user is None:
        if not password_hash:
            raise TeamError("password_required", "Choose a password to finish joining.")
        user = User(
            email=inv.email,
            password_hash=password_hash,
            company_name=org.name,
            # A member inherits nothing of their own: the ORGANIZATION's plan
            # governs them (AccessContext.tier). These columns are the
            # transitional dual-written copy only.
            plan_tier=org.plan_tier,
            subscription_status=org.subscription_status,
        )
        db.add(user)
        await db.flush()

    already = (await db.execute(
        select(OrgMember).where(
            OrgMember.org_id == org.id, OrgMember.user_id == user.id
        )
    )).scalar_one_or_none()
    if already:
        raise TeamError("already_member", "You are already in this team.")

    member = OrgMember(
        org_id=org.id, user_id=user.id, role=inv.role,
        client_id=inv.client_id, status="active",
    )
    db.add(member)
    inv.accepted_at = datetime.now(timezone.utc)
    await db.flush()

    logger.info(
        "Team invitation accepted",
        org_id=str(org.id), user_id=str(user.id), role=inv.role,
    )
    return user, org, member


# ---------------------------------------------------------------------------
# Membership changes
# ---------------------------------------------------------------------------

async def _owner_count(db: AsyncSession, org_id: uuid.UUID) -> int:
    return int((await db.execute(
        select(func.count(OrgMember.id)).where(
            OrgMember.org_id == org_id,
            OrgMember.role == ROLE_OWNER,
            OrgMember.status == "active",
        )
    )).scalar() or 0)


async def change_role(
    db: AsyncSession,
    org: Organization,
    *,
    actor_role: str,
    actor_user_id: uuid.UUID,
    target_user_id: uuid.UUID,
    new_role: str,
) -> OrgMember:
    if new_role not in ALL_ROLES:
        raise TeamError("invalid_role", "Unknown role.")
    if not can_assign(actor_role, new_role):
        raise TeamError("role_not_assignable", f"You cannot grant the {new_role} role.")

    member = (await db.execute(
        select(OrgMember).where(
            OrgMember.org_id == org.id, OrgMember.user_id == target_user_id
        )
    )).scalar_one_or_none()
    if member is None:
        raise TeamError("not_found", "That person is not in this team.")
    if member.role == new_role:
        return member

    # Demoting the last owner leaves an org nobody can bill or delete.
    if member.role == ROLE_OWNER and new_role != ROLE_OWNER:
        if await _owner_count(db, org.id) <= 1:
            raise TeamError(
                "last_owner",
                "Every organization needs an owner. Make someone else an owner first.",
            )

    # Gaining a seat (client_viewer -> staff) must respect the cap.
    if is_staff_role(new_role) and not is_staff_role(member.role):
        await _assert_seat_available(db, org)

    # A client_viewer is pinned to a folder; a staff member is not.
    member.client_id = None if is_staff_role(new_role) else member.client_id
    if new_role == ROLE_CLIENT_VIEWER and member.client_id is None:
        raise TeamError(
            "client_required",
            "Pick a client folder before making someone a client viewer.",
        )

    member.role = new_role
    await db.flush()
    logger.info(
        "Team role changed", org_id=str(org.id),
        target=str(target_user_id), new_role=new_role, by=str(actor_user_id),
    )
    return member


async def remove_member(
    db: AsyncSession,
    org: Organization,
    *,
    actor_user_id: uuid.UUID,
    target_user_id: uuid.UUID,
) -> None:
    member = (await db.execute(
        select(OrgMember).where(
            OrgMember.org_id == org.id, OrgMember.user_id == target_user_id
        )
    )).scalar_one_or_none()
    if member is None:
        raise TeamError("not_found", "That person is not in this team.")

    if member.role == ROLE_OWNER and await _owner_count(db, org.id) <= 1:
        raise TeamError(
            "last_owner",
            "You cannot remove the only owner. Transfer ownership first.",
        )
    if member.user_id == actor_user_id:
        # Self-removal is a support ticket waiting to happen — an owner who
        # removes themselves loses billing access with no way back in the UI.
        raise TeamError("cannot_remove_self", "You cannot remove yourself from the team.")

    await db.delete(member)
    await db.flush()
    logger.info(
        "Team member removed", org_id=str(org.id),
        target=str(target_user_id), by=str(actor_user_id),
    )
