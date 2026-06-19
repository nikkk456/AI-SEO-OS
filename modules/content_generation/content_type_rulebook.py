"""
Content-Type Rulebook — the foundation of the business-asset article architecture.

This module is the SINGLE SOURCE OF TRUTH for how every article is briefed,
written, structured, schema-tagged, given a CTA, audited, and gated for publish.
Content-type classification (Phase 0, Step 1) selects ONE rulebook; that rulebook
then drives all six downstream consumers WITHOUT the generator logic changing:

    classification  -> select rule (this module)
    rule            -> brief template populated
    rule            -> structural requirements injected into the LLM prompt
    rule            -> schema type(s) passed to the programmatic schema builder
    rule            -> CTA pattern + style instructions injected into the prompt
    rule            -> Phase 4 post-generation audit rubric applied
    rule            -> Phase 5 publish-score thresholds + business-integration gate

There are 11 numbered content types. Type 1 splits into two distinct rulebooks
(1A quick-answer vs 1B deep-learning), so this registry holds 12 entries.

Nothing in the generation pipeline should hard-code content-type behaviour. It
reads from here. Changing a rule changes the whole pipeline for that type — that
is the point, and the reason this file is calibrated, not casually edited.

----------------------------------------------------------------------------
Foundation fields (assigned per ARTICLE at Phase 0, not stored here)
----------------------------------------------------------------------------
Every classified article carries these four fields. The rulebook supplies the
DEFAULTS / allowed vocabulary; Phase 0 assigns the actuals for the specific
keyword + business:

    content_type         -> one of VALID_TYPE_IDS (e.g. "2", "1A")
    search_intent        -> informational | instructional | commercial |
                            transactional | navigational | do
    business_intent      -> traffic | authority | lead_gen | signup |
                            demo_booking
    primary_conversion   -> the single action this article optimises for
    secondary_conversion -> the fallback action if the primary is too far

See `ContentClassification` for the per-article structure.
"""

from __future__ import annotations

from dataclasses import dataclass, field

# ---------------------------------------------------------------------------
# Controlled vocabularies (kept as plain strings, documented here, so the
# classifier prompt and the audit code share one definition).
# ---------------------------------------------------------------------------

# Phase-5 score axes. Every Check belongs to exactly one. The publish score is
# the composite of these four; `business` is the hard-minimum axis.
AXIS_STRUCTURAL = "structural"
AXIS_CITABILITY = "citability"
AXIS_COVERAGE = "coverage"
AXIS_BUSINESS = "business"

# How heavily the product/brand must be woven in — drives how strict the
# Phase-5 business-integration hard minimum is for this type.
INTEG_SOFT = "soft"        # educational; a single honest soft CTA is enough
INTEG_MODERATE = "moderate"  # product positioned clearly, not the whole page
INTEG_CORE = "core"        # the product IS the content; brand-empty = auto-fail

# CTA philosophy slugs — injected into the prompt as the CTA instruction.
CTA_EDUCATIONAL_SOFT = "educational_soft"
CTA_ACTION_COMPLETION = "action_completion"
CTA_DECISION_CONFIDENT = "decision_confident"
CTA_SINGLE_PRIMARY = "single_primary"
CTA_UPGRADE_EXPAND = "upgrade_expand"
CTA_CATEGORY_USECASE = "category_usecase"
CTA_BROAD_TRUST = "broad_trust"
CTA_OUTCOME_SPECIFIC = "outcome_specific"
CTA_VARIABLE_AWARE = "variable_aware"
CTA_MANUAL_TO_AUTOMATED = "manual_to_automated"

# Hard prerequisites checked in Phase 1 BEFORE generation. If the asset is
# absent, generation is blocked and the topic is held (never substitute a blog).
PREREQ_TOOL_EMBED = "tool_embed"
PREREQ_TEMPLATE_ASSET = "template_asset"
PREREQ_REAL_OUTCOME_DATA = "real_outcome_data"
PREREQ_GENUINE_VARIATION = "genuine_variation"


# ---------------------------------------------------------------------------
# Data structures
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Check:
    """
    One deterministic post-generation audit check (Phase 4). No LLM judgement —
    every check is countable or binary against the generated article.

    kind:
        "binary" -> the audited boolean must be True
        "min"    -> the audited number must be >= threshold
        "max"    -> the audited number must be <= threshold
    axis:       which Phase-5 score axis this contributes to.
    hard_gate:  if True, failing this check blocks publish regardless of the
                composite score (the architecture's "business integration is a
                hard minimum, not averaged" rule — applied per-check, per-type).
    """
    key: str
    axis: str
    kind: str = "binary"
    threshold: int | None = None
    hard_gate: bool = False


@dataclass(frozen=True)
class ContentTypeRule:
    id: str                          # "1A", "1B", "2", ... "11"
    name: str
    key: str                         # machine slug, e.g. "how_to_article"
    legacy_format: str               # maps to ContentPlan.aeo_content_format (back-compat)

    when_to_use: str
    serp_signals: list[str]
    search_intent: str               # default; Phase 0 may refine
    typical_business_intent: list[str]
    default_primary_conversion: str
    default_secondary_conversion: str

    structure_requirements: list[str]   # injected verbatim into the outline + draft prompt
    answer_first_form: str              # the required form of the answer-first opening
    word_count_min: int
    word_count_max: int
    schema_types: list[str]             # primary first; FAQPage appended when an FAQ exists

    cta_pattern: str
    cta_style: str                      # human instruction injected into the prompt
    cta_example: str
    faq_minimum: int

    business_integration_level: str     # INTEG_* — drives Phase-5 gate strictness
    internal_linking: list[str]         # requirements; countable ones also appear as Checks
    scoring_rubric: list[Check]         # the Phase-4 audit + Phase-5 axis inputs

    prerequisite: str | None            # PREREQ_* checked in Phase 1, or None
    disqualifiers: list[str]
    reroute_to: list[str]               # type ids to route to when disqualified
    notes: str = ""


