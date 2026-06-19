"""
Outline Generator — Phase 3, Call 1 of the business-asset article pipeline.

Generates a structured outline from the research_context + the content-type
rulebook, then AUDITS it deterministically and regenerates (naming the gaps) if
it fails. Fixing structure here — before any prose is written — is the cost and
quality win: a 1,400-word draft is never produced on a bad skeleton.

The outline the LLM must return:
  {
    "h1": "...",
    "sections": [
      {"heading": "H2 phrased as a question",
       "purpose": "what this section does",
       "entities": ["required entities covered here"],
       "carries_information_gain": ["info-gain angle(s) owned here"],
       "carries_business": true|false,
       "structure": "paragraphs|list|table|steps"}
    ],
    "faq_section": ["question", ...],
    "cta": {"placement": "...", "url": "<business_context.cta_url>"}
  }

The audit is deterministic (no LLM): required-entity coverage, info-gain
representation, business presence by the rule's integration level, FAQ minimum,
H1 + CTA-url presence, and a content-type structure expectation (e.g. a How-To
must have a steps section).
"""

from __future__ import annotations

from core.config import settings
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient
from modules.content_generation.content_type_rulebook import (
    ContentTypeRule,
    INTEG_CORE,
    INTEG_MODERATE,
)

logger = get_logger(__name__)

MAX_RETRIES = 2
ENTITY_COVERAGE_MIN = 0.85   # share of required entities that must be assigned

_OUTLINE_SYSTEM = """You are an expert content architect. You design the STRUCTURE of an
article before it is written, working strictly from the provided research and the
content-type rules. You do not write prose here — you design the skeleton so the
writer can fill it.

Return STRICT JSON exactly in this shape:
{
  "h1": "compelling H1 (may differ from the title tag)",
  "sections": [
    {"heading": "H2 phrased as a real user question",
     "purpose": "one line on what this section accomplishes",
     "entities": ["which REQUIRED entities this section covers"],
     "carries_information_gain": ["which information-gain angle(s) this section owns, if any"],
     "carries_business": true,
     "structure": "paragraphs | list | table | steps"}
  ],
  "faq_section": ["question 1", "question 2", ...],
  "cta": {"placement": "conclusion", "url": "<copy the business cta_url exactly>"}
}

Rules you MUST follow:
- Every REQUIRED ENTITY must be assigned to at least one section's "entities".
- Every INFORMATION-GAIN OPPORTUNITY must be owned by a section (in "carries_information_gain").
- Mark "carries_business": true on the sections where the product/brand naturally belongs.
- The FAQ section must include ONLY questions that are directly about the management
  topic for the target keyword. SKIP questions about celebrity gossip, individual
  player personal life, diets, opinions, or anything unrelated to team management
  (e.g. "Who is the Chapri player?", "Who is India's no. 1 handsome man?",
  "Is Shubman Gill non-veg?" do NOT belong in a team management article).
- Headings are real user questions, never vague labels like "Overview"."""


class OutlineGenerator:
    def __init__(self, client: OpenAIClient | None = None) -> None:
        self._client = client or OpenAIClient()

    def generate_and_audit(self, research: dict, rule: ContentTypeRule) -> tuple[dict, dict]:
        base_prompt = _build_outline_prompt(research, rule)
        prompt = base_prompt
        outline: dict = {}
        audit: dict = {}
        for attempt in range(MAX_RETRIES + 1):
            try:
                outline = self._client.chat_json(
                    prompt, system=_OUTLINE_SYSTEM, model=settings.model_premium, temperature=0.3
                )
            except Exception as exc:
                logger.warning("outline_generation_failed", attempt=attempt, error=str(exc))
                outline = outline or {}
                break
            audit = _audit_outline(outline, research, rule)
            if audit["passed"]:
                logger.info("outline_passed", attempt=attempt, sections=len(outline.get("sections") or []))
                return outline, audit
            logger.info("outline_failed_audit", attempt=attempt, failures=audit["failures"])
            if attempt < MAX_RETRIES:
                prompt = base_prompt + (
                    "\n\n--- YOUR PREVIOUS OUTLINE FAILED THESE CHECKS — FIX THEM ---\n"
                    + "\n".join(f"- {f}" for f in audit["failures"])
                )
        return outline, audit


