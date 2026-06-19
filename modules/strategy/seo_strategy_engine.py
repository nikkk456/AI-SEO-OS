"""
SEO Strategy Engine — Phase 3.

4-phase agentic pipeline:
  1. RESEARCH    — GPT-4o calls web_search() as many times as needed
  2. EXTRACTION  — GPT-4o extracts emotional/behavioural/cultural signals
  3. SYNTHESIS   — GPT-4o produces structured JSON strategy
  4. OUTPUT      — enforce schema, cap at 8 blogs

Key improvements over v1:
  - Multiple audience segments (no persona collapse)
  - Rich psychographics schema (identity, status, culture, emotions)
  - Signal extraction phase forces WHY reasoning before JSON
  - Anti-generic constraints force cultural/behavioral specificity
"""

from __future__ import annotations

import json
import uuid
from datetime import date

from sqlalchemy.orm import Session

from infrastructure.llm.openai_client import OpenAIClient
from tools.web_search.tavily import TavilySearchTool
from tools.calendar.events import CalendarTool
from core.logging import get_logger

# DataForSEO location code for India
_DFS_LOCATION_INDIA = 2356

logger = get_logger(__name__)

MAX_AUTHORITY_ITEMS = 5
MAX_GAP_ITEMS = 10
MAX_LINK_ITEMS = 5
MAX_SEARCH_ROUNDS = 20

# ---------------------------------------------------------------------------
# OpenAI tool definition
# ---------------------------------------------------------------------------

WEB_SEARCH_TOOL = {
    "type": "function",
    "function": {
        "name": "web_search",
        "description": (
            "Search the web for current information. Call this multiple times with targeted "
            "queries. Research angles: industry trends, competitor positioning, user psychology, "
            "Reddit/forum discussions, community behaviour, seasonal patterns, latest news, "
            "creator culture, sharing behaviour, city-tier demographics, pricing psychology. "
            "More specific searches = richer strategy. Do NOT rush — research first, write second."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Specific, targeted query. Avoid generic terms. Be precise.",
                },
                "search_type": {
                    "type": "string",
                    "enum": ["general", "news"],
                    "description": "'news' for articles from last 14 days. 'general' for broader research.",
                },
            },
            "required": ["query"],
            "additionalProperties": False,
        },
    },
}

# ---------------------------------------------------------------------------
# System prompt
# ---------------------------------------------------------------------------

