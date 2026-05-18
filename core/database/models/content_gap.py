import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class ContentGap(Base):
    __tablename__ = "content_gaps"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # What the gap is
    topic: Mapped[str] = mapped_column(String(256), nullable=False)
    subtopic: Mapped[str | None] = mapped_column(String(256), nullable=True)
    gap_type: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # subtopic | funnel | faq | entity | thin_cluster

    # SEO classification
    intent: Mapped[str] = mapped_column(String(32), nullable=False)        # informational/commercial/transactional
    funnel_stage: Mapped[str] = mapped_column(String(8), nullable=False)   # TOFU/MOFU/BOFU
    priority: Mapped[str] = mapped_column(String(16), nullable=False)      # high/medium/low
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)        # human-readable explanation

    # State
    is_addressed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    # Relationships
    website = relationship("Website", back_populates="content_gaps")
