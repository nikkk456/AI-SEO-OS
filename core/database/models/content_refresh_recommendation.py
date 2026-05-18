import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class ContentRefreshRecommendation(Base):
    __tablename__ = "content_refresh_recommendations"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    page_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("pages.id", ondelete="CASCADE"), nullable=False, index=True
    )

    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    priority: Mapped[str] = mapped_column(String(16), nullable=False, default="medium")  # high/medium/low
    detected_issues: Mapped[list | None] = mapped_column(JSON, nullable=True)  # ["stale", "thin", "weak_faq"]

    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending"
    )  # pending/in_progress/done

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    page = relationship("Page", back_populates="refresh_recommendations")
