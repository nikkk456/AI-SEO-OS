"""
One-off: backfill Zone Matrix classifications (Phase 3 Module 4) for an
already-scored website.

Reads the existing TopicalAuthorityScore rows, calls ZoneClassifier, writes
zone/zone_reason/citability_potential/action_priority back to the same rows.

Usage (inside the api container):
  docker exec aiseo-api-1 python scripts/rerun_zone_classification.py <website_id>
"""
import json
import sys
import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import BusinessUnderstanding, TopicalAuthorityScore
from modules.authority.zone_classifier import ZoneClassifier


def main(website_id: str) -> None:
    wid = uuid.UUID(website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)

    # Load BU context + scores
    with Session(engine) as session:
        bu = session.query(BusinessUnderstanding).filter(
            BusinessUnderstanding.website_id == wid
        ).first()
        if not bu:
            print("No BusinessUnderstanding found — run Module 1 first.")
            sys.exit(1)

        scores = (
            session.query(TopicalAuthorityScore)
            .filter(TopicalAuthorityScore.website_id == wid)
            .all()
        )
        if not scores:
            print("No topical authority scores found — run authority pipeline first.")
            sys.exit(1)

        bu_ctx = {
            "business_model": bu.business_model,
            "industry_vertical": (bu.raw_analysis or {}).get("industry_vertical")
                if isinstance(bu.raw_analysis, dict) else None,
            "entity_type": bu.entity_type,
            "ai_search_query_types": list(bu.ai_search_query_types or []),
            "ai_protected_query_types": list(bu.ai_protected_query_types or []),
        }

        clusters = [
            {
                "topic_name": s.topic_name,
                "coverage_score": s.coverage_score,
                "page_count": s.page_count,
                "sample_page_titles": (s.found_subtopics or [])[:5],
            }
            for s in scores
        ]

    print(f"Classifying {len(clusters)} clusters...")
    classifier = ZoneClassifier()
    zone_map = classifier.classify(
        clusters,
        business_model=bu_ctx["business_model"],
        industry_vertical=bu_ctx["industry_vertical"],
        entity_type=bu_ctx["entity_type"],
        ai_search_query_types=bu_ctx["ai_search_query_types"],
        ai_protected_query_types=bu_ctx["ai_protected_query_types"],
    )

    # Persist
    with Session(engine) as session:
        scores = (
            session.query(TopicalAuthorityScore)
            .filter(TopicalAuthorityScore.website_id == wid)
            .all()
        )
        for s in scores:
            z = zone_map.get(s.topic_name)
            if not z:
                continue
            s.zone = z.get("zone")
            s.zone_reason = z.get("zone_reason")
            s.citability_potential = z.get("citability_potential")
            s.action_priority = z.get("action_priority")
        session.commit()

    # Print
    print("=" * 70)
    print("PHASE 3 Module 4 — Topical Authority Zone Matrix")
    print("=" * 70)
    print(json.dumps(zone_map, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python scripts/rerun_zone_classification.py <website_id>")
        sys.exit(2)
    main(sys.argv[1])
