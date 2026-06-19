"""
CompetitorGapAnalysis — AEO/GEO competitor keyword-gap.

One row per website. Instead of crawling competitors, we compare the client's
domain against their #1 competitor (BusinessUnderstanding.competitors[0]) using
the DataForSEO Labs Domain Intersection endpoint. This surfaces the keywords the
competitor ranks for that the client does NOT — the real revenue gap, backed by
actual search volume and ranking difficulty.

`gaps` is a capped (≤15), volume-ranked list of dicts:
  {
    "keyword": str,
    "search_volume": int,
    "keyword_difficulty": int | None,   # 0-100
    "cpc": float,
    "competitor_position": int | None,  # their SERP rank
    "our_position": int | None,         # ours (usually None = not ranking)
    "priority": "high" | "medium" | "low",
    "is_easy_win": bool,                # decent volume + low difficulty
    "opportunity_type": str,            # "easy_win" | "high_volume" | "standard"
  }
"""
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class CompetitorGapAnalysis(Base):
    __tablename__ = "competitor_gap_analysis"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )

    # The competitor we compared against (BusinessUnderstanding.competitors[0]).
    competitor_domain: Mapped[str | None] = mapped_column(Text, nullable=True)
    competitor_name: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Capped (≤15), volume-ranked list of gap dicts (see module docstring).
    gaps: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Total keywords the competitor ranks for that we don't (pre-cap), for context.
    total_gaps_found: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")

    # One-sentence narrative of the competitive opportunity.
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)

    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", lazy="noload")
