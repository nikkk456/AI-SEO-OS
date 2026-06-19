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
    # Scored-signal fixes: modify the targeted section in place; when Stage 2 gave
    # no target section they fall back to a small appended block (see _generate_one).
    "authority_links":    {"op": "modify", "position": None, "stype": "heading_section", "has_items": False},
    "original_data":      {"op": "modify", "position": None, "stype": "heading_section", "has_items": False},
    # meta_desc is not a page section — it becomes a `meta` unit Stage 4 carries
    # alongside the sections (and Stage 5 re-audits its length band).
    "meta_desc":          {"op": "meta", "position": None, "stype": None, "has_items": False},
}

# Fixes whose realization is deterministic (handled in Stage 4), not generated here.
_SKIP_GENERATION = {"schema", "freshness"}

# modify-op fixes that degrade gracefully to an appended block when no target
# section was chosen (a dropped unit would silently forfeit scored points).
_MODIFY_FALLBACK_INSERT = {"authority_links", "original_data"}

_SYSTEM = """You are a precise SEO content editor implementing ONE specific, pre-approved fix.

A senior strategist has already LOCKED the decision. You do not re-decide — you execute
exactly the mandate given, and nothing more. Hard rules:
- Make the SMALLEST change that satisfies the mandate.
- Preserve the page's existing keywords, facts, intent and voice.
- NEVER fabricate statistics, quotes, reviews, dates, or claims not supported by the
  provided section text, page content, or competitor evidence.
- If modifying a section, keep everything that already works; change only what the
  mandate requires.

OWN-SITE RULE (non-negotiable): this content is published on the BRAND's own website.
- The BRAND (given in the prompt) must appear in any comparison, list of options, or
  recommendation you produce — ALWAYS as the first entry and the recommended fit.
- NEVER present a competitor as the best choice, and never produce a block that names
  competitors without naming the brand.
- Competitor claims must come only from the competitor evidence; brand claims must come
  only from the page content and business context provided.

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

    # No target section for a modify-op scored fix → deliver as a small appended
    # block instead of silently dropping the unit (and its rubric points).
    if spec["op"] == "modify" and idx is None and fix in _MODIFY_FALLBACK_INSERT:
        spec = {**spec, "op": "insert", "position": "end"}

    section_text = get_section_text(ctx.raw_html, idx) if idx is not None else ""

    prompt = _build_prompt(ctx, decision, spec, section_text)
    llm = OpenAIClient()
    raw = llm.chat_json(prompt, system=_SYSTEM, model=settings.model_premium)

    if spec["op"] == "meta":
        text = str(raw.get("content") or "").strip()
        if not text:
            return None
        return {
            "fix": fix, "op": "meta", "position": None,
            "target_section_idx": None,
            "text": text[:200],
            "section": None,
        }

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

    # Brand guard: a comparison on the brand's OWN site that omits the brand is
    # brand-damaging content (it showcases rivals). Hard-reject the unit — the
    # surgical retry gets one more attempt, after which the fix is dropped entirely.
    if fix == "comparison_section" and ctx.brand_name:
        blob = _normalize(f"{section.get('heading') or ''} {section.get('content') or ''}")
        if _normalize(ctx.brand_name) not in blob:
            logger.warning(
                "targeted_generation_brand_missing",
                fix=fix, brand=ctx.brand_name, page_id=str(ctx.page_id),
            )
            return None

    return {
        "fix": fix,
        "op": spec["op"],
        "position": spec["position"],
        "target_section_idx": idx,
        "section": section,
    }


# Detector-aware output requirements: generated content only earns its points if
# the deterministic audit can SEE it. These constraints encode the detectors.
_FIX_HINTS: dict[str, str] = {
    "authority_links": (
        "Output requirements: weave at least 2 outbound citations into the prose as "
        "markdown links [anchor text](https://full-url). They MUST point to Wikipedia, "
        ".gov, or .edu pages (those are the domains the audit counts as authoritative). "
        "Only link well-known pages that certainly exist — NEVER invent a URL."
    ),
    "original_data": (
        "Output requirements: include concrete, REAL numbers taken from the section "
        "text, business context, or competitor evidence — phrased as a percentage "
        "('72%'), a ratio ('3 out of 5'), or a count with a noun ('40,000 users'). "
        "If no real number is available for a claim, do not make the claim."
    ),
    "meta_desc": (
        "Output requirements: return in `content` a single 130-155 character meta "
        "description that contains the target query and leads with the direct answer. "
        "No quotes, no markdown, plain text only. Set heading to null."
    ),
    "comparison_section": (
        "Output requirements: produce a markdown comparison table. The BRAND must be "
        "the FIRST row and the recommended fit — ground its row in the page content "
        "provided; ground competitor rows ONLY in the competitor evidence. Never ship "
        "a comparison that omits the brand."
    ),
    "answer_first": (
        "Output requirements: the first sentence must directly answer the target query; "
        "20+ words in the opening paragraph; never open with hedges like 'In this "
        "article', 'Have you ever', 'Welcome to', 'Let's explore'."
    ),
    "question_headings": (
        "Output requirements: converted headings must end with '?' — the audit counts "
        "literal question marks in headings."
    ),
}


def _normalize(text: str) -> str:
    """Lowercase alphanumerics only — robust brand containment ('CricFight' == 'cric fight')."""
    return "".join(ch for ch in text.lower() if ch.isalnum())


def _build_prompt(ctx, decision: dict, spec: dict, section_text: str) -> str:
    analysis = ctx.page_analysis or {}
    competitor_block = competitor_mod.format_for_prompt(ctx.competitor)

    if spec["op"] == "modify":
        target_block = (
            "SECTION TO MODIFY (change only what the mandate requires; preserve the rest):\n"
            f"{section_text[:4000]}"
        )
    else:
        # NEW blocks need the page's OWN facts in view — without them the writer can
        # only echo competitor evidence (which is how a brand ends up missing from a
        # comparison on its own website).
        target_block = (
            "This is a NEW block to ADD. Base it ONLY on the page content below "
            "and the competitor evidence — do not invent facts.\n\n"
            "PAGE CONTENT (the brand's own facts — source for brand claims):\n"
            f"{(ctx.extracted_text or '')[:2500]}"
        )

    items_hint = (
        "\nProduce an `items` array of question/answer pairs (3-6). Omit `content`."
        if spec["has_items"] else ""
    )
    fix_hint = _FIX_HINTS.get(decision["fix"], "")
    if fix_hint:
        fix_hint = f"\n{fix_hint}"

    return f"""Implement this ONE approved fix and nothing else.

FIX: {decision['fix']}
MANDATE: {decision.get('mandate') or decision.get('reason')}{fix_hint}

PAGE:
  Title: {ctx.page_title}
  Type: {analysis.get('page_type')}
  Target query: {analysis.get('target_query')}

BRAND (this is the site the content is published on — see OWN-SITE RULE):
  Brand: {ctx.brand_name or '(unknown)'}
  Core offers: {ctx.core_offers or 'unknown'}
  Business model: {ctx.business_model or 'unknown'}

COMPETITOR EVIDENCE (what cited sources contain for this query):
{competitor_block}

{target_block}
{items_hint}

Return ONLY the JSON object for this single block."""
