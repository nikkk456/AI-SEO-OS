"""
Site-wide topic extractor and clusterer using Gemini Flash.

Strategy:
  1. Sample top pages → single Gemini call → topic hierarchy JSON
  2. Keyword-based page-to-topic assignment (no per-page LLM calls)
"""

from infrastructure.llm.openai_client import OpenAIClient
from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)

MAX_PAGES_FOR_TOPICS = 20

TOPIC_SYSTEM = """You are an expert SEO strategist. Analyze the website content and extract the main SEARCH INTENT TOPICS — the categories real users type into Google when looking for what this site offers.

CRITICAL: Think like the TARGET USER, not the website author.
DO NOT extract product/feature language from the site's own copy.
DO extract the search queries users make to find this type of service.

BAD (product/marketing language — NEVER do this):
  "App Value Proposition", "User-Friendly Interface", "Cricket App Features", "Player Experience & Benefits"

GOOD (search intent — ALWAYS do this):
  "Cricket Scoring App", "Online Cricket Tournament", "Cricket Team Management", "Live Cricket Scorecard"

Return JSON only:
{
  "topics": [
    {
      "name": "Search Intent Topic",
      "description": "What users searching this want to find or accomplish",
      "subtopics": [
        {"name": "Specific search query variation", "description": "Brief description"}
      ]
    }
  ]
}

Rules:
- 4 to 8 parent topics — each one a real search category users look for
- 2 to 5 subtopics per parent — specific keyword variations within that category
- Every topic and subtopic name MUST read like something a user would type into Google
- Consider the niche/industry: a cricket app's users search for "cricket scoring", "tournament bracket", "player stats" — not "user-friendly interface"
- No product feature language, no marketing copy, no internal jargon"""


class TopicExtractor:
    """Extract and cluster site-wide topics using a single Gemini Flash call."""

    def __init__(self):
        self.client = OpenAIClient()

    def extract_site_topics(
        self,
        pages: list[dict],
        website_domain: str,
    ) -> list[dict]:
        """
        One Gemini call → returns topic hierarchy for the whole site.

        Returns list of:
          {name, description, subtopics: [{name, description}]}
        """
        if not pages:
            return []

        priority_order = [
            "homepage", "about", "service", "solution", "pricing",
            "industry", "blog", "faq", "case_study",
        ]

        def page_priority(p: dict) -> int:
            cls = p.get("page_classification", "")
            try:
                return priority_order.index(cls)
            except ValueError:
                return 99

        sample = sorted(pages, key=page_priority)[:MAX_PAGES_FOR_TOPICS]

        summaries = []
        for p in sample:
            title = p.get("title") or "Untitled"
            text = (p.get("extracted_text") or "")[:400]
            cls = (p.get("page_classification") or "unknown").upper()
            url = p.get("url", "")
            summaries.append(f"[{cls}] {title}\n{url}\n{text}")

        prompt = (
            f"Website: {website_domain}\n\n"
            f"Sample of {len(sample)} pages:\n\n"
            + "\n\n---\n\n".join(summaries)
            + "\n\nExtract the topic hierarchy for this website."
        )

        try:
            result = self.client.chat_json(prompt, system=TOPIC_SYSTEM, model=settings.model_structured)
            topics = result.get("topics", [])
            logger.info("Site topics extracted", domain=website_domain, topic_count=len(topics))
            return topics
        except Exception as exc:
            logger.error("Topic extraction failed", error=str(exc))
            return []

    def assign_topics_to_pages(
        self,
        pages: list[dict],
        topics: list[dict],
    ) -> dict[str, list[str]]:
        """
        Keyword-match each page to relevant topics (no LLM per page).

        Returns: {page_id: [topic_name, ...]}
        """
        # Build (keywords_list, topic_name) pairs for full hierarchy
        keyword_map: list[tuple[list[str], str]] = []
        for topic in topics:
            kws = self._keywords(topic["name"], topic.get("description", ""))
            keyword_map.append((kws, topic["name"]))
            for sub in topic.get("subtopics", []):
                sub_kws = self._keywords(sub["name"], sub.get("description", ""))
                keyword_map.append((sub_kws, sub["name"]))

        assignments: dict[str, list[str]] = {}
        for page in pages:
            searchable = (
                (page.get("title") or "")
                + " "
                + (page.get("extracted_text") or "")[:1500]
            ).lower()

            matched: list[str] = []
            for keywords, topic_name in keyword_map:
                if any(kw in searchable for kw in keywords) and topic_name not in matched:
                    matched.append(topic_name)

            assignments[page["id"]] = matched

        return assignments

    @staticmethod
    def _keywords(name: str, description: str) -> list[str]:
        name_lower = name.lower()
        words = [w.strip(".,;:()") for w in name_lower.split() if len(w) > 3]
        result = list(words)
        if len(name_lower) <= 35:
            result.append(name_lower)
        return result
