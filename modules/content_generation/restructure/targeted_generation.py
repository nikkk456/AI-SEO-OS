"""
Stage 3 — Targeted Content Generation (Pass-2 LLM, one call per approved fix).

Takes the LOCKED fix decisions from Stage 2 and generates only the content those
decisions require — one small call per fix, seeing only the relevant section's raw
text (never the whole page). Preserved sections are never sent to the generator.

Each unit returns a single content block tagged with change_type + change_note,
plus the assembly instructions (op = modify|insert, position) Stage 4 needs.

"schema" is intentionally NOT generated here — JSON-LD is a deterministic
template-fill in Stage 4.
"""

from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

from . import competitor as competitor_mod
from .outline import get_section_text
from .validators import validate_section

logger = get_logger(__name__)

# Per-fix generation spec.
#   op:        "modify" (replace a target section) | "insert" (new section)
#   position:  for insert — "top" | "end" (relative reading position)
#   stype:     section type the unit produces
#   has_items: produces FAQ items
_FIX_SPEC: dict[str, dict] = {
    "answer_first":       {"op": "insert", "position": "top", "stype": "introduction", "has_items": False},
    "summary_block":      {"op": "insert", "position": "top", "stype": "heading_section", "has_items": False},
    "faq":                {"op": "insert", "position": "end", "stype": "faq", "has_items": True},
    "comparison_section": {"op": "insert", "position": "end", "stype": "heading_section", "has_items": False},
    "author_signal":      {"op": "insert", "position": "end", "stype": "heading_section", "has_items": False},
    "question_headings":  {"op": "modify", "position": None, "stype": "heading_section", "has_items": False},
    "citable_blocks":     {"op": "modify", "position": None, "stype": "heading_section", "has_items": False},
    "entity_enrichment":  {"op": "modify", "position": None, "stype": "heading_section", "has_items": False},
}

# Fixes whose realization is deterministic (handled in Stage 4), not generated here.
_SKIP_GENERATION = {"schema"}

_SYSTEM = """You are a precise SEO content editor implementing ONE specific, pre-approved fix.

A senior strategist has already LOCKED the decision. You do not re-decide — you execute
exactly the mandate given, and nothing more. Hard rules:
- Make the SMALLEST change that satisfies the mandate.
- Preserve the page's existing keywords, facts, intent and voice.
- NEVER fabricate statistics, quotes, reviews, dates, or claims not supported by the
  provided section text or competitor evidence.
- If modifying a section, keep everything that already works; change only what the
  mandate requires.

Return ONLY valid JSON for the single block you produce:
{
  "heading": "heading text or null",
  "content": "the section prose, or null for an FAQ-only block",
  "items": [{"question": "...", "answer": "..."}],   // ONLY for an FAQ block, else omit
  "change_note": "one sentence: what you changed/added and why"
}"""


def generate_fixes(ctx, approved: list[dict], only_fixes: set[str] | None = None) -> list[dict]:
    """Generate a content unit per approved fix.

    Args:
        ctx: RestructureContext.
        approved: the locked ``approved`` decisions from Stage 2.
        only_fixes: if given, generate only these fix keys (surgical retry).

    Returns a list of generation units consumed by Stage 4 assembly.
    """
    units: list[dict] = []
    for decision in approved:
        fix = decision["fix"]
        if fix in _SKIP_GENERATION:
            continue
        if only_fixes is not None and fix not in only_fixes:
            continue
        spec = _FIX_SPEC.get(fix)
        if not spec:
            continue
        try:
            unit = _generate_one(ctx, decision, spec)
            if unit:
                units.append(unit)
        except Exception as exc:  # noqa: BLE001 — one fix failing must not kill the rest
            logger.warning("targeted_generation_failed", fix=fix, error=str(exc))
    return units


def _generate_one(ctx, decision: dict, spec: dict) -> dict | None:
    fix = decision["fix"]
    idx = decision.get("target_section_idx")
    section_text = get_section_text(ctx.raw_html, idx) if idx is not None else ""

    prompt = _build_prompt(ctx, decision, spec, section_text)
    llm = OpenAIClient()
    raw = llm.chat_json(prompt, system=_SYSTEM, model=settings.model_premium)

    change_type = "modified" if spec["op"] == "modify" else "new"
    section_payload = {
        "type": spec["stype"],
        "heading": raw.get("heading"),
        "content": raw.get("content"),
        "items": raw.get("items") if spec["has_items"] else None,
        "change_type": change_type,
        "change_note": raw.get("change_note") or decision.get("mandate"),
    }
    section = validate_section(section_payload)
    if not section:
        return None

    # An FAQ unit with no items / a prose unit with no content is useless — drop it.
    if spec["has_items"]:
        if not section.get("items"):
            return None
    elif not section.get("content") and not section.get("heading"):
        return None

    return {
        "fix": fix,
        "op": spec["op"],
        "position": spec["position"],
        "target_section_idx": idx,
        "section": section,
    }


def _build_prompt(ctx, decision: dict, spec: dict, section_text: str) -> str:
    analysis = ctx.page_analysis or {}
    competitor_block = competitor_mod.format_for_prompt(ctx.competitor)

    if spec["op"] == "modify":
        target_block = (
            "SECTION TO MODIFY (change only what the mandate requires; preserve the rest):\n"
            f"{section_text[:4000]}"
        )
    else:
        target_block = (
            "This is a NEW block to ADD. Base it ONLY on what the page already supports "
            "and the competitor evidence — do not invent facts."
        )

    items_hint = (
        "\nProduce an `items` array of question/answer pairs (3-6). Omit `content`."
        if spec["has_items"] else ""
    )

    return f"""Implement this ONE approved fix and nothing else.

FIX: {decision['fix']}
MANDATE: {decision.get('mandate') or decision.get('reason')}

PAGE:
  Title: {ctx.page_title}
  Type: {analysis.get('page_type')}
  Target query: {analysis.get('target_query')}

COMPETITOR EVIDENCE (what cited sources contain for this query):
{competitor_block}

{target_block}
{items_hint}

Return ONLY the JSON object for this single block."""
