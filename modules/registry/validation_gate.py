"""
Validation Gate — Component 5 of the Signal-Validated Gap Architecture.

The checkpoint between raw signal collection and gap creation. Every topic must
pass before it can become a client-facing gap.

Rules:
  Rule 1 — Signal agreement: signal_count >= 2  OR  (>=1 signal AND demand > 65).
  Rule 2 — Keyword API safety: the seed sent to any DataForSEO call is truncated
           to <= 8 words. Applied as sanitisation (records a safe `seed`), never
           a rejection.
  Rule 3 — Existing-page coverage (needs page embeddings):
             max cosine sim to an existing page >= 0.82  -> already covered  (REJECT)
             0.65 <= sim < 0.82                          -> enhancement opportunity
             sim < 0.65                                  -> genuine gap
  Rule 4 — Demand floor: demand < 20 is rejected regardless of signal count.

Outcomes (stored on Topic.validation_status):
  "validated_gap" — passes Rule 1 + Rule 4 + Rule 3(genuine)
  "enhancement"   — passes Rule 1 + Rule 4 but Rule 3 = enhancement (strengthen an existing page)
  "rejected"      — fails Rule 1 or Rule 4, or Rule 3 = covered

Rule 3 depends on pages being embedded (see page_embedder). If a website has NO
page embeddings, Rule 3 is skipped (recorded as "no_page_embeddings") and topics
are treated as genuine gaps on coverage — this is logged so the silent-pass
failure mode is visible.
"""

from __future__ import annotations

import math
import uuid
from dataclasses import dataclass

from sqlalchemy.orm import Session

from core.database.models import Page, Topic
from core.logging import get_logger

logger = get_logger(__name__)

# Existing-page coverage (Rule 3) is SELF-CALIBRATING per site.
#
# Rule 3 compares a SHORT topic phrase against a ~600-char page-identity blob
# (title + first paragraph + headings). Cosine similarity from that comparison is
# NOT comparable across sites: a big site's genuinely-covered topics sit at a
# LOWER absolute similarity than a small site's, because more pages = more chances
# at a decent match (observed: Suraasa mean max-sim ~0.54 vs CricFight ~0.39). So a
# single hardcoded number can't be right for every client — it has to be picked per
# site, automatically, from that site's OWN distribution of max-similarities:
#       covered     = mean + K_COVERED * std   (the base of the "already covered" tail)
#       enhancement = mean + K_ENH    * std   (partial coverage -> strengthen page)
# clamped so a degenerate distribution can't yield an absurd cutoff. K_COVERED=2.0
# puts "covered" ~2 std above the typical match (the genuinely-covered minority).
K_COVERED = 2.0
K_ENH = 0.75
MIN_COVERED, MAX_COVERED = 0.62, 0.85
MIN_ENH = 0.55
MIN_BAND = 0.03   # enhancement is always at least this far below covered

# Static fallbacks, used only when calibration cannot run (no numpy / no embeddings).
COVERED_THRESHOLD = 0.70
ENHANCEMENT_THRESHOLD = 0.58

DEMAND_FLOOR = 20.0
SINGLE_SIGNAL_DEMAND = 65.0
MAX_SEED_WORDS = 8


