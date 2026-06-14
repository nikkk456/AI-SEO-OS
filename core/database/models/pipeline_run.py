"""
PipelineRun — per-website, per-stage pipeline state tracking.

One row per (website, stage), upserted as the auto-chain advances:
    analysis → authority → gaps → links → strategy → planning

This is the single source of truth the frontend polls (via
GET /websites/{id}/pipeline-status) to decide when the onboarding loader can
hand the user over to the dashboard, and what the API trigger endpoints
(/resume, /run-phase3) consult to avoid double-queueing a stage that is
already queued or running.
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database.base import Base

# Ordered chain of post-crawl stages. Crawl itself is tracked by crawl_jobs.
PIPELINE_STAGES: tuple[str, ...] = (
    "analysis",   # Phase 2 — chunking, entities, business intel, topics, readiness
    "authority",  # Phase 3 — topical authority scoring + zone matrix
    "gaps",       # Phase 3 — content gap detection
    "links",      # Phase 3 — internal link suggestions
    "strategy",   # Phase 3 — SEO strategy recommendations
    "planning",   # Phase 3 — 12-week content plan (final stage)
)

# status values: queued | in_progress | completed | failed | skipped
# ("skipped" counts as complete — e.g. strategy regeneration skipped because
#  good recommendations already exist)
DONE_STATUSES: tuple[str, ...] = ("completed", "skipped")


class PipelineRun(Base):
    __tablename__ = "pipeline_runs"
    __table_args__ = (
        UniqueConstraint("website_id", "stage", name="uq_pipeline_run_website_stage"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False
    )
    stage: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")
    error_message: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