# ---------------------------------------------------------------------------
def _build_outline_prompt(research: dict, rule: ContentTypeRule) -> str:
    import json
    bc = research.get("business_context") or {}
    integ = {
        INTEG_CORE: "the product is central — weave it through most sections",
        INTEG_MODERATE: "position the product clearly in a few sections",
    }.get(rule.business_integration_level, "a single honest product mention/CTA is enough")

    approx_sections = max(3, rule.word_count_max // 300)
    refresh_note = ""
    if research.get("refresh_mode"):
        ex = research.get("existing_article") or {}
        refresh_note = (
            "\n--- REFRESH MODE ---\nThis UPDATES an existing article. Keep what works, "
            "fix coverage/structure gaps, refresh stale stats, and improve on the prior "
            f"version. Existing headings: {json.dumps(ex.get('headings') or [])}\n"
        )
    # Strategy identity — for strategy-planned pieces the outline serves the
    # PLANNED article (title, angle, audience), not a generic take on the keyword.
    directive = research.get("strategy_directive") or {}
    rivals = research.get("named_competitors") or []
    directive_note = ""
    if directive.get("planned_title"):
        directive_note = (
            "\n--- STRATEGY DIRECTIVE (binding) ---\n"
            f"PLANNED TITLE: {directive.get('planned_title')}\n"
            f"The H1 MUST be this planned title (you may tighten the wording, but keep its "
            f"promise{' and every named option' if rivals else ''}).\n"
            f"ANGLE: {directive.get('recommended_angle') or '(none)'}\n"
            f"AUDIENCE SEGMENT: {directive.get('target_segment') or '(none)'}\n"
            f"WHY THIS PIECE EXISTS: {directive.get('reason') or '(none)'}\n"
        )
    comparison_note = ""
    if rivals:
        sheets = research.get("comparison_competitors") or []
        comparison_note = (
            "\n--- NAMED HEAD-TO-HEAD COMPARISON ---\n"
            f"This article compares {bc.get('brand') or 'our product'} against: {', '.join(rivals)}.\n"
            "Required structure: a comparison-table section near the TOP (structure: 'table'), "
            "then ONE individual section per option (our product first, then each rival BY NAME), "
            "an evaluation-criteria section, and a clear-verdict section. "
            "Base rival sections strictly on the COMPETITOR FACT SHEETS below.\n"
            f"COMPETITOR FACT SHEETS:\n{json.dumps(sheets, indent=2)}\n"
        )
    return f"""Design the outline for this article.
{refresh_note}{directive_note}{comparison_note}

CONTENT TYPE: {rule.id} ({rule.name})
Structure requirements for this type:
{chr(10).join(f"  - {s}" for s in rule.structure_requirements)}
Word-count range: {rule.word_count_min}-{rule.word_count_max} | FAQ minimum: {rule.faq_minimum}
Aim for roughly {approx_sections} H2 sections to FIT the word range — fewer, deeper
sections for shorter content types (do not pad a short type with extra sections).
Business integration: {integ}
CTA style: {rule.cta_style}

KEYWORD: {research.get('keyword')}
ANSWER-FIRST OPENING (seed): {research.get('answer_first_opening') or '(write an answer-first opening)'}

REQUIRED ENTITIES (every one must be assigned to a section — these are pre-filtered
to be relevant to the brand_angle; if any entity seems off-topic or unrelated to
{bc.get('brand_angle') or research.get('keyword')}, group it into the most relevant section briefly):
{json.dumps(research.get('required_entities') or [], indent=2)}

INFORMATION-GAIN OPPORTUNITIES (each must own a section — this is why the article deserves to exist):
{json.dumps(research.get('information_gain_opportunities') or [], indent=2)}

PAA + FAQ QUESTIONS — include ONLY questions about the management topic (see rules above).
Skip any question about celebrity trivia, personal life, or opinions unrelated to team management:
{json.dumps(((research.get('paa_questions') or []) + (research.get('faq_candidates') or []))[:12], indent=2)}

COMPETITOR HEADINGS (for awareness — do NOT copy, go beyond them):
{json.dumps((research.get('competitor_headings') or [])[:15], indent=2)}

BUSINESS CONTEXT (brand to integrate + cta_url to use):
{json.dumps(bc, indent=2)}

BRAND TONE: {research.get('brand_tone') or '(neutral, helpful)'}
AUDIENCE PERSONA (design sections that address THIS reader's real pains):
{json.dumps(research.get('audience_persona') or {}, indent=2)}

Remember: the OPENING/answer-first section must both answer the query AND introduce the
product as the solution (so the page is not purely informational). Keep the outline tight
enough to fit the {rule.word_count_max}-word maximum — do not over-section.

Design the outline now."""


# ---------------------------------------------------------------------------
def _audit_outline(outline: dict, research: dict, rule: ContentTypeRule) -> dict:
    failures: list[str] = []
    sections = outline.get("sections") or []

    if not (outline.get("h1") or "").strip():
        failures.append("Missing H1.")
    if not sections:
        failures.append("No sections.")

    # Pool of text where an entity could be 'assigned'.
    assigned_text = " ".join(
        " ".join([
            s.get("heading", ""),
            s.get("purpose", ""),
            " ".join(s.get("entities") or []),
        ])
        for s in sections
    ).lower()

    required = research.get("required_entities") or []
    if required:
        missing = [e for e in required if e.lower() not in assigned_text]
        coverage = 1.0 - (len(missing) / len(required))
        if coverage < ENTITY_COVERAGE_MIN:
            failures.append(
                f"Only {coverage:.0%} of required entities assigned (need {ENTITY_COVERAGE_MIN:.0%}). "
                f"Missing: {', '.join(missing[:8])}"
            )

    # Information-gain representation.
    opps = research.get("information_gain_opportunities") or []
    if opps:
        carried = sum(1 for s in sections if (s.get("carries_information_gain") or []))
        need = min(len(opps), 3)
        if carried < need:
            failures.append(f"Information-gain under-represented: {carried} sections carry it, need >= {need}.")

    # Business presence by integration level.
    biz_sections = sum(1 for s in sections if s.get("carries_business"))
    need_biz = {INTEG_CORE: 3, INTEG_MODERATE: 2}.get(rule.business_integration_level, 1)
    if biz_sections < need_biz:
        failures.append(f"Business presence too low: {biz_sections} sections, need >= {need_biz} for this type.")

    # FAQ minimum.
    faqs = outline.get("faq_section") or []
    if rule.faq_minimum and len(faqs) < rule.faq_minimum:
        failures.append(f"FAQ section has {len(faqs)} questions, need >= {rule.faq_minimum}.")

    # CTA url present.
    cta_url = ((outline.get("cta") or {}).get("url") or "").strip()
    if not cta_url:
        failures.append("CTA url missing from the outline.")

    # Content-type structure expectation (a representative, deterministic check).
    structures = " ".join((s.get("structure") or "") for s in sections).lower()
    if rule.id == "2" and "steps" not in structures:
        failures.append("How-To outline has no 'steps' section.")
    if rule.id in ("3", "7") and "table" not in structures:
        failures.append(f"Type {rule.id} outline has no comparison 'table' section.")

    # Named head-to-head: every planned rival must own outline real estate, and
    # the H1 must keep the planned comparison promise (each rival named in it).
    rivals = research.get("named_competitors") or []
    if rivals:
        h1 = (outline.get("h1") or "").lower()
        pool = assigned_text + " " + h1
        missing = [r for r in rivals if r.lower() not in pool]
        if missing:
            failures.append(
                f"Named competitors missing from the outline: {', '.join(missing)} — "
                f"each rival needs its own section (use the COMPETITOR FACT SHEETS)."
            )
        missing_h1 = [r for r in rivals if r.lower() not in h1]
        if missing_h1:
            failures.append(
                f"H1 must name every compared option (missing: {', '.join(missing_h1)}) — "
                f"follow the PLANNED TITLE."
            )

    return {"passed": not failures, "failures": failures, "section_count": len(sections)}
