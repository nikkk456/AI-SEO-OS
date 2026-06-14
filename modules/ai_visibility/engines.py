"""
Answer-engine adapters for the AI Visibility tracker.

Each adapter answers one question through a real AI answer engine and returns
the answer text plus the ORDERED citation list — the evidence the dashboard
shows. Adapters are optional: `available()` gates on configured keys, and the
orchestrator simply runs whichever engines are live.

Engines:
  perplexity     — Perplexity Sonar API. A real consumer answer engine with
                   its own index; the strongest signal we can buy.
  gemini         — Gemini with Google Search grounding. The closest probe to
                   "what Google's AI answers". Most expensive per call —
                   always budget-guarded.
  openai_search  — OpenAI web-search-enabled chat model. Proxy for "ChatGPT
                   with browsing"; citations arrive as url_citation annotations.
  tavily         — the retrieval layer many AI agents (including our own
                   strategy engine) answer from. Not a consumer engine, but it
                   measures the same thing that gates citations: does this
                   domain surface in AI-grade retrieval for the query?

Cost control: BudgetGuard enforces a GLOBAL daily ceiling on engine calls
(settings.ai_visibility_daily_call_budget) via a Redis counter. The
orchestrator checks it before every single call; exhausted budget produces a
recorded "budget_exhausted" result, never a silent paid call.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone

import httpx

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

PERPLEXITY = "perplexity"
GEMINI = "gemini"
OPENAI_SEARCH = "openai_search"
TAVILY = "tavily"

# Plain-English labels the API ships to the dashboard.
ENGINE_LABELS: dict[str, str] = {
    PERPLEXITY: "Perplexity",
    GEMINI: "Gemini (Google AI)",
    OPENAI_SEARCH: "ChatGPT Search",
    TAVILY: "AI Retrieval Layer",
}

# One shared instruction so engines answer the way a consumer would see it.
_ANSWER_SYSTEM = (
    "You are answering a user's question the way an AI assistant with web "
    "search does. Answer concisely (under 150 words) and base the answer on "
    "your search results."
)


@dataclass
class Citation:
    url: str
    # Set when the engine reports the true source host itself (Gemini's
    # grounding metadata carries it; its URLs are opaque redirects).
    domain: str | None = None


@dataclass
class EngineAnswer:
    engine: str
    ok: bool
    answer_text: str = ""
    citations: list[Citation] = field(default_factory=list)  # ordered
    error: str | None = None


class BudgetGuard:
    """Global daily ceiling on paid engine calls (Redis counter, UTC day).

    `spend()` atomically consumes one call from today's budget and returns
    whether the call may proceed. Fail-open is deliberately NOT used for the
    counter increment (a Redis outage must not disable the brake): if Redis
    is unreachable we allow a small in-process fallback count only.
    """

    _KEY_FMT = "aiviz:budget:{day}"
    _TTL = 60 * 60 * 48  # counter lives 2 days, enough to cover the UTC day

    def __init__(self, limit: int | None = None):
        self.limit = limit if limit is not None else settings.ai_visibility_daily_call_budget
        self._local_count = 0  # fallback when redis is down
        try:
            import redis as _redis_lib

            self._redis = _redis_lib.from_url(settings.redis_url)
            self._redis.ping()
        except Exception as exc:
            logger.warning("budget_guard_redis_unavailable", error=str(exc))
            self._redis = None

    def _key(self) -> str:
        return self._KEY_FMT.format(day=datetime.now(timezone.utc).strftime("%Y%m%d"))

    def spend(self) -> bool:
        """Consume one engine call from today's budget. False = do NOT call."""
        if self._redis is not None:
            try:
                key = self._key()
                count = self._redis.incr(key)
                if count == 1:
                    self._redis.expire(key, self._TTL)
                if count > self.limit:
                    return False
                return True
            except Exception as exc:
                logger.warning("budget_guard_redis_error", error=str(exc))
        # Redis down → conservative in-process fallback (per worker process).
        self._local_count += 1
        return self._local_count <= self.limit

    def remaining(self) -> int:
        if self._redis is not None:
            try:
                used = int(self._redis.get(self._key()) or 0)
                return max(self.limit - used, 0)
            except Exception:
                pass
        return max(self.limit - self._local_count, 0)


class PerplexityEngine:
    """Perplexity Sonar — real answer engine, returns `citations` natively."""

    name = PERPLEXITY

    def available(self) -> bool:
        return bool(settings.perplexity_api_key)

    def ask(self, query: str) -> EngineAnswer:
        try:
            resp = httpx.post(
                "https://api.perplexity.ai/chat/completions",
                headers={"Authorization": f"Bearer {settings.perplexity_api_key}"},
                json={
                    "model": settings.perplexity_model,
                    "messages": [
                        {"role": "system", "content": _ANSWER_SYSTEM},
                        {"role": "user", "content": query},
                    ],
                    "max_tokens": 400,
                },
                timeout=60.0,
            )
            resp.raise_for_status()
            data = resp.json()
            text = (data.get("choices") or [{}])[0].get("message", {}).get("content", "") or ""

            # Newer responses carry `search_results` [{url,...}]; older ones a
            # flat `citations` [url, ...]. Take whichever is present, in order.
            cites: list[Citation] = []
            for sr in data.get("search_results") or []:
                if isinstance(sr, dict) and sr.get("url"):
                    cites.append(Citation(url=sr["url"]))
            if not cites:
                cites = [Citation(url=u) for u in (data.get("citations") or []) if isinstance(u, str)]

            return EngineAnswer(engine=self.name, ok=True, answer_text=text, citations=cites)
        except Exception as exc:
            logger.warning("perplexity_engine_error", query=query[:80], error=str(exc))
            return EngineAnswer(engine=self.name, ok=False, error=str(exc)[:500])


