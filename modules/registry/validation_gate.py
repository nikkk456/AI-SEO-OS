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

# Calibration constants (mirror the registry's identity thresholds).
COVERED_THRESHOLD = 0.82
ENHANCEMENT_THRESHOLD = 0.65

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

    def _load_page_embeddings(self) -> list[list[float]]:
        if self._page_embeddings is None:
            rows = (
                self.db.query(Page.embedding)
                .filter(Page.website_id == self.website_id, Page.embedding.is_not(None))
                .all()
            )
            self._page_embeddings = [list(r[0]) for r in rows if r[0] is not None]
        return self._page_embeddings

    def _coverage(self, topic: Topic) -> tuple[str, float | None]:
        """Return (coverage_class, max_similarity). coverage_class in
        {covered, enhancement, genuine, no_page_embeddings, no_topic_embedding}."""
        if topic.embedding is None:
            return "no_topic_embedding", None
        pages = self._load_page_embeddings()
        if not pages:
            return "no_page_embeddings", None
        tvec = list(topic.embedding)
        max_sim = max(_cosine(tvec, p) for p in pages)
        if max_sim >= COVERED_THRESHOLD:
            return "covered", max_sim
        if max_sim >= ENHANCEMENT_THRESHOLD:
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

        # Rule 3 — existing-page coverage.
        coverage_class, max_sim = self._coverage(topic)
        rules["rule3_coverage"] = {"class": coverage_class, "max_similarity": max_sim}

        if coverage_class == "covered":
            return GateResult("rejected", "already_covered", rules)
        if coverage_class == "enhancement":
            return GateResult("enhancement", "strengthen_existing_page", rules)

        # genuine / no_page_embeddings / no_topic_embedding -> treat as genuine gap.
        return GateResult("validated_gap", "passed", rules)

    def run(self, commit: bool = True) -> dict:
        """Evaluate every topic, persist verdict. Returns counts by status."""
        topics = self.db.query(Topic).filter(Topic.website_id == self.website_id).all()

        if not self._load_page_embeddings():
            logger.warning(
                "validation_gate_no_page_embeddings",
                website_id=str(self.website_id),
                note="Rule 3 skipped — coverage cannot be checked; topics pass on coverage",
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
