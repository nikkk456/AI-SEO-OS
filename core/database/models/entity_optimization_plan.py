"""
EntityOptimizationPlan — Phase 3 Module 3 (spec Module 3).

One row per website. Stores the AEO-aware entity output:
  - entity_gaps        : missing or weakly-defined entities (LLM gap analysis)
  - brand_plan         : prioritised brand-entity strengthening actions (LLM)
  - homepage_org_schema: ready-to-paste JSON-LD for the homepage (rule-based)

Generated after Business Analysis + entity extraction during the analysis pipeline.
"""
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, func
from sqlalchemy.dialects.postgresql import JSON, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from core.database.base import Base


class EntityOptimizationPlan(Base):
    __tablename__ = "entity_optimization_plans"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    website_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("websites.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )

    # Entity Gap Analysis (LLM)
    # {"missing_entities": [...], "weakly_defined_entities": [...], "summary": "..."}
    entity_gaps: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Brand Entity Optimisation Plan (LLM)
    # {"strength": "weak", "recommendations": [...], "summary": "..."}
    brand_plan: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Homepage Organization Schema (rule-based)
    # {"schema_type": "Organization", "jsonld": {...}, "html_snippet": "...", "notes": [...]}
    homepage_org_schema: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    website = relationship("Website", lazy="noload")
