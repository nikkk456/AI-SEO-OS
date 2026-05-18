"""
Content Gap Engine — Phase 3 Sprint 2.

Detects strategic content gaps across four dimensions:
  A. Subtopic gaps  — missing_subtopics from authority scores
  B. Funnel gaps    — BOFU < 10 % or MOFU < 20 % of total pages
  C. FAQ gaps       — topics with no FAQ-type page
  D. Entity gaps    — entities with no page coverage (pgvector cosine < threshold)

One GPT-4o-mini call at the end to score and prioritise all detected gaps.
"""

from __future__ import annotations

import uuid

from sqlalchemy import text
from sqlalchemy.orm import Session

from infrastructure.llm.openai_client import OpenAIClient
from core.logging import get_logger

logger = get_logger(__name__)

# Funnel thresholds that trigger a gap flag
BOFU_MIN_RATIO = 0.10
MOFU_MIN_RATIO = 0.20

# pgvector cosine similarity below this → entity has no real page coverage
ENTITY_COVERAGE_THRESHOLD = 0.70

# Gap types
GAP_SUBTOPIC = "subtopic"
GAP_FUNNEL = "funnel"
GAP_FAQ = "faq"
GAP_ENTITY = "entity"
GAP_THIN_CLUSTER = "thin_cluster"


PRIORITISE_SYSTEM = """You are a senior SEO content strategist.
Given a list of content gaps for a website, assign each gap a priority
(high / medium / low) and return them in a JSON array.

Return ONLY valid JSON — no markdown, no extra text:
[
  {
    "topic": "...",
    "subtopic": "...",
    "gap_type": "...",
    "intent": "...",
    "funnel_stage": "...",
    "priority": "high|medium|low",
    "reason": "one sentence explaining the business impact of this gap"
  },
  ...
]

Priority rules:
- high   : gap directly blocks conversions or is in a BOFU/MOFU cluster with no coverage
- medium : gap weakens topical authority or leaves a common search query unanswered
- low    : informational gap that is nice-to-have but not urgent"""