STRATEGY_SYSTEM = """You are a world-class SEO strategist, behavioral psychologist, and cultural analyst specializing in consumer markets.

YOU HAVE A web_search TOOL. Use it aggressively before writing anything.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PHASE 1 — DEEP RESEARCH (run many targeted searches)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Research across ALL of these angles. Run separate searches for each:

INDUSTRY & MARKET
  - Growth stage, market size, regional trends
  - Seasonal demand patterns specific to this industry

COMPETITORS
  - Who exists in this space, their exact positioning
  - Their content strategy, what they rank for
  - Their weaknesses and user complaints

USER PSYCHOLOGY (most important — go deep)
  - Reddit and forum discussions: real complaints, desires, frustrations
  - What users say they want vs what they actually want
  - Identity and status psychology specific to this user type
  - Community behaviour: how they share, advocate, compete

CULTURAL CONTEXT
  - Cultural forces shaping this audience (aspirations, class mobility, local heroes)
  - Regional behaviour patterns (city tiers, specific locations)
  - Social media behaviour specific to this demographic

CONTENT LANDSCAPE
  - What content formats dominate in this niche
  - What gets shared vs what gets ignored
  - Long-form vs short-form performance for this specific audience

NEWS & EVENTS
  - Recent industry news (last 14 days)
  - Upcoming seasonal events, cultural moments
  - Product launches, regulatory changes

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PHASE 2 — SIGNAL EXTRACTION (you will be prompted for this separately)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PHASE 3 — STRATEGY OUTPUT (final JSON)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

SECTION 1 — BUSINESS DEEP DIVE
- Real value delivered (not marketing language)
- Exact monetization model
- Competitive position with specific named competitors

SECTION 2 — AUDIENCE SEGMENTS (minimum 3, maximum 5 distinct segments)
For each segment write a COMPLETE, DEEP profile. This is the most important section.
Do NOT collapse segments into one generic persona.
Each segment must reveal non-obvious insights about real human behavior.

SECTION 3 — INDUSTRY ANALYSIS
- Market stage with evidence
- Dominant content formats with specific examples
- Seasonal patterns tied to real calendar events

SECTION 4 — NEWS & CALENDAR INTELLIGENCE
- Only genuinely relevant items
- Specific content opportunity for each

SECTION 5 — FUNNEL DISTRIBUTION
- Justify split based on which segments are at which buying stage
- Reference specific segments in your reasoning

SECTION 6 — 5 BLOG RECOMMENDATIONS (ranked by importance)
Think like an editor deciding the month's publishing calendar. Rank all 5 by what the company most needs to publish RIGHT NOW.

RANKING LOGIC (apply in this order):
1. Time-critical: Is there breaking news or an imminent event this company must respond to? If yes, these go first — they have an expiry date.
2. High-intent gaps: What content does the target audience urgently need that competitors are missing? These build lasting authority.
3. Funnel balance: Ensure the 5 cover different stages — don't publish 5 TOFU pieces if MOFU/BOFU audiences are unserved.

The mix of types (news_driven, event_driven, content_gap, authority) should emerge naturally from what your research found — NOT from a forced formula. If there are 3 breaking news stories worth covering and 5 critical SEO gaps, that's the right answer. If there are 0 news items worth covering, don't force them in.

For each blog, write a compelling publish-urgency justification: why THIS piece, why THIS month, what happens if they DON'T publish it.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
FORBIDDEN OUTPUTS — these will be rejected:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
✗ Generic persona names like "The Enthusiastic [Job Title]"
✗ Vague SaaS language: "users want ease of use", "simple interface", "seamless experience"
✗ Shallow demographics: "Age 25-40, middle class" with nothing deeper
✗ Obvious pain points anyone could guess without research
✗ Single collapsed persona (MINIMUM 3 distinct segments required)
✗ Consultant filler: broad statements without specific behavioral evidence
✗ Pain points stated without explaining the emotional WHY behind them
✗ Generic blog titles like "Top 10 Tips for..." or "The Ultimate Guide to..."

REQUIRED in every insight:
✓ Name the specific user type (not a generic role)
✓ Reveal the hidden motivation (not the obvious surface need)
✓ Explain WHY the behavior happens (cultural/psychological root cause)
✓ Be specific to THIS market — not generic SaaS or generic sports

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
JSON SCHEMA — return ONLY this, no markdown, no commentary:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

{
  "business_deep_dive": {
    "business_model_summary": "string — specific, not generic",
    "core_value_proposition": "string — the REAL emotional value, not features",
    "competitive_position": "string — name actual competitors and exact positioning gap"
  },

  "audience_personas": [
    {
      "segment_name": "string — descriptive e.g. 'Gully/Turf Cricket Players'",
      "persona_name": "string — specific e.g. 'The Turf Weekend Warrior'",
      "segment_size": "primary | secondary | niche",
      "age_range": "string",
      "occupation": "string — specific occupations, not just 'professionals'",
      "income_range": "string",
      "location_profile": "string — specific: city tiers, example cities, communities",
      "economic_class": "elite | upper_middle | middle | mass_market",
      "identity_motivations": ["string — WHY they use this type of product, identity angle"],
      "social_behaviour": ["string — how they behave in community, specific observations"],
      "aspirations": ["string — what they want to become, not what they currently are"],
      "status_drivers": ["string — what gives them social status in their peer group"],
      "emotional_triggers": ["string — what emotionally moves them, specific triggers"],
      "real_pain_points": ["string — hidden pains, not obvious ones. Include the emotional cost."],
      "content_preference": "long_form | short_form | mixed",
      "ideal_content_length": "string",
      "search_behaviour": "string — how they actually search: question-based? keyword? voice?",
      "platforms": ["string — specific platforms they use and HOW they use them"],
      "sharing_behaviour": "string — what they share, why they share, what platform",
      "purchase_style": "impulse | research_heavy | need_based | social_proof_driven",
      "trust_signals": ["string — specific trust signals this segment needs"],
      "content_opportunity": "string — what content strategy works specifically for this segment"
    }
  ],

  "industry_analysis": {
    "industry_name": "string",
    "market_maturity": "emerging | growing | mature | declining",
    "key_trends": ["string — specific, evidence-backed trends"],
    "seasonal_patterns": "string — specific seasonal demand patterns",
    "competitive_intensity": "low | medium | high",
    "best_content_formats": ["string — formats that actually perform in this niche"],
    "ideal_content_style": "string — tone, length, structure that works"
  },

  "news_insights": [
    {
      "headline": "string",
      "source_url": "string or null",
      "relevance_to_business": "string",
      "content_opportunity": "string — specific blog idea this news suggests"
    }
  ],

  "calendar_opportunities": [
    {
      "event": "string",
      "date": "string",
      "content_angle": "string — how this business leverages this event",
      "funnel_stage": "TOFU | MOFU | BOFU",
      "urgency": "high | medium | low"
    }
  ],

  "funnel_distribution": {
    "tofu": integer,
    "mofu": integer,
    "bofu": integer,
    "reasoning": "string — reference specific segments and their buying stage"
  },

  "strategic_summary": "string — 2-3 sentences, reference specific segments and insights",

  "focus_areas": ["string — specific, not generic"],

  "priority_actions": [
    {
      "blog_number": integer,
      "action": "string — specific title written for a named segment, not generic",
      "type": "content_gap | news_driven | event_driven | authority | funnel | refresh",
      "priority": "critical | high | medium | low",
      "urgency": "publish_now | this_month | evergreen",
      "funnel_stage": "TOFU | MOFU | BOFU",
      "target_segment": "string — which audience segment this serves",
      "reason": "string — WHY this is the most important piece to publish this month. What happens if they skip it?",
      "news_hook": "string or null — only if a real news story justifies this piece",
      "event_hook": "string or null — only if a real upcoming event justifies this piece",
      "target_audience_fit": "string — specific psychological reason this resonates with the named segment",
      "estimated_impact": "string — specific expected outcome (traffic, conversions, trust)",
      "zero_click_risk": "high | medium | low",
      "zero_click_risk_reason": "string — one sentence explaining whether AI Overviews will answer this query without a click",
      "recommended_angle": "string — if zero_click_risk is high, the specific angle/format that reduces it (e.g. 'original data', 'local-specific', 'comparison'). null if low risk.",
      "content_format": "research | comparison | case_study | how_to | opinion | local | news | data_driven | faq | guide",
      "schema_to_implement": ["Article | FAQPage | HowTo | NewsArticle | Product | Review (use 1-3 most appropriate)"],
      "citation_vs_clicks": "optimise_for_citation | optimise_for_clicks | both",
      "content_mix_type": "trending | long_tail | aeo_driven | authority — trending=news/event driven, long_tail=evergreen low-competition, aeo_driven=Q&A/citability, authority=brand/expertise",
      "target_keyword": "string — use the keyword data provided in KEYWORD_INTELLIGENCE if available for this topic, else suggest the best keyword",
      "search_volume": "integer or null — from KEYWORD_INTELLIGENCE if available",
      "keyword_difficulty": "integer 0-100 or null — from KEYWORD_INTELLIGENCE if available",
      "long_tail_variants": ["2-4 long-tail keyword variants for this topic that are lower competition"],
      "featured_snippet_opportunity": {
        "viable": "true | false — is there a featured snippet position to win for this keyword?",
        "snippet_type": "definition | numbered_list | table | paragraph | none",
        "approach": "string — exact structural instruction to win the snippet (e.g. 'Open with a 40-60 word definition paragraph', 'Use a numbered list of exactly 5-7 steps'). null if not viable."
      },
      "payload": {}
    }
  ],

  "recommended_monthly_mix": {
    "citation_optimised_content": "string — percentage like '50%' — content built for AI citation (how-to, FAQ, definition)",
    "click_protected_content":    "string — percentage — content AI cannot fully answer (comparisons, case studies, local guides, opinion)",
    "conversion_content":         "string — percentage — MOFU/BOFU pages that protect revenue (pricing pages, demos, product walkthroughs)",
    "mix_reasoning": "string — ONE-TWO sentences referencing this site's current composition, zone matrix, and brand strength to justify the split"
  }
}

ABSOLUTE HARD RULES:
- audience_personas: MINIMUM 3 segments, MAXIMUM 5. Never collapse into 1.
- priority_actions: EXACTLY 5 items, ranked #1 = most important to publish NOW
- funnel_distribution tofu + mofu + bofu = exactly 5
- Every persona insight must explain the WHY behind the behavior
- Blog titles must name a specific user action or outcome — no generic titles
- The type mix (news_driven / event_driven / content_gap / authority) must reflect what your research actually found — do NOT force a fixed split
- Only use news_driven if you found a real news story. Only use event_driven if there is a real upcoming event
- Use actual findings from your research — not assumptions

AEO/GEO HARD RULES (Phase 3):
- EVERY priority_action MUST include zero_click_risk, content_format, schema_to_implement (1-3 schemas), and citation_vs_clicks.
- If zero_click_risk='high', recommended_angle MUST be a concrete angle (original data, local-specific, comparison, opinion). If 'low', set to null.
- citation_vs_clicks decision logic:
    * Use 'optimise_for_citation' when the topic is one AI cites (how-tos, definitions, FAQ-able) and the site has authority to be cited.
    * Use 'optimise_for_clicks' when AI cannot fully answer (pricing, current availability, comparisons, local, hands-on).
    * Use 'both' only when topic supports both citation AND a click-worthy angle.
- recommended_monthly_mix percentages MUST sum to 100. Mix reasoning MUST reference the SITE_AEO_CONTEXT given to you (zone counts, brand entity strength, MOFU/BOFU coverage).
- schema_to_implement values MUST come from this list: Article, FAQPage, HowTo, NewsArticle, Product, Review, BreadcrumbList, Organization."""


