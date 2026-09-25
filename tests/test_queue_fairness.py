"""
Queue fairness — Phase 8 of AGENCY_MODE_BUILD_PLAN.md §11.

The property under test is the one from §14: *60 simultaneous bulk crawls never
exceed the org's concurrency cap and never delay a different tenant's
interactive crawl.* Three mechanisms deliver it, and each fails in a way the
other two cannot catch:

1. **The semaphore** caps how many crawls one organization runs at once. The
   failure that matters is not "the cap is wrong" but "the cap does not bind
   under concurrency" — the read-then-write version of `acquire()` admits every
   caller that arrives in the same instant, which is precisely the stampede
   being defended against. `test_cap_binds_under_concurrency` runs real threads
   against real Redis for that reason.

2. **The lane** keeps bulk work in a queue interactive work does not share.
   A crawl that waits for a slot re-dispatches itself, and if that re-dispatch
   routes by task name it lands in `crawl` — so a bulk job would promote itself
   into the interactive lane just by being throttled.

3. **The stagger** spreads a sweep across its window. Python's built-in `hash()`
   is salted per process, so the obvious implementation is only deterministic
   inside one process; `test_stagger_is_stable_across_processes` pins the fix.

These talk to the real Redis the dev stack uses, under keys carrying a unique
id per test, and clean up after themselves.
"""

from __future__ import annotations

import subprocess
import sys
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest
import redis as redis_lib

from apps.worker import org_slots
from apps.worker.scheduling import (
    RECRAWL_WINDOW_MINUTES,
    VISIBILITY_WINDOW_MINUTES,
    stagger_seconds,
)
from core.config import settings


@pytest.fixture
def org_id():
    """A throwaway organization id, with its Redis key removed afterwards."""
    oid = f"pytest-{uuid.uuid4()}"
    yield oid
    try:
        redis_lib.from_url(settings.redis_url).delete(f"org:{oid}:crawl_slots")
    except Exception:
        pass


# ---------------------------------------------------------------------------
# 1. The semaphore
# ---------------------------------------------------------------------------

def test_cap_admits_exactly_the_limit(org_id):
    admitted = [org_slots.acquire(org_id, 3, f"job-{i}") for i in range(10)]
    assert sum(admitted) == 3, "the cap did not bind"
    assert admitted[:3] == [True, True, True], "admission was not first-come"
    assert org_slots.in_flight(org_id) == 3


def test_cap_binds_under_concurrency(org_id):
    """Twenty workers arrive at once against a cap of 4.

    This is the test that earns its place. The natural implementation —
    `if zcard(key) < limit: zadd(...)` from Python — passes every single-threaded
    test above and admits all 20 here, because each caller reads the count
    before any of them has written. On a Network agency that is 20 concurrent
    crawls against a cap of 8, i.e. the exact stampede the cap exists to stop.
    """
    limit = 4
    callers = 20

    # A barrier, not a bare thread pool. Without it the threads start far enough
    # apart that each one's read sees the previous one's write, and the naive
    # implementation passes — the test would assert nothing. Every thread also
    # warms its own Redis connection BEFORE the barrier, so connection setup
    # does not serialise what is meant to collide.
    start = threading.Barrier(callers)

    def contend(i: int) -> bool:
        org_slots.in_flight(org_id)          # warm the connection
        start.wait()
        return org_slots.acquire(org_id, limit, f"job-{i}")

    with ThreadPoolExecutor(max_workers=callers) as pool:
        results = list(pool.map(contend, range(callers)))

    assert sum(results) == limit, (
        f"{sum(results)} of 20 concurrent callers were admitted against a cap "
        f"of {limit} — the check and the insert are not atomic"
    )
    assert org_slots.in_flight(org_id) == limit


def test_releasing_frees_a_slot_for_the_next_crawl(org_id):
    for i in range(2):
        assert org_slots.acquire(org_id, 2, f"job-{i}")
    assert not org_slots.acquire(org_id, 2, "job-waiting")

    org_slots.release(org_id, "job-0")

    assert org_slots.acquire(org_id, 2, "job-waiting"), (
        "a freed slot was not handed to the waiting crawl"
    )


