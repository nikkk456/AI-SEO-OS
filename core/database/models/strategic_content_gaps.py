"""
StrategicContentGaps (spec Module 8) — Phase 3 AEO/GEO upgrade.

One row per website. Stores the LLM-driven gap classification that splits
gaps into three strategic buckets the rule-based ContentGap table can't capture:

  - ai_citation_gaps  : topics AI engines cite competitors for; build to BE cited.
                        Each item carries recommended_format, schema_to_use,
                        citability_potential, priority.
  - click_worthy_gaps : topics with low zero-click risk that still drive clicks
                        (comparisons, case studies, local guides, opinion pieces).
                        Each item carries recommended_format, zero_click_risk,
                        priority, plus a DataForSEO keyword_data placeholder.
  - quick_win_gaps    : page-level fixes inside existing pages (add a missing
                        section to an existing URL — not a brand-new page).
                        Each item carries existing_page_url, gap_within_page,
                        fix, effort.

The existing rule-based ContentGap table (subtopic/funnel/faq gaps) is kept
untouched — this is additive, not a replacement.
"""
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class StrategicContentGaps(Base):
    __tablename__ = "strategic_content_gaps"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )

    # Three buckets — each a list of dicts (see module docstring for fields).
    ai_citation_gaps: Mapped[list | None] = mapped_column(JSON, nullable=True)
    click_worthy_gaps: Mapped[list | None] = mapped_column(JSON, nullable=True)
    quick_win_gaps: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # One-sentence narrative across all three buckets.
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)

    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", lazy="noload")