# ---------------------------------------------------------------------------
# Signal extraction prompt (Phase 2 — intermediate step)
# ---------------------------------------------------------------------------

SIGNAL_EXTRACTION_PROMPT = """Research phase complete. Before writing the final strategy JSON, synthesize your findings.

SIGNAL EXTRACTION — write your analysis across these dimensions:

1. EMOTIONAL SIGNALS
   What emotions drive user behavior in this market? Go beyond the obvious.
   WHY do these emotions exist? What cultural/social context creates them?
   Example format: "Users feel [emotion] because [cultural/social root cause]. This means content should [implication]."

2. BEHAVIOURAL SIGNALS
   What specific behaviors did you observe? (sharing, searching, complaining, comparing, advocating)
   WHY do these behaviors happen at a deep level?

3. IDENTITY & STATUS SIGNALS
   What identity do users want to project through this product category?
   What social status does the product give them in their peer group?
   What would they LOSE socially if they didn't use something like this?

4. ECONOMIC SIGNALS
   Price sensitivity for this specific demographic
   Free vs paid psychology
   How does their economic class shape their relationship with this product?

5. FRUSTRATION PATTERNS
   What do users genuinely hate about existing solutions? (from your research)
   What is the emotional cost of these frustrations — not just functional?

6. CULTURAL SIGNALS
   What cultural forces shape this audience? (aspirations, class mobility, local heroes, regional pride)
   How does the broader cultural context change what content works?

7. CONTENT CONSUMPTION REALITY
   How does THIS specific audience actually consume content? What makes them click, read, share, ignore?
   Short-form vs long-form decision — backed by behavioral evidence, not assumptions.

8. HIDDEN MOTIVATIONS
   Complete this for each major segment: "They say they want [X] but they really want [Y]"
   What is the deeper psychological need beneath the surface product need?

Be specific and evidence-grounded. Reference actual findings from your research.
This analysis will directly shape the audience personas and blog strategy."""


