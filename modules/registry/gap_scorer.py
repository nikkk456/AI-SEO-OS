"""
Unified Gap Scorer — Component 6 of the Signal-Validated Gap Architecture.

Takes the topics that PASSED the Validation Gate (validation_status =
"validated_gap") and produces a single ranked list for the client, replacing the
disconnected gap sections that exist today.

Scoring (0-100 per topic):
    demand        0-40   composite Market Demand Score (Component 4) — NOT raw
                         volume. Raw volume reintroduces the noise bias the demand
                         scorer was built to fix; the doc itself says community
                         signal is more predictive than volume for products like
                         CricFight. So the 40-pt axis is the blended demand.
    keyword diff  0-30   lower difficulty -> more points; neutral when unknown
    business fit  0-20   how on-business the topic is (see below)
    signal bonus  0-10   3.33 per confirmed collector signal, capped at 3

Business fit is BOTH a gate and a score:
    rule first   — cosine(topic embedding, business-profile embedding).
                   >= RULE_HIGH -> on-business; < RULE_LOW -> off-business.
    LLM escalate — only the ambiguous middle band goes to one batched LLM call
                   that decides on_business + a fit value.
    gate         — off-business topics are dropped (gap_tier="dropped"); additive
                   20 points alone can't overcome a 40-pt volume gap, so business
                   fit has to be able to remove a topic, not just down-weight it.

Output:
    rank survivors by unified_score desc; hard cap top 15.
    rank 1-5   -> gap_tier="brief"   (proceed to Content Brief Generator)
    rank 6-15  -> gap_tier="reserve" (rescored every 30 days)
    > 15       -> gap_tier="dropped"
"""

from __future__ import annotations

import math
import uuid
from dataclasses import dataclass

from sqlalchemy.orm import Session

from core.config import settings
from core.database.models import BusinessUnderstanding, Topic
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

# Weights (sum 100).
W_DEMAND = 40
W_KD = 30
W_FIT = 20
W_BONUS = 10

# Business-fit rule thresholds (cosine). Calibration constants — single-niche
# embeddings compress, so these will need tuning per niche.
RULE_HIGH = 0.55   # >= this -> clearly on-business (no LLM)
RULE_LOW = 0.35    # <  this -> clearly off-business (no LLM)
FIT_FLOOR = 0.40   # final fit below this -> dropped as off-business

TOP_CAP = 15
BRIEF_CAP = 5