def test_the_same_job_reclaims_its_own_slot(org_id):
    """A retry of a job that already holds a slot must not queue behind itself.

    `start_crawl_job` releases its slot on the retry path and re-acquires when
    it runs again. Without re-entrancy a full org would deadlock that job
    against its own lock until the TTL expired.
    """
    assert org_slots.acquire(org_id, 1, "job-a")
    assert org_slots.acquire(org_id, 1, "job-a"), "a holder could not refresh its slot"
    assert org_slots.in_flight(org_id) == 1, "re-acquiring minted a second slot"
    assert not org_slots.acquire(org_id, 1, "job-b"), "the cap stopped binding"


def test_an_abandoned_slot_ages_out(org_id, monkeypatch):
    """A worker killed mid-crawl must not hold a slot forever.

    Simulated by ageing the TTL rather than sleeping for half an hour: the
    holder's score is its last heartbeat, so a short TTL makes it stale.
    """
    assert org_slots.acquire(org_id, 1, "job-dead")
    assert not org_slots.acquire(org_id, 1, "job-new")

    monkeypatch.setattr(org_slots, "SLOT_TTL_SECONDS", 0)

    assert org_slots.acquire(org_id, 1, "job-new"), (
        "a dead holder's slot was never reclaimed"
    )


def test_heartbeat_keeps_a_live_crawl_but_cannot_mint_a_swept_one(org_id):
    assert org_slots.acquire(org_id, 2, "job-live")
    assert org_slots.heartbeat(org_id, "job-live") is True
    assert org_slots.heartbeat(org_id, "job-never-held") is False, (
        "heartbeat created a slot the cap never granted"
    )
    assert org_slots.in_flight(org_id) == 1


def test_redis_down_fails_open(org_id, monkeypatch):
    """A broker blip must slow crawls down, not stop them.

    Same discipline as the pipeline stage locks: unavailable Redis means the
    work runs unpaced rather than not at all.
    """
    def boom():
        raise ConnectionError("redis is down")

    monkeypatch.setattr(org_slots, "_client", boom)

    assert org_slots.acquire(org_id, 1, "job-a") is True
    assert org_slots.acquire(org_id, 1, "job-b") is True
    org_slots.release(org_id, "job-a")          # must not raise
    assert org_slots.in_flight(org_id) == 0


def test_no_org_is_never_paced(org_id):
    """A site with no organization (admin-created, pre-backfill) still crawls."""
    assert org_slots.acquire(None, 1, "job-a") is True
    assert org_slots.acquire(None, 1, "job-b") is True


def test_limits_come_from_the_org_tier_ladder():
    """The cap must widen with the slab, or the price story is a lie."""
    from modules.billing.entitlements import concurrent_crawl_limit_for_tier

    assert concurrent_crawl_limit_for_tier("free") == 1
    assert (
        concurrent_crawl_limit_for_tier("agency_studio")
        < concurrent_crawl_limit_for_tier("agency_pro")
        < concurrent_crawl_limit_for_tier("agency_network")
    )


# ---------------------------------------------------------------------------
# 2. The lane
# ---------------------------------------------------------------------------

def test_a_throttled_crawl_stays_in_its_own_lane():
    """Being made to wait must not promote a bulk crawl into the interactive lane.

    `_current_queue` reads the queue the task was delivered on; routing by task
    name instead would send every re-dispatch to `crawl`.
    """
    from apps.worker.tasks.crawl import _current_queue

    class _Task:
        class request:
            delivery_info = {"routing_key": "bulk"}

    assert _current_queue(_Task(), default="crawl") == "bulk"


def test_an_unroutable_task_falls_back_to_the_interactive_lane():
    """Unknown delivery info must not drop a crawl into a queue nobody consumes."""
    from apps.worker.tasks.crawl import _current_queue

    class _NoInfo:
        class request:
            delivery_info = None

    class _Raises:
        @property
        def request(self):
            raise RuntimeError("no request context")

    assert _current_queue(_NoInfo(), default="crawl") == "crawl"
    assert _current_queue(_Raises(), default="crawl") == "crawl"


