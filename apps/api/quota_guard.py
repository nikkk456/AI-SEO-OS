"""
Spending pooled quota from a route — AGENCY_MODE_BUILD_PLAN.md §11, rule 6.

Phase 2 built `quotas.reserve()` and nothing called it: the pooled monthly
allowances were defined, tested and completely unenforced. This is the piece
that connects them, kept in one file so every paid action spends the same way
and the 403 body is identical everywhere.

The contract, which is the whole point:

    reservation = await take(db, scope, quotas.QUOTA_ARTICLES)
    try:
        ... create rows, commit ...
        task.delay(...)                     # enqueue LAST
    except Exception:
        await give_back(db, scope, reservation)
        raise

**Reserve before enqueuing, never after.** Reserving afterwards means a burst
of concurrent clicks all pass the check, and a process that dies mid-request
hands out free work. `give_back()` is only for an enqueue that raised — never
for a task that failed after running, or a retry loop becomes an unbounded bill.

Non-agency plans have no pooled quota: `reserve()` returns None for them and
their existing per-site caps still apply, so calling this on a shared endpoint
is safe and changes nothing for a Starter customer.
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from core.logging import get_logger
from modules.billing import quotas

logger = get_logger(__name__)


async def take(
    db: AsyncSession, scope, metric: str, *, amount: int = 1,
) -> quotas.Reservation | None:
    """Claim `amount` of `metric` for the caller's org, or raise 403.

    `scope` is a `WebsiteScope` or an `AccessContext` — anything carrying
    `org_id` and `tier`.
    """
    org_id = getattr(scope, "org_id", None)
    if org_id is None:
        return None            # admin session, or an account with no org yet
    try:
        return await quotas.reserve(db, org_id, scope.tier, metric, amount=amount)
    except quotas.QuotaExceeded as exc:
        raise HTTPException(status_code=403, detail=exc.as_detail(scope.tier))


async def give_back(db: AsyncSession, scope, reservation) -> None:
    """Refund a reservation whose work never started. Safe to call with None."""
    org_id = getattr(scope, "org_id", None)
    if reservation is None or org_id is None:
        return
    try:
        await quotas.release(db, org_id, reservation)
        await db.commit()
    except Exception as exc:  # noqa: BLE001 — a failed refund must not mask the real error
        logger.warning("Quota refund failed", org_id=str(org_id),
                       metric=getattr(reservation, "metric", "?"), error=str(exc))