FIT_SYSTEM = """You judge whether a content topic is ON the conversion path for a
specific business — would ranking for it bring people who would actually USE the
product, or just off-target traffic?

The key test: does the searcher want to DO the specific thing the business
enables? Passive interest in the broader industry is OFF-business even when the
business operates in that industry. In particular, for a TOOL/APP/SERVICE:
- Wanting to CONSUME third-party content the business does not produce — checking
  professional/live scores, following news, looking up players, teams, events,
  standings, fixtures of professional leagues — is OFF-business. Those searchers
  want a media/scores destination, not to adopt a tool.
- Wanting to USE/ADOPT the product's capability for THEIR OWN purposes — running
  their own tournament, managing their own team, recording their own matches,
  organising their own league — is ON-business.

For each topic return: {"topic": "...", "on_business": true|false, "fit": 0.0-1.0,
"reason": "short"}.
- on_business=true, fit high (0.6-1.0): the searcher wants to DO what the product enables.
- on_business=false, fit low (0.0-0.3): consuming pro content / news / celebrity /
  generic-industry / unrelated traffic, even if it's the same broad industry.
Return JSON: {"results": [ ... one per input, same order ... ]}."""


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(float(x) * float(y) for x, y in zip(a, b))
    na = math.sqrt(sum(float(x) * float(x) for x in a))
    nb = math.sqrt(sum(float(y) * float(y) for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


@dataclass
class _Scored:
    topic: Topic
    fit: float
    fit_method: str
    on_business: bool
    detail: dict
    unified: float


class UnifiedGapScorer:
    def __init__(self, db: Session, website_id: uuid.UUID, client: OpenAIClient | None = None) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()

    # ------------------------------------------------------------------
    def _business_profile_vector(self) -> list[float] | None:
        bu = (
            self.db.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == self.website_id)
            .first()
        )
        parts: list[str] = []
        if bu:
            if bu.business_model:
                parts.append(bu.business_model)
            if bu.target_audience:
                parts.append(f"Audience: {bu.target_audience}")
            for offer in (bu.core_offers or [])[:5]:
                parts.append(str(offer))
            if bu.entity_type:
                parts.append(str(bu.entity_type))
        descriptor = " — ".join(p for p in parts if p)
        if not descriptor:
            return None
        return self._client.embed([descriptor])[0]

    # ------------------------------------------------------------------
    def _kd_component(self, topic: Topic) -> float:
        serp = (topic.signal_payload or {}).get("serp") or {}
        kd = serp.get("keyword_difficulty")
        if kd is None:
            return 0.5 * W_KD  # unknown difficulty -> neutral, don't zero community topics
        return max(0.0, min(1.0, (100 - float(kd)) / 100)) * W_KD

    def _signal_bonus(self, topic: Topic) -> float:
        n = sum(1 for v in (topic.signals or {}).values() if v)
        return min(n, 3) * (W_BONUS / 3)

    # ------------------------------------------------------------------
    def score_all(self, commit: bool = True) -> dict:
        # Reset ALL tiers/ranks first — the scorer is the single source of truth for
        # gap_tier, so every run recomputes it from scratch. Without this, a topic
        # that fell OUT of validated_gap since the last run (e.g. reclassified as an
        # "enhancement" once page embeddings landed, like a hero product with its own
        # page) keeps its old brief/reserve placement forever and shows up as a phantom
        # gap. Only topics re-scored below get a fresh tier; everything else stays cleared.
        self.db.query(Topic).filter(Topic.website_id == self.website_id).update(
            {Topic.gap_tier: None, Topic.gap_rank: None}, synchronize_session=False
        )

        topics = (
            self.db.query(Topic)
            .filter(
                Topic.website_id == self.website_id,
                Topic.validation_status == "validated_gap",
                Topic.embedding.is_not(None),
            )
            .all()
        )
        if not topics:
            if commit:
                self.db.commit()  # persist the tier reset even when nothing scores
            logger.info("gap_scorer_no_validated_topics", website_id=str(self.website_id))
            return {"scored": 0, "brief": 0, "reserve": 0, "dropped": 0}

        profile = self._business_profile_vector()

        # --- business fit: rule first, batch LLM for the ambiguous middle band ---
        rule_fit: dict[uuid.UUID, tuple[float, str]] = {}
        ambiguous: list[Topic] = []
        for t in topics:
            if profile is None:
                rule_fit[t.id] = (0.5, "no_profile")
                continue
            c = _cosine([float(x) for x in t.embedding], profile)
            if c >= RULE_HIGH:
                rule_fit[t.id] = (c, "rule_high")
            elif c < RULE_LOW:
                rule_fit[t.id] = (c, "rule_low")
            else:
                ambiguous.append(t)
                rule_fit[t.id] = (c, "ambiguous")

        llm_fit = self._resolve_ambiguous(ambiguous) if ambiguous else {}

        # --- compose scores ---
        scored: list[_Scored] = []
        for t in topics:
            rc, method = rule_fit[t.id]
            if method == "rule_high":
                fit, on_business = rc, True
            elif method == "rule_low":
                fit, on_business = rc, False
            elif method == "ambiguous":
                res = llm_fit.get(t.id)
                if res is not None:
                    fit, on_business = res[0], res[1]
                    method = "llm"
                else:
                    fit, on_business = rc, rc >= FIT_FLOOR  # LLM failed -> fall back to rule
                    method = "ambiguous_fallback"
            else:  # no_profile
                fit, on_business = 0.5, True

            on_business = on_business and fit >= FIT_FLOOR

            demand = (t.market_demand_score or 0.0) / 100.0 * W_DEMAND
            kd = self._kd_component(t)
            fit_pts = fit * W_FIT
            bonus = self._signal_bonus(t)
            unified = round(demand + kd + fit_pts + bonus, 2)

            detail = {
                "demand": round(demand, 2),
                "kd": round(kd, 2),
                "business_fit_points": round(fit_pts, 2),
                "signal_bonus": round(bonus, 2),
                "business_fit": round(fit, 4),
                "fit_method": method,
                "on_business": on_business,
            }
            scored.append(_Scored(t, fit, method, on_business, detail, unified))

        # --- gate off-business, rank survivors, assign tiers ---
        survivors = [s for s in scored if s.on_business]
        survivors.sort(key=lambda s: s.unified, reverse=True)

        counts = {"brief": 0, "reserve": 0, "dropped": 0}

        # off-business -> dropped
        for s in scored:
            if not s.on_business:
                self._persist(s, rank=None, tier="dropped")
                counts["dropped"] += 1

        for i, s in enumerate(survivors, start=1):
            if i <= BRIEF_CAP:
                tier = "brief"
            elif i <= TOP_CAP:
                tier = "reserve"
            else:
                tier = "dropped"
            self._persist(s, rank=i, tier=tier)
            counts[tier] += 1

        if commit:
            self.db.commit()

        logger.info(
            "unified_gap_scored",
            website_id=str(self.website_id),
            scored=len(scored),
            **counts,
            llm_escalations=len(ambiguous),
        )
        return {"scored": len(scored), **counts}

    # ------------------------------------------------------------------
    def _resolve_ambiguous(self, topics: list[Topic]) -> dict[uuid.UUID, tuple[float, bool]]:
        bu = (
            self.db.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == self.website_id)
            .first()
        )
        ctx = ""
        if bu:
            ctx = f"Business: {bu.business_model or ''}; Offers: {', '.join((bu.core_offers or [])[:4])}"
        names = [t.canonical_name or t.name for t in topics]
        numbered = "\n".join(f"{i+1}. {n}" for i, n in enumerate(names))
        prompt = f"{ctx}\n\nTopics to judge:\n{numbered}"
        out: dict[uuid.UUID, tuple[float, bool]] = {}
        try:
            data = self._client.chat_json(prompt, system=FIT_SYSTEM, model=settings.model_structured)
            results = data.get("results") or []
            for t, item in zip(topics, results):
                if isinstance(item, dict):
                    fit = float(item.get("fit", 0.0) or 0.0)
                    on = bool(item.get("on_business", False))
                    out[t.id] = (max(0.0, min(1.0, fit)), on)
        except Exception as exc:
            logger.warning("gap_fit_llm_failed", error=str(exc), count=len(topics))
        return out

    @staticmethod
    def _persist(s: _Scored, rank: int | None, tier: str) -> None:
        s.topic.business_fit = round(s.fit, 4)
        s.topic.unified_score = s.unified
        s.topic.gap_rank = rank
        s.topic.gap_tier = tier
        s.topic.gap_score_detail = s.detail
