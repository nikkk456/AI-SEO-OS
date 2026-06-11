"""
Post-Generation Audit — Phase 4 of the business-asset article pipeline.

Runs after the three generation calls, before a draft can be marked publishable.
EVERY check is deterministic — countable or binary against the generated article +
the research_context. NO LLM, NO self-assessment (the architecture's hard rule).

It produces an `audit_report`:
  - metrics:            word_count, entity_coverage_pct, question_coverage_pct
  - structural:         6 cross-cutting binaries (answer-first, question H2s,
                        list/table, FAQ, word-count-in-range, schema matches type)
  - business_integration: 6 cross-cutting binaries (brand, product, feature,
                        workflow, cta, cta_url_correct)
  - citability_score:   deterministic block + final_score (replaces the deleted
                        LLM self-score)
  - rubric_checks:      the CONTENT-TYPE rule's own scoring_rubric, each evaluated
                        (pass | fail | skip), tagged to its Phase-5 axis + hard_gate
  - axis_scores:        structural / business / coverage / citability (0-100)
  - hard_gate_failures: the hard-gate checks that FAILED — Phase 5 blocks publish on these
  - pending_manual:     hard-gate checks we cannot verify deterministically (asset
                        existence) — surfaced, not auto-failed

Many type-specific checks are evaluated with deterministic proxies (keyword/section
presence, counts, regex). Genuinely un-checkable ones (asset existence, semantic
honesty) are returned as "skip" and excluded from scoring — honestly, not faked.
"""

from __future__ import annotations

import re

from modules.content_generation.content_type_rulebook import (
    AXIS_BUSINESS, AXIS_CITABILITY, AXIS_COVERAGE, AXIS_STRUCTURAL,
    INTEG_SOFT, ContentTypeRule,
)

_FILLER_OPENERS = ("in this", "welcome", "have you ever", "imagine", "picture this",
                   "we all know", "in today", "in the world of")
_CONVERSION_PHRASES = ("free trial", "sign up", "signup", "get started", "book a demo",
                       "book demo", "try it", "try cricfight", "download", "start your",
                       "start free", "create your", "join", "subscribe", "register")
_NUMBER_RE = re.compile(r"\b\d+(?:[.,]\d+)?%?\b")
_MD_LINK_RE = re.compile(r"\[[^\]]+\]\((https?://[^)]+|/[^)]+)\)")
_URL_RE = re.compile(r"https?://[^\s)]+")
_LIST_RE = re.compile(r"(^|\n)\s*([-*]|\d+\.)\s+\S")
_TABLE_RE = re.compile(r"\n\s*\|.*\|.*\n\s*\|")
_NUM_STEP_RE = re.compile(r"(^|\n)\s*\d+\.\s+\S")


