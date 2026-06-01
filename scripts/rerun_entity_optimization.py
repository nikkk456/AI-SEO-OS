"""
One-off: build Entity Optimization Plan (Phase 3 Module 3) for a given website.
Calls the same _run_entity_optimization helper used by the worker pipeline.

Usage (inside the api container):
  docker exec aiseo-api-1 python scripts/rerun_entity_optimization.py <website_id>
"""
import json
import sys

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import EntityOptimizationPlan
import uuid as _uuid

from apps.worker.tasks.analyze import _run_entity_optimization


def main(website_id: str) -> None:
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    try:
        _run_entity_optimization(engine, website_id)
    finally:
        # Don't dispose yet — we want to read back the row in this process.
        pass

    with Session(engine) as session:
        plan = session.query(EntityOptimizationPlan).filter(
            EntityOptimizationPlan.website_id == _uuid.UUID(website_id)
        ).one_or_none()

    if plan is None:
        print("No EntityOptimizationPlan row was saved.")
        sys.exit(1)

    payload = {
        "computed_at": plan.computed_at.isoformat() if plan.computed_at else None,
        "entity_gaps": plan.entity_gaps,
        "brand_plan": plan.brand_plan,
        "homepage_org_schema": plan.homepage_org_schema,
    }
    print("=" * 70)
    print("PHASE 3 Module 3 — Entity Optimization Plan")
    print("=" * 70)
    print(json.dumps(payload, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python scripts/rerun_entity_optimization.py <website_id>")
        sys.exit(2)
    main(sys.argv[1])
