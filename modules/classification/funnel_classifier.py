"""
Rule-based funnel stage classifier: TOFU / MOFU / BOFU.

Uses intent (from IntentClassifier) and page_classification as primary signals.
- BOFU (Bottom of Funnel): pages that drive direct conversion
- MOFU (Middle of Funnel): pages for evaluation/consideration
- TOFU (Top of Funnel): everything else — awareness, education, navigation
"""

# Page classifications that map directly to a funnel stage
BOFU_CLASSIFICATIONS = {"pricing", "contact"}
MOFU_CLASSIFICATIONS = {"service", "solution", "industry", "case_study", "portfolio"}

# Page classifications that are always TOFU regardless of intent
TOFU_CLASSIFICATIONS = {"blog", "faq", "news", "homepage", "about", "team", "legal", "hiring"}


class FunnelClassifier:
    """Classify a page into TOFU / MOFU / BOFU funnel stages."""

    def classify(
        self,
        url: str,
        page_classification: str | None,
        intent: str | None,
    ) -> str:
        cls = (page_classification or "").lower().strip()

        # BOFU: direct conversion intent or conversion-specific page type
        if intent == "transactional" or cls in BOFU_CLASSIFICATIONS:
            return "BOFU"

        # TOFU override: purely informational/navigational types always TOFU
        if cls in TOFU_CLASSIFICATIONS:
            return "TOFU"

        # MOFU: commercial intent or consideration-stage page types
        if intent == "commercial" or cls in MOFU_CLASSIFICATIONS:
            return "MOFU"

        # Default: TOFU (informational/navigational catch-all)
        return "TOFU"
