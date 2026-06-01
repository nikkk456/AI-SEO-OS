"""
Topical Authority Zone Matrix (spec Module 4) — Phase 3 AEO/GEO.

For every topic cluster (TopicalAuthorityScore row), classify into one of four
zones based on site coverage × AI search behaviour:

  A — high coverage, AI cites this site   → optimise for citation (winning)
  B — high coverage, AI answers itself    → add unique data to protect clicks
  C — low coverage,  AI answers itself    → skip or rebuild with unique angle
  D — low coverage,  AI cannot fully answer → build content fast — high opportunity

Model: gpt-4.1-mini (structured tier)
Batching: 10 clusters per LLM call (spec Rule 4)
"""
from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)


_SYSTEM = """You are an expert in AEO/GEO (AI search optimisation).
You decide how a website should respond to AI Overviews / ChatGPT / Perplexity citing
or answering queries in its topic clusters.

You will receive a batch of topic clusters from one website. For EACH cluster,
return a JSON object classifying it into Zone A, B, C, or D.

Zone definitions:
- A — site has HIGH coverage AND queries in this cluster tend to be ones AI
      CITES external sources for (definitions, how-tos, comparisons that need authority).
      Strategy: optimise existing pages further for citation (FAQ schema, answer-first format).
- B — site has HIGH coverage BUT queries in this cluster get FULLY answered by AI
      Overviews (factual lookups, quick definitions). Existing pages may lose clicks.
      Strategy: add unique data / original research / opinion to protect clicks.
- C — site has LOW coverage AND queries get fully answered by AI itself.
      Building generic content here is wasted effort.
      Strategy: skip, or rebuild with a unique angle only this site can provide.
- D — site has LOW coverage BUT queries in this cluster are ones AI CANNOT fully
      answer (specific comparisons, brand-specific, local, pricing, hands-on tutorials).
      Strategy: build content fast — this is the highest-leverage zone.

Return ONLY this exact JSON shape (wrap the array under the key "clusters"):
{
  "clusters": [
    {
      "topic_name": "exact name from input",
      "zone": "A | B | C | D",
      "zone_reason": "ONE sentence — why this cluster lands in this zone (reference industry/queries)",
      "citability_potential": "high | medium | low",
      "action_priority": 1,
      "recommended_format": "short suggestion — e.g. 'FAQ + how-to', 'data-driven comparison', 'case study'"
    }
  ]
}
The "clusters" array MUST have the same length and order as the input list.

Rules:
- action_priority is 1 (most urgent) to 5 (least). Zone D high-citability = priority 1.
  Zone A pages already winning = priority 4 or 5.
- citability_potential is your honest read of whether AI engines would cite content in this cluster.
- recommended_format MUST be 2-6 words, actionable."""


def _extract_list(parsed) -> list:
    """
    OpenAI JSON mode requires the response to be an object, not an array.
    The model may wrap the array under any key — find the first list value.
    """
    if isinstance(parsed, list):
        return parsed
    if isinstance(parsed, dict):
        # Common wrapper keys first
        for k in ("clusters", "results", "items", "data", "topics", "classifications", "zones"):
            v = parsed.get(k)
            if isinstance(v, list):
                return v
        # Fallback — first list value found at the top level
        for v in parsed.values():
            if isinstance(v, list):
                return v
    return []


def _zone_letter(value: str) -> str:
    """Normalize zone to A/B/C/D; default 'D' if invalid."""
    v = (value or "").strip().upper()
    return v if v in {"A", "B", "C", "D"} else "D"


def _potential(value: str) -> str:
    v = (value or "").strip().lower()
    return v if v in {"high", "medium", "low"} else "medium"


def _priority(value) -> int:
    try:
        n = int(value)
    except (TypeError, ValueError):
        return 3
    return min(max(n, 1), 5)


