"""
ContentCalendarEngine — builds a 4-week monthly content calendar.

Sources (in priority order):
  1. Strategy recommendations (priority_actions from SeoStrategy) — primary
  2. Content gap analysis — secondary filler for remaining slots

Scheduling algorithm:
  Week 1 (days 1–7):   Strategy items 1–2 (urgency=publish_now first)
  Week 2 (days 8–14):  Strategy items 3–4
  Week 3 (days 15–21): Strategy items 5–6 + top 1 content gap
  Week 4 (days 22–28): Strategy items 7–8 + top 2 content gaps

Strategy items are de-facto primary (source='strategy', source_priority 1–8).
Gap items are clearly secondary (source='gap', source_priority 9+).

The output is stored in content_calendar_items, one row per piece.
Old calendar rows for the same website are deleted before inserting new ones.
"""

from __future__ import annotations

import uuid
from calendar import monthrange
from datetime import date, timedelta

from sqlalchemy.orm import Session

from core.logging import get_logger

logger = get_logger(__name__)


class ContentCalendarEngine:

    def build(
        self,
        db: Session,
        website_id: uuid.UUID,
        strategy_data: dict,
    ) -> list[dict]:
        """
        Generate and persist the 4-week calendar.
        Returns the list of created item dicts for the API response.
        """
        from core.database.models.content_calendar_item import ContentCalendarItem
        from core.database.models import ContentGap

        today = date.today()
        month_year = today.strftime("%Y-%m")

        # Week start dates — Monday of each of the 4 weeks this month
        week_starts = _compute_week_starts(today)

        # Delete existing calendar for this website (fresh regeneration each time)
        db.query(ContentCalendarItem).filter_by(website_id=website_id).delete()
        db.flush()

        items: list[ContentCalendarItem] = []

        # ── Strategy items (primary) ─────────────────────────────────────────
        actions = strategy_data.get("priority_actions") or []
        strategy_slots = [
            (1, 1), (1, 2),   # week 1: items 1-2
            (2, 3), (2, 4),   # week 2: items 3-4
            (3, 5), (3, 6),   # week 3: items 5-6
            (4, 7), (4, 8),   # week 4: items 7-8
        ]

        for week_num, blog_num in strategy_slots:
            action = next(
                (a for a in actions if a.get("blog_number") == blog_num),
                None
            )
            if not action:
                continue

            fs_data = action.get("featured_snippet_opportunity") or {}

            item = ContentCalendarItem(
                website_id=website_id,
                week_number=week_num,
                week_start_date=week_starts.get(week_num),
                month_year=month_year,
                source="strategy",
                source_priority=blog_num,
                title=action.get("action", ""),
                content_type=_format_to_type(action.get("content_format")),
                content_format=action.get("content_format"),
                funnel_stage=action.get("funnel_stage", "TOFU"),
                target_segment=action.get("target_segment"),
                target_keyword=action.get("target_keyword"),
                search_volume=_int_or_none(action.get("search_volume")),
                keyword_difficulty=_int_or_none(action.get("keyword_difficulty")),
                long_tail_variants=action.get("long_tail_variants") or [],
                zero_click_risk=action.get("zero_click_risk"),
                schema_to_implement=action.get("schema_to_implement") or [],
                citation_vs_clicks=action.get("citation_vs_clicks"),
                content_mix_type=action.get("content_mix_type"),
                recommended_angle=action.get("recommended_angle"),
                featured_snippet_viable=_bool_or_none(fs_data.get("viable")),
                featured_snippet_type=fs_data.get("snippet_type"),
                featured_snippet_approach=fs_data.get("approach"),
                urgency=action.get("urgency"),
                reason=action.get("reason"),
                news_hook=action.get("news_hook"),
                event_hook=action.get("event_hook"),
                estimated_impact=action.get("estimated_impact"),
                status="planned",
            )
            items.append(item)

        # ── Gap items (secondary filler) ──────────────────────────────────────
        # Slots: week 3 slot 3, week 4 slots 2-3
        gap_slots = [(3, 9), (4, 10), (4, 11)]

        # Order by priority (high → medium → low), then most-recent as a
        # tiebreaker. ContentGap has no search_volume column, so priority is
        # the strongest signal available here. Ordering by created_at alone
        # let the newest (not the most important) gaps fill the calendar.
        from sqlalchemy import case

        priority_rank = case(
            (ContentGap.priority == "high", 0),
            (ContentGap.priority == "medium", 1),
            (ContentGap.priority == "low", 2),
            else_=3,
        )

        gaps = (
            db.query(ContentGap)
            .filter(
                ContentGap.website_id == website_id,
                ContentGap.is_addressed.is_(False),
            )
            .order_by(priority_rank.asc(), ContentGap.created_at.desc())
            .limit(len(gap_slots))
            .all()
        )

        for (week_num, priority), gap in zip(gap_slots, gaps):
            item = ContentCalendarItem(
                website_id=website_id,
                week_number=week_num,
                week_start_date=week_starts.get(week_num),
                month_year=month_year,
                source="gap",
                source_priority=priority,
                title=_gap_title(gap),
                content_type="blog",
                content_format="guide",
                funnel_stage=gap.funnel_stage or "TOFU",
                target_segment=None,
                target_keyword=gap.subtopic or gap.topic,
                urgency="evergreen",
                reason=gap.reason or f"Content gap: {gap.topic}",
                status="planned",
            )
            items.append(item)

        for item in items:
            db.add(item)
        db.commit()

        logger.info(
            "Content calendar built",
            website_id=str(website_id),
            month=month_year,
            total_items=len(items),
            strategy_items=sum(1 for i in items if i.source == "strategy"),
            gap_items=sum(1 for i in items if i.source == "gap"),
        )

        return [_item_to_dict(i) for i in items]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _compute_week_starts(today: date) -> dict[int, date]:
    """Return {1: date, 2: date, 3: date, 4: date} for the 4 weeks of this month."""
    first_day = date(today.year, today.month, 1)
    return {
        1: first_day,
        2: first_day + timedelta(days=7),
        3: first_day + timedelta(days=14),
        4: first_day + timedelta(days=21),
    }


