"""
Stage 1d — Competitor Citation Context.

For the page's target query, fetch what is currently being cited / surfaced in AI
answers and the top of the SERP, then distill the specific things those cited pages
contain that this page lacks (statistics, definitions, comparison structures,
entities, evidence types).

Sources (both already configured in the app):
  - Tavily  (`TavilySearchTool.search` with include_answer) — an AI-answer proxy:
            a synthesized answer + the result set it drew from.
  - DataForSEO (`DataForSEOClient.get_serp`) — featured snippet + People-Also-Ask +
            top organic results.

HIGHEST-RISK component (per the build plan): a bad or empty competitor input must
never block or corrupt the downstream pipeline. Every external call is wrapped; if
both sources yield nothing the function returns ``None`` and the pipeline proceeds
with no competitor context.
"""

from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)


# How many cited sources / snippets to keep for the distillation prompt.
_MAX_SOURCES = 6
_MAX_PAA = 8

_DISTILL_SYSTEM = """You are a competitive content analyst for AI Search (AEO/GEO).

You are given:
  - A target search query.
  - What AI answer engines and the top of Google currently surface for that query
    (a synthesized answer, the cited/ranking sources with snippets, the featured
    snippet, and People-Also-Ask questions).
  - Optionally, a short summary of the page we are trying to get cited.

Your job: identify the SPECIFIC, CONCRETE things the currently-cited sources contain
that make them citable — and, if a page summary is given, what THIS page is missing
relative to them. Be concrete and grounded in the provided data. Never invent a
statistic, source, or fact that is not present in the input. If the input is thin,
return short lists — do not pad.

Return ONLY valid JSON with this exact shape:
{
  "missing_statistics":  ["specific numbers/percentages the cited sources cite"],
  "missing_definitions": ["terms the cited sources define clearly"],
  "missing_comparisons": ["comparison structures/tables the cited sources use"],
  "key_entities":        ["entities (tools, people, orgs, concepts) the cited sources cover"],
  "evidence_types":      ["kinds of evidence present: original data, expert quotes, case studies, ..."],
  "answer_shape":        "one sentence on how the cited sources structure their answer",
  "narrative":           "2-3 sentences: what would make this page competitive for this query"
}"""


def fetch_competitor_context(
    target_query: str,
    *,
    page_summary: str | None = None,
    location_code: int = 2356,
    language_code: str = "en",
) -> dict | None:
    """
    Build the competitor citation context for ``target_query``.

    Args:
        target_query: the query the page should be cited for (from Stage 1a).
        page_summary: optional short summary of the page we are restructuring
                      (its outline / answer-first). When provided, the distilled
                      gaps are framed as "what this page is missing".
        location_code/language_code: DataForSEO SERP locale.

    Returns:
        A dict (see ``_assemble``) or ``None`` when no usable competitor data
        could be gathered. Never raises.
    """
    query = (target_query or "").strip()
    if not query:
        logger.info("competitor_context_skipped", reason="no_target_query")
        return None

    tavily_answer, tavily_sources = _fetch_tavily(query)
    serp = _fetch_serp(query, location_code, language_code)

    cited_sources = _merge_sources(tavily_sources, serp)
    paa = (serp.get("paa_questions") or [])[:_MAX_PAA]
    featured = serp.get("featured_snippet")

    sources_used: list[str] = []
    if tavily_sources or tavily_answer:
        sources_used.append("tavily")
    if serp.get("organic") or paa or featured:
        sources_used.append("dataforseo")

    # Nothing usable from either provider → degrade gracefully.
    if not cited_sources and not tavily_answer and not paa and not featured:
        logger.warning("competitor_context_empty", query=query)
        return None

    gap_summary = _distill(
        query=query,
        tavily_answer=tavily_answer,
        cited_sources=cited_sources,
        featured=featured,
        paa=paa,
        page_summary=page_summary,
    )

    return _assemble(
        query=query,
        tavily_answer=tavily_answer,
        cited_sources=cited_sources,
        featured=featured,
        paa=paa,
        gap_summary=gap_summary,
        sources_used=sources_used,
    )


# ─────────────────────────────────────────────────────────────────────────────
# Source fetchers (each isolated + graceful)
# ─────────────────────────────────────────────────────────────────────────────

def _fetch_tavily(query: str) -> tuple[str | None, list[dict]]:
    """Return (answer, [{title, url, snippet}]). Never raises."""
    try:
        from tools.web_search.tavily import TavilySearchTool

        tool = TavilySearchTool()
        resp = tool.search(
            query=query,
            search_depth="advanced",
            max_results=_MAX_SOURCES,
            include_answer=True,
        )
        sources = [
            {"title": r.title, "url": r.url, "snippet": (r.content or "")[:600]}
            for r in resp.results
        ]
        return resp.answer, sources
    except Exception as exc:  # noqa: BLE001 — isolation: degrade, never propagate
        logger.warning("competitor_tavily_failed", query=query, error=str(exc))
        return None, []