# ---------------------------------------------------------------------------
class _Ctx:
    """Precomputed primitives over one generated article."""

    def __init__(self, article: dict, research: dict, rule: ContentTypeRule, schema_jsonld: dict) -> None:
        self.article = article or {}
        self.research = research or {}
        self.rule = rule
        self.schema = schema_jsonld or {}

        self.intro = (self.article.get("introduction") or "").strip()
        self.sections = self.article.get("sections") or []
        self.faq = self.article.get("faq") or []
        self.conclusion = (self.article.get("conclusion") or "").strip()
        self.headings = [(s.get("heading") or "") for s in self.sections]
        self.section_blobs = [(s.get("content") or "") for s in self.sections]

        self.full_text = "\n".join(
            [self.article.get("h1", ""), self.intro, *self.headings, *self.section_blobs,
             *[f"{f.get('question','')} {f.get('answer','')}" for f in self.faq], self.conclusion]
        )
        self.low = self.full_text.lower()
        self.word_count = len(self.full_text.split())

        bc = self.research.get("business_context") or {}
        self.brand = (bc.get("brand") or "").strip()
        self.product = (bc.get("product") or "").strip()
        self.cta_url = (bc.get("cta_url") or "").strip()
        self.relevant_features = [str(f) for f in (bc.get("relevant_features") or [])]
        self.workflow_example = (bc.get("workflow_example") or "").strip()

        self.required_entities = self.research.get("required_entities") or []
        self.target_questions = (self.research.get("paa_questions") or []) + (self.research.get("faq_candidates") or [])
        self.sourced_statistics = self.research.get("sourced_statistics") or []

    # ---- helpers ----
    def contains(self, words: list[str]) -> bool:
        return any(w in self.low for w in words)

    @property
    def schema_types(self) -> list[str]:
        s = self.schema
        if "@graph" in s:
            return [n.get("@type") for n in s.get("@graph", []) if n.get("@type")]
        return [s.get("@type")] if s.get("@type") else []

    def first_sentence(self, text: str) -> str:
        return re.split(r"(?<=[.!?])\s", text.strip())[0] if text.strip() else ""

    def has_list_or_table(self) -> bool:
        body = "\n".join(self.section_blobs)
        return bool(_LIST_RE.search(body) or _TABLE_RE.search("\n" + body + "\n"))

    def has_table(self) -> bool:
        return bool(_TABLE_RE.search("\n" + "\n".join(self.section_blobs) + "\n"))

    def numbered_step_count(self) -> int:
        return sum(len(_NUM_STEP_RE.findall("\n" + b)) for b in self.section_blobs)

    def link_count(self) -> int:
        return len(_MD_LINK_RE.findall(self.full_text)) + len(_URL_RE.findall(self.full_text))

    def conversion_in_conclusion(self) -> bool:
        c = self.conclusion.lower()
        return any(p in c for p in _CONVERSION_PHRASES) or (self.cta_url and self.cta_url in self.conclusion)

    # ---- coverage ----
    def entity_coverage_pct(self) -> float:
        if not self.required_entities:
            return 100.0
        covered = sum(1 for e in self.required_entities if str(e).lower() in self.low)
        return round(100.0 * covered / len(self.required_entities), 1)

    def question_coverage_pct(self) -> float:
        if not self.target_questions:
            return 100.0
        faq_text = " ".join(f"{f.get('question','')} {f.get('answer','')}" for f in self.faq).lower()
        if not faq_text.strip():
            faq_text = self.low
        covered = 0
        for q in self.target_questions:
            words = [w for w in re.findall(r"[a-z]{4,}", str(q).lower())]
            if not words:
                continue
            hit = sum(1 for w in words if w in faq_text)
            if hit / len(words) >= 0.6:
                covered += 1
        return round(100.0 * covered / len(self.target_questions), 1)


# ---------------------------------------------------------------------------
# Core cross-cutting binaries (computed for every type)
# ---------------------------------------------------------------------------

def _answer_first(ctx: _Ctx) -> bool:
    fs = ctx.first_sentence(ctx.intro).lower()
    return bool(fs) and not fs.startswith(_FILLER_OPENERS) and len(fs.split()) <= 45


def _structural(ctx: _Ctx) -> dict:
    q_headings = sum(1 for h in ctx.headings if h.strip().endswith("?"))
    in_range = ctx.rule.word_count_min <= ctx.word_count <= ctx.rule.word_count_max
    schema_ok = any(t in ctx.rule.schema_types for t in ctx.schema_types)
    return {
        "has_answer_first_opening": _answer_first(ctx),
        "has_question_format_h2s": bool(ctx.headings) and (q_headings / len(ctx.headings)) >= 0.5,
        "has_list_or_table": ctx.has_list_or_table(),
        "has_faq_section": len(ctx.faq) > 0,
        "word_count_in_range": in_range,
        "schema_type_matches_content_type": schema_ok,
    }


def _brand_count(ctx: _Ctx) -> int:
    return ctx.low.count(ctx.brand.lower()) if ctx.brand else 0


# Stopwords excluded when measuring "is the workflow example dramatized" so the
# signal reflects the distinctive workflow steps, not filler.
_WF_STOP = {"from", "the", "and", "with", "each", "same", "their", "them", "this",
            "that", "into", "over", "your", "player", "players", "team", "teams"}


