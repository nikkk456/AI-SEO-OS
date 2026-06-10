"""
Stage 2 — Fix Evaluation (Pass-1 LLM).

One focused call whose ONLY job is to decide which fixes to apply and why. It
produces NO content — only a structured, locked decision object that becomes the
hard contract for Stage 3. Separating the decision from the generation makes it
impossible for the generator to silently contradict the decision.

Inputs: full page outline (structure visibility, no raw volume), audit facts as
ground truths, the competitor citation gap, page analysis, and business context.
"""

from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

from . import audit_facts as audit_facts_mod
from . import competitor as competitor_mod
from .validators import FIX_KEYS, validate_changes

logger = get_logger(__name__)

_SYSTEM = """You are a senior SEO strategist and information architect — NOT a content writer.

Decide ONLY which structural changes would help AI answer engines (Google AI
Overviews, ChatGPT, Perplexity, Gemini) cite this page, WITHOUT damaging its existing
SEO, topical relevance, UX, or intent. You produce DECISIONS, not content.

CORE PHILOSOPHY:
- Assume the content was written AFTER keyword research. Default action is PRESERVE.
- A fix must EARN its place. Never assume a fix is needed. A blog article is not a homepage.
- Use the competitor citation gap as evidence of what makes this query's answers citable.

THE 9 FIXES — assign each a status (apply | optional | skip) with a one-sentence reason:
  answer_first       — add a direct answer-first opening for the target query
  faq                — add/surface an FAQ block (from questions the content already answers)
  question_headings  — convert vague headings to question form (without changing meaning)
  citable_blocks     — break dense prose into discrete, quotable blocks
  entity_enrichment  — add coverage of key entities the cited sources have
  author_signal      — add an author/expertise signal
  schema             — add/improve JSON-LD schema
  comparison_section — add a comparison table or structured list
  summary_block      — add a TL;DR / key-takeaways block

HARM RULES (skip + say why):
- Never add company/brand descriptions to informational articles.
- Never add FAQs to a blog listing page.
- Never convert every heading into a question.
- Never add answer-first when the page already answers the query well.
- Never rewrite large sections of already well-optimised content.

For every fix you mark "apply", give:
  - target_section_idx: the outline section index the fix acts on, or null if it is a
    NEW page-level section (e.g. a new FAQ or summary block that gets appended).
  - mandate: an explicit, testable instruction for the writer ("You MUST add a 2-3
    sentence answer to '<query>' at the very top, preserving the existing keyword.").

Return ONLY valid JSON:
{
  "decisions": [
    {"fix": "<one of the 9 keys>", "status": "apply | optional | skip",
     "reason": "one sentence", "target_section_idx": 0, "mandate": "explicit instruction or null"}
  ],
  "competitor_gaps_to_address": ["specific gap from the competitor analysis this page should close"]
}"""


def evaluate_fixes(ctx) -> dict:
    """Run Stage 2 → locked fix-decision object. ``ctx`` is a RestructureContext."""
    prompt = _build_prompt(ctx)

    llm = OpenAIClient()
    raw = llm.chat_json(prompt, system=_SYSTEM, model=settings.model_premium)

    return _validate_decisions(raw, outline_len=len(ctx.outline))


def _build_prompt(ctx) -> str:
    analysis = ctx.page_analysis or {}
    outline_block = "\n".join(
        f"  [{s['idx']}] (h{s['level']}) {s['heading'] or '(intro)'} — {s.get('summary') or ''}"
        for s in ctx.outline
    ) or "  (no outline)"

    competitor_block = competitor_mod.format_for_prompt(ctx.competitor)
    audit_block = audit_facts_mod.format_for_prompt(ctx.audit)

    return f"""Decide the AEO fixes for this page. Preserve by default; every fix must earn its place.

PAGE ANALYSIS:
  Type: {analysis.get('page_type')}
  Intent: {analysis.get('primary_intent')}
  Topic: {analysis.get('primary_topic')}
  Target query: {analysis.get('target_query')}
  Content quality: {analysis.get('content_quality')}
  Structure quality: {analysis.get('existing_structure_quality')}

BUSINESS CONTEXT:
  Business model: {ctx.business_model or 'unknown'}
  Target audience: {ctx.target_audience or 'unknown'}
  Core offers: {ctx.core_offers or 'unknown'}
  EEAT band: {ctx.eeat_band}

PAGE OUTLINE (every section; use the idx to target fixes):
{outline_block}

AUDIT FACTS (ground truth — already measured on this page):
{audit_block}

COMPETITOR CITATION GAP (what currently-cited sources contain for this query):
{competitor_block}

Evaluate ALL 9 fixes. Return ONLY the JSON object."""


def _validate_decisions(raw: dict, outline_len: int) -> dict:
    """Normalize the locked decision object + derive frontend-compatible views."""
    raw = raw or {}
    decisions: list[dict] = []
    for d in (raw.get("decisions") or []):
        if not isinstance(d, dict):
            continue
        fix = str(d.get("fix") or "").strip().lower()
        if fix not in FIX_KEYS:
            continue
        status = str(d.get("status") or "").strip().lower()
        if status not in {"apply", "optional", "skip"}:
            status = "skip"
        idx = d.get("target_section_idx")
        if isinstance(idx, bool):  # guard: bool is an int subclass
            idx = None
        elif isinstance(idx, int):
            idx = idx if 0 <= idx < outline_len else None
        else:
            idx = None
        decisions.append({
            "fix": fix,
            "status": status,
            "reason": str(d.get("reason") or "")[:400],
            "target_section_idx": idx,
            "mandate": str(d.get("mandate") or "")[:600] or None,
        })

    # Keep one decision per fix (first wins) for a clean locked contract.
    seen: set[str] = set()
    deduped: list[dict] = []
    for d in decisions:
        if d["fix"] in seen:
            continue
        seen.add(d["fix"])
        deduped.append(d)

    apply_optional = [
        {"fix": d["fix"], "status": d["status"], "reason": d["reason"]}
        for d in deduped if d["status"] in {"apply", "optional"}
    ]
    skipped = [
        {"fix": d["fix"], "reason": d["reason"]}
        for d in deduped if d["status"] == "skip"
    ]

    gaps = [str(g).strip()[:300] for g in (raw.get("competitor_gaps_to_address") or [])
            if str(g or "").strip()][:10]

    return {
        "decisions": deduped,
        "recommended_changes": validate_changes(apply_optional, with_status=True),
        "changes_to_skip": validate_changes(skipped, with_status=False),
        "competitor_gaps_to_address": gaps,
        "approved": [d for d in deduped if d["status"] == "apply"],
    }
