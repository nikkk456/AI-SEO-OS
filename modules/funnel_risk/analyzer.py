"""
Funnel Risk Analyzer (spec Module 7) — Phase 3 AEO/GEO.

Two layers:

  1. Rule-based counts — derived from existing per-page columns:
       - total_tofu_pages / total_mofu_pages / total_bofu_pages
       - high_risk_tofu_pages  : zero_click_risk = 'high' AND citability < 55
       - tofu_citation_ready   : citability >= 70
       - tofu_neither_citable_nor_click_worthy : zero_click = high AND citability < 30

  2. LLM action plan — one gpt-4.1-mini call sorts TOFU pages into four buckets:
       - optimise_for_citation        — high citability + structured for AI answers
       - add_unique_data_to_protect_clicks — Zone-B style content losing to AI
       - rebuild_as_comparison        — generic TOFU that needs a click-protective angle
       - consolidate_or_remove        — neither citable nor click-worthy

     Plus mofu_bofu_protection_score + reasoning.

Model: gpt-4.1-mini (structured tier)
Calls: 1
Max tokens: settings.openai_max_tokens_funnel (2000)
"""
from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

# Thresholds aligned with the citability bands used elsewhere in the codebase
CITATION_READY_THRESHOLD = 70
LOW_CITABILITY_THRESHOLD = 55
DEAD_WEIGHT_CITABILITY = 30

# Cap how many TOFU URLs we hand to the LLM for bucketing (prompt budget)
MAX_TOFU_URLS_TO_BUCKET = 40

_SYSTEM = """You are an expert in AEO/GEO (AI search optimisation) and funnel strategy.

You will receive a list of TOFU pages with their AI citability score and zero-click risk.
For EACH TOFU page, assign it to exactly ONE of four action buckets:

  - optimise_for_citation        : citability is decent (≥55) and the topic is one AI cites
                                    — push it over the citation line.
  - add_unique_data_to_protect_clicks : page covers a topic AI tends to answer itself
                                    — add original stats / opinion / case-study angle.
  - rebuild_as_comparison        : generic informational content losing both citation and
                                    clicks — rewrite as comparison / case study / opinion.
  - consolidate_or_remove        : neither citable nor click-worthy and low traffic value
                                    — merge into another page or delete.

You will also receive a summary of MOFU/BOFU pages. Rate the site's MOFU/BOFU
"protection score" — how safe these pages are from AI cannibalisation:
  - high   : pages are commercial/transactional, AI cannot replace them
  - medium : some risk on comparison/case-study pages
  - low    : MOFU/BOFU is generic and could be summarised by AI

Return ONLY this JSON:
{
  "urgent_message": "ONE sentence — the single most important TOFU insight for this site",
  "tofu_action_plan": {
    "optimise_for_citation": ["url1", "url2"],
    "add_unique_data_to_protect_clicks": ["url3"],
    "rebuild_as_comparison": ["url4"],
    "consolidate_or_remove": ["url5"]
  },
  "mofu_bofu_protection_score": "high | medium | low",
  "mofu_bofu_reasoning": "ONE-TWO sentences"
}

Rules:
- Every TOFU URL from the input MUST appear in exactly ONE bucket.
- URLs MUST match the input exactly (no truncation, no transformation).
- If no MOFU/BOFU pages exist, set protection_score = 'low' and explain.
- Be specific in mofu_bofu_reasoning — name the page types observed."""


def _norm_protection(value: str) -> str:
    v = (value or "").strip().lower()
    return v if v in {"high", "medium", "low"} else "low"


