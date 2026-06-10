import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class ArticlePerformance(Base):
    """
    Phase 6 — a per-article GSC performance snapshot captured at a milestone
    (30 / 60 / 90 days after publish). The time-series across intervals powers
    refresh triggers (position drop / traffic decline) and the performance-vs-
    properties correlation dataset.
    """

    __tablename__ = "article_performance"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    article_draft_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("article_drafts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True
    )
    page_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    interval_days: Mapped[int] = mapped_column(Integer, nullable=False)   # 30 | 60 | 90
    impressions: Mapped[int | None] = mapped_column(Integer, nullable=True)
    clicks: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ctr: Mapped[float | None] = mapped_column(Float, nullable=True)            # 0–100 %
    average_position: Mapped[float | None] = mapped_column(Float, nullable=True)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    draft = relationship("ArticleDraft")

    __table_args__ = (
        UniqueConstraint("article_draft_id", "interval_days", name="uq_article_perf_interval"),
    )
