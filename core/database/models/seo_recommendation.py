import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class SeoRecommendation(Base):
    __tablename__ = "seo_recommendations"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Recommendation classification
    recommendation_type: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # content_gap | internal_link | authority | refresh | funnel | news_driven | event_driven
    priority: Mapped[str] = mapped_column(String(16), nullable=False)  # critical/high/medium/low

    # Content
    title: Mapped[str] = mapped_column(String(512), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # flexible extra data

    # State
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending"
    )  # pending/in_progress/done/dismissed

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    # Relationships
    website = relationship("Website", back_populates="seo_recommendations")
