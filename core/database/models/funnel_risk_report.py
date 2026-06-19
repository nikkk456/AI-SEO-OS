"""
FunnelRiskReport (spec Module 7) — Phase 3 AEO/GEO upgrade.

One row per website. Cross-references the existing per-page TOFU/MOFU/BOFU
funnel classification with zero-click risk and AI citability scores to identify
which TOFU pages are losing clicks AND failing to get cited, and how the site
should respond.

Rule-based counts (always present):
  - total_tofu_pages, total_mofu_pages, total_bofu_pages
  - high_risk_tofu_pages : zero_click_risk = 'high' AND citability < 55
  - tofu_citation_ready  : citability >= 70
  - tofu_neither_citable_nor_click_worthy : zero_click_risk = 'high' AND citability < 30

LLM-generated (gpt-4.1-mini, single call):
  - urgent_message
  - tofu_action_plan : { optimise_for_citation: [url], add_unique_data_to_protect_clicks: [url],
                         rebuild_as_comparison: [url], consolidate_or_remove: [url] }
  - mofu_bofu_protection_score : high | medium | low
  - mofu_bofu_reasoning
"""
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class FunnelRiskReport(Base):
    __tablename__ = "funnel_risk_reports"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )

    # Rule-based stats
    total_tofu_pages: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_mofu_pages: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_bofu_pages: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    high_risk_tofu_pages: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    tofu_citation_ready: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    tofu_neither_citable_nor_click_worthy: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    # LLM-generated narrative + action plan
    urgent_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    # {"optimise_for_citation": [...urls], "add_unique_data_to_protect_clicks": [...],
    #  "rebuild_as_comparison": [...], "consolidate_or_remove": [...]}
    tofu_action_plan: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    mofu_bofu_protection_score: Mapped[str | None] = mapped_column(String(8), nullable=True)
    mofu_bofu_reasoning: Mapped[str | None] = mapped_column(Text, nullable=True)

    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", lazy="noload")