def _truncate_seed(text: str, max_words: int = MAX_SEED_WORDS) -> str:
    return " ".join((text or "").split()[:max_words])


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(float(x) * float(y) for x, y in zip(a, b))
    na = math.sqrt(sum(float(x) * float(x) for x in a))
    nb = math.sqrt(sum(float(y) * float(y) for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


@dataclass
class GateResult:
    status: str            # validated_gap | enhancement | rejected
    reason: str            # short machine reason
    detail: dict


class ValidationGate:
    def __init__(self, db: Session, website_id: uuid.UUID) -> None:
        self.db = db
        self.website_id = website_id
        self._page_embeddings: list[list[float]] | None = None
        # Per-site coverage thresholds — overwritten by _calibrate() each run; the
        # static constants are the fallback when calibration can't run.
        self.covered_threshold: float = COVERED_THRESHOLD
        self.enhancement_threshold: float = ENHANCEMENT_THRESHOLD
        self._max_sim_cache: dict[uuid.UUID, float] = {}
        self._calibration: dict | None = None

    def _load_page_embeddings(self) -> list[list[float]]:
        if self._page_embeddings is None:
            rows = (
                self.db.query(Page.embedding)
                .filter(Page.website_id == self.website_id, Page.embedding.is_not(None))
                .all()
            )
            self._page_embeddings = [list(r[0]) for r in rows if r[0] is not None]
        return self._page_embeddings

    def _calibrate(self, topics: list[Topic]) -> None:
        """Pick this site's covered/enhancement thresholds from its OWN distribution
        of topic max-similarities, and cache every topic's max_sim (so evaluate()
        reuses it). No-op — keeps the static fallbacks — if numpy or embeddings are
        unavailable. One vectorised pass; cheap even at hundreds of topics × pages."""
        pages = self._load_page_embeddings()
        if not pages:
            return
        emb = [(t.id, t.embedding) for t in topics if t.embedding is not None]
        if not emb:
            return
        try:
            import numpy as np
        except Exception:
            return

        P = np.asarray(pages, dtype="float64")
        P /= np.linalg.norm(P, axis=1, keepdims=True) + 1e-9
        T = np.asarray([e for _, e in emb], dtype="float64")
        T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
        max_sims = (T @ P.T).max(axis=1)

        for (tid, _), ms in zip(emb, max_sims):
            self._max_sim_cache[tid] = float(ms)

        mean = float(max_sims.mean())
        std = float(max_sims.std())
        covered = min(MAX_COVERED, max(MIN_COVERED, mean + K_COVERED * std))
        enhancement = min(covered - MIN_BAND, max(MIN_ENH, mean + K_ENH * std))
        self.covered_threshold = round(covered, 4)
        self.enhancement_threshold = round(enhancement, 4)
        self._calibration = {
            "mean": round(mean, 4),
            "std": round(std, 4),
            "covered_threshold": self.covered_threshold,
            "enhancement_threshold": self.enhancement_threshold,
            "n_topics": len(emb),
            "n_pages": len(pages),
        }

    def _coverage(self, topic: Topic) -> tuple[str, float | None]:
        """Return (coverage_class, max_similarity). coverage_class in
        {covered, enhancement, genuine, no_page_embeddings, no_topic_embedding}."""
        if topic.embedding is None:
            return "no_topic_embedding", None
        pages = self._load_page_embeddings()
        if not pages:
            return "no_page_embeddings", None
        max_sim = self._max_sim_cache.get(topic.id)
        if max_sim is None:
            tvec = list(topic.embedding)
            max_sim = max(_cosine(tvec, p) for p in pages)
        if max_sim >= self.covered_threshold:
            return "covered", max_sim
        if max_sim >= self.enhancement_threshold:
            return "enhancement", max_sim
        return "genuine", max_sim

    def evaluate(self, topic: Topic) -> GateResult:
        signals = topic.signals or {}
        signal_count = sum(1 for v in signals.values() if v)
        demand = topic.market_demand_score or 0.0

        seed = _truncate_seed(topic.canonical_name or topic.name)  # Rule 2
        rules: dict = {
            "rule1_signals": {"signal_count": signal_count, "demand": demand},
            "rule2_seed": seed,
            "rule4_demand_floor": demand,
        }

        # Rule 4 — demand floor. Distinguish "no demand data collected yet" from
        # "demand measured and genuinely low". A topic with ZERO demand signals
        # (coverage_weight == 0) is held as `pending_demand`, not rejected — its
        # demand is unmeasured, not absent. Once the community collector (or any
        # demand collector) lands a signal, it gets re-evaluated. A topic that DID
        # have demand signals but scored under the floor is a real rejection.
        coverage_weight = (topic.demand_score_provenance or {}).get("coverage_weight", 0)
        if demand < DEMAND_FLOOR:
            if coverage_weight == 0:
                rules["verdict"] = "pending_demand"
                return GateResult("pending_demand", "no_demand_signal_yet", rules)
            rules["verdict"] = "rejected"
            return GateResult("rejected", "low_demand", rules)

        # Rule 1 — signal agreement.
        passes_rule1 = signal_count >= 2 or (signal_count >= 1 and demand > SINGLE_SIGNAL_DEMAND)
        if not passes_rule1:
            rules["verdict"] = "rejected"
            return GateResult("rejected", "insufficient_signal", rules)

        # Rule 3 — existing-page coverage (thresholds self-calibrated per site).
        coverage_class, max_sim = self._coverage(topic)
        rules["rule3_coverage"] = {
            "class": coverage_class,
            "max_similarity": max_sim,
            "covered_threshold": self.covered_threshold,
            "enhancement_threshold": self.enhancement_threshold,
        }

        if coverage_class == "covered":
            return GateResult("rejected", "already_covered", rules)
        if coverage_class == "enhancement":
            return GateResult("enhancement", "strengthen_existing_page", rules)

        # genuine / no_page_embeddings / no_topic_embedding -> treat as genuine gap.
        return GateResult("validated_gap", "passed", rules)

    def run(self, commit: bool = True) -> dict:
        """Evaluate every topic, persist verdict. Returns counts by status."""
        topics = self.db.query(Topic).filter(Topic.website_id == self.website_id).all()

        # Self-calibrate the coverage thresholds from this site's own distribution.
        self._calibrate(topics)

        if not self._load_page_embeddings():
            logger.warning(
                "validation_gate_no_page_embeddings",
                website_id=str(self.website_id),
                note="Rule 3 skipped — coverage cannot be checked; topics pass on coverage",
            )
        else:
            logger.info(
                "validation_gate_calibrated",
                website_id=str(self.website_id),
                **(self._calibration or {
                    "covered_threshold": self.covered_threshold,
                    "enhancement_threshold": self.enhancement_threshold,
                }),
            )

        counts = {"validated_gap": 0, "enhancement": 0, "rejected": 0, "pending_demand": 0}
        reasons: dict[str, int] = {}
        for t in topics:
            res = self.evaluate(t)
            t.validation_status = res.status
            t.validation_detail = {**res.detail, "reason": res.reason}
            counts[res.status] = counts.get(res.status, 0) + 1
            reasons[res.reason] = reasons.get(res.reason, 0) + 1
        if commit:
            self.db.commit()

        logger.info(
            "validation_gate_complete",
            website_id=str(self.website_id),
            **counts,
            reasons=reasons,
        )
        return {"counts": counts, "reasons": reasons}
