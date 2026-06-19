import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class BusinessUnderstanding(Base):
    __tablename__ = "business_understanding"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    business_model: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_audience: Mapped[str | None] = mapped_column(Text, nullable=True)
    pain_points: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    monetization_model: Mapped[str | None] = mapped_column(Text, nullable=True)
    brand_tone: Mapped[str | None] = mapped_column(Text, nullable=True)
    conversion_goals: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    core_offers: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    raw_analysis: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Phase 3 — AEO/GEO upgrade (spec Module 2)
    # Schema.org type best describing this business
    # (Organization / LocalBusiness / SoftwareApplication / EducationalOrganization / etc.)
    entity_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    # 5 query patterns in this industry that commonly trigger Google AI Overviews
    ai_search_query_types: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Content formats typically cited by AI for this industry
    citation_content_types: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # weak | medium | strong — used by Entity module for brand entity optimisation
    brand_entity_strength: Mapped[str | None] = mapped_column(Text, nullable=True)
    brand_entity_strength_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Query types where AI does NOT fully answer (pricing, comparisons, local results)
    # These are the click-safe query patterns this site can still win.
    ai_protected_query_types: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Competitor websites: [{name, url, why_competitor}]
    competitors: Mapped[list | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Relationships
    website = relationship("Website", back_populates="business_understanding")
