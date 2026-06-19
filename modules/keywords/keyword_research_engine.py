"""
Keyword Research Engine — DataForSEO powered.

For each content gap:
  1. Ask DataForSEO Labs for keyword suggestions (real volume + difficulty + CPC)
  2. Score candidates by opportunity = volume / (1 + difficulty)
  3. Fall back to Google Autocomplete + DataForSEO volume lookup if suggestions fail
  4. Pure autocomplete fallback if DataForSEO is unavailable

Replaces the previous pytrends-based engine.
"""

from __future__ import annotations

import httpx
from dataclasses import dataclass, field

from core.logging import get_logger

logger = get_logger(__name__)

AUTOCOMPLETE_URL = "https://suggestqueries.google.com/complete/search"
MAX_CANDIDATES = 10
MAX_SUGGESTIONS = 20


@dataclass
class KeywordResult:
    target_keyword: str
    search_volume: int | None          # actual monthly searches from Google Ads data
    keyword_difficulty: int | None     # 0–100, higher = harder to rank
    cpc: float | None                  # cost-per-click in USD
    trend_score: int | None            # kept for DB compat (always None — pytrends removed)
    related_keywords: list[str] = field(default_factory=list)
    keyword_source: str = "dataforseo"


class KeywordResearchEngine:
    """
    Research the best keyword for a content gap.
    One instance is reused across many topics — the DataForSEO client is lazy-init.

    Optimisation notes:
    - Session cache (_cache) deduplicates API calls within one plan run.
      Same seed keyword won't hit DataForSEO twice in the same pipeline execution.
    - Location is India (2356) for all calls — no global data fetched.
    - Caller should check ContentPlan.target_keyword before calling research()
      to avoid re-fetching on Phase 3 re-runs.
    """

    def __init__(self) -> None:
        self._dfs = None
        self._cache: dict[str, KeywordResult] = {}   # seed → result within this session

    def _client(self):
        if self._dfs is None:
            try:
                from infrastructure.dataforseo.client import DataForSEOClient
                self._dfs = DataForSEOClient()
            except Exception as exc:
                logger.warning("DataForSEO client unavailable", error=str(exc))
                self._dfs = False
        return self._dfs if self._dfs else None

    def research(
        self,
        topic: str,
        subtopic: str | None,
        intent: str,
        funnel_stage: str,
    ) -> KeywordResult:
        """Return the best keyword to target for a given content gap."""
        base_term = subtopic.strip() if subtopic else topic.strip()
        seeds = _build_seeds(topic, subtopic, intent, funnel_stage)
        primary_seed = seeds[0].lower()

        # Session cache hit — no API call needed
        if primary_seed in self._cache:
            logger.info("Keyword cache hit — skipping DataForSEO call", seed=primary_seed)
            return self._cache[primary_seed]

        dfs = self._client()

        # ------------------------------------------------------------------
        # Path 1 — DataForSEO Labs suggestions (richest data, India)
        # ------------------------------------------------------------------
        if dfs:
            suggestions = dfs.get_keyword_suggestions(
                keyword=seeds[0], limit=MAX_SUGGESTIONS
            )
            if suggestions:
                best = _pick_best(suggestions)
                related = [
                    s["keyword"] for s in suggestions
                    if s["keyword"] != best["keyword"]
                ][:MAX_CANDIDATES]
                logger.info(
                    "Keyword selected via DataForSEO suggestions (India)",
                    keyword=best["keyword"],
                    volume=best.get("search_volume"),
                    difficulty=best.get("keyword_difficulty"),
                    topic=topic,
                )
                result = KeywordResult(
                    target_keyword=best["keyword"],
                    search_volume=best.get("search_volume"),
                    keyword_difficulty=best.get("keyword_difficulty"),
                    cpc=best.get("cpc"),
                    trend_score=None,
                    related_keywords=related,
                    keyword_source="dataforseo_suggestions_IN",
                )
                self._cache[primary_seed] = result
                return result

        # ------------------------------------------------------------------
        # Path 2 — Autocomplete candidates + DataForSEO volume lookup
        # ------------------------------------------------------------------
        candidates = _gather_autocomplete(seeds)

        if candidates and dfs:
            volumes = dfs.get_search_volumes(candidates[:20])
            if volumes:
                # Pick keyword with best opportunity score
                best_kw = max(
                    candidates,
                    key=lambda k: _opportunity(volumes.get(k, {})),
                )
                v = volumes.get(best_kw, {})
                logger.info(
                    "Keyword selected via autocomplete + DataForSEO volume (India)",
                    keyword=best_kw,
                    volume=v.get("search_volume"),
                    topic=topic,
                )
                result = KeywordResult(
                    target_keyword=best_kw,
                    search_volume=v.get("search_volume"),
                    keyword_difficulty=None,
                    cpc=v.get("cpc"),
                    trend_score=None,
                    related_keywords=[k for k in candidates if k != best_kw][:MAX_CANDIDATES],
                    keyword_source="autocomplete+dataforseo_volume_IN",
                )
                self._cache[primary_seed] = result
                return result

        # ------------------------------------------------------------------
        # Path 3 — Pure autocomplete, no volume data
        # ------------------------------------------------------------------
        if candidates:
            logger.info(
                "Keyword selected via autocomplete only (no volume data)",
                keyword=candidates[0],
                topic=topic,
            )
            return KeywordResult(
                target_keyword=candidates[0],
                search_volume=None,
                keyword_difficulty=None,
                cpc=None,
                trend_score=None,
                related_keywords=candidates[1:MAX_CANDIDATES],
                keyword_source="autocomplete",
            )

        # ------------------------------------------------------------------
        # Path 4 — Raw topic fallback
        # ------------------------------------------------------------------
        logger.warning(
            "Keyword research fully failed — using raw topic",
            topic=topic,
            subtopic=subtopic,
        )
        return KeywordResult(
            target_keyword=base_term,
            search_volume=None,
            keyword_difficulty=None,
            cpc=None,
            trend_score=None,
            keyword_source="fallback",
        )


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _pick_best(suggestions: list[dict]) -> dict:
    """
    Select keyword with highest opportunity score.
    opportunity = search_volume / (1 + keyword_difficulty)
    Difficulty=None is treated as 50 (medium competition assumed).
    """
    def score(s: dict) -> float:
        vol = s.get("search_volume") or 0
        diff = s.get("keyword_difficulty") if s.get("keyword_difficulty") is not None else 50
        return vol / (1 + diff)

    return max(suggestions, key=score)