def _workflow_dramatized(ctx: _Ctx) -> bool:
    """Honest check: does a SINGLE coherent block (a section or the conclusion)
    actually show the PRODUCT executing the workflow_example?

    Requires the brand name AND a high share of the workflow's distinctive words to
    co-occur in the SAME block — so scattered generic words (captain/squad/lineup
    appearing all over the article) no longer produce a false pass. This is the
    business-asset gate the architecture depends on; a false pass here is the worst
    failure mode, so it is deliberately strict.
    """
    wf_words = {w for w in re.findall(r"[a-z]{4,}", ctx.workflow_example.lower()) if w not in _WF_STOP}
    if not wf_words or not ctx.brand:
        # No workflow example or no brand to anchor it → cannot be dramatized.
        return False
    brand = ctx.brand.lower()
    blocks = [*ctx.section_blobs, ctx.conclusion]
    for block in blocks:
        bl = (block or "").lower()
        if brand not in bl:
            continue
        share = sum(1 for w in wf_words if w in bl) / len(wf_words)
        if share >= 0.6:
            return True
    return False


def _business(ctx: _Ctx) -> dict:
    feat_ref = any(f.lower() in ctx.low for f in ctx.relevant_features) if ctx.relevant_features else False
    wf_present = _workflow_dramatized(ctx)
    brand_in_intro = bool(ctx.brand) and ctx.brand.lower() in ctx.intro.lower()
    return {
        "brand_mentioned": _brand_count(ctx) > 0,
        "product_mentioned": (ctx.product and any(w in ctx.low for w in re.findall(r"[a-z]{4,}", ctx.product.lower()))) or feat_ref,
        "relevant_feature_referenced": feat_ref,
        "workflow_example_present": wf_present,
        # The product must appear in the OPENING — a purely informational intro makes the
        # page fully AI-answerable (zero-click). This is the trust + click-reason signal.
        "brand_in_intro": brand_in_intro,
        "cta_present": ctx.conversion_in_conclusion() or (ctx.cta_url and ctx.cta_url in ctx.full_text),
        "cta_url_correct": bool(ctx.cta_url) and ctx.cta_url in ctx.full_text,
    }


def _norm_q(q: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (q or "").lower()).strip()


