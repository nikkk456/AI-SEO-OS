"""
Celery task: sync Google Search Console data for a website.

Triggered:
  - On-demand via POST /api/v1/gsc/sync
  - Weekly via Celery Beat (configured in celery_app.py)

For each connected website it:
  1. Pulls the last 28 days of search analytics (page × keyword)
  2. Deletes old snapshots for that website
  3. Inserts fresh rows into gsc_keyword_snapshots
  4. Updates gsc_last_synced_at on the website
"""

import uuid
from datetime import datetime, timezone

from apps.worker.celery_app import celery_app
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

_LOCK_TTL = 300  # 5 minutes


@celery_app.task(
    name="apps.worker.tasks.gsc_sync.sync_gsc_data",
    bind=True,
    max_retries=2,
)
def sync_gsc_data(self, website_id: str) -> dict:
    """Sync GSC data for a single website."""
    import redis as _redis_lib
    from sqlalchemy import create_engine, delete
    from sqlalchemy.orm import Session

    r = _redis_lib.from_url(settings.redis_url)
    lock_key = f"lock:gsc_sync:{website_id}"
    acquired = r.set(lock_key, "1", nx=True, ex=_LOCK_TTL)
    if not acquired:
        logger.info("GSC sync already running — skipping", website_id=website_id)
        return {"status": "skipped", "website_id": website_id}

    try:
        from core.database.models import Website, GscKeywordSnapshot
        from infrastructure.google_search_console.client import GSCClient

        engine = create_engine(settings.database_url_sync)
        with Session(engine) as db:
            website = db.get(Website, uuid.UUID(website_id))
            if not website:
                logger.warning("GSC sync: website not found", website_id=website_id)
                return {"status": "error", "reason": "website not found"}

            if not website.gsc_refresh_token or not website.gsc_property_url:
                logger.info("GSC sync: no credentials configured", website_id=website_id)
                return {"status": "skipped", "reason": "not connected"}

            client = GSCClient()
            rows = client.get_search_analytics(
                refresh_token=website.gsc_refresh_token,
                property_url=website.gsc_property_url,
                days=28,
                row_limit=1000,
            )

            if not rows:
                logger.info("GSC sync: no rows returned", website_id=website_id)
                return {"status": "ok", "rows_synced": 0}

            # Replace all existing snapshots for this website
            db.execute(
                delete(GscKeywordSnapshot).where(
                    GscKeywordSnapshot.website_id == uuid.UUID(website_id)
                )
            )

            for row in rows:
                snapshot = GscKeywordSnapshot(
                    website_id=uuid.UUID(website_id),
                    page_url=row["page_url"],
                    keyword=row["keyword"],
                    clicks=row["clicks"],
                    impressions=row["impressions"],
                    ctr=row["ctr"],
                    position=row["position"],
                    date_range_days=28,
                )
                db.add(snapshot)

            website.gsc_last_synced_at = datetime.now(timezone.utc)
            db.commit()

        logger.info("GSC sync complete", website_id=website_id, rows=len(rows))
        return {"status": "ok", "website_id": website_id, "rows_synced": len(rows)}

    except Exception as exc:
        logger.error("GSC sync failed", website_id=website_id, error=str(exc))
        raise self.retry(exc=exc, countdown=60)
    finally:
        r.delete(lock_key)


@celery_app.task(name="apps.worker.tasks.gsc_sync.sync_all_gsc_websites")
def sync_all_gsc_websites() -> dict:
    """Weekly beat task — sync GSC data for all connected websites."""
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session

    from core.database.models import Website

    engine = create_engine(settings.database_url_sync)
    with Session(engine) as db:
        website_ids = db.execute(
            select(Website.id).where(
                Website.gsc_refresh_token.isnot(None),
                Website.gsc_property_url.isnot(None),
            )
        ).scalars().all()

    triggered = 0
    for wid in website_ids:
        sync_gsc_data.delay(str(wid))
        triggered += 1

    logger.info("GSC weekly sync triggered", count=triggered)
    return {"triggered": triggered}
