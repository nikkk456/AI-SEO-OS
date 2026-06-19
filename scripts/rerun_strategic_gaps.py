"""
One-off: build Strategic Content Gaps (Phase 3 Module 8) for a given website.
Calls the same _run_strategic_gaps helper used by the worker pipeline.

Usage (inside the api container):
  docker exec aiseo-api-1 python scripts/rerun_strategic_gaps.py <website_id>
"""
import json
import sys
import uuid as _uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import StrategicContentGaps

from apps.worker.tasks.gaps import _run_strategic_gaps


def main(website_id: str) -> None:
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    wid = _uuid.UUID(website_id)
    _run_strategic_gaps(engine, wid)

    with Session(engine) as session:
        row = session.query(StrategicContentGaps).filter(
            StrategicContentGaps.website_id == wid
        ).one_or_none()

    if row is None:
        print("No StrategicContentGaps row was saved.")
        sys.exit(1)

    payload = {
        "computed_at": row.computed_at.isoformat() if row.computed_at else None,
        "summary": row.summary,
        "ai_citation_gaps": row.ai_citation_gaps,
        "click_worthy_gaps": row.click_worthy_gaps,
        "quick_win_gaps": row.quick_win_gaps,
    }
    print("=" * 70)
    print("PHASE 3 Module 8 — Strategic Content Gaps")
    print("=" * 70)
    print(json.dumps(payload, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python scripts/rerun_strategic_gaps.py <website_id>")
        sys.exit(2)
    main(sys.argv[1])
