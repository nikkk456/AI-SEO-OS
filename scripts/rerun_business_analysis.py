"""
One-off: re-run Business Analysis (Module 1) for a given website with the new
Phase 3 AEO/GEO-aware prompt + premium model. Writes the result to the
business_understanding table and prints the new fields.

Usage (inside the api container):
  docker exec -e PYTHONPATH=/app aiseo-api-1 python scripts/rerun_business_analysis.py <website_id>
"""
import json
import sys
import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import BusinessUnderstanding, Page
from modules.business_understanding.analyzer import BusinessAnalyzer


def main(website_id: str) -> None:
    wid = uuid.UUID(website_id)
    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)

    # 1. Pull page_data in the shape BusinessAnalyzer expects
    with Session(engine) as session:
        pages = session.query(Page).filter(Page.website_id == wid).all()
        page_data = [
            {
                "id": str(p.id),
                "url": p.url,
                "title": p.title,
                "page_classification": p.page_classification,
                "extracted_text": p.extracted_text or "",
            }
            for p in pages
        ]
    print(f"Loaded {len(page_data)} pages for analysis.")

    # 2. Run the upgraded analyzer
    analyzer = BusinessAnalyzer()
    analysis = analyzer.analyze(page_data)
    if not analysis:
        print("Analyzer returned empty result — aborting.")
        sys.exit(1)

    # 3. Persist (upsert)
    with Session(engine) as session:
        session.query(BusinessUnderstanding).filter(
            BusinessUnderstanding.website_id == wid
        ).delete(synchronize_session=False)
        session.commit()

        bu = BusinessUnderstanding(
            website_id=wid,
            business_model=analysis.get("business_model"),
            target_audience=analysis.get("target_audience"),
            pain_points=analysis.get("pain_points"),
            monetization_model=analysis.get("monetization_model"),
            brand_tone=analysis.get("brand_tone"),
            conversion_goals=analysis.get("conversion_goals"),
            core_offers=analysis.get("core_offers"),
            raw_analysis=analysis.get("raw_analysis"),
            entity_type=analysis.get("entity_type"),
            ai_search_query_types=analysis.get("ai_search_query_types"),
            citation_content_types=analysis.get("citation_content_types"),
            brand_entity_strength=analysis.get("brand_entity_strength"),
            brand_entity_strength_reason=analysis.get("brand_entity_strength_reason"),
            ai_protected_query_types=analysis.get("ai_protected_query_types"),
        )
        session.add(bu)
        session.commit()
    print("Persisted to business_understanding.\n")

    # 4. Print the Phase-3 fields only (the verification payload)
    print("=" * 70)
    print("PHASE 3 — Business Analysis output")
    print("=" * 70)
    keys = [
        "business_model", "industry_vertical",
        "entity_type",
        "brand_entity_strength",
        "brand_entity_strength_reason",
        "ai_search_query_types",
        "citation_content_types",
        "ai_protected_query_types",
    ]
    payload = {k: analysis.get(k) if k != "industry_vertical"
               else analysis.get("raw_analysis", {}).get("industry_vertical")
               for k in keys}
    print(json.dumps(payload, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python scripts/rerun_business_analysis.py <website_id>")
        sys.exit(2)
    main(sys.argv[1])