def _fetch_serp(query: str, location_code: int, language_code: str) -> dict:
    """Return the get_serp dict (already degrades to an empty shape). Never raises."""
    try:
        from infrastructure.dataforseo.client import DataForSEOClient

        return DataForSEOClient().get_serp(
            keyword=query,
            location_code=location_code,
            language_code=language_code,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("competitor_serp_failed", query=query, error=str(exc))
        return {"organic": [], "paa_questions": [], "featured_snippet": None}


def _merge_sources(tavily_sources: list[dict], serp: dict) -> list[dict]:
    """Merge Tavily results + SERP featured/organic into a deduped cited-source list."""
    merged: list[dict] = []
    seen: set[str] = set()

    def _add(title: str, url: str, snippet: str) -> None:
        key = (url or title or "").strip().lower()
        if not key or key in seen:
            return
        seen.add(key)
        merged.append({"title": title or "", "url": url or "", "snippet": snippet or ""})

    featured = serp.get("featured_snippet") or {}
    if featured.get("url") or featured.get("title"):
        _add(featured.get("title", ""), featured.get("url", ""), "[featured snippet]")

    for s in tavily_sources:
        _add(s.get("title", ""), s.get("url", ""), s.get("snippet", ""))

    for o in serp.get("organic") or []:
        _add(o.get("title", ""), o.get("url", ""), o.get("description", ""))

    return merged[:_MAX_SOURCES]


# ─────────────────────────────────────────────────────────────────────────────
# Distillation (LLM)
# ─────────────────────────────────────────────────────────────────────────────

def _distill(
    *,
    query: str,
    tavily_answer: str | None,
    cited_sources: list[dict],
    featured: dict | None,
    paa: list[str],
    page_summary: str | None,
) -> dict:
    """Distill competitor landscape → concrete gap summary. Degrades to {} on failure."""
    sources_block = "\n".join(
        f"  [{i}] {s['title']}\n      {s['url']}\n      {s['snippet']}"
        for i, s in enumerate(cited_sources, start=1)
    ) or "  (none)"

    paa_block = "\n".join(f"  - {q}" for q in paa) or "  (none)"
    featured_block = (
        f"{featured.get('title', '')} — {featured.get('url', '')}"
        if featured else "(none)"
    )
    page_block = page_summary.strip() if page_summary and page_summary.strip() else \
        "(not provided — list what the cited sources contain)"

    prompt = f"""TARGET QUERY: {query}

AI ANSWER (Tavily synthesis):
{tavily_answer or '(none)'}

FEATURED SNIPPET:
{featured_block}

CURRENTLY-CITED / RANKING SOURCES:
{sources_block}

PEOPLE ALSO ASK:
{paa_block}

THIS PAGE (the one we want cited):
{page_block}

Identify the concrete things the cited sources contain (and, if the page summary is
given, what this page is missing relative to them). Return ONLY the JSON object."""

    try:
        llm = OpenAIClient()
        raw = llm.chat_json(prompt, system=_DISTILL_SYSTEM, model=settings.model_structured)
        return _validate_gap_summary(raw)
    except Exception as exc:  # noqa: BLE001
        logger.warning("competitor_distill_failed", query=query, error=str(exc))
        return {}


def _validate_gap_summary(raw: dict) -> dict:
    """Normalize the distillation output to the documented shape."""
    if not isinstance(raw, dict):
        return {}

    def _str_list(key: str, cap: int = 10) -> list[str]:
        vals = raw.get(key)
        if not isinstance(vals, list):
            return []
        out = [str(v).strip()[:300] for v in vals if str(v or "").strip()]
        return out[:cap]

    return {
        "missing_statistics":  _str_list("missing_statistics"),
        "missing_definitions": _str_list("missing_definitions"),
        "missing_comparisons": _str_list("missing_comparisons"),
        "key_entities":        _str_list("key_entities", cap=15),
        "evidence_types":      _str_list("evidence_types"),
        "answer_shape":        str(raw.get("answer_shape") or "")[:400] or None,
        "narrative":           str(raw.get("narrative") or "")[:600] or None,
    }


def _assemble(
    *,
    query: str,
    tavily_answer: str | None,
    cited_sources: list[dict],
    featured: dict | None,
    paa: list[str],
    gap_summary: dict,
    sources_used: list[str],
) -> dict:
    return {
        "target_query":    query,
        "tavily_answer":   (tavily_answer or "")[:1200] or None,
        "featured_snippet": featured,
        "paa_questions":   paa,
        "cited_sources":   cited_sources,
        "gap_summary":     gap_summary,
        "sources_used":    sources_used,
    }


def format_for_prompt(ctx: dict | None) -> str:
    """Render competitor context as a compact prompt block for Stage 2 / Stage 3.

    Returns a clear 'no competitor data' sentinel when ``ctx`` is None so the
    downstream LLM is explicitly told the signal is absent (never silently empty).
    """
    if not ctx:
        return "No competitor citation data available for this query — evaluate fixes on the page's own merits."

    gap = ctx.get("gap_summary") or {}
    lines: list[str] = [f"Competitor citation analysis for query: \"{ctx.get('target_query', '')}\""]

    if ctx.get("tavily_answer"):
        lines.append(f"- What AI answers currently say: {ctx['tavily_answer']}")
    if gap.get("answer_shape"):
        lines.append(f"- How cited sources structure their answer: {gap['answer_shape']}")
    for label, key in (
        ("Statistics cited sources have", "missing_statistics"),
        ("Definitions cited sources give", "missing_definitions"),
        ("Comparison structures used", "missing_comparisons"),
        ("Key entities covered", "key_entities"),
        ("Evidence types present", "evidence_types"),
    ):
        vals = gap.get(key) or []
        if vals:
            lines.append(f"- {label}: {'; '.join(vals)}")
    if ctx.get("paa_questions"):
        lines.append(f"- People also ask: {'; '.join(ctx['paa_questions'])}")
    if gap.get("narrative"):
        lines.append(f"- Competitive gap: {gap['narrative']}")

    return "\n".join(lines)
