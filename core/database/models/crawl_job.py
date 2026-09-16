import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class CrawlStatus(str, enum.Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class CrawlJob(Base):
    __tablename__ = "crawl_jobs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False
    )
    # Denormalised copy of websites.org_id. Deliberate duplication: the queue
    # scheduler counts an organization's in-flight crawls on every tick to
    # enforce the per-tier concurrency cap (AGENCY_MODE_BUILD_PLAN.md §11), and
    # joining to websites for that on a hot path is wasteful. Set at dispatch.
    org_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True, index=True
    )
    status: Mapped[CrawlStatus] = mapped_column(
        Enum(CrawlStatus), default=CrawlStatus.PENDING, nullable=False
    )
    total_pages_found: Mapped[int] = mapped_column(Integer, default=0)
    total_pages_crawled: Mapped[int] = mapped_column(Integer, default=0)
    # What dispatched this crawl: "initial" (first sign-up crawl), "manual" (the
    # on-demand re-crawl button, a Pro+ benefit capped by RECRAWL_LIMITS) or
    # "auto" (the 14-day background re-crawl beat task). Used to count manual
    # re-crawls against the per-tier cap without counting initial/auto crawls.
    trigger: Mapped[str] = mapped_column(
        String(16), default="initial", server_default="initial", nullable=False
    )
    # Stamped once the post-pipeline completion notification (email + any Web
    # Push) has been delivered for THIS run, so a run is never notified twice
    # (planning end and the tier-gated stop both call the dispatcher). Per-run
    # rather than per-account because re-crawls must notify again. NULL = pending.
    notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    error_message: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    # Relationships
    website = relationship("Website", back_populates="crawl_jobs")
    errors = relationship("CrawlError", back_populates="crawl_job", lazy="selectin")