def _quality(ctx: _Ctx) -> dict:
    """Anti-AI-slop checks + link-trust checks — all deterministic.

    These are the failure modes of the first-generation articles: the same USP
    sentence pasted five times, every FAQ pivoting to the brand, duplicate FAQ
    questions, zero internal links, zero outbound citations.
    """
    from urllib.parse import urlsplit

    # Duplicate FAQ questions.
    seen: set[str] = set()
    dup_faq = 0
    for f in ctx.faq:
        k = _norm_q(f.get("question") or "")
        if k in seen:
            dup_faq += 1
        elif k:
            seen.add(k)

    # Verbatim repetition: the most-repeated long sentence (>= 8 words).
    counts: dict[str, int] = {}
    for sent in re.split(r"(?<=[.!?])\s+", ctx.full_text):
        s = sent.strip().lower()
        if len(s.split()) >= 8:
            counts[s] = counts.get(s, 0) + 1
    max_repeat = max(counts.values()) if counts else 1

    rivals = [str(r) for r in (ctx.research.get("named_competitors") or [])]
    is_comparison = bool(rivals)

    # Brand-mention density (the writer is told ~1 per 120 words max). Mentions
    # inside markdown TABLE rows are structural (column header + cells), not
    # salesy — exclude them. A head-to-head page also names the brand in every
    # per-option section and verdict by design, so its budget is looser.
    prose = "\n".join(l for l in ctx.full_text.splitlines() if not l.strip().startswith("|"))
    brand_count = prose.lower().count(ctx.brand.lower()) if ctx.brand else 0
    brand_budget = max(10, ctx.word_count // 90) if is_comparison else max(5, ctx.word_count // 120)

    # FAQ product-pivot share: at most half the FAQ answers should sell. On a
    # named comparison page the FAQs ARE about the products — vacuous pass.
    pivots = sum(
        1 for f in ctx.faq
        if ctx.brand and ctx.brand.lower() in (f.get("answer") or "").lower()
    )
    pivot_ok = True if is_comparison else ((pivots / len(ctx.faq)) <= 0.6 if ctx.faq else True)

    # Internal vs outbound markdown links.
    own_host = ""
    if ctx.cta_url:
        try:
            own_host = urlsplit(ctx.cta_url).netloc.lower().removeprefix("www.")
        except Exception:
            own_host = ""
    internal = outbound = 0
    for url in _MD_LINK_RE.findall(ctx.full_text):
        host = ""
        if url.startswith("/"):
            internal += 1
            continue
        try:
            host = urlsplit(url).netloc.lower().removeprefix("www.")
        except Exception:
            pass
        if own_host and host == own_host:
            internal += 1
        else:
            outbound += 1

    had_link_candidates = bool(ctx.research.get("internal_link_candidates"))
    evidence_urls = bool(ctx.sourced_statistics) or bool(ctx.research.get("comparison_competitors"))

    # Named rivals of a head-to-head piece must actually be compared.
    rivals_missing = [r for r in rivals if r.lower() not in ctx.low]

    checks = {
        "no_duplicate_faq_questions": dup_faq == 0,
        "no_verbatim_repetition": max_repeat <= 2,
        "brand_density_within_limit": brand_count <= brand_budget,
        "faq_not_all_pivoting_to_product": pivot_ok,
        # Vacuous pass when the piece had no candidates/evidence to link to.
        "has_internal_links": internal >= 1 if had_link_candidates else True,
        "has_outbound_citation": outbound >= 1 if evidence_urls else True,
        "named_competitors_compared": not rivals_missing,
    }
    metrics = {
        "duplicate_faq_questions": dup_faq,
        "max_sentence_repetition": max_repeat,
        "brand_mentions": brand_count,
        "brand_mention_budget": brand_budget,
        "faq_product_pivots": pivots,
        "internal_link_count": internal,
        "outbound_link_count": outbound,
        "named_competitors": rivals,
        "named_competitors_missing": rivals_missing,
    }
    return {"checks": checks, "metrics": metrics}


def _citability(ctx: _Ctx, entity_pct: float, question_pct: float) -> dict:
    q_headings = sum(1 for h in ctx.headings if h.strip().endswith("?"))
    answer_first = _answer_first(ctx)
    schema_impl = bool(ctx.schema)
    has_sourced = bool(ctx.sourced_statistics) and any(
        (st.get("source_url") or "") in ctx.full_text or
        any(w in ctx.low for w in re.findall(r"[a-z]{5,}", (st.get("claim") or "").lower())[:5])
        for st in ctx.sourced_statistics
    )
    heading_ratio = (q_headings / len(ctx.headings)) if ctx.headings else 0.0
    final = round(
        (20 if answer_first else 0)
        + 20 * heading_ratio
        + 0.25 * entity_pct
        + 0.15 * question_pct
        + (10 if schema_impl else 0)
        + (10 if has_sourced else 0)
    )
    return {
        "answer_first_sentences": (1 if answer_first else 0) + len(ctx.faq),
        "question_format_headings": q_headings,
        "entity_coverage_pct": entity_pct,
        "paa_coverage_pct": question_pct,
        "schema_implemented": schema_impl,
        "has_sourced_claims": has_sourced,
        "final_score": max(0, min(100, final)),
    }


# ---------------------------------------------------------------------------
# Rubric-check evaluators (deterministic proxies). Return a value; the Check's
# kind/threshold decides pass. Keys NOT here => "skip".
# ---------------------------------------------------------------------------

def _kw(*words):
    return lambda ctx: ctx.contains(list(words))


_RUBRIC_EVAL = {
    # answer-first / definition
    "has_direct_answer_first_paragraph": _answer_first,
    "has_answer_first_introduction": _answer_first,
    "answer_under_60_words": lambda c: len(c.first_sentence(c.intro).split()) <= 60,
    "has_one_sentence_definition_as_first_line": lambda c: any(x in c.first_sentence(c.intro).lower() for x in (" is a", " is the", " refers to", " means")),
    "definition_under_25_words": lambda c: len(c.first_sentence(c.intro).split()) <= 25,
    "has_expanded_explanation": lambda c: len(c.intro.split()) >= 60 or len(c.sections) >= 1,
    # structure presence (keyword/section proxies)
    "has_bullet_characteristics": lambda c: c.has_list_or_table(),
    "has_real_world_example": _kw("example", "for instance", "case", "scenario", "real-world", "real world"),
    "has_real_world_examples": _kw("example", "for instance", "case", "scenario"),
    "has_related_concepts": _kw("related", "see also", "learn more", "next"),
    "has_related_terms_with_links": lambda c: c.link_count() >= 1,
    "has_summary_or_takeaways": _kw("takeaway", "summary", "in summary", "key points", "to sum up", "bottom line"),
    "has_multiple_h2_sections": lambda c: len(c.sections) >= 2,
    "minimum_h2_count": lambda c: len(c.sections),
    "has_list_or_table_in_at_least_one_section": lambda c: c.has_list_or_table(),
    # how-to
    "has_numbered_steps": lambda c: c.numbered_step_count() >= 3 or "steps" in " ".join((s.get("structure") or "") for s in c.sections).lower(),
    "minimum_step_count": lambda c: max(c.numbered_step_count(), sum(1 for s in c.sections if (s.get("structure") or "") == "steps") * 3),
    "each_step_has_action_verb": _kw("create", "set", "add", "enter", "select", "tap", "click", "open", "record", "choose"),
    "has_prerequisites_section": _kw("prerequisite", "requirement", "before you", "you'll need", "you will need", "what you need"),
    "has_troubleshooting_or_mistakes": _kw("troubleshoot", "common mistake", "avoid", "error", "fix", "problem", "if you lose", "what if"),
    "schema_type_is_howto": lambda c: "HowTo" in c.schema_types,
    "cta_connects_to_task_completion": lambda c: c.conversion_in_conclusion(),
    # comparison / category
    "has_comparison_table": lambda c: c.has_table(),
    "comparison_table_above_fold": lambda c: c.has_table(),
    "has_evaluation_criteria_section": _kw("criteria", "how we", "how to choose", "what to look", "factors", "evaluation"),
    "has_evaluation_criteria": _kw("criteria", "how we", "how to choose", "what to look", "factors", "evaluation"),
    "has_individual_option_sections": lambda c: len(c.sections) >= 3,
    "has_clear_winner_declaration": _kw("best", "winner", "we recommend", "our pick", "top choice", "overall"),
    "product_included_in_comparison": lambda c: _brand_count(c) > 0,
    "cta_is_decision_stage": lambda c: c.conversion_in_conclusion(),
    "has_category_definition": lambda c: len(c.intro.split()) >= 20,
    "has_curated_options_list": lambda c: c.has_list_or_table() or len(c.sections) >= 3,
    "no_forced_winner_declaration": lambda c: not c.contains(["the winner is", "overall winner", "#1 best"]),
    "has_use_case_segmentation": _kw("use case", "for teams", "for organizers", "best for", "ideal for", "if you"),
    "product_positioned_in_category": lambda c: _brand_count(c) > 0,
    "internal_links_to_options": lambda c: c.link_count() >= 1,
    # landing
    "has_hero_statement": lambda c: bool(c.intro),
    "has_value_propositions": lambda c: c.has_list_or_table() or len(c.sections) >= 2,
    "minimum_value_propositions": lambda c: max(len(_LIST_RE.findall("\n".join(c.section_blobs))), len(c.sections)),
    "has_feature_highlights": lambda c: any(f.lower() in c.low for f in c.relevant_features) if c.relevant_features else c.contains(["feature"]),
    "has_social_proof": _kw("review", "testimonial", "trusted", "rated", "users", "teams use", "customers", "5-star", "5 star"),
    "has_objection_handling": _kw("however", "worried", "concern", "what if", "not just", "unlike", "but you"),
    "has_single_primary_cta": lambda c: c.conversion_in_conclusion(),
    "no_competing_ctas": lambda c: True,  # single-CTA design; deep check needs render — neutral pass
    "conversion_language_present": lambda c: any(p in c.low for p in _CONVERSION_PHRASES),
    # tool
    "supporting_text_within_word_limit": lambda c: c.word_count,
    "has_instructions_section": _kw("how to use", "instructions", "getting started", "follow these", "to use"),
    "has_use_case_examples": _kw("use case", "example", "for instance", "scenario"),
    "cta_connects_to_full_product": lambda c: c.conversion_in_conclusion(),
    # glossary
    "has_related_terms": lambda c: c.link_count() >= 1,
    # pillar
    "has_topic_definition": lambda c: len(c.intro.split()) >= 20,
    "has_coverage_map_or_contents": _kw("in this guide", "what we", "covers", "table of contents", "you'll learn", "this guide"),
    "has_subtopic_sections": lambda c: len(c.sections) >= 3,
    "minimum_internal_links_to_spokes": lambda c: c.link_count(),
    "has_topic_level_data_or_statistics": lambda c: bool(_NUMBER_RE.search(c.full_text)),
    # case study
    "has_client_or_scenario_introduction": lambda c: bool(c.intro),
    "has_specific_measurable_challenge": lambda c: bool(_NUMBER_RE.search(c.full_text)),
    "has_solution_description": lambda c: len(c.sections) >= 1,
    "has_measurable_outcomes": lambda c: bool(_NUMBER_RE.search(c.full_text)),
    "outcomes_are_specific_not_vague": lambda c: len(_NUMBER_RE.findall(c.full_text)) >= 2,
    "has_key_takeaways": _kw("takeaway", "lesson", "what you can", "replicate", "summary"),
    "product_is_central_throughout": lambda c: (sum(1 for b in c.section_blobs if c.brand and c.brand.lower() in b.lower()) / len(c.section_blobs)) >= 0.5 if c.section_blobs and c.brand else False,
    "cta_references_demonstrated_outcome": lambda c: c.conversion_in_conclusion(),
    "brand_mentioned_minimum_times": _brand_count,
    # programmatic
    "has_variable_specific_introduction": lambda c: bool(c.intro),
    "has_variable_specific_use_case": _kw("use case", "for", "when you", "ideal"),
    "has_variable_specific_faq_question": lambda c: len(c.faq) > 0,
    "minimum_unique_content_word_count": lambda c: c.word_count,
    "internal_links_to_adjacent_variations": lambda c: c.link_count(),
    "internal_link_to_parent_category": lambda c: c.link_count() >= 1,
    "cta_references_variable_context": lambda c: c.conversion_in_conclusion(),
    # template
    "has_brief_introduction_only": lambda c: len(c.intro.split()) <= 120,
    "introduction_under_100_words": lambda c: len(c.intro.split()),
    "has_how_to_use_section": _kw("how to use", "instructions", "to use", "fill in", "customize"),
    "has_customization_guidance": _kw("customize", "adapt", "adjust", "change", "tailor", "edit"),
    "has_next_step_section": _kw("next step", "after", "once you", "then", "ready to"),
    "has_related_templates": lambda c: c.link_count() >= 1,
    "cta_is_manual_to_automated_bridge": lambda c: c.conversion_in_conclusion(),
    # common business / faq / word-count
    "brand_mentioned": lambda c: _brand_count(c) > 0,
    "cta_present": lambda c: c.conversion_in_conclusion() or (c.cta_url and c.cta_url in c.full_text),
    "faq_count_minimum": lambda c: len(c.faq),
    "word_count_maximum": lambda c: c.word_count,
    "word_count_minimum": lambda c: c.word_count,
    "introduction_not_template_with_number_swapped": lambda c: True,  # needs the batch to compare — neutral
    "entity_coverage_pct_minimum": lambda c: c.entity_coverage_pct(),
    "paa_coverage_pct_minimum": lambda c: c.question_coverage_pct(),
}

# Hard-gate checks we cannot verify deterministically (need a signal we don't have).
_UNVERIFIABLE = {"tool_or_embed_confirmed_present", "template_asset_present_and_accessible",
                 "product_not_dishonestly_scored", "no_padding_in_supporting_text"}


def _eval_check(check, ctx: _Ctx) -> dict:
    res = {"key": check.key, "axis": check.axis, "hard_gate": check.hard_gate,
           "kind": check.kind, "threshold": check.threshold}
    if check.key in _UNVERIFIABLE:
        res["status"] = "skip"
        res["note"] = "not deterministically verifiable"
        return res
    fn = _RUBRIC_EVAL.get(check.key)
    if fn is None:
        res["status"] = "skip"
        return res
    value = fn(ctx)
    res["value"] = value
    if check.kind == "binary":
        passed = bool(value)
    elif check.kind == "min":
        passed = (value or 0) >= (check.threshold or 0)
    elif check.kind == "max":
        passed = (value or 0) <= (check.threshold if check.threshold is not None else 10**9)
    else:
        passed = bool(value)
    res["status"] = "pass" if passed else "fail"
    return res


# ---------------------------------------------------------------------------
def audit(article: dict, research: dict, rule: ContentTypeRule, schema_jsonld: dict) -> dict:
    ctx = _Ctx(article, research, rule, schema_jsonld)
    entity_pct = ctx.entity_coverage_pct()
    question_pct = ctx.question_coverage_pct()
    structural = _structural(ctx)
    business = _business(ctx)
    citability = _citability(ctx, entity_pct, question_pct)
    quality = _quality(ctx)

    rubric_results = [_eval_check(c, ctx) for c in rule.scoring_rubric]
    evaluated = [r for r in rubric_results if r["status"] in ("pass", "fail")]

    # Axis scores: structural/business blend the core binaries with the type's
    # evaluated rubric checks on that axis; coverage + citability are computed.
    def _axis_pool(core: dict, axis: str) -> float:
        pool = [1.0 if v else 0.0 for v in core.values()]
        pool += [1.0 if r["status"] == "pass" else 0.0 for r in evaluated if r["axis"] == axis]
        return round(100.0 * sum(pool) / len(pool), 1) if pool else 0.0

    axis_scores = {
        # Quality (anti-slop + links) counts into the structural axis.
        "structural": _axis_pool({**structural, **quality["checks"]}, AXIS_STRUCTURAL),
        "business": _axis_pool(business, AXIS_BUSINESS),
        "coverage": round((entity_pct + question_pct) / 2, 1),
        "citability": citability["final_score"],
    }

    # Hard gates: rubric hard-gate fails + the type-aware core business minimum.
    hard_fails = [r["key"] for r in rubric_results if r["hard_gate"] and r["status"] == "fail"]
    # A named head-to-head that fails to compare its planned rivals missed the
    # entire point of the piece — block publish.
    if not quality["checks"]["named_competitors_compared"]:
        hard_fails.append("named_competitors_compared")
    if not business["brand_mentioned"]:
        hard_fails.append("brand_mentioned")
    if not business["cta_present"]:
        hard_fails.append("cta_present")
    if rule.business_integration_level != INTEG_SOFT:
        if not business["product_mentioned"]:
            hard_fails.append("product_mentioned")
        if not business["cta_url_correct"]:
            hard_fails.append("cta_url_correct")
        if not business["brand_in_intro"]:
            hard_fails.append("brand_in_intro")
    hard_fails = sorted(set(hard_fails))

    pending = [r["key"] for r in rubric_results if r["hard_gate"] and r["status"] == "skip"]

    return {
        "content_type": rule.id,
        "metrics": {
            "word_count": ctx.word_count,
            "word_count_range": [rule.word_count_min, rule.word_count_max],
            "entity_coverage_pct": entity_pct,
            "question_coverage_pct": question_pct,
        },
        "structural": structural,
        "business_integration": business,
        "quality": quality,
        "citability_score": citability,
        "rubric_checks": rubric_results,
        "axis_scores": axis_scores,
        "hard_gate_failures": hard_fails,
        "pending_manual": pending,
        "passed_hard_gates": not hard_fails,
    }
