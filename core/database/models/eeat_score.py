import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class EEATScore(Base):
    """
    Site-wide E-E-A-T trust signal score (spec Module 10).

    One row per website. `breakdown` holds the per-signal point allocation;
    `signals` holds the raw aggregated site signals used to compute the score.
    The optional `improvement_plan` is filled later by the GPT-5.4-mini E-E-A-T
    plan (spec 10.2) — kept here so the whole report lives in one place.
    """

    __tablename__ = "eeat_scores"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False, unique=True, index=True,
    )

    score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    band: Mapped[str] = mapped_column(String(16), nullable=False, default="critical")

    # {signal_key: points_awarded}
    breakdown: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # raw aggregated site signals (has_about_page, pages_with_author_bio, ...)
    signals: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # GPT-5.4-mini improvement plan (critical_fixes, quick_wins, ...) — Phase 2
    improvement_plan: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    computed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", foreign_keys=[website_id])
