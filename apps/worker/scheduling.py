"""
Spreading scheduled work across a window — AGENCY_MODE_BUILD_PLAN.md §11,
mechanism 3.

The beat schedule fires a sweep once (02:00 for re-crawls, Monday 05:00 for AI
Visibility) and the sweep enqueues every due site in one burst. With one site
per customer that is fine. With agencies it is a thundering herd: a single tick
can enqueue hundreds of jobs, all of which then queue behind the per-org
semaphore for hours while interactive work waits its turn behind them.

The fix costs nothing in throughput: give each ORGANIZATION a fixed offset
inside the window, derived from its id, and dispatch its work with that
countdown. The same number of jobs run in the same window; they simply do not
all arrive in the same second. An org lands on the same offset every week, so
its crawls stay comparable run-to-run — which matters, because AI Visibility
trends are only meaningful against a steady cadence.

**Deviation from §11, recorded per rule 1.** The plan says `hash(org_id) %
window_minutes`. Python's built-in `hash()` of a string is salted per process
(PYTHONHASHSEED), so the beat container and the worker container would compute
different offsets for the same org, and every restart would reshuffle them —
"deterministic" would be false in exactly the way that is hard to notice. This
uses blake2b of the id instead, which is stable across processes and restarts.
"""

from __future__ import annotations

import hashlib

#: Window for the nightly auto re-crawl sweep. Four hours from the 02:00 tick
#: keeps the whole sweep inside the quiet part of the night in IST.
RECRAWL_WINDOW_MINUTES = 240

#: Window for the weekly AI-Visibility sweep. Wider, because each run is ~72
#: paid API calls and the daily spend ceiling is the real constraint.
VISIBILITY_WINDOW_MINUTES = 360


def stagger_seconds(key, window_minutes: int) -> int:
    """A stable offset, in seconds, inside `window_minutes` for this key.

    Same key, same answer — in any process, after any restart. Different keys
    spread approximately uniformly across the window.
    """
    if key is None or window_minutes <= 0:
        return 0
    digest = hashlib.blake2b(str(key).encode("utf-8"), digest_size=8).digest()
    return int.from_bytes(digest, "big") % (window_minutes * 60)
