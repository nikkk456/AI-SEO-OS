"""
Pre-Generation Checks — Phase 1 of the business-asset article pipeline.

Three gates that run immediately before article generation begins. They are
gates, not suggestions: a failed gate stops generation rather than producing a
wasteful or duplicate article.

  Check 1 — Article-level semantic dedup. Embed the topic's subject and compare
            (cosine) against the subjects of articles already generated for this
            website. Over threshold => block (likely duplicate). Distinct from the
            registry's topic-level dedup: this catches two *different* topics that
            would yield near-identical articles.
  Check 2 — Zombie-draft sweep. A draft stuck in status="generating" older than
            ZOMBIE_AGE_MINUTES is a dead record; clear it so generation can
            restart. A recent "generating" draft is still live — do NOT restart
            it (avoids double-generation). Used by the API create path.
  Check 3 — Content-type confirmation. A gap-originated draft must carry a valid
            content_type from Phase 0 (the rulebook gate). Missing/invalid =>
            block for review. NEVER default to blog.

Blocks are surfaced as status="failed" with a "BLOCKED: ..." error_message so the
existing draft UI shows the reason + retry without needing a new status yet (a
dedicated review status + UI is Phase-5 work).
"""

from __future__ import annotations

import math
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from core.database.models import ArticleDraft, ContentPlan, Topic
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient
from modules.content_generation.content_type_rulebook import is_valid_type

logger = get_logger(__name__)

# A draft "generating" for longer than this is treated as a dead/zombie record.
ZOMBIE_AGE_MINUTES = 5
# Article-level near-duplicate threshold. Higher than the registry's topic-level
# 0.82 — at article scope we only block genuinely redundant pieces. Hypothesis,
# calibrate on real near-duplicate pairs.
DUP_THRESHOLD = 0.92


def is_zombie(draft: ArticleDraft, now: datetime | None = None) -> bool:
    """True if the draft is stuck mid-generation past the zombie age."""
    if draft is None or draft.status != "generating":
        return False
    created = draft.created_at
    if created is None:
        return False
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    now = now or datetime.now(timezone.utc)
    return (now - created) > timedelta(minutes=ZOMBIE_AGE_MINUTES)


class PreGenerationChecks:
    def __init__(self, db: Session, website_id: uuid.UUID, client: OpenAIClient | None = None) -> None:
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()

    def run(self, draft: ArticleDraft, topic: Topic | None, subject: str) -> tuple[bool, str | None]:
        """
        Run Checks 3 + 1 for a draft about to generate.
        Returns (ok, block_reason). ok=False means do not generate.
        (Check 2 / zombie is handled at the API create path, not here.)
        """
        # Check 3 — content-type confirmation (only for gap-originated drafts,
        # which are the ones that went through Phase 0 and must carry a type).
        is_gap = topic is not None and bool(topic.content_brief)
        if is_gap:
            content_type = (topic.content_brief or {}).get("content_type")
            if not is_valid_type(content_type):
                reason = "content type not classified (Phase 0) — needs review; not defaulting to blog"
                logger.warning("pregen_block_no_content_type", topic=subject, content_type=content_type)
                return False, reason

        # Check 1 — article-level semantic dedup.
        dup, matched, sim = self._duplicate(draft, subject)
        if dup:
            reason = f"near-duplicate of existing article '{matched}' (similarity {sim:.2f})"
            logger.warning("pregen_block_duplicate", subject=subject, matched=matched, similarity=sim)
            return False, reason

        return True, None

    # ------------------------------------------------------------------
    def _duplicate(self, draft: ArticleDraft, subject: str) -> tuple[bool, str | None, float]:
        subject = (subject or "").strip()
        if not subject:
            return False, None, 0.0

        rows = (
            self.db.query(
                ContentPlan.content_title,
                ContentPlan.target_keyword,
            )
            .join(ArticleDraft, ArticleDraft.content_plan_id == ContentPlan.id)
            .filter(
                ArticleDraft.website_id == self.website_id,
                ArticleDraft.status == "ready",
                ArticleDraft.content_plan_id != draft.content_plan_id,
            )
            .all()
        )
        existing = [(r.target_keyword or r.content_title or "").strip() for r in rows]
        existing = [e for e in existing if e]
        if not existing:
            return False, None, 0.0

        vecs = self._client.embed([subject] + existing)
        svec, evecs = vecs[0], vecs[1:]
        best_sim = 0.0
        best_match = None
        for text, v in zip(existing, evecs):
            sim = _cosine(svec, v)
            if sim > best_sim:
                best_sim, best_match = sim, text
        return (best_sim >= DUP_THRESHOLD), best_match, best_sim


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(float(x) * float(y) for x, y in zip(a, b))
    na = math.sqrt(sum(float(x) * float(x) for x in a))
    nb = math.sqrt(sum(float(y) * float(y) for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)
