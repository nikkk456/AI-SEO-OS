"""
Citability Fix Instructions (spec Module 5.2) — Phase 2.

For each low-citability page, generate concrete page-level rewrite instructions
with gpt-4.1-mini (structured tier). Batched 3 pages per API call to control
cost while still letting the model see enough context per page.

Output per page (keyed by page_id):
  - fix_priority      : "critical" | "high" | "medium"
  - estimated_lift    : integer points gained if all fixes applied
  - fixes             : list of {
                          area          : "answer_first" | "schema" | "headings" |
                                          "author" | "freshness" | "authority_links" |
                                          "meta_desc" | "original_data" | "structure",
                          title         : short label,
                          instruction   : 1-3 sentence concrete step,
                          example       : sample text/markup the owner can adapt
                        }

The module filters by score: only pages below the configurable threshold are
sent to the LLM. The site owner sees the highest-impact pages first.
"""

from __future__ import annotations

import json
from typing import Iterable

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)


# Send 3 pages per API call to fit comfortably under the 2500-token output cap.
BATCH_SIZE = 3

# Only pages scoring below this get a fix plan (focus on what matters).
DEFAULT_SCORE_THRESHOLD = 70

# Hard cap on how many pages we'll fix per site so we don't burn budget.
DEFAULT_MAX_PAGES = 12

ALLOWED_PRIORITY = {"critical", "high", "medium"}
ALLOWED_AREAS = {
    "answer_first", "schema", "headings", "author", "freshness",
    "authority_links", "meta_desc", "original_data", "structure", "comparison",
}

SYSTEM_PROMPT = """You are an expert AI-search optimization editor. You will be given multiple low-citability web pages, each with its current citability breakdown (which 0-point areas need work).

For each page, generate concrete, site-specific fix instructions to raise its citability for AI search engines (Google AI Overviews, ChatGPT, Perplexity).

Rules:
0. RESPECT THE PAGE PROFILE. Each page has a `profile` (informational/commercial/navigational/transactional). The `score_breakdown` ALREADY contains only the signals that matter for that page type. NEVER suggest a fix for a signal that is not in the breakdown — e.g. do NOT tell a navigational/download landing page to add an FAQ, an author byline, or Article/HowTo schema. Only fix what is actually being scored.
1. Only target the AREAS where the page scored 0 or below max points — do NOT suggest fixes for areas that are already passing.
2. Each fix MUST be a concrete editorial step, not generic advice. E.g. bad: "Add an answer". Good: "Rewrite the first paragraph to directly answer 'How do I track cricket scores?' in 30-40 words, leading with the answer, no preamble."
3. For each fix, include a short EXAMPLE (sample sentence, heading text, or markup snippet) the editor can copy-paste and adapt.
4. fix_priority: "critical" if current score < 30, "high" if 30-54, "medium" otherwise.
5. estimated_lift: realistic integer points across all your suggested fixes (sum of impact).
6. area must be ONE of: answer_first, schema, headings, author, freshness, authority_links, meta_desc, original_data, structure, comparison.

Output ONLY JSON in this shape:
{
  "pages": [
    {
      "page_id": "<id>",
      "fix_priority": "critical|high|medium",
      "estimated_lift": <int>,
      "fixes": [
        {
          "area": "...",
          "title": "<≤ 8 words>",
          "instruction": "<1-3 sentences, page-specific>",
          "example": "<concrete sample text or markup>"
        }
      ]
    }
  ]
}"""


