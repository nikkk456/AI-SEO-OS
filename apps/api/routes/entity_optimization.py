"""
Entity Optimization API routes (spec Module 3) — Phase 3 AEO/GEO.

GET /{website_id}/entity-optimization  — returns the EntityOptimizationPlan:
  - entity_gaps         : missing + weakly-defined entities (LLM)
  - brand_plan          : prioritised brand-entity strengthening actions (LLM)
  - homepage_org_schema : ready-to-paste Organization JSON-LD (rule-based)

Always 200. If the plan hasn't been computed yet, returns `computed: false`
with empty buckets so the FE renders a "not computed" state instead of erroring.
"""
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.database.models import Website, EntityOptimizationPlan
from core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter()


@router.get("/{website_id}/entity-optimization")
async def get_entity_optimization(
    website_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return the Entity Optimization Plan for a website."""
    result = await db.execute(select(Website.id).where(Website.id == website_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Website not found")

    plan_r = await db.execute(
        select(EntityOptimizationPlan).where(EntityOptimizationPlan.website_id == website_id)
    )
    plan = plan_r.scalar_one_or_none()

    if plan is None:
        return {
            "website_id": str(website_id),
            "computed": False,
            "entity_gaps": {"missing_entities": [], "weakly_defined_entities": [], "summary": ""},
            "brand_plan": {"strength": None, "summary": "", "recommendations": [], "sameAs_links_to_add": []},
            "homepage_org_schema": None,
            "computed_at": None,
        }

    return {
        "website_id": str(website_id),
        "computed": True,
        "entity_gaps": plan.entity_gaps or {"missing_entities": [], "weakly_defined_entities": [], "summary": ""},
        "brand_plan": plan.brand_plan or {"strength": None, "summary": "", "recommendations": [], "sameAs_links_to_add": []},
        "homepage_org_schema": plan.homepage_org_schema,
        "computed_at": plan.computed_at.isoformat() if plan.computed_at else None,
    }
