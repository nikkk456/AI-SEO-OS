"""One-off E2E test: regenerate the 'Cricfight vs CricHeroes vs STUMPS' article
through the REAL calendar pipeline (plan creation -> StrategyBriefBuilder ->
generate_and_save), synchronously, and print progress. Mirrors the
/drafts/from-calendar route + Celery task exactly."""

import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from core.config import settings
from apps.api.routes.content_generation import _calendar_item_to_plan_fields
from core.database.models.article_draft import ArticleDraft
from core.database.models.content_calendar_item import ContentCalendarItem
from core.database.models.content_plan import ContentPlan

ITEM_ID = uuid.UUID("30f6da27-06a0-491f-ac00-3ce1da36bfc5")

engine = create_engine(settings.database_url_sync)
with Session(engine) as db:
    item = db.get(ContentCalendarItem, ITEM_ID)
    assert item, "calendar item not found"
    print("ITEM:", item.title)

    # Reset: drop the stale plan + draft (created before the directive existed).
    old_plans = db.query(ContentPlan).filter(ContentPlan.source_calendar_item_id == ITEM_ID).all()
    for p in old_plans:
        for d in db.query(ArticleDraft).filter(ArticleDraft.content_plan_id == p.id).all():
            db.delete(d)
        db.delete(p)
    item.article_draft_id = None
    db.commit()
    print(f"reset: removed {len(old_plans)} old plan(s)")

    # Recreate exactly like the route does.
    plan = ContentPlan(website_id=item.website_id, **_calendar_item_to_plan_fields(item))
    db.add(plan)
    db.flush()
    draft = ArticleDraft(content_plan_id=plan.id, website_id=item.website_id, status="generating")
    db.add(draft)
    db.flush()
    item.article_draft_id = draft.id
    item.status = "generating"
    db.commit()
    print("plan:", plan.id)
    print("draft:", draft.id)
    print("plan.target_intent:", plan.target_intent)
    print("directive:", (plan.content_brief or {}).get("strategy_directive"))

    plan_id, draft_id, website_id = plan.id, draft.id, item.website_id

# Run the task body synchronously (same code path the Celery task executes).
with Session(engine) as db:
    from modules.content_generation.strategy_brief_builder import StrategyBriefBuilder
    from modules.content_generation.article_draft_generator import generate_and_save

    plan = db.get(ContentPlan, plan_id)
    print("\n=== Phase 0: StrategyBriefBuilder ===")
    brief = StrategyBriefBuilder(db, website_id).build(plan)
    print("content_type:", brief.get("content_type"))
    print("search_intent:", brief.get("search_intent"))
    print("named_competitors:", (brief.get("strategy_directive") or {}).get("named_competitors"))
    print("override evidence:", (brief.get("content_type_evidence") or {}).get("strategy_override"))

    print("\n=== Phases 1-5: generate_and_save ===")
    generate_and_save(db, draft_id)

    draft = db.get(ArticleDraft, draft_id)
    print("status:", draft.status)
    print("error:", draft.error_message)
    print("title_tag:", draft.title_tag)
    print("h1:", (draft.article_content or {}).get("h1"))
    print("publish:", draft.publish_recommendation, (draft.publish_score or {}).get("composite"))
print("DONE")