def test_the_bulk_lane_has_a_worker_that_consumes_it():
    """A queue no process serves is a queue where work goes to die.

    The sweeps now dispatch with `queue="bulk"`, so if compose has no service
    consuming `bulk`, every scheduled re-crawl and visibility run silently stops
    happening — with no error anywhere, which is how the missing beat service
    went unnoticed before.
    """
    import yaml

    for path in ("docker-compose.yml", "docker-compose.prod.yml"):
        with open(path, encoding="utf-8") as fh:
            compose = yaml.safe_load(fh)
        commands = [
            str(svc.get("command", "")) for svc in compose["services"].values()
        ]
        assert any("--queues=bulk" in c for c in commands), (
            f"{path} dispatches to the bulk queue but no service consumes it"
        )


def test_worker_include_lists_carry_every_task_module():
    """Both compose files must import every task module the app registers.

    The worker does not autodiscover these; a module missing from `-I` is a task
    that raises "unregistered task" at dispatch time and nowhere else. The dev
    worker was already missing `page_restructure` when this test was written.
    """
    import yaml

    from apps.worker.celery_app import celery_app

    expected = set(celery_app.conf.include)

    for path in ("docker-compose.yml", "docker-compose.prod.yml"):
        with open(path, encoding="utf-8") as fh:
            compose = yaml.safe_load(fh)
        for name, svc in compose["services"].items():
            command = str(svc.get("command", ""))
            if "-I " not in command:
                continue
            # The dev services wrap celery in `sh -c "..."`, so the last module
            # in the list carries the closing quote.
            listed = {
                module.strip().strip('"\'')
                for module in command.split("-I ", 1)[1].split()[0].split(",")
            }
            missing = expected - listed
            assert not missing, (
                f"{path}: service `{name}` does not import {sorted(missing)} — "
                "tasks in those modules will fail as unregistered"
            )


# ---------------------------------------------------------------------------
# 3. The stagger
# ---------------------------------------------------------------------------

def test_stagger_stays_inside_its_window():
    for i in range(200):
        offset = stagger_seconds(uuid.uuid4(), RECRAWL_WINDOW_MINUTES)
        assert 0 <= offset < RECRAWL_WINDOW_MINUTES * 60, i


def test_stagger_spreads_orgs_across_the_window():
    """The point is that a beat tick does not enqueue everything at once."""
    offsets = [stagger_seconds(uuid.uuid4(), VISIBILITY_WINDOW_MINUTES)
               for _ in range(100)]
    window = VISIBILITY_WINDOW_MINUTES * 60

    assert len(set(offsets)) > 90, "offsets are clustering instead of spreading"
    buckets = {o // (window // 6) for o in offsets}
    assert len(buckets) >= 5, f"100 orgs landed in only {len(buckets)} of 6 buckets"


def test_the_same_org_always_gets_the_same_offset():
    oid = uuid.uuid4()
    assert (
        stagger_seconds(oid, RECRAWL_WINDOW_MINUTES)
        == stagger_seconds(oid, RECRAWL_WINDOW_MINUTES)
    )


def test_stagger_is_stable_across_processes():
    """The whole point of "deterministic", and the reason `hash()` is not used.

    Python salts `hash()` of a string per process, so the beat container and the
    worker container would disagree and every restart would reshuffle the
    schedule — "deterministic" would be false in the way that is hardest to
    notice. This runs the function in a SEPARATE interpreter and demands the
    same answer.
    """
    here = stagger_seconds("a-fixed-org-id", RECRAWL_WINDOW_MINUTES)

    other = subprocess.run(
        [sys.executable, "-c",
         "from apps.worker.scheduling import stagger_seconds, RECRAWL_WINDOW_MINUTES;"
         "print(stagger_seconds('a-fixed-org-id', RECRAWL_WINDOW_MINUTES))"],
        capture_output=True, text=True, cwd="/app", check=True,
    )

    assert int(other.stdout.strip()) == here, (
        "the offset changed in a second process — the hash is process-salted"
    )


def test_no_org_id_means_no_delay():
    """A site with no organization must not be parked for hours."""
    assert stagger_seconds(None, RECRAWL_WINDOW_MINUTES) == 0
