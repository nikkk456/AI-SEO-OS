"""
Phase 6 — Post-publish intelligence.

Closes the loop: once an article is published (published_url + published_at set),
it pulls that page's Google Search Console performance at the 30 / 60 / 90-day
milestones, stores a time-series snapshot, mirrors the traffic onto the gap
Topic's feedback columns, and evaluates refresh triggers (position drop / traffic
decline / 90-day review) to flag drafts that need refreshing.

Per the plan: this ships as DATA COLLECTION + TRIGGERS. No weight-adjustment
learning yet — that waits until enough published pieces accumulate real GSC data
(`performance_correlation` exposes the joined dataset for when that day comes).

Core logic (`sync_website_article_performance`, `evaluate_refresh_triggers`) takes
an injectable GSC client so it is testable without a live, traffic-connected site.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from apps.worker.celery_app import celery_app
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

DUE_INTERVALS = (30, 60, 90)
POSITION_DROP_TRIGGER = 5.0     # avg position worsening by >= this between snapshots
TRAFFIC_DECLINE_PCT = 20.0      # clicks declining by >= this % between snapshots


# ---------------------------------------------------------------------------
# URL + aggregation helpers
# ---------------------------------------------------------------------------

def _norm_url(u: str | None) -> str:
    if not u:
        return ""
    s = u.strip().lower()
    for p in ("https://", "http://"):
        if s.startswith(p):
            s = s[len(p):]
    if s.startswith("www."):
        s = s[4:]
    return s.rstrip("/")


def _same_page(a: str | None, b: str | None) -> bool:
    return bool(a) and bool(b) and _norm_url(a) == _norm_url(b)


def aggregate_page(rows: list[dict], page_url: str) -> dict | None:
    """Sum a single page's (page×query) GSC rows into one performance record."""
    matched = [r for r in rows if _same_page(r.get("page_url"), page_url)]
    if not matched:
        return None
    impressions = sum(int(r.get("impressions") or 0) for r in matched)
    clicks = sum(int(r.get("clicks") or 0) for r in matched)
    if impressions > 0:
        avg_pos = sum(float(r.get("position") or 0) * int(r.get("impressions") or 0) for r in matched) / impressions
        ctr = round(100.0 * clicks / impressions, 2)
    else:
        avg_pos = sum(float(r.get("position") or 0) for r in matched) / len(matched)
        ctr = 0.0
    return {
        "impressions": impressions,
        "clicks": clicks,
        "ctr": ctr,
        "average_position": round(avg_pos, 1),
    }


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


# ---------------------------------------------------------------------------
# Core (injectable client) — used by the Celery task and by tests/verification
# ---------------------------------------------------------------------------

def sync_website_article_performance(db, website_id: uuid.UUID, client=None, now: datetime | None = None) -> dict:
    from core.database.models import (ArticleDraft, ArticlePerformance, ContentPlan, Topic, Website)

    now = now or datetime.now(timezone.utc)
    website = db.get(Website, website_id)
    if not website:
        return {"status": "no_website"}
    if not website.gsc_refresh_token or not website.gsc_property_url:
        logger.info("article_perf_skip_no_gsc", website_id=str(website_id))
        return {"status": "skipped_no_gsc"}

    if client is None:
        from infrastructure.google_search_console.client import GSCClient
        client = GSCClient()

    drafts = (
        db.query(ArticleDraft)
        .filter(ArticleDraft.website_id == website_id, ArticleDraft.published_at.isnot(None))
        .all()
    )
    if not drafts:
        return {"status": "ok", "captured": 0, "flagged": 0, "published": 0}

    rows_cache: dict[int, list] = {}
    captured = 0
    flagged = 0
    for draft in drafts:
        published_at = _aware(draft.published_at)
        for interval in DUE_INTERVALS:
            if now < published_at + timedelta(days=interval):
                continue
            exists = (
                db.query(ArticlePerformance)
                .filter_by(article_draft_id=draft.id, interval_days=interval)
                .first()
            )
            if exists:
                continue
            if interval not in rows_cache:
                rows_cache[interval] = client.get_search_analytics(
                    refresh_token=website.gsc_refresh_token,
                    property_url=website.gsc_property_url,
                    days=interval, row_limit=1000,
                )
            agg = aggregate_page(rows_cache[interval], draft.published_url)
            if agg is None:
                continue  # page not in GSC yet — try again next run
            db.add(ArticlePerformance(
                article_draft_id=draft.id, website_id=website_id,
                page_url=draft.published_url, interval_days=interval, **agg,
            ))
            captured += 1
            # Mirror onto the gap Topic's feedback columns (built for this).
            plan = db.get(ContentPlan, draft.content_plan_id)
            if plan and plan.source_topic_id:
                topic = db.get(Topic, plan.source_topic_id)
                if topic:
                    setattr(topic, f"traffic_delta_{interval}", float(agg["clicks"]))
                    topic.published_url = topic.published_url or draft.published_url
                    topic.published_at = topic.published_at or draft.published_at
        db.flush()
        if evaluate_refresh_triggers(db, draft):
            flagged += 1

    db.commit()
    logger.info("article_perf_synced", website_id=str(website_id), captured=captured, flagged=flagged, published=len(drafts))
    return {"status": "ok", "captured": captured, "flagged": flagged, "published": len(drafts)}