# ---------------------------------------------------------------------------
# Engine
# ---------------------------------------------------------------------------

class SeoStrategyEngine:
    """
    4-phase agentic strategy engine:
    Research → Signal Extraction → Structured JSON Output
    """

    def __init__(self) -> None:
        self.llm = OpenAIClient()
        self._tavily = TavilySearchTool()
        self._calendar = CalendarTool()

    def generate(
        self,
        session: Session,
        website_id: uuid.UUID,
        business_context: str,
        domain: str = "",
    ) -> dict:
        today = date.today()

        # Pre-fetch calendar (free, local, always useful)
        calendar_context = self._fetch_calendar(today)

        # Site signals from DB
        db_context = self._build_db_context(session, website_id)

        # Phase 3 AEO context
        aeo_context = self._build_aeo_context(session, website_id)

        # DataForSEO keyword intelligence — runs BEFORE the LLM loop so
        # the model gets real search volume + KD per topic recommendation.
        keyword_context = self._research_strategy_keywords(session, website_id)

        # Build initial user message
        initial_message = self._build_initial_message(
            business_context=business_context,
            domain=domain,
            db_context=db_context,
            calendar_context=calendar_context,
            today=today,
            aeo_context=aeo_context,
            keyword_context=keyword_context,
        )

        messages: list[dict] = [
            {"role": "system", "content": STRATEGY_SYSTEM},
            {"role": "user", "content": initial_message},
        ]

        search_count = 0

        try:
            # ----------------------------------------------------------------
            # Phase 1 — Agentic research loop
            # ----------------------------------------------------------------
            for round_num in range(MAX_SEARCH_ROUNDS):
                response = self.llm.client.chat.completions.create(
                    model="gpt-5.4-mini",
                    messages=messages,
                    tools=[WEB_SEARCH_TOOL],
                    tool_choice="auto",
                    temperature=0.1,
                )

                msg = response.choices[0].message

                if msg.tool_calls:
                    assistant_msg: dict = {"role": "assistant", "content": msg.content}
                    assistant_msg["tool_calls"] = [
                        {
                            "id": tc.id,
                            "type": "function",
                            "function": {
                                "name": tc.function.name,
                                "arguments": tc.function.arguments,
                            },
                        }
                        for tc in msg.tool_calls
                    ]
                    messages.append(assistant_msg)

                    for tc in msg.tool_calls:
                        args = json.loads(tc.function.arguments)
                        query = args.get("query", "")
                        stype = args.get("search_type", "general")
                        search_count += 1

                        logger.info(
                            "strategy_search",
                            query=query,
                            type=stype,
                            n=search_count,
                            website_id=str(website_id),
                        )

                        try:
                            if stype == "news":
                                res = self._tavily.search_news(
                                    query=query, days=14, max_results=5
                                )
                            else:
                                res = self._tavily.search(
                                    query=query, search_depth="basic", max_results=5
                                )
                            content = self._tavily.format_for_llm(res)
                        except Exception as exc:
                            logger.warning(
                                "strategy_search_failed", query=query, error=str(exc)
                            )
                            content = f"Search unavailable for '{query}': {exc}"

                        messages.append(
                            {
                                "role": "tool",
                                "tool_call_id": tc.id,
                                "content": content,
                            }
                        )
                else:
                    logger.info(
                        "strategy_research_complete",
                        rounds=round_num + 1,
                        searches=search_count,
                        website_id=str(website_id),
                    )
                    break

            # ----------------------------------------------------------------
            # Phase 2 — Signal extraction (forces WHY reasoning)
            # ----------------------------------------------------------------
            messages.append({"role": "user", "content": SIGNAL_EXTRACTION_PROMPT})

            extraction_response = self.llm.client.chat.completions.create(
                model="gpt-5.4-mini",
                messages=messages,
                temperature=0.2,
            )
            extraction_text = extraction_response.choices[0].message.content
            messages.append({"role": "assistant", "content": extraction_text})

            logger.info(
                "strategy_signals_extracted",
                chars=len(extraction_text or ""),
                website_id=str(website_id),
            )

            # ----------------------------------------------------------------
            # Phase 3 — Structured JSON output
            # ----------------------------------------------------------------
            messages.append(
                {
                    "role": "user",
                    "content": (
                        "Signal extraction complete. Now produce the full strategy JSON "
                        "exactly as specified in the system prompt. Use your research and "
                        "signal analysis to write deeply specific, non-generic insights. "
                        "Return ONLY valid JSON — no markdown, no commentary."
                    ),
                }
            )

            final_response = self.llm.client.chat.completions.create(
                model="gpt-5.4-mini",
                messages=messages,
                response_format={"type": "json_object"},
                temperature=0.1,
            )

            raw_content = final_response.choices[0].message.content
            result = json.loads(raw_content)

            if not isinstance(result.get("priority_actions"), list):
                logger.error(
                    "strategy_llm_bad_structure",
                    top_level_keys=list(result.keys()),
                    priority_actions_value=str(result.get("priority_actions"))[:200],
                    finish_reason=final_response.choices[0].finish_reason,
                    response_chars=len(raw_content),
                    website_id=str(website_id),
                )
                raise ValueError("LLM response missing priority_actions list")

            result["priority_actions"] = result["priority_actions"][:5]

            # Post-strategy keyword enrichment:
            # The LLM generates target_keywords dynamically from research — these
            # rarely match the 5 pre-fetched seeds, so most blogs end up with no
            # volume data. One cheap batch call fills them all in.
            result["priority_actions"] = self._enrich_action_keywords(
                result["priority_actions"]
            )

            logger.info(
                "strategy_complete",
                searches=search_count,
                personas=len(result.get("audience_personas") or []),
                actions=len(result["priority_actions"]),
                website_id=str(website_id),
            )
            return result

        except Exception as exc:
            logger.error(
                "strategy_llm_failed",
                error=str(exc),
                searches=search_count,
                website_id=str(website_id),
            )
            return {
                "strategic_summary": "Strategy generation encountered an error.",
                "focus_areas": [],
                "priority_actions": [],
            }

    # ------------------------------------------------------------------
    # Calendar (pre-fetched — local, free)
    # ------------------------------------------------------------------

    def _fetch_calendar(self, today: date) -> str:
        lines: list[str] = []
        this_month = self._calendar.get_events(today.year, today.month)
        lines.append(self._calendar.format_for_llm(this_month))
        if today.month == 12:
            next_year, next_month = today.year + 1, 1
        else:
            next_year, next_month = today.year, today.month + 1
        next_month_cal = self._calendar.get_events(next_year, next_month)
        lines.append(self._calendar.format_for_llm(next_month_cal))
        return "\n\n".join(lines)

    # ------------------------------------------------------------------
    # DB context builder
    # ------------------------------------------------------------------

    def _build_db_context(self, session: Session, website_id: uuid.UUID) -> str:
        from core.database.models import (
            TopicalAuthorityScore,
            ContentGap,
            InternalLinkSuggestion,
            Page,
        )

        lines: list[str] = []

        scores = (
            session.query(TopicalAuthorityScore)
            .filter(TopicalAuthorityScore.website_id == website_id)
            .order_by(TopicalAuthorityScore.overall_score)
            .limit(MAX_AUTHORITY_ITEMS)
            .all()
        )
        if scores:
            lines.append("TOPICAL AUTHORITY — weakest topics:")
            for s in scores:
                missing = ", ".join((s.missing_subtopics or [])[:3])
                lines.append(
                    f"  • {s.topic_name}: score={s.overall_score:.0f}/100 "
                    f"(coverage={s.coverage_score:.0f}, depth={s.depth_score:.0f}) | "
                    f"TOFU:{s.tofu_ratio:.0%} MOFU:{s.mofu_ratio:.0%} BOFU:{s.bofu_ratio:.0%} | "
                    f"missing: {missing or 'none'}"
                )

        gaps = (
            session.query(ContentGap)
            .filter(
                ContentGap.website_id == website_id,
                ContentGap.is_addressed.is_(False),
            )
            .order_by(ContentGap.created_at.desc())
            .limit(MAX_GAP_ITEMS)
            .all()
        )
        if gaps:
            lines.append("\nCONTENT GAPS — unaddressed:")
            for g in gaps:
                sub = f" / {g.subtopic}" if g.subtopic else ""
                lines.append(
                    f"  • [{g.priority.upper()}] {g.topic}{sub} | "
                    f"type={g.gap_type} | stage={g.funnel_stage} | intent={g.intent}"
                )

        link_rows = (
            session.query(InternalLinkSuggestion, Page)
            .join(Page, InternalLinkSuggestion.source_page_id == Page.id)
            .filter(
                Page.website_id == website_id,
                InternalLinkSuggestion.status == "pending",
            )
            .order_by(InternalLinkSuggestion.relevance_score.desc())
            .limit(MAX_LINK_ITEMS)
            .all()
        )
        if link_rows:
            lines.append("\nINTERNAL LINK OPPORTUNITIES:")
            for suggestion, src_page in link_rows:
                lines.append(
                    f"  • {src_page.url} → relevance={suggestion.relevance_score:.2f} | "
                    f"anchor: '{suggestion.anchor_text[:50]}'"
                )

        return "\n".join(lines) if lines else "No site analysis data available yet."

    # ------------------------------------------------------------------
    # Initial message builder
    # ------------------------------------------------------------------

    def _build_initial_message(
        self,
        business_context: str,
        domain: str,
        db_context: str,
        calendar_context: str,
        today: date,
        aeo_context: str = "",
        keyword_context: str = "",
    ) -> str:
        return f"""You are generating a 1-month content strategy covering SEO, AEO (Answer Engine Optimisation), and GEO (Generative Engine Optimisation).
Today's date: {today.strftime("%B %d, %Y")}
Website domain: {domain or "unknown"}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BUSINESS CONTEXT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{business_context}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SITE ANALYSIS (authority, gaps, link opportunities)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{db_context}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
KEYWORD_INTELLIGENCE — DataForSEO India data (use these exact keyword/volume/KD
values in target_keyword, search_volume, keyword_difficulty fields of priority_actions)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{keyword_context or "No keyword data available — estimate based on industry knowledge."}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SITE_AEO_CONTEXT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{aeo_context}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CALENDAR — UPCOMING EVENTS & SPECIAL DAYS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{calendar_context}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CONTENT MIX MANDATE — your 8 priority_actions MUST span all four types:
  • trending (2-3): news-driven or event-driven content for this month
  • long_tail (2-3): evergreen low-competition keywords for lasting rankings
  • aeo_driven (1-2): FAQ/Q&A structured content designed to be cited by AI
  • authority (1-2): brand/expertise content that builds trust and domain authority
The split above is a guide — adjust based on what your research finds, but cover all 4 types.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Start Phase 1: Use web_search to deeply research this business domain.
Research industry, competitors, user psychology, cultural context, and trends.
Go deep — especially on user psychology and community behaviour.
When satisfied with your research, I will prompt you for signal extraction.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"""

    # ------------------------------------------------------------------
    # DataForSEO keyword research — pre-strategy phase
    # ------------------------------------------------------------------

    def _research_strategy_keywords(self, session: Session, website_id: uuid.UUID) -> str:
        """
        Fetch real India keyword data for the top content gap topics.
        Capped at 5 topics × 1 Labs call each = max 5 API calls ($0.125).
        Results are injected into the LLM prompt as KEYWORD_INTELLIGENCE.
        """
        from core.database.models import ContentGap, BusinessUnderstanding

        try:
            from infrastructure.dataforseo.client import DataForSEOClient
            dfs = DataForSEOClient()
        except Exception as exc:
            logger.warning("DataForSEO unavailable for strategy keywords", error=str(exc))
            return ""

        # Use topic cluster names as seeds — NOT gap subtopics.
        # Topic names (e.g. "Cricket Scoring Apps") are short, clean,
        # and match what DataForSEO Labs India has indexed.
        # Gap subtopics are LLM-generated instructional phrases that
        # return 0 results every time.
        from core.database.models import TopicalAuthorityScore
        topics = (
            session.query(TopicalAuthorityScore.topic_name)
            .filter(TopicalAuthorityScore.website_id == website_id)
            .order_by(TopicalAuthorityScore.overall_score.asc())  # weakest first — most actionable
            .limit(5)
            .all()
        )

        if not topics:
            return ""

        lines: list[str] = ["Keywords researched for India (location_code=2356):"]
        seen_seeds: set[str] = set()

        for (topic_name,) in topics:
            seed = (topic_name or "").strip()
            if not seed or seed.lower() in seen_seeds:
                continue
            seen_seeds.add(seed.lower())

            try:
                suggestions = dfs.get_keyword_suggestions(
                    keyword=seed, limit=15, location_code=_DFS_LOCATION_INDIA
                )
                if not suggestions:
                    continue

                # Best keyword by opportunity
                best = max(suggestions, key=lambda s: (s.get("search_volume") or 0) / (1 + (s.get("keyword_difficulty") or 50)))
                # Top 3 long-tail (lower volume, lower KD)
                long_tails = sorted(
                    [s for s in suggestions if s["keyword"] != best["keyword"]],
                    key=lambda s: (s.get("keyword_difficulty") or 50)
                )[:3]

                lt_str = " | ".join(
                    f"{s['keyword']} (vol:{s.get('search_volume',0)}, kd:{s.get('keyword_difficulty','?')})"
                    for s in long_tails
                )

                lines.append(
                    f"\nTopic: {seed}"
                    f"\n  Best keyword: \"{best['keyword']}\" — vol:{best.get('search_volume',0)}, "
                    f"kd:{best.get('keyword_difficulty','?')}, cpc:${best.get('cpc',0):.2f}"
                    f"\n  Long-tail variants: {lt_str or 'none found'}"
                )

                logger.info(
                    "Strategy keyword researched",
                    seed=seed,
                    best=best["keyword"],
                    volume=best.get("search_volume"),
                    website_id=str(website_id),
                )

            except Exception as exc:
                logger.warning("Strategy keyword lookup failed", seed=seed, error=str(exc))

        return "\n".join(lines) if len(lines) > 1 else ""

    # ------------------------------------------------------------------
    # Phase 3 — AEO context builder
    # ------------------------------------------------------------------

    def _build_aeo_context(self, session: Session, website_id: uuid.UUID) -> str:
        """
        Aggregate Phase 3 AEO signals to feed the strategy prompt:
          - Business Understanding AEO fields (entity_type, brand strength, query types)
          - Topical Authority zone counts
          - Funnel Risk stats (TOFU exposure, MOFU/BOFU protection)
          - Site E-E-A-T score (if available)
        """
        from core.database.models import (
            BusinessUnderstanding,
            TopicalAuthorityScore,
            FunnelRiskReport,
            EEATScore,
        )

        lines: list[str] = []

        bu = (
            session.query(BusinessUnderstanding)
            .filter(BusinessUnderstanding.website_id == website_id)
            .first()
        )
        if bu:
            lines.append(f"Schema.org entity type: {bu.entity_type or 'unknown'}")
            lines.append(
                f"Brand entity strength: {bu.brand_entity_strength or 'unknown'} "
                f"— {bu.brand_entity_strength_reason or ''}"
            )
            if bu.ai_search_query_types:
                lines.append("Industry query patterns that TRIGGER AI Overviews:")
                lines.extend(f"  • {q}" for q in (bu.ai_search_query_types or [])[:6])
            if bu.ai_protected_query_types:
                lines.append("Click-safe query patterns AI CANNOT fully answer:")
                lines.extend(f"  • {q}" for q in (bu.ai_protected_query_types or [])[:6])

        # Zone matrix counts
        zones = (
            session.query(TopicalAuthorityScore.zone)
            .filter(
                TopicalAuthorityScore.website_id == website_id,
                TopicalAuthorityScore.zone.isnot(None),
            )
            .all()
        )
        if zones:
            counts = {"A": 0, "B": 0, "C": 0, "D": 0}
            for (z,) in zones:
                if z in counts:
                    counts[z] += 1
            lines.append(
                f"Topical zone counts — A(cited):{counts['A']}  B(protect_clicks):{counts['B']}  "
                f"C(skip):{counts['C']}  D(opportunity):{counts['D']}"
            )

        # Funnel risk summary
        fr = (
            session.query(FunnelRiskReport)
            .filter(FunnelRiskReport.website_id == website_id)
            .first()
        )
        if fr:
            lines.append(
                f"Funnel inventory — TOFU:{fr.total_tofu_pages} MOFU:{fr.total_mofu_pages} "
                f"BOFU:{fr.total_bofu_pages} | high-risk TOFU:{fr.high_risk_tofu_pages} "
                f"| citation-ready TOFU:{fr.tofu_citation_ready} "
                f"| dead-weight TOFU:{fr.tofu_neither_citable_nor_click_worthy}"
            )
            if fr.mofu_bofu_protection_score:
                lines.append(
                    f"MOFU/BOFU protection vs AI: {fr.mofu_bofu_protection_score} "
                    f"— {fr.mofu_bofu_reasoning or ''}"
                )

        # E-E-A-T score
        eeat = (
            session.query(EEATScore)
            .filter(EEATScore.website_id == website_id)
            .first()
        )
        if eeat:
            lines.append(f"Site E-E-A-T score: {eeat.score}/100 ({eeat.band})")

        return "\n".join(lines) if lines else "(no Phase 3 AEO context yet — make conservative assumptions)"


    # ------------------------------------------------------------------
    # Post-strategy keyword enrichment
    # ------------------------------------------------------------------

    def _enrich_action_keywords(self, actions: list[dict]) -> list[dict]:
        """
        After the LLM finalises 8 priority_actions, look up the exact
        target_keywords it chose via one cheap batch volume call.

        Only back-fills fields that are still null — existing data from
        KEYWORD_INTELLIGENCE (Labs calls) is never overwritten.

        Cost: ~$0.0075 per run (Google Ads volume endpoint).
        KD is not returned by this endpoint; leave it null for items
        that weren't covered by the pre-strategy Labs calls.
        """
        try:
            from infrastructure.dataforseo.client import DataForSEOClient
            dfs = DataForSEOClient()
        except Exception as exc:
            logger.warning("DataForSEO unavailable for post-strategy enrichment", error=str(exc))
            return actions

        # Collect keywords that still need volume data. Truncate to <=8 words
        # so the Google Ads API doesn't reject long-tail phrases (error 40501).
        # The truncated form is used for BOTH the API call and the result
        # lookup so the volume_map keys line up.
        missing: list[tuple[int, str]] = []
        for i, action in enumerate(actions):
            kw = _truncate_keyword((action.get("target_keyword") or "").strip())
            if kw and (action.get("search_volume") is None):
                missing.append((i, kw))

        if not missing:
            logger.info("post_strategy_enrichment_skipped", reason="all actions already have volume")
            return actions

        keywords_to_lookup = [kw for _, kw in missing]

        try:
            volume_map = dfs.get_search_volumes(
                keywords_to_lookup, location_code=_DFS_LOCATION_INDIA
            )
        except Exception as exc:
            logger.warning("Post-strategy batch volume lookup failed", error=str(exc))
            return actions

        enriched_count = 0
        for idx, kw in missing:
            data = volume_map.get(kw)
            if not data:
                continue
            vol = data.get("search_volume") or None
            cpc = data.get("cpc") or None
            if vol:
                actions[idx]["search_volume"] = vol
                enriched_count += 1
            if cpc and not actions[idx].get("cpc"):
                actions[idx]["cpc"] = cpc

        logger.info(
            "post_strategy_keyword_enrichment",
            looked_up=len(keywords_to_lookup),
            enriched=enriched_count,
            volume_map_hits=len(volume_map),
        )
        return actions


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _shorten_seed(raw: str) -> str:
    """
    Convert a long gap subtopic phrase to a short DataForSEO Labs seed.

    DataForSEO Labs returns 0 results for long phrases like
    'how to track cricket player statistics'. It works best with
    2-4 word seeds like 'cricket player statistics'.

    Strategy:
    1. Strip leading stop words (how to, best, top, what is, etc.)
    2. Take the first 4 words of what remains
    3. Lower-case and strip extra whitespace
    """
    import re
    # Remove leading question/instructional prefixes
    cleaned = re.sub(
        r'^(how to|what is|what are|best|top|guide to|tips for|'
        r'introduction to|understanding|using|overview of|'
        r'live|free|simple|easy|digital)\s+',
        '', raw.lower().strip(), flags=re.IGNORECASE
    )
    # Take first 4 words
    words = cleaned.split()[:4]
    return " ".join(words).strip()


def _truncate_keyword(raw: str, max_words: int = 8) -> str:
    """
    Truncate a keyword to at most `max_words` words for the Google Ads
    search-volume API.

    The LLM sometimes emits long-tail phrases like
    'how to watch full cricket match replay online free in india'. The Google
    Ads endpoint rejects anything over ~10 words (error 40501) and returns 0
    keywords, so no volume is enriched. Keeping it at <=8 words is the safe
    ceiling. (This is also the canonical seed-safety rule reused later by the
    Validation Gate, Rule 2.)
    """
    words = (raw or "").strip().split()
    if len(words) <= max_words:
        return " ".join(words)
    return " ".join(words[:max_words])
