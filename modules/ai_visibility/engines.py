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

import random
import time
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


class BudgetExhausted(str):
    """Why a call was skipped — the reason the UI shows the customer."""


#: Skipped because the whole product hit its daily ceiling.
BUDGET_GLOBAL = "budget_exhausted"
#: Skipped because THIS organization hit its own daily ceiling.
BUDGET_ORG = "org_budget_exhausted"


class BudgetGuard:
    """Daily ceilings on paid engine calls (Redis counters, UTC day).

    Two ceilings, both enforced by `spend()`:

      * a GLOBAL one, protecting total spend;
      * a PER-ORGANIZATION one, so a single agency sweeping its client sites
        cannot eat the global pool and leave everyone else's checks unrun.
        Without it the fairest-looking failure mode is the worst one: the
        customer sees every engine "failed" and goes hunting for a broken API
        key, which is exactly what happened.

    `spend()` returns None when the call may proceed, or the reason string to
    record against the skipped call. Fail-open is deliberately NOT used for the
    counter increment (a Redis outage must not disable the brake): if Redis is
    unreachable we allow a small in-process fallback count only.
    """

    _KEY_FMT = "aiviz:budget:{day}"
    _ORG_KEY_FMT = "aiviz:budget:{day}:org:{org_id}"
    _TTL = 60 * 60 * 48  # counter lives 2 days, enough to cover the UTC day

    def __init__(self, limit: int | None = None, org_id=None, org_limit: int | None = None):
        self.limit = limit if limit is not None else settings.ai_visibility_daily_call_budget
        self.org_id = str(org_id) if org_id else None
        self.org_limit = (
            org_limit if org_limit is not None
            else settings.ai_visibility_org_daily_call_budget
        )
        self._local_count = 0  # fallback when redis is down
        try:
            import redis as _redis_lib

            self._redis = _redis_lib.from_url(settings.redis_url)
            self._redis.ping()
        except Exception as exc:
            logger.warning("budget_guard_redis_unavailable", error=str(exc))
            self._redis = None

    def _day(self) -> str:
        return datetime.now(timezone.utc).strftime("%Y%m%d")

    def _key(self) -> str:
        return self._KEY_FMT.format(day=self._day())

    def _org_key(self) -> str:
        return self._ORG_KEY_FMT.format(day=self._day(), org_id=self.org_id)

    def _incr(self, key: str) -> int:
        count = self._redis.incr(key)
        if count == 1:
            self._redis.expire(key, self._TTL)
        return count

    def spend(self) -> str | None:
        """Consume one engine call. None = go ahead; a string = why it was skipped."""
        if self._redis is not None:
            try:
                if self._incr(self._key()) > self.limit:
                    return BUDGET_GLOBAL
                if self.org_id and self.org_limit is not None:
                    if self._incr(self._org_key()) > self.org_limit:
                        return BUDGET_ORG
                return None
            except Exception as exc:
                logger.warning("budget_guard_redis_error", error=str(exc))
        # Redis down → conservative in-process fallback (per worker process).
        self._local_count += 1
        return None if self._local_count <= self.limit else BUDGET_GLOBAL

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

    # Google's grounded Flash endpoint is frequently OVERLOADED — it returns
    # 503 / 429 / read-timeouts under load. Those are transient, so we retry
    # with exponential backoff + jitter instead of recording an instant
    # "failed". Non-transient errors (400/401/403 = bad key/model/request)
    # are NOT retried — retrying them just wastes time and the daily budget.
    _MAX_ATTEMPTS = 4
    _RETRY_STATUS = {429, 500, 502, 503, 504}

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
            data = self._generate_with_retry(prompt, query)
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

    def _generate_with_retry(self, prompt: str, query: str) -> dict:
        """POST to Gemini, retrying transient overload (503/429/timeout).

        Raises the last exception if every attempt fails or the error is
        non-transient (bad key/model/request), so the caller records it.
        """
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.gemini_visibility_model}:generateContent"
        )
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "tools": [{"google_search": {}}],
            "generationConfig": {"maxOutputTokens": 400},
        }
        last_exc: Exception | None = None
        for attempt in range(self._MAX_ATTEMPTS):
            try:
                resp = httpx.post(
                    url,
                    headers={"x-goog-api-key": settings.gemini_api_key},
                    json=payload,
                    timeout=90.0,
                )
                resp.raise_for_status()
                return resp.json()
            except httpx.HTTPStatusError as exc:
                last_exc = exc
                if exc.response.status_code not in self._RETRY_STATUS:
                    raise  # 400/401/403/404 — retrying won't help
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_exc = exc  # network blip / read timeout — retryable
            if attempt < self._MAX_ATTEMPTS - 1:
                # 1.5s, 3s, 6s (+ jitter) — spreads load off the overloaded model
                backoff = 1.5 * (2 ** attempt) + random.uniform(0, 0.75)
                logger.info(
                    "gemini_retry", query=query[:60],
                    attempt=attempt + 1, backoff=round(backoff, 1),
                    error=str(last_exc)[:120],
                )
                time.sleep(backoff)
        raise last_exc if last_exc else RuntimeError("gemini call failed")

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
    """ChatGPT with browsing — the Responses API plus the `web_search` tool.

    This replaced a `chat.completions` call against
    `gpt-4o-mini-search-preview`, a model OpenAI deprecated in April 2026 and
    switched off that July. Every query returned 404 from then on, and because
    a failed engine simply showed as "failed" next to the others, the product
    quietly measured AI visibility with three engines instead of four for
    months. The lesson is in `_engine_health`, not here.

    Citations arrive as `url_citation` annotations on the output text; we also
    ask for the full source list, because the model consults more pages than it
    ends up citing and a site can be read without being quoted.
    """

    name = OPENAI_SEARCH

    def available(self) -> bool:
        return bool(settings.openai_api_key)

    def ask(self, query: str) -> EngineAnswer:
        try:
            from openai import OpenAI

            client = OpenAI(api_key=settings.openai_api_key)
            resp = client.responses.create(
                model=settings.model_visibility_search,
                tools=[{"type": "web_search"}],
                input=f"{_ANSWER_SYSTEM}\n\n{query}",
            )

            text = getattr(resp, "output_text", "") or ""
            seen: set[str] = set()
            cites: list[Citation] = []

            def _add(url: str | None) -> None:
                if url and url not in seen:
                    seen.add(url)
                    cites.append(Citation(url=url))

            # Annotations hang off the message content items. Both SDK objects
            # and plain dicts occur depending on version, so read defensively:
            # a shape change must degrade to "no citations", never to a crash
            # that reads as the engine being down.
            for item in getattr(resp, "output", None) or []:
                for content in getattr(item, "content", None) or []:
                    for ann in getattr(content, "annotations", None) or []:
                        if isinstance(ann, dict):
                            _add(ann.get("url") or (ann.get("url_citation") or {}).get("url"))
                        else:
                            _add(getattr(ann, "url", None))

            if not text:
                # Some responses carry the text only inside the content items.
                parts = []
                for item in getattr(resp, "output", None) or []:
                    for content in getattr(item, "content", None) or []:
                        parts.append(getattr(content, "text", "") or "")
                text = "\n".join(p for p in parts if p)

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
