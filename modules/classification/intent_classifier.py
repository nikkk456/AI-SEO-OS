"""
Rule-based intent classifier.

Classifies pages as:
  - informational  : guides, blogs, how-tos, FAQs
  - commercial     : service / solution / pricing / comparison pages
  - transactional  : demo, signup, trial, checkout pages
  - navigational   : homepage, about, contact, legal
"""

import re
from urllib.parse import urlparse

from core.logging import get_logger

logger = get_logger(__name__)

INTENT_NAVIGATIONAL = "navigational"
INTENT_INFORMATIONAL = "informational"
INTENT_COMMERCIAL = "commercial"
INTENT_TRANSACTIONAL = "transactional"

# page_classification → intent (highest priority signal)
CLASSIFICATION_INTENT: dict[str, str] = {
    "homepage":   INTENT_NAVIGATIONAL,
    "about":      INTENT_NAVIGATIONAL,
    "contact":    INTENT_NAVIGATIONAL,
    "team":       INTENT_NAVIGATIONAL,
    "legal":      INTENT_NAVIGATIONAL,
    "hiring":     INTENT_NAVIGATIONAL,
    "blog":       INTENT_INFORMATIONAL,
    "faq":        INTENT_INFORMATIONAL,
    "resource":   INTENT_INFORMATIONAL,
    "news":       INTENT_INFORMATIONAL,
    "service":    INTENT_COMMERCIAL,
    "solution":   INTENT_COMMERCIAL,
    "pricing":    INTENT_COMMERCIAL,
    "industry":   INTENT_COMMERCIAL,
    "case_study": INTENT_COMMERCIAL,
    "portfolio":  INTENT_COMMERCIAL,
    "feature":    INTENT_COMMERCIAL,
}

TRANSACTIONAL_URL = [
    r"/checkout", r"/cart", r"/buy", r"/order", r"/subscribe",
    r"/download", r"/demo", r"/free-trial", r"/trial",
    r"/sign-up", r"/signup", r"/register", r"/get-started",
    r"/start-free", r"/book-demo", r"/book-a-demo",
]

COMMERCIAL_URL = [
    r"/services?[/\-]", r"/products?[/\-]", r"/solutions?[/\-]",
    r"/features?[/\-]", r"/pricing", r"/plans?[/\-]",
    r"/compare", r"/vs[/\-]", r"[/\-]vs[/\-]",
    r"/case-stud", r"/portfolio", r"/testimonial",
]

INFORMATIONAL_URL = [
    r"/blog", r"/guide", r"/how-to", r"/what-is",
    r"/learn", r"/faq", r"/resources", r"/help",
    r"/knowledge-base", r"/wiki", r"/tutorial",
    r"/article", r"/insight", r"/news",
]

INFORMATIONAL_TITLE_KEYWORDS = [
    "how to", "guide", "tips", "tutorial", "what is", "what are",
    "why ", "when ", "best ", "top ", "complete guide", "introduction to",
]

TRANSACTIONAL_TITLE_KEYWORDS = [
    "free trial", "buy ", "get started", "sign up", "book a demo",
    "download", "subscribe", "register",
]


class IntentClassifier:
    """Classify page search intent using URL + page_classification signals."""

    def classify(
        self,
        url: str,
        page_classification: str | None,
        title: str | None = None,
    ) -> str:
        """Return one of: informational, commercial, transactional, navigational."""

        # 1. Primary: page_classification → intent map
        cls = (page_classification or "").lower().strip()
        if cls and cls != "other":
            intent = CLASSIFICATION_INTENT.get(cls)
            if intent:
                return intent

        # 2. URL pattern matching
        path = urlparse(url).path.lower()

        if path in ("/", ""):
            return INTENT_NAVIGATIONAL

        for pattern in TRANSACTIONAL_URL:
            if re.search(pattern, path):
                return INTENT_TRANSACTIONAL

        for pattern in COMMERCIAL_URL:
            if re.search(pattern, path):
                return INTENT_COMMERCIAL

        for pattern in INFORMATIONAL_URL:
            if re.search(pattern, path):
                return INTENT_INFORMATIONAL

        # 3. Title keyword signal
        if title:
            t = title.lower()
            if any(kw in t for kw in TRANSACTIONAL_TITLE_KEYWORDS):
                return INTENT_TRANSACTIONAL
            if any(kw in t for kw in INFORMATIONAL_TITLE_KEYWORDS):
                return INTENT_INFORMATIONAL

        # 4. Default
        return INTENT_INFORMATIONAL