class FunnelRiskAnalyzer:
    def __init__(self):
        self.client = OpenAIClient()

    def analyze(
        self,
        *,
        pages: list[dict],
        business_model: str | None,
        industry_vertical: str | None,
    ) -> dict:
        """
        Args:
            pages: list of dicts with keys:
                url, title, funnel_stage, page_classification,
                zero_click_risk (high|medium|low|None),
                citability_score (int|None).

        Returns:
            Full report dict matching FunnelRiskReport columns + tofu_action_plan.
        """
        # --- Rule-based stats ---
        tofu_pages = [p for p in pages if p.get("funnel_stage") == "TOFU"]
        mofu_pages = [p for p in pages if p.get("funnel_stage") == "MOFU"]
        bofu_pages = [p for p in pages if p.get("funnel_stage") == "BOFU"]

        def cit(p: dict) -> int:
            v = p.get("citability_score")
            return v if isinstance(v, int) else 0

        def zc(p: dict) -> str:
            return (p.get("zero_click_risk") or "").lower()

        high_risk_tofu = [
            p for p in tofu_pages
            if zc(p) == "high" and cit(p) < LOW_CITABILITY_THRESHOLD
        ]
        citation_ready = [p for p in tofu_pages if cit(p) >= CITATION_READY_THRESHOLD]
        dead_weight = [
            p for p in tofu_pages
            if zc(p) == "high" and cit(p) < DEAD_WEIGHT_CITABILITY
        ]

        stats = {
            "total_tofu_pages": len(tofu_pages),
            "total_mofu_pages": len(mofu_pages),
            "total_bofu_pages": len(bofu_pages),
            "high_risk_tofu_pages": len(high_risk_tofu),
            "tofu_citation_ready": len(citation_ready),
            "tofu_neither_citable_nor_click_worthy": len(dead_weight),
        }

        # --- LLM action plan ---
        empty_plan = {
            "urgent_message": "",
            "tofu_action_plan": {
                "optimise_for_citation": [],
                "add_unique_data_to_protect_clicks": [],
                "rebuild_as_comparison": [],
                "consolidate_or_remove": [],
            },
            "mofu_bofu_protection_score": "low",
            "mofu_bofu_reasoning": "",
        }

        if not tofu_pages:
            logger.info("Funnel risk: no TOFU pages — returning rule-based only")
            return {**stats, **empty_plan}

        llm = self._llm_action_plan(
            tofu_pages, mofu_pages, bofu_pages,
            business_model=business_model,
            industry_vertical=industry_vertical,
        )

        # Validate URLs in the action plan against the actual TOFU list
        valid_tofu_urls = {p.get("url") for p in tofu_pages if p.get("url")}
        plan = llm.get("tofu_action_plan") or {}
        clean_plan = {
            "optimise_for_citation": [],
            "add_unique_data_to_protect_clicks": [],
            "rebuild_as_comparison": [],
            "consolidate_or_remove": [],
        }
        # Each URL only goes into one bucket — first-seen wins.
        used: set[str] = set()
        for key in clean_plan:
            for url in (plan.get(key) or []):
                if isinstance(url, str) and url in valid_tofu_urls and url not in used:
                    clean_plan[key].append(url)
                    used.add(url)

        return {
            **stats,
            "urgent_message": str(llm.get("urgent_message", ""))[:600],
            "tofu_action_plan": clean_plan,
            "mofu_bofu_protection_score": _norm_protection(llm.get("mofu_bofu_protection_score")),
            "mofu_bofu_reasoning": str(llm.get("mofu_bofu_reasoning", ""))[:600],
        }

    # ------------------------------------------------------------------

    def _llm_action_plan(
        self,
        tofu_pages: list[dict],
        mofu_pages: list[dict],
        bofu_pages: list[dict],
        *,
        business_model: str | None,
        industry_vertical: str | None,
    ) -> dict:
        # Cap TOFU pages to keep prompt small; favour highest-risk pages
        def risk_key(p: dict) -> tuple:
            zc_order = {"high": 0, "medium": 1, "low": 2, "": 3, None: 3}
            return (
                zc_order.get((p.get("zero_click_risk") or "").lower(), 3),
                p.get("citability_score") if isinstance(p.get("citability_score"), int) else 100,
            )

        tofu_sorted = sorted(tofu_pages, key=risk_key)[:MAX_TOFU_URLS_TO_BUCKET]

        tofu_block = "\n".join(
            f"- {p.get('url')} | type={p.get('page_classification') or '?'} | "
            f"citability={p.get('citability_score') if p.get('citability_score') is not None else '—'}/100 | "
            f"zero_click={p.get('zero_click_risk') or '—'} | "
            f"title=\"{(p.get('title') or '')[:80]}\""
            for p in tofu_sorted
        )

        # MOFU/BOFU summary — just types + counts (these usually don't need URL-level work)
        def class_counts(pages: list[dict]) -> str:
            counts: dict[str, int] = {}
            for p in pages:
                k = p.get("page_classification") or "unknown"
                counts[k] = counts.get(k, 0) + 1
            if not counts:
                return "(none)"
            return ", ".join(f"{c}×{k}" for k, c in sorted(counts.items(), key=lambda x: -x[1]))

        prompt = (
            f"Business: {business_model or 'unknown'} · Industry: {industry_vertical or 'unknown'}\n\n"
            f"TOFU pages ({len(tofu_sorted)} shown, {len(tofu_pages)} total):\n{tofu_block}\n\n"
            f"MOFU pages ({len(mofu_pages)}): {class_counts(mofu_pages)}\n"
            f"BOFU pages ({len(bofu_pages)}): {class_counts(bofu_pages)}\n\n"
            "Produce the funnel action plan. Return JSON only."
        )

        try:
            return self.client.chat_json(
                prompt,
                system=_SYSTEM,
                model=settings.model_structured,
                max_tokens=settings.openai_max_tokens_funnel,
            )
        except Exception as exc:
            logger.warning("Funnel risk LLM call failed", error=str(exc))
            return {}
