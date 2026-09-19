import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional

from core.database.base import Base


class Website(Base):
    __tablename__ = "websites"
    # A domain is unique PER ORGANIZATION, not globally. Two different accounts
    # may legitimately analyse the same domain — agencies routinely audit a site
    # a previous agency already tracked — and each gets a fully isolated row.
    # One account must not hold the same domain twice.
    #
    # Was (domain, user_id) before organizations existed. That was too strict
    # (one person can belong to several orgs) and was about to disappear with
    # `user_id` in Migration C. See migration 3c7d21a8fe94.
    __table_args__ = (
        UniqueConstraint("domain", "org_id", name="uq_website_domain_org"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    domain: Mapped[str] = mapped_column(String(512), nullable=False, index=True)
    root_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    # DEPRECATED — the owning *user*. Superseded by org_id (agency mode, see
    # AGENCY_MODE_BUILD_PLAN.md §6). Still written on creation and still read by
    # nothing outside the backfill, so the release can be rolled back; dropped
    # in Migration C. Do not add new reads of this column.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )

    # The owning organization — the real tenant boundary. Nullable only until
    # the Phase 1 backfill completes; Migration C sets it NOT NULL.
    org_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=True, index=True,
    )
    # Which client folder this site belongs to. NULL for personal orgs, which
    # have no client folders.
    client_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("clients.id", ondelete="SET NULL"),
        nullable=True, index=True,
    )
    # Pitch Mode (AGENCY_MODE_BUILD_PLAN.md §10.5): a capped, audit-only
    # analysis of a PROSPECT's site. Does not consume a client-site slot and
    # auto-expires unless converted into a real client.
    is_pitch: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default="false"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Target market for DataForSEO volume + ranking data (per-website).
    # 2356 = India (DataForSEO location_code). language_code is an ISO code.
    location_code: Mapped[int] = mapped_column(Integer, nullable=False, server_default="2356")
    language_code: Mapped[str] = mapped_column(String(8), nullable=False, server_default="en")

    # Google Search Console integration
    gsc_refresh_token: Mapped[Optional[str]] = mapped_column(String(2048), nullable=True)
    gsc_property_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    gsc_connected_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    gsc_last_synced_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    # Relationships — Phase 1 & 2
    crawl_jobs = relationship("CrawlJob", back_populates="website", lazy="selectin")
    pages = relationship("Page", back_populates="website", lazy="selectin")
    business_understanding = relationship(
        "BusinessUnderstanding", back_populates="website", uselist=False, lazy="selectin"
    )
    entities = relationship("Entity", back_populates="website", lazy="selectin")
    topics = relationship("Topic", back_populates="website", cascade="all, delete-orphan", lazy="selectin")

    # Relationships — Phase 3
    topical_authority_scores = relationship(
        "TopicalAuthorityScore", back_populates="website", cascade="all, delete-orphan", lazy="noload"
    )
    content_gaps = relationship(
        "ContentGap", back_populates="website", cascade="all, delete-orphan", lazy="noload"
    )
    seo_recommendations = relationship(
        "SeoRecommendation", back_populates="website", cascade="all, delete-orphan", lazy="noload"
    )
    content_plans = relationship(
        "ContentPlan", back_populates="website", cascade="all, delete-orphan", lazy="noload"
    )
    gsc_snapshots = relationship(
        "GscKeywordSnapshot", back_populates="website", cascade="all, delete-orphan", lazy="noload"
    )
