from dataclasses import dataclass, field

from tavily import TavilyClient
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


@dataclass
class SearchResult:
    title: str
    url: str
    content: str
    score: float
    published_date: str | None = None


@dataclass
class SearchResponse:
    query: str
    results: list[SearchResult]
    answer: str | None = None


class TavilySearchTool:
    """
    Web search tool powered by Tavily.

    Provides a clean interface for LLM tool calling with an OpenAI-compatible
    function schema. Use search() for general queries and search_news() for
    time-sensitive industry/news lookups.
    """

    # OpenAI-compatible function schema — pass this directly to tools=[...] in any chat call
    SCHEMA = {
        "type": "function",
        "function": {
            "name": "web_search",
            "description": (
                "Search the web for latest information, news, industry trends, or any topic. "
                "Use topic='news' with a days parameter for time-sensitive queries."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The search query to run.",
                    },
                    "topic": {
                        "type": "string",
                        "enum": ["general", "news"],
                        "description": (
                            "Search category. Use 'news' for latest news and current events, "
                            "'general' for everything else."
                        ),
                    },
                    "days": {
                        "type": "integer",
                        "description": (
                            "Only applicable when topic='news'. "
                            "Number of days back to search (1–30). Defaults to 7."
                        ),
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Number of results to return. Between 1 and 10. Defaults to 5.",
                    },
                },
                "required": ["query"],
            },
        },
    }

    def __init__(self) -> None:
        self._client = TavilyClient(api_key=settings.tavily_api_key)

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(min=1, max=30),
        retry=retry_if_exception_type(Exception),
    )
    def search(
        self,
        query: str,
        search_depth: str = "basic",
        topic: str = "general",
        max_results: int = 5,
        days: int | None = None,
        include_answer: bool = False,
    ) -> SearchResponse:
        """
        Run a web search and return structured results.

        Args:
            query:        The search query.
            search_depth: 'basic' (faster, cheaper) or 'advanced' (deeper crawl).
            topic:        'general' or 'news'.
            max_results:  Number of results (1–10).
            days:         For topic='news' only — how many days back to look.
            include_answer: Ask Tavily to generate a short answer summary over results.

        Returns:
            SearchResponse with a list of SearchResult objects and an optional answer.
        """
        logger.info("tavily_search", query=query, topic=topic, search_depth=search_depth)

        kwargs: dict = {
            "query": query,
            "search_depth": search_depth,
            "topic": topic,
            "max_results": max_results,
            "include_answer": include_answer,
        }
        if days is not None and topic == "news":
            kwargs["days"] = days

        raw = self._client.search(**kwargs)

        results = [
            SearchResult(
                title=r.get("title", ""),
                url=r.get("url", ""),
                content=r.get("content", ""),
                score=r.get("score", 0.0),
                published_date=r.get("published_date"),
            )
            for r in raw.get("results", [])
        ]

        return SearchResponse(
            query=query,
            results=results,
            answer=raw.get("answer"),
        )

    def search_news(
        self,
        query: str,
        days: int = 7,
        max_results: int = 5,
    ) -> SearchResponse:
        """Shortcut for latest-news queries. Uses advanced depth by default."""
        return self.search(
            query=query,
            search_depth="advanced",
            topic="news",
            max_results=max_results,
            days=days,
            include_answer=True,
        )

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(min=1, max=30),
        retry=retry_if_exception_type(Exception),
    )
    def extract(self, urls: list[str], extract_depth: str = "basic") -> list[dict]:
        """
        Extract cleaned full-page content for specific URLs in ONE batched call.

        Used by the competitor-content extraction pass (article-gen Phase 0,
        Step 3) — `search()` returns only snippets, `extract()` returns the full
        cleaned page body for a known set of URLs.

        Returns a list of {url, title, content}; failed URLs are simply omitted.
        Returns [] for empty input.
        """
        if not urls:
            return []
        logger.info("tavily_extract", urls=len(urls), depth=extract_depth)
        raw = self._client.extract(urls=urls, extract_depth=extract_depth)
        out: list[dict] = []
        for r in raw.get("results", []) or []:
            out.append({
                "url": r.get("url", ""),
                "title": r.get("title", ""),
                "content": r.get("raw_content") or "",
            })
        return out

    def format_for_llm(self, response: SearchResponse) -> str:
        """
        Format a SearchResponse into a clean string ready to inject into an LLM prompt.

        Each result includes its index, title, URL, and content snippet.
        """
        if not response.results:
            return f"No results found for query: {response.query}"

        lines: list[str] = [f"Search results for: {response.query}\n"]

        if response.answer:
            lines.append(f"Summary: {response.answer}\n")

        for i, result in enumerate(response.results, start=1):
            lines.append(f"[{i}] {result.title}")
            lines.append(f"    URL: {result.url}")
            if result.published_date:
                lines.append(f"    Published: {result.published_date}")
            lines.append(f"    {result.content}")
            lines.append("")

        return "\n".join(lines)