import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class SnapshotType(str, enum.Enum):
    BASELINE = "baseline"
    UPDATE = "update"


class AnalysisSnapshot(Base):
    """
    Before/After progress snapshot (spec Module 12 — Before/After Snapshot System).

    Captured on every analysis run. The first snapshot for a website is the
    `baseline`; later runs are `update`s. The dashboard compares baseline vs
    latest to show proof of progress (avg citability, schema coverage, E-E-A-T,
    zero-click risk, etc.). `metrics` is a flat dict of numeric metrics.
    """

    __tablename__ = "analysis_snapshots"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    snapshot_type: Mapped[str] = mapped_column(
        String(16), nullable=False, default=SnapshotType.UPDATE.value
    )

    # Flat dict of numeric metrics — see ai_readiness pipeline for the keys.
    metrics: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", foreign_keys=[website_id])
