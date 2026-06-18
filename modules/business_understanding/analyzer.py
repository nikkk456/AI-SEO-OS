"""
Business understanding analyzer using OpenAI GPT.

Analyzes key pages (homepage, about, services, pricing) to build
a comprehensive business profile for the website.

Phase 3 (AEO/GEO v2): upgraded to the premium tier (`gpt-5.4-mini`) and
returns 5 new AI-search-aware fields that feed every downstream module
(Entity, Topical Authority, Content Gaps, Zero-Click, Strategy):
  - entity_type
  - ai_search_query_types
  - citation_content_types
  - brand_entity_strength + brand_entity_strength_reason
  - ai_protected_query_types
"""

from core.config import settings
from infrastructure.llm.openai_client import OpenAIClient
from core.logging import get_logger

logger = get_logger(__name__)

ANALYSIS_SYSTEM = """You are a senior business strategist with deep expertise in AI search
(Google AI Overviews, ChatGPT, Perplexity) and Schema.org entity modeling.

Analyze the provided web pages to build a comprehensive AI-search-aware business profile.

Return JSON with EXACTLY this structure:
{
  "business_model": "B2C Consumer App (Freemium) | B2C Consumer App (Subscription) | B2C ecommerce | B2B SaaS | B2B Agency / Services | B2B Marketplace | Media / Content | Local Business | etc.",
  "target_audience": "Detailed description of their ideal customers",
  "pain_points": ["List of problems they solve for customers"],
  "monetization_model": "How they make money (subscriptions, one-time, freemium, etc.)",
  "brand_tone": "Professional, casual, technical, friendly, authoritative, etc.",
  "conversion_goals": ["Primary conversion actions they want visitors to take"],
  "core_offers": ["Their main products or services"],
  "value_propositions": ["Key value props and differentiators"],
  "competitive_positioning": "How they position against competitors",
  "industry_vertical": "The industry or vertical they operate in",

  "entity_type": "Organization | LocalBusiness | SoftwareApplication | EducationalOrganization | NewsMediaOrganization | Restaurant | MedicalOrganization | etc.",

  "ai_search_query_types": [
    "5 specific query patterns in THIS industry that commonly trigger Google AI Overviews",
    "e.g. 'how to [do X in industry]', 'what is [industry term]', 'best [product] for [use case]'",
    "Be industry-specific — not generic patterns",
    "...",
    "..."
  ],

  "citation_content_types": [
    "Content formats AI engines typically cite in THIS industry",
    "e.g. 'research studies', 'how-to guides with step screenshots', 'comparison tables', 'expert opinion pieces', 'data-driven case studies'"
  ],

  "brand_entity_strength": "weak | medium | strong",
  "brand_entity_strength_reason": "ONE sentence — why this brand is weak/medium/strong as a recognised entity (mentions in press, Wikipedia, social presence, sameAs links)",

  "ai_protected_query_types": [
    "Query types in THIS industry where AI does NOT give complete answers, so users still click through",
    "e.g. 'specific pricing', 'live availability', 'local pack results', 'product comparisons with current specs', 'login/account-specific queries'",
    "These are the click-safe queries the business can still win"
  ],

  "competitors": [
    {
      "name": "Competitor brand name",
      "url": "competitor.com",
      "why_competitor": "ONE sentence — why this is a direct competitor (overlapping audience, similar product, same search queries)"
    }
  ]
}

Rules:
- Be specific and evidence-based — reference what you actually saw on the pages.
- entity_type MUST be a valid Schema.org type (https://schema.org/docs/full.html).
- ai_search_query_types and ai_protected_query_types MUST be industry-specific, not generic.
- citation_content_types MUST describe formats, not topics.
- brand_entity_strength: 'strong' means clearly recognised brand (named press coverage, Wikipedia, household name); 'medium' means established but niche; 'weak' means new/unknown/no entity footprint.
- competitors: 3–6 direct competitors. Infer from the industry/niche — they must be real websites that target the same audience. If any competitors are explicitly mentioned on the pages, include them. Use domain names without https:// (e.g. "cricheros.com", "sportzvillage.com").
- business_model B2B vs B2C rule: B2B means the PRIMARY PAYING CUSTOMER is a business or organisation (e.g. enterprises buy software seats, agencies sell services to other companies). B2C means the primary user/buyer is an INDIVIDUAL CONSUMER — this includes consumer apps (even free ones used by sports teams, clubs, families, hobbyists), freemium tools, e-commerce stores, and subscription products sold directly to individuals. A cricket scoring app used by local cricket clubs = B2C Consumer App. A project-management SaaS sold to company teams = B2B SaaS. When in doubt, ask: "Does an individual person sign up and use this directly, or does a company purchase it for employees?" If individual → B2C.
- business_model examples beyond the obvious: "B2C Consumer App (Freemium)", "B2C Consumer App (Subscription)", "B2C ecommerce", "B2B SaaS", "B2B Agency / Services", "B2B Marketplace", "Media / Content", "Local Business", "Non-profit / Community"."""


