"""
Business understanding analyzer using OpenAI GPT.

Analyzes key pages (homepage, about, services, pricing) to build
a comprehensive business profile for the website.
"""

from infrastructure.llm.openai_client import OpenAIClient
from core.logging import get_logger

logger = get_logger(__name__)

ANALYSIS_SYSTEM = """You are a senior business strategist and SEO consultant.
Analyze the provided web pages to build a comprehensive understanding of this business.

Return JSON with this exact structure:
{
  "business_model": "B2B SaaS | B2C ecommerce | Agency | Marketplace | etc.",
  "target_audience": "Detailed description of their ideal customers",
  "pain_points": ["List of problems they solve for customers"],
  "monetization_model": "How they make money (subscriptions, one-time, freemium, etc.)",
  "brand_tone": "Professional, casual, technical, friendly, authoritative, etc.",
  "conversion_goals": ["Primary conversion actions they want visitors to take"],
  "core_offers": ["Their main products or services"],
  "value_propositions": ["Key value props and differentiators"],
  "competitive_positioning": "How they position against competitors",
  "industry_vertical": "The industry or vertical they operate in"
}

Be specific and evidence-based. Only include what you can reasonably infer from the content.
If something is unclear, provide your best inference with appropriate hedging in the text."""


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
            text = page.get("extracted_text", "")
            title = page.get("title", "Unknown")
            url = page.get("url", "")
            classification = page.get("page_classification", "unknown")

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

        prompt = f"""Analyze the following web pages from a single website and build a comprehensive business profile.

{combined}

Provide your analysis as JSON."""

        try:
            result = self.client.chat_json(prompt, system=ANALYSIS_SYSTEM)

            # Map to BusinessUnderstanding model fields
            analysis = {
                "business_model": result.get("business_model"),
                "target_audience": result.get("target_audience"),
                "pain_points": result.get("pain_points", []),
                "monetization_model": result.get("monetization_model"),
                "brand_tone": result.get("brand_tone"),
                "conversion_goals": result.get("conversion_goals", []),
                "core_offers": result.get("core_offers", []),
                "raw_analysis": result,  # Store the full response
            }

            logger.info(
                "Business analysis completed",
                business_model=analysis.get("business_model"),
                pages_analyzed=len(context_parts),
            )
            return analysis

        except Exception as e:
            logger.error("Business analysis failed", error=str(e))
            return {}
