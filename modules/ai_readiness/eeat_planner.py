"""
E-E-A-T Improvement Plan (spec Module 10.2) — Phase 2.

Takes the rule-based E-E-A-T score + signals and asks gpt-5.4-mini (premium tier)
to generate a prioritized, site-specific action plan. The plan groups fixes into:

  - critical_fixes   — required to escape the "critical" / "weak" band
  - quick_wins       — low-effort improvements (≤ 1 day of work)
  - long_term        — strategic investments that take weeks/months
  - estimated_score_lift — best-case point improvement if everything is implemented

Each action item carries: title, description, target_signal (which E-E-A-T signal
it improves), effort ("low" | "medium" | "high"), impact_points (estimated points).
"""

from __future__ import annotations

import json

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

ALLOWED_EFFORT = {"low", "medium", "high"}

SYSTEM_PROMPT = """You are an expert in Google's E-E-A-T framework (Experience, Expertise, Authoritativeness, Trustworthiness) and AI search optimization (Google AI Overviews, ChatGPT, Perplexity).

You will be given a website's rule-based E-E-A-T audit: the score, the band, the per-signal point breakdown, and the raw signals (e.g. "has_about_page": false, "pages_with_author_bio": 1).

Generate a prioritized improvement plan with three buckets:

1. **critical_fixes** — missing fundamentals (no About page, no contact, no privacy policy, no organization schema). These cost trust with AI engines AND search engines. Without these, the site cannot escape the "critical" or "weak" band.
2. **quick_wins** — high-leverage changes that take less than a day (add author bylines to existing posts, add Organization schema to homepage, add a physical address to the footer).
3. **long_term** — strategic investments that take weeks (publish a credentials/team page, build out author profiles with bios + photos + social links, earn citations from authority sites).

For each action item, include:
- title: max 8 words
- description: 1-2 sentences with the SPECIFIC step (not generic — reference the actual gap from the signals)
- target_signal: which signal key from the input it improves (e.g. "has_about_page", "pages_with_author_bio")
- effort: "low" | "medium" | "high"
- impact_points: integer estimate of points this fix adds to the E-E-A-T score (sum across all items should roughly match estimated_score_lift)

Also output `estimated_score_lift` — the realistic total point lift if everything is implemented (e.g. if current is 28 and all fixes ship, final might be 72 → lift = 44).

Output ONLY JSON in this shape:
{
  "critical_fixes": [{"title": "...", "description": "...", "target_signal": "...", "effort": "...", "impact_points": 0}],
  "quick_wins":     [{...}],
  "long_term":      [{...}],
  "estimated_score_lift": 0,
  "summary": "1-2 sentence overall strategic takeaway."
}"""


class EEATPlanner:
    """Generate an actionable E-E-A-T improvement plan from rule-based signals."""

    def __init__(self, client: OpenAIClient | None = None):
        self.client = client or OpenAIClient()
        self.model = settings.model_premium
        self.max_tokens = settings.openai_max_tokens_eeat

    def generate_plan(
        self,
        score: int,
        band: str,
        breakdown: dict,
        signals: dict,
        domain: str | None = None,
    ) -> dict | None:
        """Return the improvement plan dict, or None on failure (non-fatal)."""
        prompt = (
            f"Website domain: {domain or 'unknown'}\n"
            f"Current E-E-A-T score: {score}/100  (band: {band})\n\n"
            f"Per-signal point breakdown:\n{json.dumps(breakdown, indent=2)}\n\n"
            f"Raw site signals:\n{json.dumps(signals, indent=2)}\n\n"
            "Generate the JSON improvement plan as instructed."
        )
        try:
            data = self.client.chat_json(
                prompt=prompt,
                system=SYSTEM_PROMPT,
                temperature=0.2,
                model=self.model,
                max_tokens=self.max_tokens,
            )
        except Exception as exc:
            logger.warning("eeat_plan_failed", error=str(exc), domain=domain)
            return None

        return _normalize_plan(data)


def _normalize_plan(data: dict) -> dict:
    """Clamp the LLM output into a stable shape (drop garbage, fill defaults)."""
    if not isinstance(data, dict):
        return _empty_plan()

    def _items(key: str) -> list[dict]:
        raw = data.get(key, [])
        if not isinstance(raw, list):
            return []
        cleaned: list[dict] = []
        for item in raw:
            if not isinstance(item, dict):
                continue
            effort = (item.get("effort") or "medium").strip().lower()
            if effort not in ALLOWED_EFFORT:
                effort = "medium"
            try:
                impact = int(item.get("impact_points") or 0)
            except (TypeError, ValueError):
                impact = 0
            cleaned.append({
                "title": (item.get("title") or "")[:120],
                "description": (item.get("description") or "")[:600],
                "target_signal": (item.get("target_signal") or "")[:64],
                "effort": effort,
                "impact_points": max(0, min(impact, 100)),
            })
        return cleaned

    try:
        lift = int(data.get("estimated_score_lift") or 0)
    except (TypeError, ValueError):
        lift = 0

    return {
        "critical_fixes": _items("critical_fixes"),
        "quick_wins": _items("quick_wins"),
        "long_term": _items("long_term"),
        "estimated_score_lift": max(0, min(lift, 100)),
        "summary": (data.get("summary") or "")[:600],
    }


def _empty_plan() -> dict:
    return {
        "critical_fixes": [],
        "quick_wins": [],
        "long_term": [],
        "estimated_score_lift": 0,
        "summary": "",
    }