# Page types that are most informative for business understanding
KEY_PAGE_TYPES = {"homepage", "about", "service", "pricing", "solution"}


class BusinessAnalyzer:
    """Analyze website content to build business understanding."""

    def __init__(self):
        self.client = OpenAIClient()

    def analyze(self, pages: list[dict]) -> dict:
        """
        Analyze key pages to generate business understanding.

        Args:
            pages: List of page dicts with keys:
                - url, title, page_classification, extracted_text

        Returns:
            Dict matching BusinessUnderstanding model fields
        """
        # Filter to key pages
        key_pages = [
            p for p in pages
            if p.get("page_classification") in KEY_PAGE_TYPES
        ]

        # If no key pages found, use the top 5 pages by content length
        if not key_pages:
            key_pages = sorted(
                [p for p in pages if p.get("extracted_text")],
                key=lambda p: len(p.get("extracted_text", "")),
                reverse=True,
            )[:5]

        if not key_pages:
            logger.warning("No pages with content available for business analysis")
            return {}

        # Build context from key pages (limit total chars)
        context_parts = []
        total_chars = 0
        for page in key_pages:
            text = page.get("extracted_text") or ""
            title = page.get("title") or "Unknown"
            url = page.get("url") or ""
            classification = page.get("page_classification") or "unknown"
            if not text:
                continue

            section = f"""--- PAGE: {title} ---
URL: {url}
Type: {classification}
Content:
{text[:3000]}
--- END PAGE ---"""

            if total_chars + len(section) > 20000:
                break
            context_parts.append(section)
            total_chars += len(section)

        combined = "\n\n".join(context_parts)

        if not combined.strip():
            logger.warning(
                "No usable page text for business analysis (site may be blocking the crawler)"
            )
            return {}

        prompt = f"""Analyze the following web pages from a single website and build a comprehensive business profile.

{combined}

Provide your analysis as JSON."""

        try:
            result = self.client.chat_json(
                prompt,
                system=ANALYSIS_SYSTEM,
                model=settings.model_premium,
                max_tokens=settings.openai_max_tokens_business_analysis,
            )

            # Phase 3 — normalise brand_entity_strength to one of weak/medium/strong
            strength_raw = (result.get("brand_entity_strength") or "").strip().lower()
            strength = strength_raw if strength_raw in {"weak", "medium", "strong"} else None

            # Map to BusinessUnderstanding model fields
            analysis = {
                # Existing fields
                "business_model": result.get("business_model"),
                "target_audience": result.get("target_audience"),
                "pain_points": result.get("pain_points", []),
                "monetization_model": result.get("monetization_model"),
                "brand_tone": result.get("brand_tone"),
                "conversion_goals": result.get("conversion_goals", []),
                "core_offers": result.get("core_offers", []),

                # Phase 3 — AEO/GEO fields (spec Module 2)
                "entity_type": result.get("entity_type"),
                "ai_search_query_types": result.get("ai_search_query_types", []),
                "citation_content_types": result.get("citation_content_types", []),
                "brand_entity_strength": strength,
                "brand_entity_strength_reason": result.get("brand_entity_strength_reason"),
                "ai_protected_query_types": result.get("ai_protected_query_types", []),
                "competitors": _clean_competitors(result.get("competitors", [])),

                "raw_analysis": result,  # Full response (includes value_propositions, competitive_positioning, industry_vertical)
            }

            logger.info(
                "Business analysis completed",
                business_model=analysis.get("business_model"),
                entity_type=analysis.get("entity_type"),
                brand_entity_strength=analysis.get("brand_entity_strength"),
                pages_analyzed=len(context_parts),
                model=settings.model_premium,
            )
            return analysis

        except Exception as e:
            logger.error("Business analysis failed", error=str(e))
            return {}


def _clean_competitors(raw: list) -> list[dict]:
    """Validate and sanitize competitor entries from the LLM."""
    if not isinstance(raw, list):
        return []
    cleaned = []
    for item in raw[:8]:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "").strip()[:128]
        raw_url = str(item.get("url") or "").strip()
        for prefix in ("https://", "http://"):
            if raw_url.startswith(prefix):
                raw_url = raw_url[len(prefix):]
        url = raw_url.strip("/")[:256]
        why = str(item.get("why_competitor") or "").strip()[:400]
        if name and url:
            cleaned.append({"name": name, "url": url, "why_competitor": why})
    return cleaned
