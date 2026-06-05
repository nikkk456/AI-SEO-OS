"""
Competitor Gap Engine — AEO/GEO.

Takes the raw competitor keyword-gap list from DataForSEO (keywords the
competitor ranks for that we don't) and turns it into a prioritised, capped,
client-ready list. Pure deterministic scoring — no LLM call, so it's cheap and
stable.

Client requirement: show only 10-15 gaps, the priority ones with real volume
where leaving them uncovered is a genuine loss. So we:
  1. Drop near-zero-volume noise.
  2. Score by search volume (the "size of the loss") + difficulty.
  3. Flag easy wins (decent volume + low difficulty + competitor already ranks).
  4. Cap to MAX_GAPS, volume-ranked, easy wins floated up.
"""
from __future__ import annotations

from core.logging import get_logger

logger = get_logger(__name__)

# Client dashboard cap — never show more than this many gaps.
MAX_GAPS = 15

# Below this monthly volume a gap isn't worth surfacing to the client.
MIN_VOLUME = 50

# Easy win = at least this much volume AND at most this much difficulty.
EASY_WIN_MIN_VOLUME = 100
EASY_WIN_MAX_DIFFICULTY = 30

# High-volume threshold for "big loss" priority.
HIGH_VOLUME = 1000


def build_competitor_gaps(raw_gaps: list[dict]) -> dict:
    """
    Args:
        raw_gaps: output of DataForSEOClient.get_competitor_keyword_gap().

    Returns:
        {"gaps": [...capped, scored...], "total_gaps_found": int, "summary": str}
    """
    # 1. Filter noise
    candidates = [g for g in raw_gaps if (g.get("search_volume") or 0) >= MIN_VOLUME]
    total_found = len(candidates)

    # 2. Score each candidate
    scored = [_score_gap(g) for g in candidates]

    # 3. Rank: easy wins first, then by volume desc
    scored.sort(key=lambda g: (0 if g["is_easy_win"] else 1, -g["search_volume"]))

    # 4. Cap
    top = scored[:MAX_GAPS]

    easy_wins = sum(1 for g in top if g["is_easy_win"])
    high_prio = sum(1 for g in top if g["priority"] == "high")
    summary = _build_summary(top, total_found, easy_wins, high_prio)

    logger.info(
        "Competitor gaps scored",
        total_found=total_found,
        shown=len(top),
        easy_wins=easy_wins,
        high_priority=high_prio,
    )
    return {"gaps": top, "total_gaps_found": total_found, "summary": summary}


def _score_gap(gap: dict) -> dict:
    vol = gap.get("search_volume") or 0
    kd = gap.get("keyword_difficulty")

    is_easy_win = (
        vol >= EASY_WIN_MIN_VOLUME
        and kd is not None
        and kd <= EASY_WIN_MAX_DIFFICULTY
    )

    if is_easy_win or vol >= HIGH_VOLUME:
        priority = "high"
    elif vol >= EASY_WIN_MIN_VOLUME:
        priority = "medium"
    else:
        priority = "low"

    if is_easy_win:
        opportunity_type = "easy_win"
    elif vol >= HIGH_VOLUME:
        opportunity_type = "high_volume"
    else:
        opportunity_type = "standard"

    return {
        "keyword": gap.get("keyword", ""),
        "search_volume": vol,
        "keyword_difficulty": kd,
        "cpc": gap.get("cpc") or 0.0,
        "competitor_position": gap.get("competitor_position"),
        "our_position": gap.get("our_position"),
        "priority": priority,
        "is_easy_win": is_easy_win,
        "opportunity_type": opportunity_type,
    }


def _build_summary(top: list[dict], total_found: int, easy_wins: int, high_prio: int) -> str:
    if not top:
        return "No significant keyword gaps found against this competitor."
    total_volume = sum(g["search_volume"] for g in top)
    parts = [
        f"Your competitor ranks for {total_found} keywords you don't.",
        f"The top {len(top)} represent ~{total_volume:,} monthly searches you're missing.",
    ]
    if easy_wins:
        parts.append(f"{easy_wins} are easy wins (high volume, low difficulty).")
    return " ".join(parts)
