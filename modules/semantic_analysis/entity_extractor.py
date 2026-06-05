"""
Entity extractor using Gemini 2.5 Flash.

Extracts structured entities from page content chunks:
- Products & services
- Technologies & tools
- Brands & competitors
- Pain points & problems
- Industries & verticals
"""

from infrastructure.llm.openai_client import OpenAIClient
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

EXTRACTION_SYSTEM = """You are an expert SEO and business analyst.
Extract all meaningful entities from the given web page content.
Categorize each entity with a type and provide a brief description.

Return JSON with this exact structure:
{
  "entities": [
    {
      "entity_type": "product|service|technology|brand|pain_point|industry|feature|competitor|audience",
      "entity_name": "Name of the entity",
      "entity_description": "Brief description in context of this business",
      "confidence": 0.0 to 1.0
    }
  ]
}

Rules:
- Only extract entities that are clearly mentioned or implied
- entity_type must be one of: product, service, technology, brand, pain_point, industry, feature, competitor, audience
- confidence: 0.9+ for explicitly mentioned, 0.7-0.9 for clearly implied, 0.5-0.7 for inferred
- Do not extract generic words. Focus on specific, meaningful entities
- Deduplicate within the same response
"""


class EntityExtractor:
    """Extract entities from page content using OpenAI."""

    def __init__(self):
        self.client = OpenAIClient()

    def extract_from_chunks(
        self,
        chunks: list[dict],
        page_title: str | None = None,
        page_url: str | None = None,
    ) -> list[dict]:
        """
        Extract entities from a page's content chunks.

        Args:
            chunks: List of chunk dicts with 'heading' and 'content'
            page_title: The page title for context
            page_url: The page URL for context

        Returns:
            List of entity dicts with entity_type, entity_name, entity_description, confidence
        """
        # Build a combined context from all chunks (limit to avoid token overflow)
        content_parts = []
        total_chars = 0
        for chunk in chunks:
            heading = chunk.get("heading", "")
            content = chunk.get("content", "")
            part = f"## {heading}\n{content}" if heading else content
            if total_chars + len(part) > 15000:
                break
            content_parts.append(part)
            total_chars += len(part)

        if not content_parts:
            return []

        combined_content = "\n\n".join(content_parts)

        prompt = f"""Page URL: {page_url or 'unknown'}
Page Title: {page_title or 'unknown'}

--- PAGE CONTENT ---
{combined_content}
--- END CONTENT ---

Extract all entities from this page content."""

        try:
            result = self.client.chat_json(prompt, system=EXTRACTION_SYSTEM, model=settings.model_structured)
            entities = result.get("entities", [])

            # Validate entity structure
            valid_types = {
                "product", "service", "technology", "brand",
                "pain_point", "industry", "feature", "competitor", "audience",
            }
            validated = []
            for entity in entities:
                if (
                    entity.get("entity_name")
                    and entity.get("entity_type") in valid_types
                ):
                    validated.append({
                        "entity_type": entity["entity_type"],
                        "entity_name": entity["entity_name"][:512],
                        "entity_description": (entity.get("entity_description") or "")[:2000],
                        "confidence": min(max(float(entity.get("confidence", 0.5)), 0.0), 1.0),
                    })

            logger.info(
                "Entities extracted",
                page_url=page_url,
                entity_count=len(validated),
            )
            return validated

        except Exception as e:
            logger.error("Entity extraction failed", page_url=page_url, error=str(e))
            return []