@dataclass
class ContentClassification:
    """The four foundation fields Phase 0 assigns per article (+ the type)."""
    content_type: str
    search_intent: str
    business_intent: str
    primary_conversion: str
    secondary_conversion: str
    evidence: dict = field(default_factory=dict)   # SERP signals that drove the call


# ---------------------------------------------------------------------------
# THE RULEBOOK
# ---------------------------------------------------------------------------

RULEBOOK: dict[str, ContentTypeRule] = {

    # ===================================================================== 1A
    "1A": ContentTypeRule(
        id="1A",
        name="Informational Guide (quick-answer)",
        key="informational_guide",
        legacy_format="guide",
        when_to_use=(
            "User wants to understand a concept quickly and completely. SERP shows "
            "definition boxes, short explanatory articles, a featured-snippet slot. "
            "Keywords: 'what is', 'what are', 'why is', 'definition of'."
        ),
        serp_signals=["featured_snippet", "definition_box", "short_articles"],
        search_intent="informational",
        typical_business_intent=["traffic", "authority"],
        default_primary_conversion="related_concept_or_product_view",
        default_secondary_conversion="newsletter",
        structure_requirements=[
            "One-paragraph answer to the core question (featured-snippet target)",
            "Expanded explanation with context",
            "Key characteristics or components as a bullet list",
            "Real-world example section",
            "Common misconceptions section if relevant",
            "Related concepts with internal links",
            "FAQ section, minimum 3 questions",
            "Soft CTA connecting the concept to the product",
        ],
        answer_first_form="Direct answer in the first paragraph, under 60 words.",
        word_count_min=400,
        word_count_max=900,
        schema_types=["Article", "DefinedTerm", "FAQPage"],
        cta_pattern=CTA_EDUCATIONAL_SOFT,
        cta_style=(
            "Educational, low friction. The reader just learned something — move "
            "them to the next concept or show the product solving the problem they "
            "just understood. No hard sell."
        ),
        cta_example="Now that you understand X — see how [Product] uses X to do Y automatically.",
        faq_minimum=3,
        business_integration_level=INTEG_SOFT,
        internal_linking=["Link related concepts to their own guide/glossary pages"],
        scoring_rubric=[
            Check("has_direct_answer_first_paragraph", AXIS_CITABILITY),
            Check("answer_under_60_words", AXIS_CITABILITY),
            Check("has_bullet_characteristics", AXIS_STRUCTURAL),
            Check("has_real_world_example", AXIS_STRUCTURAL),
            Check("has_related_concepts", AXIS_STRUCTURAL),
            Check("faq_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=3),
            Check("word_count_maximum", AXIS_STRUCTURAL, kind="max", threshold=900),
            Check("brand_mentioned", AXIS_BUSINESS, hard_gate=True),
            Check("cta_present", AXIS_BUSINESS, hard_gate=True),
        ],
        prerequisite=None,
        disqualifiers=[
            "User intent is to learn deeply, not understand quickly",
            "Keyword implies a comprehensive learning journey",
            "Top 10 dominated by long-form guides over 1500 words",
        ],
        reroute_to=["1B", "6"],
    ),

    # ===================================================================== 1B
    "1B": ContentTypeRule(
        id="1B",
        name="Comprehensive Educational Guide (deep-learning)",
        key="comprehensive_guide",
        legacy_format="guide",
        when_to_use=(
            "User wants to learn something deeply and completely. SERP shows "
            "long-form/ultimate guides, comprehensive resources. Keywords: "
            "'complete guide to X', 'how X works', 'everything about Y'."
        ),
        serp_signals=["long_form_guides", "ultimate_guides", "high_word_count"],
        search_intent="informational",
        typical_business_intent=["authority", "lead_gen"],
        default_primary_conversion="lead_gen",
        default_secondary_conversion="related_concept_or_product_view",
        structure_requirements=[
            "Answer-first introduction stating what the reader will learn and gain",
            "Table of contents for guides over 1500 words",
            "Multiple H2 sections, each a major subtopic",
            "At least one section with a list, table, or visual framework",
            "Real-world examples or case data in at least two sections",
            "FAQ section, minimum 5 questions",
            "Summary / key-takeaways section",
            "CTA connecting the depth of content to product value",
        ],
        answer_first_form="Answer-first intro stating what the reader will learn and gain.",
        word_count_min=1500,
        word_count_max=3000,
        schema_types=["Article", "FAQPage"],
        cta_pattern=CTA_EDUCATIONAL_SOFT,
        cta_style=(
            "Trust-building, depth-acknowledging. The reader invested time — "
            "acknowledge it and offer the logical next step."
        ),
        cta_example="You now understand X completely — [Product] is built on these exact principles. See it in action.",
        faq_minimum=5,
        business_integration_level=INTEG_SOFT,
        internal_linking=[
            "Link to at least one pillar page if this is a spoke article",
            "Link to related how-to articles for actionable subtopics",
            "Link to comparison pages for any tools/options mentioned",
        ],
        scoring_rubric=[
            Check("has_answer_first_introduction", AXIS_CITABILITY),
            Check("has_multiple_h2_sections", AXIS_STRUCTURAL),
            Check("minimum_h2_count", AXIS_STRUCTURAL, kind="min", threshold=4),
            Check("has_list_or_table_in_at_least_one_section", AXIS_STRUCTURAL),
            Check("has_real_world_examples", AXIS_STRUCTURAL),
            Check("faq_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=5),
            Check("has_summary_or_takeaways", AXIS_STRUCTURAL),
            Check("entity_coverage_pct_minimum", AXIS_COVERAGE, kind="min", threshold=85),
            Check("paa_coverage_pct_minimum", AXIS_COVERAGE, kind="min", threshold=75),
            Check("word_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=1500),
            Check("brand_mentioned", AXIS_BUSINESS, hard_gate=True),
            Check("cta_present", AXIS_BUSINESS, hard_gate=True),
        ],
        prerequisite=None,
        disqualifiers=[
            "Keyword is a quick-definition query",
            "Top 10 SERP results are under 1000 words",
        ],
        reroute_to=["1A"],
    ),

    # ====================================================================== 2
    "2": ContentTypeRule(
        id="2",
        name="How-To Article",
        key="how_to_article",
        legacy_format="how_to",
        when_to_use=(
            "User wants to accomplish a specific task step by step. SERP shows "
            "instructional/numbered-step/tutorial content; HowTo schema appears in "
            "SERP features. Keywords: 'how to', 'steps to', 'tutorial for'."
        ),
        serp_signals=["howto_serp_feature", "numbered_step_articles", "tutorials"],
        search_intent="instructional",
        typical_business_intent=["lead_gen", "signup"],
        default_primary_conversion="signup",
        default_secondary_conversion="lead_gen",
        structure_requirements=[
            "Answer-first intro stating exactly what will be accomplished and how long it takes",
            "Prerequisites / requirements section near the top",
            "Numbered steps — each step is its own H2 or H3",
            "Each step: the action to take, why it matters, what success looks like",
            "Common mistakes / troubleshooting section",
            "FAQ section, minimum 3, addressing common failure points",
            "Conclusion confirming completion and offering the next task or upgrade",
        ],
        answer_first_form="State exactly what the reader will accomplish and the time it takes.",
        word_count_min=800,
        word_count_max=1600,
        schema_types=["HowTo", "FAQPage"],
        cta_pattern=CTA_ACTION_COMPLETION,
        cta_style=(
            "Action-oriented, completion-focused. The reader just learned to do "
            "something — offer the tool that does it faster or the next task in the "
            "same workflow."
        ),
        cta_example="Now do this in half the time — [Product] automates every step you just completed.",
        faq_minimum=3,
        business_integration_level=INTEG_MODERATE,
        internal_linking=[
            "Link to related how-to articles in the same task cluster",
            "Link to the tool/feature page that automates the task if one exists",
        ],
        scoring_rubric=[
            Check("has_numbered_steps", AXIS_STRUCTURAL),
            Check("minimum_step_count", AXIS_STRUCTURAL, kind="min", threshold=3),
            Check("each_step_has_action_verb", AXIS_STRUCTURAL),
            Check("has_prerequisites_section", AXIS_STRUCTURAL),
            Check("has_troubleshooting_or_mistakes", AXIS_STRUCTURAL),
            Check("schema_type_is_howto", AXIS_CITABILITY, hard_gate=True),
            Check("faq_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=3),
            Check("cta_connects_to_task_completion", AXIS_BUSINESS, hard_gate=True),
            Check("brand_mentioned", AXIS_BUSINESS, hard_gate=True),
        ],
        prerequisite=None,
        disqualifiers=[
            "Keyword is a comparison / definition / navigational query",
            "No meaningful sequence of steps can be defined for the task",
        ],
        reroute_to=["3", "1A"],
    ),

    # ====================================================================== 3
    "3": ContentTypeRule(
        id="3",
        name="Comparison Page",
        key="comparison_page",
        legacy_format="comparison",
        when_to_use=(
            "User is in decision stage evaluating options and wants a WINNER "
            "declared. SERP shows versus pages, best-of roundups with verdicts. "
            "Keywords: 'vs', 'best', 'top', 'alternatives to', 'which is better'."
        ),
        serp_signals=["versus_pages", "verdict_sections", "winner_declarations"],
        search_intent="commercial",
        typical_business_intent=["signup", "demo_booking"],
        default_primary_conversion="signup",
        default_secondary_conversion="demo_booking",
        structure_requirements=[
            "Intro stating the comparison context and exactly who it is for",
            "Comparison table near the top — never below the fold",
            "Individual section for each option compared",
            "Evaluation-criteria section explaining how options were judged",
            "Clear recommendation — a winner must be declared, never hedged",
            "Your product's section, present and honestly evaluated on the same criteria",
            "FAQ section, minimum 4, addressing decision-stage concerns",
            "Conclusion with verdict and direct CTA",
        ],
        answer_first_form="State the comparison context and who it is for up front.",
        word_count_min=1500,
        word_count_max=2500,
        schema_types=["Article", "ItemList"],
        cta_pattern=CTA_DECISION_CONFIDENT,
        cta_style=(
            "Decision-stage, confident. The reader is ready to choose — help them "
            "choose your product without being dishonest about alternatives."
        ),
        cta_example="Ready to get started? [Product] wins on X and Y — try it free today.",
        faq_minimum=4,
        business_integration_level=INTEG_CORE,
        internal_linking=[
            "Link to your product's landing/feature pages",
            "Link to how-to articles for the winning recommendation",
        ],
        scoring_rubric=[
            Check("has_comparison_table", AXIS_STRUCTURAL),
            Check("comparison_table_above_fold", AXIS_STRUCTURAL),
            Check("has_evaluation_criteria_section", AXIS_STRUCTURAL),
            Check("has_individual_option_sections", AXIS_STRUCTURAL),
            Check("has_clear_winner_declaration", AXIS_STRUCTURAL),
            Check("product_included_in_comparison", AXIS_BUSINESS, hard_gate=True),
            Check("product_not_dishonestly_scored", AXIS_BUSINESS, hard_gate=True),
            Check("faq_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=4),
            Check("cta_is_decision_stage", AXIS_BUSINESS, hard_gate=True),
            Check("brand_mentioned", AXIS_BUSINESS, hard_gate=True),
        ],
        prerequisite=None,
        disqualifiers=[
            "Keyword has browse intent, not decision intent",
            "No genuine comparison between options can be made",
        ],
        reroute_to=["7"],
        notes=(
            "Disambiguation vs Type 7: winner declared -> Comparison; browse options "
            "-> Category. Omitting your own product is a conversion failure; inflating "
            "its score is a trust failure."
        ),
    ),

    # ====================================================================== 4
    "4": ContentTypeRule(
        id="4",
        name="Landing Page",
        key="landing_page",
        legacy_format="guide",
        when_to_use=(
            "User is looking for a SOLUTION, not information. SERP shows product/"
            "service/solution pages. Category-level commercial keywords, e.g. "
            "'tournament management software', 'CRM for real estate agents'."
        ),
        serp_signals=["product_pages", "service_pages", "solution_pages"],
        search_intent="commercial",
        typical_business_intent=["signup", "demo_booking"],
        default_primary_conversion="signup",
        default_secondary_conversion="demo_booking",
        structure_requirements=[
            "Hero statement — what the product does and who it is for, in one sentence",
            "Three to five specific, measurable value propositions",
            "Feature highlights tied to the keyword's specific use case",
            "Social-proof signal — customer outcome, number, or testimonial reference",
            "Objection handling — the top two or three reasons someone wouldn't buy",
            "A SINGLE primary CTA — one action only, no competing actions",
            "FAQ section, minimum 3, addressing purchase-intent concerns",
        ],
        answer_first_form="Hero statement: what it does + who it's for in one sentence.",
        word_count_min=600,
        word_count_max=1200,
        schema_types=["Product", "Service", "Organization"],
        cta_pattern=CTA_SINGLE_PRIMARY,
        cta_style=(
            "Direct and singular. One conversion action, no educational detours "
            "that dilute conversion intent. Never two CTAs competing on the page."
        ),
        cta_example="Start your free trial.  (never 'Start trial' AND 'Book demo' competing)",
        faq_minimum=3,
        business_integration_level=INTEG_CORE,
        internal_linking=["Minimal; do not dilute the single conversion path"],
        scoring_rubric=[
            Check("has_hero_statement", AXIS_STRUCTURAL),
            Check("has_value_propositions", AXIS_STRUCTURAL),
            Check("minimum_value_propositions", AXIS_STRUCTURAL, kind="min", threshold=3),
            Check("has_feature_highlights", AXIS_BUSINESS),
            Check("has_social_proof", AXIS_STRUCTURAL),
            Check("has_objection_handling", AXIS_STRUCTURAL),
            Check("has_single_primary_cta", AXIS_BUSINESS, hard_gate=True),
            Check("no_competing_ctas", AXIS_BUSINESS, hard_gate=True),
            Check("faq_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=3),
            Check("word_count_maximum", AXIS_STRUCTURAL, kind="max", threshold=1200),
            Check("conversion_language_present", AXIS_BUSINESS, hard_gate=True),
        ],
        prerequisite=None,
        disqualifiers=[
            "Keyword is informational or navigational (a landing page for a "
            "learn-intent keyword ranks poorly and converts nobody)",
        ],
        reroute_to=["1A", "1B"],
        notes="This page IS the business integration — every sentence serves the conversion goal.",
    ),

    # ====================================================================== 5
    "5": ContentTypeRule(
        id="5",
        name="Tool Page",
        key="tool_page",
        legacy_format="how_to",
        when_to_use=(
            "User wants to USE something right now. SERP dominated by interactive "
            "tools/calculators/generators/templates with embedded functionality. "
            "Do-intent keywords, e.g. 'bracket maker', 'invoice generator'."
        ),
        serp_signals=["interactive_tools", "calculators", "generators"],
        search_intent="do",
        typical_business_intent=["signup", "lead_gen"],
        default_primary_conversion="signup",
        default_secondary_conversion="lead_gen",
        structure_requirements=[
            "Tool / embedded interactive element above the fold — the tool is the page",
            "50-100 words max describing what the tool does, above the tool",
            "Instructions section below the tool",
            "Use-case examples showing tool output or real applications",
            "FAQ section, minimum 4, on tool-specific usage",
            "Related tools / next-step content below the fold",
            "CTA connecting tool usage to the full product capability",
        ],
        answer_first_form="50-100 word description of what the tool does and how to use it.",
        word_count_min=300,
        word_count_max=800,
        schema_types=["WebApplication", "SoftwareApplication", "FAQPage"],
        cta_pattern=CTA_UPGRADE_EXPAND,
        cta_style=(
            "Upgrade and expand. The user is already doing the task — offer more "
            "capability or the full product experience."
        ),
        cta_example="Need more than a bracket? Manage your full tournament with [Product] — scheduling, scoring, and registration in one place.",
        faq_minimum=4,
        business_integration_level=INTEG_MODERATE,
        internal_linking=["Link to related tools and the full-product feature page"],
        scoring_rubric=[
            Check("tool_or_embed_confirmed_present", AXIS_STRUCTURAL, hard_gate=True),
            Check("supporting_text_within_word_limit", AXIS_STRUCTURAL, kind="max", threshold=800),
            Check("has_instructions_section", AXIS_STRUCTURAL),
            Check("has_use_case_examples", AXIS_STRUCTURAL),
            Check("faq_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=4),
            Check("cta_connects_to_full_product", AXIS_BUSINESS, hard_gate=True),
            Check("no_padding_in_supporting_text", AXIS_STRUCTURAL),
        ],
        prerequisite=PREREQ_TOOL_EMBED,
        disqualifiers=["No tool exists or can be embedded — reclassify or hold, never substitute a blog post"],
        reroute_to=[],
        notes=(
            "The pipeline produces supporting content AROUND the tool; it cannot "
            "manufacture the tool. If no tool exists, hold the topic — do not "
            "generate a blog post as a substitute, it will not rank."
        ),
    ),

    # ====================================================================== 6
    "6": ContentTypeRule(
        id="6",
        name="Glossary / Definition Page",
        key="glossary_page",
        legacy_format="faq",
        when_to_use=(
            "Purely definitional query, no accompanying learning journey expected. "
            "SERP shows dictionary-style results / snippet boxes. Keywords: "
            "'what is', 'what does X mean', 'definition of', 'meaning of'."
        ),
        serp_signals=["dictionary_results", "definition_snippet", "short_definitional_pages"],
        search_intent="informational",
        typical_business_intent=["traffic", "authority"],
        default_primary_conversion="related_concept_or_product_view",
        default_secondary_conversion="newsletter",
        structure_requirements=[
            "One-sentence definition in the first line (featured-snippet target)",
            "Expanded explanation, 100-200 words",
            "Key characteristics / components as a bullet list",
            "Real-world example section",
            "Related-terms section with internal links to their own pages",
            "FAQ section, minimum 3, on related definitional queries",
            "Soft CTA connecting the concept to the product",
        ],
        answer_first_form="One-sentence definition as the first line, under 25 words.",
        word_count_min=400,
        word_count_max=900,
        schema_types=["Article", "DefinedTerm", "FAQPage"],
        cta_pattern=CTA_EDUCATIONAL_SOFT,
        cta_style="Concept-to-product bridge. The reader just understood a concept — show the product that applies it.",
        cta_example="Now that you understand what X is — [Product] uses X to do Y for you automatically.",
        faq_minimum=3,
        business_integration_level=INTEG_SOFT,
        internal_linking=["Every related term links to its own glossary/guide page (high-value authority nodes)"],
        scoring_rubric=[
            Check("has_one_sentence_definition_as_first_line", AXIS_CITABILITY),
            Check("definition_under_25_words", AXIS_CITABILITY),
            Check("has_expanded_explanation", AXIS_STRUCTURAL),
            Check("has_bullet_characteristics", AXIS_STRUCTURAL),
            Check("has_real_world_example", AXIS_STRUCTURAL),
            Check("has_related_terms_with_links", AXIS_STRUCTURAL),
            Check("faq_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=3),
            Check("word_count_maximum", AXIS_STRUCTURAL, kind="max", threshold=900),
            Check("brand_mentioned", AXIS_BUSINESS, hard_gate=True),
        ],
        prerequisite=None,
        disqualifiers=["Keyword implies deep-learning intent — route to 1A or 1B"],
        reroute_to=["1A", "1B"],
        notes="Distinct from 1A: purely definitional, NO learning journey expected.",
    ),

    # ====================================================================== 7
    "7": ContentTypeRule(
        id="7",
        name="Category Page",
        key="category_page",
        legacy_format="comparison",
        when_to_use=(
            "User wants to explore/browse options within a category WITHOUT needing "
            "a declared winner. SERP shows hub/directory/collection pages, roundups "
            "without verdict language. Keywords: 'SEO tools', 'cricket scoring apps'."
        ),
        serp_signals=["collection_pages", "directory_results", "roundups_without_verdict"],
        search_intent="commercial",
        typical_business_intent=["lead_gen", "signup"],
        default_primary_conversion="lead_gen",
        default_secondary_conversion="signup",
        structure_requirements=[
            "Category definition and scope — who it serves, what problem it solves",
            "Evaluation criteria — what makes a strong option in this category",
            "Curated list of options with individual descriptions",
            "Comparison table across key criteria WITHOUT a forced winner",
            "Segmentation by use case where options serve different sub-audiences",
            "FAQ section, minimum 4, on category-level concerns",
            "CTA positioning your product within the category",
        ],
        answer_first_form="Define the category scope and who it serves up front.",
        word_count_min=900,
        word_count_max=1200,
        schema_types=["ItemList", "CollectionPage", "FAQPage"],
        cta_pattern=CTA_CATEGORY_USECASE,
        cta_style="Category-aware, use-case specific. Position your product as the best fit for a specific sub-audience.",
        cta_example="For cricket tournament organizers specifically — [Product] is built for exactly this use case.",
        faq_minimum=4,
        business_integration_level=INTEG_MODERATE,
        internal_linking=["Every option links to its page / a comparison page / a relevant guide (hub node)"],
        scoring_rubric=[
            Check("has_category_definition", AXIS_STRUCTURAL),
            Check("has_evaluation_criteria", AXIS_STRUCTURAL),
            Check("has_curated_options_list", AXIS_STRUCTURAL),
            Check("has_comparison_table", AXIS_STRUCTURAL),
            Check("no_forced_winner_declaration", AXIS_STRUCTURAL),
            Check("has_use_case_segmentation", AXIS_STRUCTURAL),
            Check("product_positioned_in_category", AXIS_BUSINESS, hard_gate=True),
            Check("internal_links_to_options", AXIS_STRUCTURAL),
            Check("faq_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=4),
            Check("word_count_maximum", AXIS_STRUCTURAL, kind="max", threshold=1200),
        ],
        prerequisite=None,
        disqualifiers=["SERP clearly shows decision intent with winner declarations — route to Comparison"],
        reroute_to=["3"],
        notes="Disambiguation vs Type 3: browse -> Category; winner declared -> Comparison.",
    ),

    # ====================================================================== 8
    "8": ContentTypeRule(
        id="8",
        name="Pillar / Hub Page",
        key="pillar_page",
        legacy_format="guide",
        when_to_use=(
            "High-volume broad head term that is the parent of a whole content "
            "cluster. Exists to rank for the head term and pass authority to every "
            "spoke. Keywords: 'content marketing', 'tournament management'."
        ),
        serp_signals=["broad_head_term", "high_volume", "hub_pages_ranking"],
        search_intent="informational",
        typical_business_intent=["authority", "traffic"],
        default_primary_conversion="authority",
        default_secondary_conversion="lead_gen",
        structure_requirements=[
            "Comprehensive topic definition establishing scope",
            "Topic coverage map — what this pillar covers and links to",
            "Key-concepts section — substantive treatment of each major subtopic",
            "Explicit navigation links to spoke articles for every subtopic",
            "Data / statistics establishing the topic's importance",
            "FAQ section, minimum 5, on broad topic-level concerns",
            "CTA connecting the topic to the product's core value proposition",
        ],
        answer_first_form="Comprehensive topic definition establishing scope up front.",
        word_count_min=2000,
        word_count_max=3500,
        schema_types=["Article", "FAQPage"],
        cta_pattern=CTA_BROAD_TRUST,
        cta_style="Broad, trust-building. The reader is at the start of their research journey — meet them there.",
        cta_example="Everything about tournament management is covered here — and [Product] handles all of it in one platform.",
        faq_minimum=5,
        business_integration_level=INTEG_SOFT,
        internal_linking=["MOST link-intensive type: every subtopic section links to its spoke article (min 5 spoke links)"],
        scoring_rubric=[
            Check("has_topic_definition", AXIS_STRUCTURAL),
            Check("has_coverage_map_or_contents", AXIS_STRUCTURAL),
            Check("has_subtopic_sections", AXIS_STRUCTURAL),
            Check("minimum_internal_links_to_spokes", AXIS_STRUCTURAL, kind="min", threshold=5),
            Check("has_topic_level_data_or_statistics", AXIS_CITABILITY),
            Check("faq_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=5),
            Check("word_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=2000),
            Check("brand_mentioned", AXIS_BUSINESS, hard_gate=True),
            Check("cta_present", AXIS_BUSINESS, hard_gate=True),
        ],
        prerequisite=None,
        disqualifiers=["Keyword is a spoke-level long-tail query (a pillar for long-tail wastes word count and competes with its own cluster)"],
        reroute_to=["1B", "2"],
    ),

    # ====================================================================== 9
    "9": ContentTypeRule(
        id="9",
        name="Case Study",
        key="case_study",
        legacy_format="case_study",
        when_to_use=(
            "User wants PROOF of outcomes, not information about concepts. SERP "
            "shows success stories, results pages, testimonial content. Keywords: "
            "'how X achieved Y', '[product] results', 'X case study'."
        ),
        serp_signals=["success_stories", "results_pages", "testimonials"],
        search_intent="commercial",
        typical_business_intent=["demo_booking", "signup"],
        default_primary_conversion="demo_booking",
        default_secondary_conversion="signup",
        structure_requirements=[
            "Client / scenario introduction — who, what context, what specific problem",
            "The challenge — specific and measurable where possible, not vague",
            "The solution — what was implemented, how, and why those choices",
            "The outcome — specific measurable results only, no vague claims",
            "Key takeaways — what similar readers can learn and replicate",
            "CTA connecting the demonstrated outcomes to trying the product",
        ],
        answer_first_form="Open with who the client/scenario is and the problem they faced.",
        word_count_min=800,
        word_count_max=1500,
        schema_types=["Article"],
        cta_pattern=CTA_OUTCOME_SPECIFIC,
        cta_style="Outcome-focused, specific. The reader just saw proof — invite them to get the same result, with urgency.",
        cta_example="Get results like this — book a demo and see how [Product] can do this for your tournament.",
        faq_minimum=0,
        business_integration_level=INTEG_CORE,
        internal_linking=["Link to the product feature pages that produced the outcome"],
        scoring_rubric=[
            Check("has_client_or_scenario_introduction", AXIS_STRUCTURAL),
            Check("has_specific_measurable_challenge", AXIS_STRUCTURAL),
            Check("has_solution_description", AXIS_STRUCTURAL),
            Check("has_measurable_outcomes", AXIS_CITABILITY, hard_gate=True),
            Check("outcomes_are_specific_not_vague", AXIS_CITABILITY),
            Check("has_key_takeaways", AXIS_STRUCTURAL),
            Check("product_is_central_throughout", AXIS_BUSINESS, hard_gate=True),
            Check("cta_references_demonstrated_outcome", AXIS_BUSINESS, hard_gate=True),
            Check("brand_mentioned_minimum_times", AXIS_BUSINESS, kind="min", threshold=5, hard_gate=True),
        ],
        prerequisite=PREREQ_REAL_OUTCOME_DATA,
        disqualifiers=["No real outcome data exists — a fabricated case study is worse than none; use a 1B guide instead"],
        reroute_to=["1B"],
        notes="Highest business-integration type — the product is the protagonist of every section.",
    ),

    # ===================================================================== 10
    "10": ContentTypeRule(
        id="10",
        name="Programmatic Page",
        key="programmatic_page",
        legacy_format="guide",
        when_to_use=(
            "A template-variable pattern applying one structure to dozens/hundreds "
            "of keyword variations. The variable changes, the template stays. "
            "Keywords: '8 team bracket', '10 team bracket', 'CRM for realtors'."
        ),
        serp_signals=["variable_pattern_keywords", "templated_serps"],
        search_intent="do",
        typical_business_intent=["traffic", "signup", "lead_gen"],
        default_primary_conversion="signup",
        default_secondary_conversion="lead_gen",
        structure_requirements=[
            "Variable-specific headline and intro — unique per page, not a number swap",
            "Core content block — the tool/table/info specific to this variable",
            "Variable-specific use-case section — why this variation matters to this audience",
            "Comparison / context section — how this variation relates to adjacent ones",
            "FAQ section, minimum 3 — at least one question must be variable-specific",
            "CTA consistent across the batch but referencing the specific variable",
        ],
        answer_first_form="Variable-specific headline + intro unique to this exact variation.",
        word_count_min=500,
        word_count_max=1200,
        schema_types=["WebApplication", "Article", "FAQPage"],
        cta_pattern=CTA_VARIABLE_AWARE,
        cta_style="Consistent pattern across the batch, variable-aware in the copy.",
        cta_example="Managing a [N] team tournament? [Product] handles brackets, scheduling, and scoring automatically.",
        faq_minimum=3,
        business_integration_level=INTEG_MODERATE,
        internal_linking=["Link to adjacent variations and to the parent category/hub page"],
        scoring_rubric=[
            Check("has_variable_specific_introduction", AXIS_STRUCTURAL),
            Check("introduction_not_template_with_number_swapped", AXIS_STRUCTURAL, hard_gate=True),
            Check("has_variable_specific_use_case", AXIS_STRUCTURAL),
            Check("has_variable_specific_faq_question", AXIS_STRUCTURAL),
            Check("minimum_unique_content_word_count", AXIS_STRUCTURAL, kind="min", threshold=300, hard_gate=True),
            Check("internal_links_to_adjacent_variations", AXIS_STRUCTURAL),
            Check("internal_link_to_parent_category", AXIS_STRUCTURAL),
            Check("cta_references_variable_context", AXIS_BUSINESS, hard_gate=True),
        ],
        prerequisite=PREREQ_GENUINE_VARIATION,
        disqualifiers=["No genuine content variation possible beyond swapping the variable (thin content; Google penalises at domain level)"],
        reroute_to=[],
        notes="Minimum-unique-content threshold per page is the load-bearing constraint — a number swap is duplicate content.",
    ),

    # ===================================================================== 11
    "11": ContentTypeRule(
        id="11",
        name="Template Page",
        key="template_page",
        legacy_format="how_to",
        when_to_use=(
            "User wants a downloadable/copyable/printable asset they can use "
            "directly. SERP shows template downloads, Google Doc links, PDF/sheet "
            "resources. Keywords: 'cricket tournament schedule template'."
        ),
        serp_signals=["template_downloads", "doc_pdf_resources", "spreadsheet_templates"],
        search_intent="do",
        typical_business_intent=["lead_gen", "signup"],
        default_primary_conversion="lead_gen",
        default_secondary_conversion="signup",
        structure_requirements=[
            "Brief intro — what the template is, who it's for, what it solves (50-100 words max)",
            "The template itself — embedded, downloadable, or copyable in the page",
            "How-to-use section — brief instructions for applying the template",
            "Customization guidance — how to adapt it to their situation",
            "What-to-do-after section — the next logical step in their workflow",
            "Related-templates section with links to adjacent template pages",
            "FAQ section, minimum 3, on template-specific usage",
            "CTA connecting the manual template to the product that automates it",
        ],
        answer_first_form="Brief (50-100 word) intro: what the template is, who it's for, what it solves.",
        word_count_min=400,
        word_count_max=900,
        schema_types=["Article", "CreativeWork", "FAQPage"],
        cta_pattern=CTA_MANUAL_TO_AUTOMATED,
        cta_style=(
            "Manual-to-automated bridge — the most specific CTA in the system. The "
            "reader has the manual solution in hand; the CTA explains why the "
            "product makes the template unnecessary."
        ),
        cta_example="Using this manually every week? [Product] generates your tournament schedule automatically — no template needed.",
        faq_minimum=3,
        business_integration_level=INTEG_CORE,
        internal_linking=[
            "Link to related template pages (template hub cluster)",
            "Link to the how-to article explaining the process the template supports",
            "Link to the product feature page that automates the template",
        ],
        scoring_rubric=[
            Check("has_brief_introduction_only", AXIS_STRUCTURAL),
            Check("introduction_under_100_words", AXIS_STRUCTURAL, kind="max", threshold=100),
            Check("template_asset_present_and_accessible", AXIS_STRUCTURAL, hard_gate=True),
            Check("has_how_to_use_section", AXIS_STRUCTURAL),
            Check("has_customization_guidance", AXIS_STRUCTURAL),
            Check("has_next_step_section", AXIS_STRUCTURAL),
            Check("has_related_templates", AXIS_STRUCTURAL),
            Check("faq_count_minimum", AXIS_STRUCTURAL, kind="min", threshold=3),
            Check("cta_is_manual_to_automated_bridge", AXIS_BUSINESS, hard_gate=True),
            Check("word_count_maximum", AXIS_STRUCTURAL, kind="max", threshold=900),
        ],
        prerequisite=PREREQ_TEMPLATE_ASSET,
        disqualifiers=["No actual template asset exists — a blog post about a template is not a template page; hold until the asset is built"],
        reroute_to=[],
    ),
}


# ---------------------------------------------------------------------------
# Disambiguation — the three ambiguous pairs. Phase-0 classification uses the
# deciding SERP signal; if it lands on the wrong side, `reroute_to` corrects it.
# ---------------------------------------------------------------------------

DISAMBIGUATION: list[dict] = [
    {
        "pair": ("1A", "1B"),
        "axis": "depth",
        "decide": "Quick understanding + short SERP results -> 1A. Deep learning journey + long-form SERP (>1500w) -> 1B.",
    },
    {
        "pair": ("1A", "6"),
        "axis": "journey",
        "decide": "Concept with surrounding context/learning -> 1A. Purely definitional, no journey -> 6.",
    },
    {
        "pair": ("3", "7"),
        "axis": "verdict",
        "decide": "User wants a WINNER declared (verdict SERPs) -> 3. User wants to BROWSE options (collection SERPs) -> 7.",
    },
    {
        "pair": ("5", "11"),
        "axis": "asset_kind",
        "decide": "Interactive tool the user operates in-page (maker/generator/calculator/app) -> Tool 5. Downloadable/copyable/printable FILE (template/sheet/PDF/Doc) -> Template 11.",
    },
    {
        "pair": ("2", "5"),
        "axis": "do_vs_learn",
        "decide": "SERP dominated by interactive tools or product apps that DO the task -> Tool 5. SERP dominated by step-by-step tutorials/guides that TEACH the task -> How-To 2.",
    },
    {
        "pair": ("4", "5"),
        "axis": "solution_vs_tool",
        "decide": "Free interactive utility the user runs immediately -> Tool 5. A product/service the user evaluates then signs up for -> Landing 4.",
    },
]


# ---------------------------------------------------------------------------
# Accessors (the pipeline reads the rulebook only through these)
# ---------------------------------------------------------------------------

VALID_TYPE_IDS: tuple[str, ...] = tuple(RULEBOOK.keys())
_BY_KEY: dict[str, ContentTypeRule] = {r.key: r for r in RULEBOOK.values()}


def get_rule(type_id: str) -> ContentTypeRule:
    """Return the rulebook for a content-type id (e.g. '2', '1A'). Raises on unknown id."""
    try:
        return RULEBOOK[type_id]
    except KeyError as exc:
        raise KeyError(
            f"Unknown content_type '{type_id}'. Valid: {', '.join(VALID_TYPE_IDS)}"
        ) from exc


def rule_by_key(key: str) -> ContentTypeRule:
    """Return the rulebook by its machine slug (e.g. 'how_to_article')."""
    return _BY_KEY[key]


def is_valid_type(type_id: str | None) -> bool:
    """Phase-1 Check 3: a classified type must be present and valid before routing."""
    return bool(type_id) and type_id in RULEBOOK


def requires_asset(type_id: str) -> str | None:
    """Phase-1 prerequisite gate: the PREREQ_* an asset must satisfy, or None."""
    return get_rule(type_id).prerequisite


def hard_gate_checks(type_id: str) -> list[Check]:
    """The checks that, if failed, block publish regardless of composite score."""
    return [c for c in get_rule(type_id).scoring_rubric if c.hard_gate]
