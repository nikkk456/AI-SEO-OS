"""
Organization layer — the account that owns websites, billing and branding.

See AGENCY_MODE_BUILD_PLAN.md §3 and §6.

The shape:

    Organization ──has──▶ OrgMember   (people, with a role)
         │
         ├──has──▶ Client             (an agency's client folder)
         │             └──has──▶ Website
         │
         ├──has──▶ Subscription       (billing lives on the org, not the user)
         └──has──▶ OrgUsageCounter    (pooled monthly quotas)

EVERY account gets an organization, not just agencies. A solo customer is an
organization of one person with one website and `kind="personal"`. This is the
decision that keeps the codebase to a single code path: no endpoint anywhere
asks "is this an agency?", it asks about plan tier or role. Agency-ness is a
plan tier and a UI shell, never a branch in the data layer.

Tables here are additive. No existing analysis table changes — pages, gaps,
recommendations and the rest all still hang off `website_id`. Only the
*ownership* layer above them moved.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base

# ---------------------------------------------------------------------------
# Roles — deliberately few. Every extra role is a permission matrix someone has
# to reason about forever. See AGENCY_MODE_BUILD_PLAN.md §7.
# ---------------------------------------------------------------------------

ROLE_OWNER = "owner"                  # founder; billing + delete org. One per org.
ROLE_ADMIN = "admin"                  # everything except billing/org deletion
ROLE_STRATEGIST = "strategist"        # full read+write on sites; no member mgmt
ROLE_CLIENT_VIEWER = "client_viewer"  # read-only, locked to ONE client folder

ALL_ROLES = (ROLE_OWNER, ROLE_ADMIN, ROLE_STRATEGIST, ROLE_CLIENT_VIEWER)

#: Roles that belong to the agency's own staff. Client viewers are excluded —
#: they are free and unlimited, because charging for them would just make
#: agencies share one password (losing us the usage signal and them the audit
#: trail). Seat caps count these roles only.
STAFF_ROLES = (ROLE_OWNER, ROLE_ADMIN, ROLE_STRATEGIST)

# Organization kinds.
KIND_PERSONAL = "personal"   # auto-created for every ordinary customer
KIND_AGENCY = "agency"       # manages multiple client brands


class Organization(Base):
    """The account. Owns websites, the subscription, and the branding."""

    __tablename__ = "organizations"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    name: Mapped[str] = mapped_column(String(256), nullable=False)
    #: URL-safe handle, unique across the product.
    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    kind: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=KIND_PERSONAL
    )

    # ---- Billing -----------------------------------------------------------
    # Moved here from `users`. During the dual-write window (see
    # AGENCY_MODE_BUILD_PLAN.md §13) users.plan_tier / users.subscription_status
    # are kept in sync so the release can be rolled back; they are dropped in
    # Migration C. Always change these through modules/accounts/orgs.py rather
    # than assigning directly, or the two copies drift.
    plan_tier: Mapped[str | None] = mapped_column(String(24), nullable=True)
    subscription_status: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default="pending_payment"
    )

    # ---- White-labelling (Phase 6) ----------------------------------------
    # `brand_accent_hex` is injected into a CSS block, so it MUST be validated
    # as #RRGGBB before it is ever stored. See AGENCY_MODE_BUILD_PLAN.md §9.
    brand_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    brand_logo_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    brand_accent_hex: Mapped[str | None] = mapped_column(String(9), nullable=True)
    brand_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default="false"
    )
    #: The logo itself, as a PNG we re-encoded (modules/agency/branding.py).
    #: Kept in Postgres rather than on disk so it survives container rebuilds
    #: with no volume to manage — it is capped at 1 MB. DEFERRED, because the
    #: access layer loads the organization on every request and must never drag
    #: the image bytes along with it; only the logo endpoint reads this column.
    brand_logo_png: Mapped[bytes | None] = mapped_column(
        LargeBinary, nullable=True, deferred=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    members = relationship(
        "OrgMember", back_populates="organization",
        cascade="all, delete-orphan", lazy="noload",
    )
    clients = relationship(
        "Client", back_populates="organization",
        cascade="all, delete-orphan", lazy="noload",
    )

    @property
    def is_agency(self) -> bool:
        """UI/labelling convenience ONLY.

        Never branch business logic on this — gate on plan tier or role, or you
        reintroduce the dual code path this whole layer exists to avoid.
        """
        return self.kind == KIND_AGENCY


class OrgMember(Base):
    """A person's membership of an organization, and what they may do in it."""

    __tablename__ = "org_members"
    __table_args__ = (
        UniqueConstraint("org_id", "user_id", name="uq_org_member"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    role: Mapped[str] = mapped_column(String(24), nullable=False)

    #: Set ONLY for role="client_viewer" — restricts that person to a single
    #: client folder. NULL for staff roles, who see every client in the org.
    client_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("clients.id", ondelete="CASCADE"),
        nullable=True, index=True,
    )

    status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default="active"  # active | suspended
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    organization = relationship("Organization", back_populates="members", lazy="noload")

    @property
    def is_staff(self) -> bool:
        return self.role in STAFF_ROLES


class Client(Base):
    """One of an agency's customers — a folder that websites live inside.

    Personal organizations have no clients; their websites sit directly in the
    org with `client_id IS NULL`.
    """

    __tablename__ = "clients"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    name: Mapped[str] = mapped_column(String(256), nullable=False)
    contact_email: Mapped[str | None] = mapped_column(String(256), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    #: Archived, never deleted — an agency that loses a client keeps the history
    #: (and can un-archive on re-signing) while freeing a paid site slot.
    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    organization = relationship("Organization", back_populates="clients", lazy="noload")

    @property
    def is_archived(self) -> bool:
        return self.archived_at is not None


class OrgInvitation(Base):
    """A pending email invitation to join an organization.

    The emailed token is never stored — only its SHA-256 hash, so a database
    read cannot be replayed into account access.
    """

    __tablename__ = "org_invitations"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    email: Mapped[str] = mapped_column(String(256), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(24), nullable=False)
    #: Required when role="client_viewer" — which client folder they land in.
    client_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("clients.id", ondelete="CASCADE"), nullable=True
    )

    token_hash: Mapped[str] = mapped_column(
        String(128), nullable=False, unique=True, index=True
    )
    invited_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class OrgUsageCounter(Base):
    """A pooled monthly quota, shared across all of an organization's clients.

    This is what makes "40 AI articles a month across all your sites" work: the
    counter is per (org, billing period, metric), not per website.

    Always check-and-increment BEFORE enqueuing the work, never after — see
    AGENCY_MODE_BUILD_PLAN.md §11. Incrementing after the fact means a burst of
    concurrent requests all pass the check and blow through the cap.
    """

    __tablename__ = "org_usage_counters"

    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
        primary_key=True,
    )
    #: First day of the current billing period.
    period_start: Mapped[date] = mapped_column(Date, primary_key=True)
    #: articles | manual_recrawls | pitch_audits | aiv_runs | page_restructures
    metric: Mapped[str] = mapped_column(String(32), primary_key=True)
    used: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