def _format_to_type(fmt: str | None) -> str:
    mapping = {
        "faq": "faq", "how_to": "how_to", "comparison": "comparison",
        "case_study": "case_study", "news": "news", "data_driven": "research",
        "research": "research", "opinion": "opinion", "guide": "guide",
    }
    return mapping.get(fmt or "", "blog")


def _gap_title(gap) -> str:
    if gap.subtopic:
        return f"Complete Guide to {gap.subtopic} — {gap.topic}"
    return f"Complete Guide to {gap.topic}"


def _int_or_none(val) -> int | None:
    try:
        return int(val) if val is not None else None
    except (TypeError, ValueError):
        return None


def _bool_or_none(val) -> bool | None:
    if val is None:
        return None
    if isinstance(val, bool):
        return val
    if isinstance(val, str):
        return val.lower() == "true"
    return bool(val)


def _item_to_dict(item) -> dict:
    return {
        "id": str(item.id),
        "week_number": item.week_number,
        "week_start_date": item.week_start_date.isoformat() if item.week_start_date else None,
        "month_year": item.month_year,
        "source": item.source,
        "source_priority": item.source_priority,
        "title": item.title,
        "content_type": item.content_type,
        "content_format": item.content_format,
        "funnel_stage": item.funnel_stage,
        "target_segment": item.target_segment,
        "target_keyword": item.target_keyword,
        "search_volume": item.search_volume,
        "keyword_difficulty": item.keyword_difficulty,
        "long_tail_variants": item.long_tail_variants or [],
        "zero_click_risk": item.zero_click_risk,
        "schema_to_implement": item.schema_to_implement or [],
        "citation_vs_clicks": item.citation_vs_clicks,
        "content_mix_type": item.content_mix_type,
        "recommended_angle": item.recommended_angle,
        "featured_snippet_viable": item.featured_snippet_viable,
        "featured_snippet_type": item.featured_snippet_type,
        "featured_snippet_approach": item.featured_snippet_approach,
        "urgency": item.urgency,
        "reason": item.reason,
        "news_hook": item.news_hook,
        "event_hook": item.event_hook,
        "estimated_impact": item.estimated_impact,
        "article_draft_id": str(item.article_draft_id) if item.article_draft_id else None,
        "status": item.status,
    }
