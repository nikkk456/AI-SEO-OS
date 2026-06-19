"""
Query panel builder — the questions we ask AI engines every run.

The panel is the measurement instrument, so it must stay STABLE across runs
(otherwise the trend compares different questions). It is built once from the
business profile + Topic Registry and persisted in ai_visibility_queries;
later runs reuse it. `rebuild=True` retires the old panel and builds afresh.

Panel composition (capped at settings.ai_visibility_max_queries):
  brand_probe (2, no LLM)  — "What is {brand}?" style. Directly answers the
                             founder question "does AI even know my brand?"
  llm (the rest, ONE call) — natural questions a buyer would ask an AI
                             assistant, generated from the business profile +
                             top validated topics. Mix of category ("best X"),
                             informational, and comparison queries.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

BRAND = "brand"
CATEGORY = "category"
INFORMATIONAL = "informational"
COMPARISON = "comparison"

_VALID_CATEGORIES = {BRAND, CATEGORY, INFORMATIONAL, COMPARISON}

_SYSTEM = """You design query panels for AI-visibility tracking (AEO/GEO).
Given a business profile, produce the questions REAL BUYERS of this business
type would ask an AI assistant (ChatGPT, Perplexity, Gemini). These are the
queries where being cited wins customers.

Rules:
- Natural spoken questions or short search phrases — what a user actually types.
- NEVER mention the brand itself in category/informational/comparison queries
  (we are testing whether AI surfaces the brand UNPROMPTED).
- category: buying-intent discovery queries ("best X", "top X for Y", "X with free plan").
- informational: how-to / what-is questions in the business's topic space.
- comparison: "X vs Y" or "alternatives to <known competitor>" queries.
- Each query must be answerable by web search today (no hypotheticals).

Return ONLY this JSON shape:
{
  "queries": [
    {"query": "best free cricket scoring app", "category": "category"}
  ]
}"""


def brand_name_from_domain(domain: str) -> str:
    """'www.cricfight.com' → 'cricfight' — the token engines would name."""
    host = (domain or "").lower().strip()
    if host.startswith("www."):
        host = host[4:]
    return host.split(".")[0] if host else ""


class QueryPanelBuilder:
    def __init__(self, db: Session, website_id: uuid.UUID, client: OpenAIClient | None = None):
        self.db = db
        self.website_id = website_id
        self._client = client or OpenAIClient()

    def get_or_build(self, rebuild: bool = False) -> list:
        """Return the active panel, building (and persisting) it if absent."""
        from core.database.models import AIVisibilityQuery

        existing = (
            self.db.query(AIVisibilityQuery)
            .filter(
                AIVisibilityQuery.website_id == self.website_id,
                AIVisibilityQuery.is_active.is_(True),
            )
            .order_by(AIVisibilityQuery.created_at)
            .all()
        )
        if existing and not rebuild:
            return existing
        if existing:
            for q in existing:
                q.is_active = False
            self.db.flush()

        panel = self._build_panel()
        rows = [
            AIVisibilityQuery(
                website_id=self.website_id,
                query_text=p["query"],
                category=p["category"],
                source=p["source"],
            )
            for p in panel
        ]
        self.db.add_all(rows)
        self.db.commit()
        logger.info(
            "ai_visibility_panel_built",
            website_id=str(self.website_id),
            queries=len(rows),
            rebuilt=bool(existing),
        )
        return rows

    # ------------------------------------------------------------------

    def _build_panel(self) -> list[dict]:
        from core.database.models import BusinessUnderstanding, Topic, Website

        website = self.db.get(Website, self.website_id)
        bu = (
            self.db.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == self.website_id)
            .first()
        )
        brand = brand_name_from_domain(website.domain if website else "")

        panel: list[dict] = []
        seen: set[str] = set()

        def _add(query: str, category: str, source: str) -> None:
            key = " ".join(query.lower().split())
            if not key or key in seen:
                return
            seen.add(key)
            panel.append({"query": query.strip(), "category": category, "source": source})

        # Brand probes — fixed, no LLM. These answer "does AI know us at all?"
        if brand:
            _add(f"What is {brand}?", BRAND, "brand_probe")
            _add(f"Is {brand} good? What do people say about it?", BRAND, "brand_probe")

        # Top validated topics give the LLM real, business-fit subject matter.
        topics = (
            self.db.query(Topic.canonical_name, Topic.name, Topic.gap_tier)
            .filter(Topic.website_id == self.website_id)
            .filter(Topic.gap_tier.in_(["brief", "reserve"]))
            .order_by(Topic.gap_rank)
            .limit(12)
            .all()
        )
        if not topics:
            topics = (
                self.db.query(Topic.canonical_name, Topic.name, Topic.gap_tier)
                .filter(Topic.website_id == self.website_id)
                .limit(12)
                .all()
            )
        topic_names = [t.canonical_name or t.name for t in topics if (t.canonical_name or t.name)]

        budget = max(settings.ai_visibility_max_queries - len(panel), 6)
        try:
            generated = self._generate_llm_queries(bu, topic_names, brand, budget)
        except Exception as exc:
            logger.warning(
                "ai_visibility_panel_llm_failed",
                website_id=str(self.website_id),
                error=str(exc),
            )
            generated = []

        for g in generated:
            if len(panel) >= settings.ai_visibility_max_queries:
                break
            _add(g["query"], g["category"], "llm")

        # LLM failure fallback: panel still works from raw profile patterns.
        if len(panel) <= 2:
            for q in (getattr(bu, "ai_search_query_types", None) or [])[:8]:
                if isinstance(q, str) and q.strip():
                    _add(q, INFORMATIONAL, "business_profile")
            for name in topic_names[:6]:
                _add(f"best {name}", CATEGORY, "topic")

        return panel[: settings.ai_visibility_max_queries]

    def _generate_llm_queries(self, bu, topic_names: list[str], brand: str, count: int) -> list[dict]:
        competitors = []
        for c in (getattr(bu, "competitors", None) or [])[:5]:
            if isinstance(c, dict) and c.get("name"):
                competitors.append(c["name"])

        profile_lines = [
            f"Brand (do NOT include in non-brand queries): {brand or 'unknown'}",
            f"Business model: {getattr(bu, 'business_model', None) or 'unknown'}",
            f"Target audience: {getattr(bu, 'target_audience', None) or 'unknown'}",
        ]
        if getattr(bu, "ai_search_query_types", None):
            profile_lines.append(
                "Industry query patterns that trigger AI answers: "
                + "; ".join(str(q) for q in bu.ai_search_query_types[:6])
            )
        if competitors:
            profile_lines.append("Known competitors: " + ", ".join(competitors))
        if topic_names:
            profile_lines.append("Validated topics this business should own: " + "; ".join(topic_names))

        prompt = (
            "Business profile:\n" + "\n".join(profile_lines) + "\n\n"
            f"Generate exactly {count} queries: roughly 40% category, 40% informational, "
            f"20% comparison. Return the JSON shape from the system prompt."
        )

        parsed = self._client.chat_json(
            prompt,
            system=_SYSTEM,
            model=settings.model_structured,
            temperature=0.3,
            max_tokens=1200,
        )
        out: list[dict] = []
        for item in parsed.get("queries") or []:
            if not isinstance(item, dict):
                continue
            query = str(item.get("query", "")).strip()
            category = str(item.get("category", "")).strip().lower()
            if not query or category not in _VALID_CATEGORIES or category == BRAND:
                continue
            # Guard the unprompted-discovery rule even if the LLM slips.
            if brand and brand.lower() in query.lower():
                continue
            out.append({"query": query[:300], "category": category})
        return out