def evaluate_refresh_triggers(db, draft) -> bool:
    """Set needs_refresh + refresh_reasons from the article's performance snapshots."""
    from core.database.models import ArticlePerformance

    snaps = (
        db.query(ArticlePerformance)
        .filter(ArticlePerformance.article_draft_id == draft.id)
        .order_by(ArticlePerformance.interval_days)
        .all()
    )
    if not snaps:
        return False

    reasons: list[str] = []
    by_interval = {s.interval_days: s for s in snaps}
    if 90 in by_interval:
        reasons.append("90_day_scheduled_review")

    for prev, cur in zip(snaps, snaps[1:]):
        if cur.average_position is not None and prev.average_position is not None:
            drop = cur.average_position - prev.average_position  # larger position number = worse
            if drop >= POSITION_DROP_TRIGGER:
                reasons.append(f"position_dropped_by_{round(drop, 1)}")
        if prev.clicks and prev.clicks > 0:
            decline = (prev.clicks - (cur.clicks or 0)) / prev.clicks * 100.0
            if decline >= TRAFFIC_DECLINE_PCT:
                reasons.append(f"traffic_declined_{round(decline)}pct")

    if reasons:
        draft.needs_refresh = True
        draft.refresh_reasons = reasons
        return True
    return False


def performance_correlation(db, website_id: uuid.UUID, interval: int = 90) -> list[dict]:
    """Join each article's publish-time PROPERTIES with its GSC OUTCOMES.
    This is the dataset that — once enough rows accrue — answers 'what predicts
    ranking'. No learning happens here; it is read-only analysis fuel."""
    from core.database.models import ArticleDraft, ArticlePerformance

    rows = (
        db.query(ArticlePerformance, ArticleDraft)
        .join(ArticleDraft, ArticleDraft.id == ArticlePerformance.article_draft_id)
        .filter(ArticlePerformance.website_id == website_id, ArticlePerformance.interval_days == interval)
        .all()
    )
    out = []
    for perf, draft in rows:
        ps = draft.publish_score or {}
        ar = draft.audit_report or {}
        metrics = ar.get("metrics") or {}
        out.append({
            "draft_id": str(draft.id),
            "content_type": ar.get("content_type"),
            "word_count": draft.estimated_word_count,
            "citability": draft.estimated_citability_score,
            "composite": ps.get("composite"),
            "business_score": ps.get("business_integration_score"),
            "entity_coverage_pct": metrics.get("entity_coverage_pct"),
            f"clicks_{interval}": perf.clicks,
            f"impressions_{interval}": perf.impressions,
            f"avg_position_{interval}": perf.average_position,
            f"ctr_{interval}": perf.ctr,
        })
    return out


# ---------------------------------------------------------------------------
# Celery tasks
# ---------------------------------------------------------------------------

@celery_app.task(name="apps.worker.tasks.article_performance.sync_article_performance", bind=True, max_retries=2)
def sync_article_performance(self, website_id: str) -> dict:
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session

    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    try:
        with Session(engine) as db:
            return sync_website_article_performance(db, uuid.UUID(website_id))
    except Exception as exc:
        logger.error("article_perf_sync_failed", website_id=website_id, error=str(exc))
        raise self.retry(exc=exc, countdown=120)
    finally:
        engine.dispose()


@celery_app.task(name="apps.worker.tasks.article_performance.sync_all_article_performance")
def sync_all_article_performance() -> dict:
    """Daily beat task — fan out to every GSC-connected website with published drafts."""
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session
    from core.database.models import ArticleDraft, Website

    engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
    with Session(engine) as db:
        ids = db.execute(
            select(Website.id)
            .where(Website.gsc_refresh_token.isnot(None), Website.gsc_property_url.isnot(None))
            .where(Website.id.in_(select(ArticleDraft.website_id).where(ArticleDraft.published_at.isnot(None))))
        ).scalars().all()
    engine.dispose()

    for wid in ids:
        sync_article_performance.delay(str(wid))
    logger.info("article_perf_fanout", websites=len(ids))
    return {"triggered": len(ids)}
