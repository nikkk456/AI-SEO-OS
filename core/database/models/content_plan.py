import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class ContentPlan(Base):
    __tablename__ = "content_plans"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True
    )

    week_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    content_title: Mapped[str] = mapped_column(String(512), nullable=False)
    content_type: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # pillar/supporting/faq/comparison/case_study
    target_topic: Mapped[str] = mapped_column(String(256), nullable=False)
    target_funnel_stage: Mapped[str] = mapped_column(String(8), nullable=False)   # TOFU/MOFU/BOFU
    target_intent: Mapped[str] = mapped_column(String(32), nullable=False)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    rationale: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Keyword research data (populated by KeywordResearchEngine)
    target_keyword: Mapped[str | None] = mapped_column(String(512), nullable=True)
    search_volume: Mapped[int | None] = mapped_column(Integer, nullable=True)       # monthly searches (Google Ads)
    keyword_difficulty: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 0–100
    cpc: Mapped[float | None] = mapped_column(nullable=True)                        # USD cost-per-click
    trend_score: Mapped[int | None] = mapped_column(Integer, nullable=True)         # legacy, kept for compat
    related_keywords: Mapped[list | None] = mapped_column(JSON, nullable=True)
    keyword_source: Mapped[str | None] = mapped_column(String(32), nullable=True)

    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="planned"
    )  # planned/in_progress/published/cancelled

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", back_populates="content_plans")
