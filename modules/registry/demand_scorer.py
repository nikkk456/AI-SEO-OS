"""
Market Demand Scorer — Component 4 of the Signal-Validated Gap Architecture.

Replaces "search volume" as the single measure of demand with a composite 0-100
score over five inputs:

    community discussion frequency   30%   (Collector C — not built yet)
    keyword volume (log-normalised)  25%   (SERP collector)
    competitor coverage frequency    20%   (SERP collector)
    People-Also-Ask frequency        15%   (not built yet)
    autocomplete expansion depth     10%   (not built yet)

SLICE REALITY: only volume + competitor coverage exist today (community / PAA /
autocomplete contribute nothing until their collectors are built). So the score
is computed as a weighted average over the components that ARE present, scaled to
0-100. This keeps thresholds meaningful now and grows richer as collectors land.

The provenance is stored alongside the score so a "55 from 2 signals" is
distinguishable from a "55 from 5 signals" — present components, their weights,
the total weight covered, and what's missing.

Honest consequence for the slice: a structural-only topic (cricfight's real
business topics, no volume yet) has NO demand inputs present and therefore scores
0. Its demand can only be demonstrated once the community collector exists. This
is expected, and it's the signal that motivates Collector C.
"""

from __future__ import annotations

import math
import uuid
from dataclasses import dataclass, field

from sqlalchemy.orm import Session

from core.database.models import Topic
from core.logging import get_logger

logger = get_logger(__name__)

# Component weights (must sum to 100). Calibration constants.
WEIGHTS = {
    "community": 30,
    "volume": 25,
    "competitor": 20,
    "paa": 15,
    "autocomplete": 10,
}

# Volume log-normalisation bounds: log10(vol) mapped from [MIN, MAX] -> [0, 1].
_VOL_LOG_MIN = 1.0  # 10/mo
_VOL_LOG_MAX = 6.0  # 1,000,000/mo (and above) -> 1.0


def _volume_score(volume: float | None) -> float | None:
    if not volume or volume <= 0:
        return None
    lv = math.log10(volume)
    return max(0.0, min(1.0, (lv - _VOL_LOG_MIN) / (_VOL_LOG_MAX - _VOL_LOG_MIN)))


@dataclass
class DemandResult:
    score: float                      # 0-100
    present_signals: list[str] = field(default_factory=list)
    components: dict = field(default_factory=dict)   # name -> {raw, weight}
    coverage_weight: int = 0          # sum of weights of present components (max 100)
    signal_count: int = 0             # count of confirmed collector signals on the topic

    def provenance(self) -> dict:
        return {
            "present_signals": self.present_signals,
            "components": self.components,
            "coverage_weight": self.coverage_weight,
            "missing": [k for k in WEIGHTS if k not in self.components],
            "signal_count": self.signal_count,
        }


class DemandScorer:
    def __init__(self, db: Session, website_id: uuid.UUID, competitor_count: int = 1) -> None:
        self.db = db
        self.website_id = website_id
        # How many competitors we collected SERP signals from (slice = 1). Used to
        # turn competitor coverage into a fraction once the 3-competitor union exists.
        self.competitor_count = max(1, competitor_count)

    def score_topic(self, topic: Topic) -> DemandResult:
        signals = topic.signals or {}
        payload = topic.signal_payload or {}
        signal_count = sum(1 for v in signals.values() if v)

        components: dict[str, dict] = {}

        # --- volume (SERP) ---
        serp = payload.get("serp") or {}
        vscore = _volume_score(serp.get("search_volume"))
        if vscore is not None:
            components["volume"] = {"raw": round(vscore, 4), "weight": WEIGHTS["volume"]}

        # --- competitor coverage (SERP) ---
        # Slice: SERP signal present => competitor #1 ranks for it => 1 of N covered.
        if signals.get("serp"):
            coverage = 1.0 / self.competitor_count
            # For the slice (N=1) this is 1.0; richer once 3-competitor union exists.
            components["competitor"] = {"raw": round(coverage, 4), "weight": WEIGHTS["competitor"]}

        # --- community / paa / autocomplete: not collected yet ---
        community = payload.get("community") or {}
        if community.get("frequency_score") is not None:
            components["community"] = {
                "raw": float(community["frequency_score"]), "weight": WEIGHTS["community"]
            }
        # (paa / autocomplete wired the same way when their collectors land.)

        coverage_weight = sum(c["weight"] for c in components.values())
        if coverage_weight == 0:
            score = 0.0
        else:
            weighted = sum(c["raw"] * c["weight"] for c in components.values())
            score = weighted / coverage_weight * 100.0

        return DemandResult(
            score=round(score, 2),
            present_signals=[k for k in signals if signals.get(k)],
            components=components,
            coverage_weight=coverage_weight,
            signal_count=signal_count,
        )

    def score_all(self, commit: bool = True) -> dict:
        """Score every topic for the website, persist score + provenance. Returns counts."""
        topics = self.db.query(Topic).filter(Topic.website_id == self.website_id).all()
        scored = 0
        for t in topics:
            res = self.score_topic(t)
            t.market_demand_score = res.score
            t.demand_score_provenance = res.provenance()
            scored += 1
        if commit:
            self.db.commit()
        logger.info("demand_scored", website_id=str(self.website_id), topics=scored)
        return {"scored": scored}
