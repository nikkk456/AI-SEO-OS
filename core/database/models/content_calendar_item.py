import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class ContentCalendarItem(Base):
    """
    A single content piece in the 4-week monthly calendar.

    Source priority:
      source='strategy'  → driven by the SEO/AEO strategy recommendations (primary)
      source='gap'       → driven by content gap analysis (secondary filler)

    Separate from ContentPlan (12-week gap-driven plan) by design.
    The calendar is regenerated each month from the latest strategy output.
    """
    __tablename__ = "content_calendar_items"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("websites.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Calendar position
    week_number: Mapped[int] = mapped_column(Integer, nullable=False)   # 1–4
    week_start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    month_year: Mapped[str | None] = mapped_column(String(7), nullable=True)  # "2026-06"

    # Source
    source: Mapped[str] = mapped_column(String(16), nullable=False, default="strategy")  # strategy | gap
    source_priority: Mapped[int] = mapped_column(Integer, nullable=False, default=1)     # 1=most important

    # Content
    title: Mapped[str] = mapped_column(String(512), nullable=False)
    content_type: Mapped[str | None] = mapped_column(String(32), nullable=True)          # blog/faq/comparison/how_to/guide
    content_format: Mapped[str | None] = mapped_column(String(32), nullable=True)        # research/comparison/how_to/faq/etc
    funnel_stage: Mapped[str] = mapped_column(String(8), nullable=False, default="TOFU") # TOFU/MOFU/BOFU
    target_segment: Mapped[str | None] = mapped_column(String(256), nullable=True)

    # Keyword data (from DataForSEO India)
    target_keyword: Mapped[str | None] = mapped_column(String(512), nullable=True)
    search_volume: Mapped[int | None] = mapped_column(Integer, nullable=True)
    keyword_difficulty: Mapped[int | None] = mapped_column(Integer, nullable=True)
    long_tail_variants: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # AEO fields
    zero_click_risk: Mapped[str | None] = mapped_column(String(8), nullable=True)        # high/medium/low
    schema_to_implement: Mapped[list | None] = mapped_column(JSON, nullable=True)
    citation_vs_clicks: Mapped[str | None] = mapped_column(String(32), nullable=True)
    content_mix_type: Mapped[str | None] = mapped_column(String(16), nullable=True)      # trending/long_tail/aeo_driven/authority
    recommended_angle: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Featured snippet
    featured_snippet_viable: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    featured_snippet_type: Mapped[str | None] = mapped_column(String(32), nullable=True)  # definition/numbered_list/table/paragraph
    featured_snippet_approach: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Strategy rationale
    urgency: Mapped[str | None] = mapped_column(String(16), nullable=True)               # publish_now/this_month/evergreen
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    news_hook: Mapped[str | None] = mapped_column(Text, nullable=True)
    event_hook: Mapped[str | None] = mapped_column(Text, nullable=True)
    estimated_impact: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Generation tracking
    article_draft_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="planned")   # planned/generating/draft_ready/published

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website")
