"""
One-off: build Funnel Risk Report (Phase 3 Module 7) for a given website.
Calls the same _run_funnel_risk_report helper used by the worker pipeline.

Usage (inside the api container):
  docker exec aiseo-api-1 python scripts/rerun_funnel_risk.py <website_id>
"""
import json
import sys
import uuid as _uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import FunnelRiskReport

from apps.worker.tasks.gaps import _run_funnel_risk_report


def main(website_id: str) -> None:
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    wid = _uuid.UUID(website_id)
    _run_funnel_risk_report(engine, wid)

    with Session(engine) as session:
        row = session.query(FunnelRiskReport).filter(
            FunnelRiskReport.website_id == wid
        ).one_or_none()

    if row is None:
        print("No FunnelRiskReport row was saved (no TOFU pages?).")
        sys.exit(1)

    payload = {
        "computed_at": row.computed_at.isoformat() if row.computed_at else None,
        "stats": {
            "total_tofu_pages": row.total_tofu_pages,
            "total_mofu_pages": row.total_mofu_pages,
            "total_bofu_pages": row.total_bofu_pages,
            "high_risk_tofu_pages": row.high_risk_tofu_pages,
            "tofu_citation_ready": row.tofu_citation_ready,
            "tofu_neither_citable_nor_click_worthy": row.tofu_neither_citable_nor_click_worthy,
        },
        "urgent_message": row.urgent_message,
        "tofu_action_plan": row.tofu_action_plan,
        "mofu_bofu_protection_score": row.mofu_bofu_protection_score,
        "mofu_bofu_reasoning": row.mofu_bofu_reasoning,
    }
    print("=" * 70)
    print("PHASE 3 Module 7 — Funnel Risk Report")
    print("=" * 70)
    print(json.dumps(payload, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python scripts/rerun_funnel_risk.py <website_id>")
        sys.exit(2)
    main(sys.argv[1])
