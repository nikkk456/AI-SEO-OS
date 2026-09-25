"""
Per-organization crawl concurrency — AGENCY_MODE_BUILD_PLAN.md §11, mechanism 1.

The problem this solves: an agency on the Network slab clicks "re-crawl all 60
sites". Without a cap that enqueues 60 crawl chains at once and every other
customer's crawl sits behind them — one tenant degrading the product for
everyone. The agency still gets all 60 crawls; they are just paced.

    org:{org_id}:crawl_slots   →  Redis sorted set, member = crawl_job_id,
                                  score = the holder's last heartbeat

Why a sorted set and not INCR/DECR. A counter leaks: a worker killed mid-crawl
never decrements, and the only repair is a TTL on the counter key — which would
reset every OTHER holder's slot at the same time. Scoring each holder by its
last heartbeat means a dead holder ages out on its own, individually, while live
crawls keep theirs. `acquire` sweeps expired members before it counts, so the
self-healing happens on the path that cares.

Admission is a single Lua script, so the sweep, the count and the insert are one
atomic step at the server. The read-then-write version of this is the same bug
`quotas.reserve()` documents: run it from 20 workers at once against a cap of 4
and all 20 are admitted, which is exactly the stampede the cap exists to stop.

**Fails open.** Every entry point returns "admitted" if Redis is unreachable,
matching the stage locks in `pipeline_state.py`. A broker blip should slow the
product down, not stop customers' crawls from running at all.
"""

from __future__ import annotations

import time
import uuid as _uuid

import redis as _redis_lib

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

#: How long a slot survives without a heartbeat before it is treated as
#: abandoned. A crawl refreshes its own slot every `HEARTBEAT_EVERY_PAGES`
#: pages, so this bounds how long a crashed worker keeps a slot, NOT how long a
#: crawl may run — a 5,000-page Network crawl runs for hours and holds its slot
#: the whole time by heartbeating.
SLOT_TTL_SECONDS = 30 * 60

#: Heartbeat cadence, in pages crawled. At the 1s crawl delay this is well
#: inside SLOT_TTL_SECONDS even when every page needs a browser render.
HEARTBEAT_EVERY_PAGES = 25

# Sweep expired holders, then admit if there is room. Returns 1 = admitted.
#
# Re-entrant by design: a task that already holds the slot and is retried (a
# transient fetch error, a worker restart mid-job) refreshes its own slot rather
# than queueing behind itself, which would deadlock the job against its own lock.
_ACQUIRE_LUA = """
local key   = KEYS[1]
local now   = tonumber(ARGV[1])
local ttl   = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local holder = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - ttl)

if redis.call('ZSCORE', key, holder) then
  redis.call('ZADD', key, now, holder)
  redis.call('EXPIRE', key, ttl * 2)
  return 1
end

if redis.call('ZCARD', key) < limit then
  redis.call('ZADD', key, now, holder)
  redis.call('EXPIRE', key, ttl * 2)
  return 1
end

return 0
"""

# Refresh only a slot we still hold. Re-adding a member that was already swept
# would mint a slot the cap never granted, so a missing member stays missing and
# the caller finds out.
_HEARTBEAT_LUA = """
local key = KEYS[1]
if redis.call('ZSCORE', key, ARGV[2]) then
  redis.call('ZADD', key, tonumber(ARGV[1]), ARGV[2])
  redis.call('EXPIRE', key, tonumber(ARGV[3]) * 2)
  return 1
end
return 0
"""


def _key(org_id) -> str:
    return f"org:{org_id}:crawl_slots"


def _client():
    return _redis_lib.from_url(settings.redis_url)


def acquire(org_id, limit: int, holder: str) -> bool:
    """Claim one of the organization's crawl slots for `holder`.

    `holder` is the crawl_job_id: stable across retries of the same job, unique
    across different ones. Returns False when the org is at its cap — the caller
    is expected to re-queue itself, not to run anyway.
    """
    if org_id is None or limit is None:
        return True                     # nothing to pace against
    try:
        r = _client()
        admitted = r.eval(
            _ACQUIRE_LUA, 1, _key(org_id),
            str(time.time()), str(SLOT_TTL_SECONDS), str(limit), holder,
        )
        return bool(admitted)
    except Exception as exc:            # Redis down → fail open, same as stage locks
        logger.warning("crawl slot acquire failed — proceeding unpaced",
                       org_id=str(org_id), error=str(exc))
        return True


def heartbeat(org_id, holder: str) -> bool:
    """Push the slot's expiry out while the crawl is still working.

    Returns False if we no longer hold it (swept after a long stall). The crawl
    continues regardless — killing a half-finished crawl to honour a lock would
    cost the customer the whole run — but it is worth knowing about.
    """
    if org_id is None:
        return True
    try:
        return bool(_client().eval(
            _HEARTBEAT_LUA, 1, _key(org_id),
            str(time.time()), holder, str(SLOT_TTL_SECONDS),
        ))
    except Exception:
        return True


def release(org_id, holder: str) -> None:
    """Give the slot back. Safe to call when it was never held."""
    if org_id is None:
        return
    try:
        _client().zrem(_key(org_id), holder)
    except Exception:
        pass                            # TTL backstops it


def in_flight(org_id) -> int:
    """How many crawls the organization is currently running (live holders only)."""
    if org_id is None:
        return 0
    try:
        r = _client()
        r.zremrangebyscore(_key(org_id), "-inf", time.time() - SLOT_TTL_SECONDS)
        return int(r.zcard(_key(org_id)))
    except Exception:
        return 0


def website_org_and_limit(website_id: str) -> tuple[object | None, int]:
    """(org_id, concurrent-crawl cap) for a website, read from its ORGANIZATION.

    The org is the payer and the unit of fairness. Resolving this through
    `websites.user_id` instead is the mistake that has shipped five times — that
    column records whoever added the site, and reads `free` for every agency.

    Falls back to the free-tier cap when nothing resolves, which paces an
    unknown site rather than exempting it.
    """
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session

    from core.database.models import Organization, Website
    from modules.billing.entitlements import (
        concurrent_crawl_limit_for_tier,
        resolve_tier,
    )

    try:
        engine = create_engine(settings.database_url_sync, pool_pre_ping=True)
        try:
            with Session(engine) as session:
                row = session.execute(
                    select(
                        Website.org_id,
                        Organization.plan_tier,
                        Organization.subscription_status,
                    )
                    .join(Organization, Website.org_id == Organization.id, isouter=True)
                    .where(Website.id == _uuid.UUID(str(website_id)))
                    .limit(1)
                ).first()
                if not row or row[0] is None:
                    return None, concurrent_crawl_limit_for_tier("free")
                org_id, plan_tier, sub_status = row
                tier = resolve_tier(plan_tier, sub_status)
                return org_id, concurrent_crawl_limit_for_tier(tier)
        finally:
            engine.dispose()
    except Exception as exc:  # pragma: no cover — fail open, never block a crawl
        logger.warning("crawl slot limit lookup failed — proceeding unpaced",
                       website_id=str(website_id), error=str(exc))
        return None, concurrent_crawl_limit_for_tier("free")
