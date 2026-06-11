"""
Comparison Researcher — competitor fact sheets for named head-to-head pieces.

When the strategy plans an explicit comparison ("Cricfight vs CricHeroes vs
STUMPS"), the writer needs REAL facts about each rival — features, pricing,
limitations — or the "comparison" degenerates into a generic category roundup.

For each named rival this module runs one Tavily search (the rival's product
pages, app-store listings, reviews) and one model_structured pass that distils
the results into a fact sheet. Same evidence discipline as live statistics:
every fact sheet carries the source URLs it came from; if the search yields
nothing solid, the rival gets a minimal sheet and the writer is told to compare
only on what is known — never to invent rival capabilities or weaknesses.

Best-effort by design: a failed rival lookup degrades to a name-only sheet; it
never blocks generation.
"""

from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

MAX_RIVALS = 4
MAX_RESULTS_PER_RIVAL = 5
CONTENT_CHAR_CAP = 1200

_FACTS_SYSTEM = """You distil search results about a software product into a factual
competitor sheet for an honest comparison article. Report ONLY what the results
actually say — never infer, never exaggerate, never invent weaknesses.

Return STRICT JSON:
{
  "overview": "1-2 sentence neutral description of what the product is",
  "key_features": ["specific features the results mention", ...],
  "pricing": "what the results say about pricing/free tier, or 'unknown'",
  "strengths": ["things the results praise or that are clearly strong", ...],
  "limitations": ["limitations/complaints the results EXPLICITLY mention", ...],
  "source_urls": ["the EXACT result URLs these facts came from"]
}
Caps: 8 features, 4 strengths, 4 limitations. If the results say nothing about a
field, return an empty list or 'unknown' — do not fill gaps from prior knowledge."""


class ComparisonResearcher:
    def __init__(self, client: OpenAIClient | None = None, tavily=None) -> None:
        self._client = client or OpenAIClient()
        self._tavily = tavily

    def _tavily_tool(self):
        if self._tavily is None:
            from tools.web_search.tavily import TavilySearchTool
            self._tavily = TavilySearchTool()
        return self._tavily

    def research(self, rivals: list[str], keyword: str) -> list[dict]:
        """One fact sheet per named rival. Never raises."""
        sheets: list[dict] = []
        for name in (rivals or [])[:MAX_RIVALS]:
            try:
                sheets.append(self._research_one(name, keyword))
            except Exception as exc:
                logger.warning("comparison_research_failed", rival=name, error=str(exc))
                sheets.append({"name": name, "overview": "", "key_features": [],
                               "pricing": "unknown", "strengths": [], "limitations": [],
                               "source_urls": []})
        return sheets

    def _research_one(self, name: str, keyword: str) -> dict:
        resp = self._tavily_tool().search(
            f"{name} {keyword} features pricing review",
            search_depth="basic",
            max_results=MAX_RESULTS_PER_RIVAL,
        )
        results = [r for r in resp.results if (r.content or "").strip()]
        if not results:
            return {"name": name, "overview": "", "key_features": [], "pricing": "unknown",
                    "strengths": [], "limitations": [], "source_urls": []}

        valid_urls = {r.url for r in results}
        blocks = [
            f"[{i}] URL: {r.url}\n{r.title}\n{(r.content or '')[:CONTENT_CHAR_CAP]}"
            for i, r in enumerate(results, 1)
        ]
        prompt = (
            f"Product to profile: {name}\n"
            f"Comparison context (keyword): {keyword}\n\n"
            "Search results:\n\n" + "\n\n".join(blocks)
        )
        data = self._client.chat_json(prompt, system=_FACTS_SYSTEM, model=settings.model_structured)

        sheet = {
            "name": name,
            "overview": (data.get("overview") or "").strip(),
            "key_features": [str(f).strip() for f in (data.get("key_features") or []) if str(f).strip()][:8],
            "pricing": (data.get("pricing") or "unknown").strip(),
            "strengths": [str(s).strip() for s in (data.get("strengths") or []) if str(s).strip()][:4],
            "limitations": [str(s).strip() for s in (data.get("limitations") or []) if str(s).strip()][:4],
            # Evidence discipline: keep only URLs that are REAL result URLs.
            "source_urls": [u for u in (data.get("source_urls") or []) if u in valid_urls][:4],
        }
        logger.info(
            "comparison_rival_profiled",
            rival=name, features=len(sheet["key_features"]),
            sources=len(sheet["source_urls"]),
        )
        return sheet