def _opportunity(vol_data: dict) -> float:
    """Opportunity score from Keywords Data API response (no difficulty available)."""
    vol = vol_data.get("search_volume") or 0
    comp = vol_data.get("competition") or 0.5  # 0–1 Google Ads competition
    return vol * (1 - comp)


def _build_seeds(
    topic: str,
    subtopic: str | None,
    intent: str,
    funnel_stage: str,
) -> list[str]:
    base = subtopic.strip() if subtopic else topic.strip()
    seeds: list[str] = [base]

    # Add topic context when subtopic alone is too generic or too short
    if subtopic and len(subtopic.split()) <= 3 and topic.lower() not in subtopic.lower():
        seeds.append(f"{subtopic} {topic}".strip())

    if funnel_stage == "TOFU":
        seeds += [f"best {base}", f"how to {base}", f"{base} free"]
    elif funnel_stage == "MOFU":
        seeds += [f"best {base}", f"{base} guide", f"{base} comparison"]
    elif funnel_stage == "BOFU":
        seeds += [f"{base} app", f"{base} software", f"best {base} tool"]

    if intent == "informational" and f"{base} guide" not in seeds:
        seeds.append(f"{base} guide")

    return seeds


def _gather_autocomplete(seeds: list[str]) -> list[str]:
    seen: set[str] = set()
    candidates: list[str] = []
    for seed in seeds[:3]:
        for s in _autocomplete(seed):
            if s and s.lower() not in seen:
                seen.add(s.lower())
                candidates.append(s)
        if len(candidates) >= MAX_CANDIDATES:
            break
    return candidates


def _autocomplete(query: str) -> list[str]:
    try:
        resp = httpx.get(
            AUTOCOMPLETE_URL,
            params={"client": "firefox", "q": query, "hl": "en"},
            timeout=8,
            headers={"User-Agent": "Mozilla/5.0 (compatible; OPSYRA/1.0)"},
            follow_redirects=True,
        )
        if resp.status_code == 200:
            data = resp.json()
            if isinstance(data, list) and len(data) > 1 and isinstance(data[1], list):
                return [s for s in data[1] if isinstance(s, str)]
    except Exception as exc:
        logger.warning("Autocomplete request failed", query=query, error=str(exc))
    return []
