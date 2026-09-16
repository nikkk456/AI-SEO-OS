"""
Pooled monthly quotas — "40 AI articles a month across all your client sites".

See AGENCY_MODE_BUILD_PLAN.md §11.

The rule this module exists to enforce
--------------------------------------
**Check and increment atomically, BEFORE the work is enqueued.**

The naive version —

    used = SELECT used ...
    if used >= limit: reject
    ... enqueue ...
    UPDATE used = used + 1

— is wrong in two separate ways. Ten concurrent requests all read the same
`used` and all pass the check (a classic check-then-act race), and if the
process dies between enqueue and update the work happens for free. A single
`INSERT ... ON CONFLICT DO UPDATE ... WHERE used < limit` closes both: Postgres
serialises the row and the decision, so exactly one caller can take the last
unit of quota.

Refunds
-------
`release()` exists for the narrow case where the work was reserved and then
provably never started (an enqueue that raised). It is deliberately NOT called
on task failure — a generation that ran, cost money and then errored has
consumed the resource, and refunding it would let a retry loop run up an
unbounded bill.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from core.logging import get_logger
from modules.billing.entitlements import (
    ALL_QUOTAS,
    QUOTA_AIV_RUNS,
    QUOTA_ARTICLES,
    QUOTA_MANUAL_RECRAWLS,
    QUOTA_PAGE_RESTRUCTURES,
    QUOTA_PITCH_AUDITS,
    has_pooled_quotas,
    monthly_quota_for_tier,
)

# Re-exported so a caller needs one import to both name a metric and spend it:
#     from modules.billing import quotas
#     await quotas.reserve(db, org_id, tier, quotas.QUOTA_ARTICLES)
__all__ = [
    "ALL_QUOTAS",
    "QUOTA_AIV_RUNS",
    "QUOTA_ARTICLES",
    "QUOTA_MANUAL_RECRAWLS",
    "QUOTA_PAGE_RESTRUCTURES",
    "QUOTA_PITCH_AUDITS",
    "QuotaExceeded",
    "calendar_period_start",
    "release",
    "reserve",
    "summary",
    "usage",
]

logger = get_logger(__name__)


class QuotaExceeded(Exception):
    """The organization has used its whole monthly allowance for `metric`."""

    def __init__(self, metric: str, limit: int, used: int) -> None:
        self.metric = metric
        self.limit = limit
        self.used = used
        super().__init__(
            f"Monthly limit reached for {metric}: {used}/{limit} used."
        )

    def as_detail(self, tier: str) -> dict:
        """The HTTP 403 body shape the frontend already understands."""
        return {
            "error": "quota_exceeded",
            "metric": self.metric,
            "limit": self.limit,
            "used": self.used,
            "current_tier": tier,
            "message": (
                f"You've used all {self.limit} of this month's "
                f"{self.metric.replace('_', ' ')}. Upgrade or add a top-up to continue."
            ),
        }


def calendar_period_start(now: datetime | None = None) -> date:
    """First day of the current UTC calendar month.

    Quotas reset on the 1st rather than on each org's billing anniversary. That
    is a deliberate simplification: it is predictable for the customer ("resets
    on the 1st"), and it keeps this module free of a subscription lookup on
    every single check. Aligning to the billing anniversary would mean reading
    `subscriptions.current_period_end` here — worth doing only if customers ask.
    """
    moment = now or datetime.now(timezone.utc)
    return date(moment.year, moment.month, 1)


# ---------------------------------------------------------------------------
# Reserve / release
# ---------------------------------------------------------------------------

_RESERVE_SQL = text("""
    INSERT INTO org_usage_counters (org_id, period_start, metric, used, updated_at)
    VALUES (:org_id, :period_start, :metric, :amount, now())
    ON CONFLICT (org_id, period_start, metric) DO UPDATE
        SET used = org_usage_counters.used + :amount,
            updated_at = now()
        WHERE org_usage_counters.used + :amount <= :limit
    RETURNING used
""")

_RESERVE_UNLIMITED_SQL = text("""
    INSERT INTO org_usage_counters (org_id, period_start, metric, used, updated_at)
    VALUES (:org_id, :period_start, :metric, :amount, now())
    ON CONFLICT (org_id, period_start, metric) DO UPDATE
        SET used = org_usage_counters.used + :amount,
            updated_at = now()
    RETURNING used
""")

_USED_SQL = text("""
    SELECT used FROM org_usage_counters
    WHERE org_id = :org_id AND period_start = :period_start AND metric = :metric
""")


async def reserve(
    db: AsyncSession,
    org_id: uuid.UUID,
    tier: str,
    metric: str,
    *,
    amount: int = 1,
    period_start: date | None = None,
) -> int | None:
    """Atomically claim `amount` units of `metric` for this org.

    Returns the new usage total, or None when the tier has no pooled quota for
    this metric (nothing to track — the caller's other caps still apply).

    Raises QuotaExceeded if the allowance is used up. Call this BEFORE
    enqueuing, and let the exception propagate rather than catching it here:
    the route turns it into a 403 with the upgrade payload.
    """
    if not has_pooled_quotas(tier):
        return None  # non-agency plans use their per-website caps instead

    limit = monthly_quota_for_tier(tier, metric)
    period = period_start or calendar_period_start()

    if limit is None:
        # Unlimited, but still counted — usage reporting and the per-org spend
        # ceiling both need the number even when nothing is being enforced.
        row = (await db.execute(_RESERVE_UNLIMITED_SQL, {
            "org_id": org_id, "period_start": period,
            "metric": metric, "amount": amount,
        })).first()
        return int(row[0]) if row else amount

    if limit <= 0:
        # Not entitled at all. Check before the SQL: with limit 0 the INSERT arm
        # has no conflict to test its WHERE against and would happily write 1.
        used = await usage(db, org_id, metric, period_start=period)
        raise QuotaExceeded(metric, limit, used)

    row = (await db.execute(_RESERVE_SQL, {
        "org_id": org_id, "period_start": period,
        "metric": metric, "amount": amount, "limit": limit,
    })).first()

    if row is None:
        # The DO UPDATE's WHERE failed → the allowance is spent.
        used = await usage(db, org_id, metric, period_start=period)
        logger.info(
            "Quota exceeded", org_id=str(org_id), metric=metric,
            tier=tier, limit=limit, used=used,
        )
        raise QuotaExceeded(metric, limit, used)

    return int(row[0])


async def release(
    db: AsyncSession,
    org_id: uuid.UUID,
    metric: str,
    *,
    amount: int = 1,
    period_start: date | None = None,
) -> None:
    """Give back quota reserved for work that provably never started.

    ONLY for the enqueue-raised case. Do not call this when a task fails after
    running: the money was already spent, and refunding it turns a retry loop
    into an unbounded bill. Clamped at zero so a double-release cannot mint
    quota out of nothing.
    """
    await db.execute(
        text("""
            UPDATE org_usage_counters
            SET used = GREATEST(used - :amount, 0), updated_at = now()
            WHERE org_id = :org_id AND period_start = :period_start
              AND metric = :metric
        """),
        {
            "org_id": org_id,
            "period_start": period_start or calendar_period_start(),
            "metric": metric,
            "amount": amount,
        },
    )


# ---------------------------------------------------------------------------
# Reporting
# ---------------------------------------------------------------------------

async def usage(
    db: AsyncSession,
    org_id: uuid.UUID,
    metric: str,
    *,
    period_start: date | None = None,
) -> int:
    """Units of `metric` consumed this period (0 if never used)."""
    row = (await db.execute(_USED_SQL, {
        "org_id": org_id,
        "period_start": period_start or calendar_period_start(),
        "metric": metric,
    })).first()
    return int(row[0]) if row else 0


async def summary(
    db: AsyncSession,
    org_id: uuid.UUID,
    tier: str,
    *,
    period_start: date | None = None,
) -> dict[str, dict]:
    """Every pooled metric as {metric: {used, limit, remaining}}.

    Drives the usage meters on the agency billing screen. `limit`/`remaining`
    are None when unlimited.
    """
    if not has_pooled_quotas(tier):
        return {}

    period = period_start or calendar_period_start()
    out: dict[str, dict] = {}
    for metric in ALL_QUOTAS:
        limit = monthly_quota_for_tier(tier, metric)
        used = await usage(db, org_id, metric, period_start=period)
        out[metric] = {
            "used": used,
            "limit": limit,
            "remaining": None if limit is None else max(limit - used, 0),
        }
    return out