class CitabilityFixer:
    """Generate per-page citability fix instructions (batched gpt-4.1-mini)."""

    def __init__(self, client: OpenAIClient | None = None):
        self.client = client or OpenAIClient()
        self.model = settings.model_structured
        self.max_tokens = settings.openai_max_tokens_citability_batch

    def generate_fixes(
        self,
        pages: list[dict],
        score_threshold: int = DEFAULT_SCORE_THRESHOLD,
        max_pages: int = DEFAULT_MAX_PAGES,
    ) -> dict[str, dict]:
        """
        Args:
            pages: list of dicts (one per page) — see _build_page_block for keys.
            score_threshold: only pages with citability_score below this get fixes.
            max_pages: hard cap, lowest scorers first.

        Returns:
            {page_id: {fix_priority, estimated_lift, fixes}}
        """
        # Filter + rank: lowest score first
        eligible = [
            p for p in pages
            if (p.get("citability_score") or 0) < score_threshold
        ]
        eligible.sort(key=lambda p: p.get("citability_score") or 0)
        eligible = eligible[:max_pages]

        if not eligible:
            return {}

        out: dict[str, dict] = {}
        for batch in _chunked(eligible, BATCH_SIZE):
            try:
                results = self._fix_batch(batch)
            except Exception as exc:
                logger.warning(
                    "citability_fix_batch_failed",
                    batch_size=len(batch),
                    error=str(exc),
                )
                continue
            for r in results:
                pid = r.get("page_id")
                if pid:
                    out[pid] = r
        return out

    def _fix_batch(self, batch: list[dict]) -> list[dict]:
        compact = [_build_page_block(p) for p in batch]
        prompt = (
            "Generate fix plans for each of the following pages.\n\n"
            f"Pages:\n{json.dumps(compact, ensure_ascii=False)}\n\n"
            "Return JSON with the shape specified."
        )
        data = self.client.chat_json(
            prompt=prompt,
            system=SYSTEM_PROMPT,
            temperature=0.2,
            model=self.model,
            max_tokens=self.max_tokens,
        )
        raw = data.get("pages", []) if isinstance(data, dict) else []
        cleaned: list[dict] = []
        for item in raw:
            if not isinstance(item, dict):
                continue
            priority = (item.get("fix_priority") or "").strip().lower()
            if priority not in ALLOWED_PRIORITY:
                priority = "high"
            try:
                lift = int(item.get("estimated_lift") or 0)
            except (TypeError, ValueError):
                lift = 0
            fixes_raw = item.get("fixes") or []
            fixes_clean: list[dict] = []
            if isinstance(fixes_raw, list):
                for f in fixes_raw:
                    if not isinstance(f, dict):
                        continue
                    area = (f.get("area") or "").strip().lower()
                    if area not in ALLOWED_AREAS:
                        continue
                    fixes_clean.append({
                        "area": area,
                        "title": (f.get("title") or "")[:80],
                        "instruction": (f.get("instruction") or "")[:600],
                        "example": (f.get("example") or "")[:600],
                    })
            cleaned.append({
                "page_id": item.get("page_id"),
                "fix_priority": priority,
                "estimated_lift": max(0, min(lift, 100)),
                "fixes": fixes_clean,
            })
        return cleaned


def _build_page_block(p: dict) -> dict:
    """Compact per-page input for the LLM — only what's needed to choose fixes."""
    return {
        "page_id": p.get("page_id"),
        "url": p.get("url", ""),
        "title": (p.get("title") or "")[:160],
        "classification": p.get("page_classification") or "unknown",
        "profile": p.get("citability_profile") or "informational",
        "word_count": p.get("word_count") or 0,
        "current_score": p.get("citability_score") or 0,
        "score_breakdown": p.get("citability_breakdown") or {},
        "first_paragraph": (p.get("first_paragraph_text") or "")[:300],
        "meta_description": (p.get("meta_description") or "")[:200],
        "has_faq_schema": bool(p.get("has_faq_schema")),
        "has_article_schema": bool(p.get("has_article_schema")),
        "has_author_byline": bool(p.get("has_author_byline")),
        "question_headings_count": p.get("question_headings_count") or 0,
        "outbound_authority_links": p.get("outbound_authority_links") or 0,
    }


def _chunked(items: list, size: int) -> Iterable[list]:
    for i in range(0, len(items), size):
        yield items[i:i + size]