class ContentGapEngine:
    """Detect and prioritise content gaps using authority scores, funnel data, and entity coverage."""

    def __init__(self):
        self.llm = OpenAIClient()

    # ------------------------------------------------------------------
    # Public entry point
    # ------------------------------------------------------------------

    def detect(
        self,
        session: Session,
        website_id: uuid.UUID,
        business_context: str,
    ) -> list[dict]:
        """
        Run all four gap detection strategies.

        Returns:
            List of gap dicts ready to insert as ContentGap rows.
        """
        raw_gaps: list[dict] = []

        raw_gaps.extend(self._detect_subtopic_gaps(session, website_id))
        raw_gaps.extend(self._detect_funnel_gaps(session, website_id))
        raw_gaps.extend(self._detect_faq_gaps(session, website_id))
        raw_gaps.extend(self._detect_entity_gaps(session, website_id))

        logger.info(
            "Raw gaps detected",
            subtopic=sum(1 for g in raw_gaps if g["gap_type"] == GAP_SUBTOPIC),
            funnel=sum(1 for g in raw_gaps if g["gap_type"] == GAP_FUNNEL),
            faq=sum(1 for g in raw_gaps if g["gap_type"] == GAP_FAQ),
            entity=sum(1 for g in raw_gaps if g["gap_type"] == GAP_ENTITY),
            website_id=str(website_id),
        )

        if not raw_gaps:
            return []

        # One LLM call to score and enrich all gaps
        prioritised = self._prioritise_gaps(raw_gaps, business_context)
        return prioritised

    # ------------------------------------------------------------------
    # Step A — Subtopic gaps
    # ------------------------------------------------------------------

    def _detect_subtopic_gaps(self, session: Session, website_id: uuid.UUID) -> list[dict]:
        """Convert missing_subtopics from authority scores into ContentGap records."""
        from core.database.models import TopicalAuthorityScore

        scores = (
            session.query(TopicalAuthorityScore)
            .filter(TopicalAuthorityScore.website_id == website_id)
            .all()
        )

        gaps: list[dict] = []
        for score in scores:
            for missing in score.missing_subtopics or []:
                gaps.append(
                    {
                        "topic": score.topic_name,
                        "subtopic": missing,
                        "gap_type": GAP_SUBTOPIC,
                        "intent": "informational",       # refined by LLM step
                        "funnel_stage": "TOFU",          # refined by LLM step
                        "priority": "medium",
                        "reason": f"Expected subtopic not covered under '{score.topic_name}'",
                    }
                )
        return gaps

    # ------------------------------------------------------------------
    # Step B — Funnel gaps
    # ------------------------------------------------------------------

    def _detect_funnel_gaps(self, session: Session, website_id: uuid.UUID) -> list[dict]:
        """Flag topics where BOFU or MOFU pages are under the target ratios."""
        from core.database.models import TopicalAuthorityScore

        scores = (
            session.query(TopicalAuthorityScore)
            .filter(
                TopicalAuthorityScore.website_id == website_id,
                TopicalAuthorityScore.page_count > 0,
            )
            .all()
        )

        gaps: list[dict] = []
        for score in scores:
            bofu = score.bofu_ratio or 0.0
            mofu = score.mofu_ratio or 0.0

            if bofu < BOFU_MIN_RATIO:
                gaps.append(
                    {
                        "topic": score.topic_name,
                        "subtopic": None,
                        "gap_type": GAP_FUNNEL,
                        "intent": "transactional",
                        "funnel_stage": "BOFU",
                        "priority": "high",
                        "reason": (
                            f"'{score.topic_name}' has {bofu:.0%} BOFU coverage "
                            f"(target ≥{BOFU_MIN_RATIO:.0%}). Missing conversion-stage content."
                        ),
                    }
                )

            if mofu < MOFU_MIN_RATIO:
                gaps.append(
                    {
                        "topic": score.topic_name,
                        "subtopic": None,
                        "gap_type": GAP_FUNNEL,
                        "intent": "commercial",
                        "funnel_stage": "MOFU",
                        "priority": "medium",
                        "reason": (
                            f"'{score.topic_name}' has {mofu:.0%} MOFU coverage "
                            f"(target ≥{MOFU_MIN_RATIO:.0%}). Missing evaluation-stage content."
                        ),
                    }
                )
        return gaps

    # ------------------------------------------------------------------
    # Step C — FAQ gaps
    # ------------------------------------------------------------------

    def _detect_faq_gaps(self, session: Session, website_id: uuid.UUID) -> list[dict]:
        """Flag parent topics that have no FAQ-type pages in their cluster."""
        from core.database.models import Topic, PageTopic, Page

        parent_topics = (
            session.query(Topic)
            .filter(Topic.website_id == website_id, Topic.parent_id.is_(None))
            .all()
        )

        gaps: list[dict] = []
        for parent in parent_topics:
            # Collect all topic IDs in this cluster (parent + subtopics)
            cluster_ids = [parent.id] + [sub.id for sub in parent.subtopics]

            # Check if any FAQ page is assigned to this cluster
            faq_count = (
                session.query(PageTopic)
                .join(Page, PageTopic.page_id == Page.id)
                .filter(
                    PageTopic.topic_id.in_(cluster_ids),
                    Page.page_classification == "faq",
                )
                .count()
            )

            if faq_count == 0:
                gaps.append(
                    {
                        "topic": parent.name,
                        "subtopic": None,
                        "gap_type": GAP_FAQ,
                        "intent": "informational",
                        "funnel_stage": "TOFU",
                        "priority": "medium",
                        "reason": (
                            f"No FAQ page exists for the '{parent.name}' topic cluster. "
                            "FAQ pages capture long-tail queries and improve E-E-A-T."
                        ),
                    }
                )
        return gaps

    # ------------------------------------------------------------------
    # Step D — Entity gaps (semantic coverage via pgvector)
    # ------------------------------------------------------------------

    def _detect_entity_gaps(self, session: Session, website_id: uuid.UUID) -> list[dict]:
        """
        For each entity, embed its name and search content_chunks.
        If the best cosine similarity < threshold, flag as a gap.
        Uses raw SQL to call pgvector — no re-embedding of pages needed.
        """
        from core.database.models import Entity
        from infrastructure.llm.openai_client import OpenAIClient

        entities = (
            session.query(Entity)
            .filter(
                Entity.website_id == website_id,
                Entity.entity_type.in_(["product", "service", "pain_point", "feature"]),
            )
            .all()
        )

        if not entities:
            return []

        # Embed all entity names in one batch
        embed_client = OpenAIClient()
        entity_names = [e.entity_name for e in entities]
        try:
            embeddings = embed_client.embed_batch(entity_names)
        except Exception as exc:
            logger.warning("Entity embedding failed — skipping entity gap detection", error=str(exc))
            return []

        gaps: list[dict] = []

        for entity, embedding in zip(entities, embeddings):
            vector_literal = "[" + ",".join(str(v) for v in embedding) + "]"

            # Best cosine similarity for this entity across all chunks of this website
            row = session.execute(
                text(
                    """
                    SELECT 1 - (cc.embedding <=> CAST(:vec AS vector)) AS similarity
                    FROM content_chunks cc
                    JOIN pages p ON p.id = cc.page_id
                    WHERE p.website_id = :wid
                      AND cc.embedding IS NOT NULL
                    ORDER BY cc.embedding <=> CAST(:vec AS vector)
                    LIMIT 1
                    """
                ),
                {"vec": vector_literal, "wid": str(website_id)},
            ).fetchone()

            best_sim = row[0] if row else 0.0

            if best_sim < ENTITY_COVERAGE_THRESHOLD:
                # Infer intent / funnel from entity type
                intent, funnel = _entity_to_intent_funnel(entity.entity_type)
                gaps.append(
                    {
                        "topic": entity.entity_type.replace("_", " ").title(),
                        "subtopic": entity.entity_name,
                        "gap_type": GAP_ENTITY,
                        "intent": intent,
                        "funnel_stage": funnel,
                        "priority": "medium",
                        "reason": (
                            f"Entity '{entity.entity_name}' ({entity.entity_type}) "
                            f"has no dedicated page coverage (best match: {best_sim:.2f})."
                        ),
                    }
                )

        return gaps

    # ------------------------------------------------------------------
    # LLM prioritisation
    # ------------------------------------------------------------------

    def _prioritise_gaps(self, raw_gaps: list[dict], business_context: str) -> list[dict]:
        """
        One GPT call to assign final priority and refine reason for all gaps.
        Falls back to raw gaps with default priorities on any LLM failure.
        """
        # Cap at 40 gaps per call to stay within token limits
        batch = raw_gaps[:40]

        prompt = f"""Business context: {business_context}

Content gaps detected ({len(batch)}):
{_format_gaps_for_prompt(batch)}

For each gap, assign a priority (high/medium/low) and write a concise reason
explaining the business impact. Return a JSON array with the same number of items."""

        try:
            result = self.llm.chat_json(prompt, system=PRIORITISE_SYSTEM)
            if isinstance(result, list) and len(result) == len(batch):
                enriched = _merge_llm_priorities(batch, result)
            else:
                logger.warning(
                    "LLM returned unexpected gap count — using defaults",
                    expected=len(batch),
                    got=len(result) if isinstance(result, list) else "non-list",
                )
                enriched = batch
        except Exception as exc:
            logger.warning("Gap prioritisation LLM call failed", error=str(exc))
            enriched = batch

        # Append any gaps beyond the batch limit with default priority
        if len(raw_gaps) > 40:
            enriched.extend(raw_gaps[40:])

        return enriched


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _entity_to_intent_funnel(entity_type: str) -> tuple[str, str]:
    mapping = {
        "product": ("commercial", "MOFU"),
        "service": ("commercial", "MOFU"),
        "pain_point": ("informational", "TOFU"),
        "feature": ("commercial", "MOFU"),
        "technology": ("informational", "TOFU"),
        "competitor": ("commercial", "MOFU"),
        "audience": ("informational", "TOFU"),
        "industry": ("informational", "TOFU"),
        "brand": ("navigational", "TOFU"),
    }
    return mapping.get(entity_type, ("informational", "TOFU"))


def _format_gaps_for_prompt(gaps: list[dict]) -> str:
    lines = []
    for i, g in enumerate(gaps, 1):
        sub = f" / {g['subtopic']}" if g.get("subtopic") else ""
        lines.append(
            f"{i}. [{g['gap_type']}] {g['topic']}{sub} | "
            f"{g['funnel_stage']} | {g['intent']}"
        )
    return "\n".join(lines)


def _merge_llm_priorities(raw: list[dict], llm: list[dict]) -> list[dict]:
    merged = []
    for orig, enriched in zip(raw, llm):
        row = dict(orig)
        if enriched.get("priority") in ("high", "medium", "low"):
            row["priority"] = enriched["priority"]
        if enriched.get("reason"):
            row["reason"] = enriched["reason"]
        # LLM may refine intent / funnel
        if enriched.get("intent") in ("informational", "commercial", "transactional", "navigational"):
            row["intent"] = enriched["intent"]
        if enriched.get("funnel_stage") in ("TOFU", "MOFU", "BOFU"):
            row["funnel_stage"] = enriched["funnel_stage"]
        merged.append(row)
    return merged