class ZoneClassifier:
    """Classifies topic clusters into Zone A/B/C/D — batched, structured-tier model."""

    BATCH_SIZE = 10

    def __init__(self):
        self.client = OpenAIClient()

    def classify(
        self,
        clusters: list[dict],
        *,
        business_model: str | None,
        industry_vertical: str | None,
        entity_type: str | None,
        ai_search_query_types: list[str] | None,
        ai_protected_query_types: list[str] | None,
    ) -> dict[str, dict]:
        """
        Classify a list of topic clusters into zones.

        Args:
            clusters: list of dicts with at least:
                topic_name (str), coverage_score (float 0-100),
                page_count (int), sample_page_titles (list[str])

        Returns:
            Dict keyed by topic_name → {zone, zone_reason, citability_potential,
                                        action_priority, recommended_format}.
            Clusters that fail classification are absent from the dict (caller
            should fall back to leaving columns NULL for those rows).
        """
        if not clusters:
            return {}

        industry_block = self._industry_context(
            business_model, industry_vertical, entity_type,
            ai_search_query_types, ai_protected_query_types,
        )

        out: dict[str, dict] = {}
        for start in range(0, len(clusters), self.BATCH_SIZE):
            batch = clusters[start:start + self.BATCH_SIZE]
            batch_out = self._classify_batch(batch, industry_block)
            for row in batch_out:
                name = row.get("topic_name")
                if name:
                    out[name] = row

        logger.info(
            "Zone classification complete",
            total_clusters=len(clusters),
            classified=len(out),
            batches=(len(clusters) + self.BATCH_SIZE - 1) // self.BATCH_SIZE,
            model=settings.model_structured,
        )
        return out

    # ------------------------------------------------------------------

    def _industry_context(
        self,
        business_model: str | None,
        industry_vertical: str | None,
        entity_type: str | None,
        ai_search_query_types: list[str] | None,
        ai_protected_query_types: list[str] | None,
    ) -> str:
        lines = [
            f"Business model: {business_model or 'unknown'}",
            f"Industry: {industry_vertical or 'unknown'}",
            f"Schema.org entity type: {entity_type or 'unknown'}",
        ]
        if ai_search_query_types:
            lines.append(
                "Query patterns that TRIGGER AI Overviews in this industry:\n"
                + "\n".join(f"  - {q}" for q in ai_search_query_types[:6])
            )
        if ai_protected_query_types:
            lines.append(
                "Query patterns where AI does NOT fully answer (click-safe):\n"
                + "\n".join(f"  - {q}" for q in ai_protected_query_types[:6])
            )
        return "\n".join(lines)

    def _classify_batch(self, batch: list[dict], industry_block: str) -> list[dict]:
        clusters_block = "\n\n".join(
            f"{i + 1}. \"{c.get('topic_name', '')}\"\n"
            f"   coverage_score: {c.get('coverage_score', 0)}/100\n"
            f"   page_count: {c.get('page_count', 0)}\n"
            f"   sample_page_titles: "
            + (", ".join(f"\"{t}\"" for t in (c.get('sample_page_titles') or [])[:5])
               or "(none)")
            for i, c in enumerate(batch)
        )
        prompt = (
            f"Industry context:\n{industry_block}\n\n"
            f"Topic clusters to classify ({len(batch)}):\n{clusters_block}\n\n"
            "Return a JSON array of length "
            f"{len(batch)} (one object per cluster, same order)."
        )

        try:
            raw = self.client.chat(
                prompt,
                system=_SYSTEM,
                model=settings.model_structured,
                temperature=0.1,
                json_mode=True,
                max_tokens=settings.openai_max_tokens_topical,
            )
            import json
            parsed = json.loads(raw)
            items = _extract_list(parsed)
            if not items:
                logger.warning(
                    "Zone classification: no list found in response",
                    response_keys=list(parsed.keys()) if isinstance(parsed, dict) else "non-dict",
                    response_preview=str(parsed)[:300],
                )
        except Exception as exc:
            logger.warning("Zone classification batch failed", error=str(exc), batch_size=len(batch))
            return []

        # Coerce types
        cleaned: list[dict] = []
        for r in items:
            if not isinstance(r, dict):
                continue
            name = r.get("topic_name")
            if not name:
                continue
            cleaned.append({
                "topic_name": str(name)[:256],
                "zone": _zone_letter(r.get("zone")),
                "zone_reason": str(r.get("zone_reason", ""))[:600],
                "citability_potential": _potential(r.get("citability_potential")),
                "action_priority": _priority(r.get("action_priority")),
                "recommended_format": str(r.get("recommended_format", ""))[:120],
            })
        return cleaned