class GeminiEngine:
    """Gemini + Google Search grounding via REST (no SDK dependency).

    Grounding metadata is the citation source: `groundingChunks[].web.uri` is
    an opaque vertex redirect URL, but `web.title` carries the actual source
    hostname — we ship both so the dashboard links work AND the domain
    attribution is correct.
    """

    name = GEMINI

    def available(self) -> bool:
        return bool(settings.gemini_api_key)

    def ask(self, query: str) -> EngineAnswer:
        try:
            # Gemini invokes the search tool only when the prompt demands it —
            # without the explicit "search and cite" instruction it often
            # answers from parametric memory with ZERO grounding chunks,
            # which would make every citation list empty.
            prompt = (
                f"{_ANSWER_SYSTEM}\n\n{query}\n\n"
                "Search the web for this and cite your sources."
            )
            resp = httpx.post(
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"{settings.gemini_visibility_model}:generateContent",
                headers={"x-goog-api-key": settings.gemini_api_key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "tools": [{"google_search": {}}],
                    "generationConfig": {"maxOutputTokens": 400},
                },
                timeout=60.0,
            )
            resp.raise_for_status()
            data = resp.json()
            cand = (data.get("candidates") or [{}])[0]
            parts = (cand.get("content") or {}).get("parts") or []
            text = " ".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()

            cites: list[Citation] = []
            chunks = (cand.get("groundingMetadata") or {}).get("groundingChunks") or []
            resolved = 0
            for ch in chunks:
                web = (ch or {}).get("web") or {}
                uri = web.get("uri")
                title = (web.get("title") or "").strip().lower()
                if not uri:
                    continue
                # title is usually the bare hostname ("cricheroes.in"); only
                # trust it as a domain when it looks like one.
                domain = title if ("." in title and " " not in title and "/" not in title) else None
                # Gemini URLs are opaque vertexaisearch redirects. For app-store
                # sources the real URL identifies WHICH app was cited, so
                # resolve those (capped — plain HTTP, no API billing).
                if domain in ("google.com", "apple.com", "play.google.com", "apps.apple.com") and resolved < 5:
                    resolved += 1
                    real = self._resolve_redirect(uri)
                    if real:
                        uri = real
                cites.append(Citation(url=uri, domain=domain))

            return EngineAnswer(engine=self.name, ok=True, answer_text=text, citations=cites)
        except Exception as exc:
            logger.warning("gemini_engine_error", query=query[:80], error=str(exc))
            return EngineAnswer(engine=self.name, ok=False, error=str(exc)[:500])

    @staticmethod
    def _resolve_redirect(uri: str) -> str | None:
        """Follow a vertexaisearch grounding redirect to the real source URL."""
        try:
            resp = httpx.get(uri, follow_redirects=True, timeout=10.0)
            final = str(resp.url)
            return final if final and final != uri else None
        except Exception:
            return None


class OpenAISearchEngine:
    """OpenAI web-search chat model — citations come as url_citation annotations."""

    name = OPENAI_SEARCH

    def available(self) -> bool:
        return bool(settings.openai_api_key)

    def ask(self, query: str) -> EngineAnswer:
        try:
            from openai import OpenAI

            client = OpenAI(api_key=settings.openai_api_key)
            # `web_search_options` rides in extra_body so any SDK ≥1.50 works;
            # search-preview models reject `temperature`, so none is sent.
            resp = client.chat.completions.create(
                model=settings.model_visibility_search,
                messages=[{"role": "user", "content": f"{_ANSWER_SYSTEM}\n\n{query}"}],
                extra_body={"web_search_options": {}},
            )
            message = resp.choices[0].message
            text = message.content or ""

            seen: set[str] = set()
            cites: list[Citation] = []
            for ann in getattr(message, "annotations", None) or []:
                # SDK objects and raw dicts both occur depending on version.
                if isinstance(ann, dict):
                    cite = ann.get("url_citation") or {}
                    url = cite.get("url")
                else:
                    cite = getattr(ann, "url_citation", None)
                    url = getattr(cite, "url", None) if cite else None
                if url and url not in seen:
                    seen.add(url)
                    cites.append(Citation(url=url))

            return EngineAnswer(engine=self.name, ok=True, answer_text=text, citations=cites)
        except Exception as exc:
            logger.warning("openai_search_engine_error", query=query[:80], error=str(exc))
            return EngineAnswer(engine=self.name, ok=False, error=str(exc)[:500])


class TavilyAnswerEngine:
    """Tavily answer+sources — measures presence in the AI retrieval layer."""

    name = TAVILY

    def available(self) -> bool:
        return bool(settings.tavily_api_key)

    def ask(self, query: str) -> EngineAnswer:
        try:
            from tools.web_search.tavily import TavilySearchTool

            response = TavilySearchTool().search(
                query, max_results=8, include_answer=True,
            )
            cites = [Citation(url=r.url) for r in response.results if r.url]
            return EngineAnswer(
                engine=self.name,
                ok=True,
                answer_text=response.answer or "",
                citations=cites,
            )
        except Exception as exc:
            logger.warning("tavily_engine_error", query=query[:80], error=str(exc))
            return EngineAnswer(engine=self.name, ok=False, error=str(exc)[:500])


def live_engines() -> list:
    """All adapters whose API keys are configured, in display order."""
    candidates = (PerplexityEngine(), GeminiEngine(), OpenAISearchEngine(), TavilyAnswerEngine())
    return [e for e in candidates if e.available()]
