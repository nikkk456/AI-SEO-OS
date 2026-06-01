"""
Zero-Click Risk Map (spec Module 12.1) — Phase 2.

For each crawled page, classify the risk that a Google AI Overview / ChatGPT /
Perplexity answer will satisfy the user *without* sending a click to the site.

This is a per-page batched classification using the cheapest model tier
(gpt-4.1-nano). Pages are batched to amortize the system prompt — one API call
classifies up to BATCH_SIZE pages.

Output per page:
  - zero_click_risk:        "high" | "medium" | "low"
  - zero_click_reasoning:   short human-readable reason (≤ 1 sentence)
  - zero_click_query_type:  "factual" | "definition" | "list" | "tutorial" |
                            "comparison" | "transactional" | "navigational"
"""

from __future__ import annotations

import json
from typing import Iterable

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)


# Pages per API call. With 12 pages × ~80 tokens of context each + 800 token cap
# the response sits comfortably below the gpt-4.1-nano output budget.
BATCH_SIZE = 12

ALLOWED_RISK = {"high", "medium", "low"}
ALLOWED_QUERY_TYPES = {
    "factual", "definition", "list", "tutorial",
    "comparison", "transactional", "navigational",
}

SYSTEM_PROMPT = """You classify web pages by their risk of losing organic traffic to AI-generated answers (Google AI Overviews, ChatGPT, Perplexity).

For each page you receive, output:
- zero_click_risk: "high" if an AI summary likely satisfies the query without a click; "medium" if AI gives a partial answer; "low" if the user must visit the page.
- query_type: "factual" (single fact), "definition" (what is X), "list" (top N), "tutorial" (how to), "comparison" (X vs Y), "transactional" (buy/sign up), "navigational" (find a brand/page).
- reasoning: one short sentence (≤ 20 words) explaining the risk level.

High-risk signals: factual lookups, simple definitions, short list articles, generic how-tos.
Low-risk signals: transactional pages (pricing, checkout, signup), brand-navigational pages, deep proprietary content, product configurators.

Respond ONLY with JSON in this exact shape:
{"results": [{"page_id": "<id>", "zero_click_risk": "high|medium|low", "query_type": "...", "reasoning": "..."}]}"""


class ZeroClickClassifier:
    """Batched per-page zero-click risk classifier (gpt-4.1-nano)."""

    def __init__(self, client: OpenAIClient | None = None):
        self.client = client or OpenAIClient()
        self.model = settings.model_classification
        self.max_tokens = settings.openai_max_tokens_classification_batch

    def classify_pages(self, pages: list[dict]) -> dict[str, dict]:
        """
        Classify a list of pages.

        Args:
            pages: list of dicts with keys: page_id, url, title, page_classification,
                   meta_description, first_paragraph_text, word_count.

        Returns:
            {page_id: {zero_click_risk, zero_click_reasoning, zero_click_query_type}}
        """
        if not pages:
            return {}

        out: dict[str, dict] = {}
        for batch in _chunked(pages, BATCH_SIZE):
            try:
                results = self._classify_batch(batch)
            except Exception as exc:
                logger.warning(
                    "zero_click_batch_failed",
                    batch_size=len(batch),
                    error=str(exc),
                )
                continue
            for r in results:
                pid = r.get("page_id")
                if pid:
                    out[pid] = r
        return out

    def _classify_batch(self, batch: list[dict]) -> list[dict]:
        compact = [
            {
                "page_id": p["page_id"],
                "url": p.get("url", ""),
                "title": (p.get("title") or "")[:160],
                "classification": p.get("page_classification") or "unknown",
                "meta": (p.get("meta_description") or "")[:200],
                "first_para": (p.get("first_paragraph_text") or "")[:240],
                "word_count": p.get("word_count") or 0,
            }
            for p in batch
        ]
        prompt = (
            "Classify each of the following pages.\n\n"
            f"Pages:\n{json.dumps(compact, ensure_ascii=False)}\n\n"
            "Return JSON: {\"results\": [...]} with one entry per page_id."
        )
        data = self.client.chat_json(
            prompt=prompt,
            system=SYSTEM_PROMPT,
            temperature=0.0,
            model=self.model,
            max_tokens=self.max_tokens,
        )

        raw = data.get("results", []) if isinstance(data, dict) else []
        cleaned: list[dict] = []
        for item in raw:
            if not isinstance(item, dict):
                continue
            risk = (item.get("zero_click_risk") or "").strip().lower()
            qtype = (item.get("query_type") or "").strip().lower()
            if risk not in ALLOWED_RISK:
                risk = "medium"
            if qtype not in ALLOWED_QUERY_TYPES:
                qtype = "factual"
            cleaned.append({
                "page_id": item.get("page_id"),
                "zero_click_risk": risk,
                "zero_click_query_type": qtype,
                "zero_click_reasoning": (item.get("reasoning") or "")[:240],
            })
        return cleaned


def _chunked(items: list, size: int) -> Iterable[list]:
    for i in range(0, len(items), size):
        yield items[i:i + size]
