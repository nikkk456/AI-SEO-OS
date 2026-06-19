"""
Rule-based page classifier.

Classifies pages into categories using URL path patterns,
page title keywords, and heading content. No LLM required.
"""

import re
from urllib.parse import urlparse

from core.logging import get_logger

logger = get_logger(__name__)


# Page categories
CATEGORY_HOMEPAGE = "homepage"
CATEGORY_SERVICE = "service"
CATEGORY_CASE_STUDY = "case_study"
CATEGORY_BLOG = "blog"
CATEGORY_PORTFOLIO = "portfolio"
CATEGORY_TEAM = "team"
CATEGORY_HIRING = "hiring"
CATEGORY_INDUSTRY = "industry"
CATEGORY_SOLUTION = "solution"
CATEGORY_ABOUT = "about"
CATEGORY_CONTACT = "contact"
CATEGORY_FAQ = "faq"
CATEGORY_PRICING = "pricing"
CATEGORY_LEGAL = "legal"
CATEGORY_DOWNLOAD = "download"   # app / get-app / download landing pages
CATEGORY_UTILITY = "utility"     # login / cart / search — never an AI-citation target
CATEGORY_OTHER = "other"

# --- URL pattern rules (checked first, highest priority) ---

URL_RULES: list[tuple[str, list[str]]] = [
    (CATEGORY_UTILITY, [
        r"/log-?in",
        r"/sign-?in",
        r"/log-?out",
        r"/cart",
        r"/checkout",
        r"/search",
        r"/thank-?you",
        r"/my-?account",
    ]),
    (CATEGORY_DOWNLOAD, [
        r"/get-?app",
        r"/download",
        r"/get-?started",
        r"/mobile-?app",
        r"/install",
        r"/app$",
        r"/app/",
    ]),
    (CATEGORY_CASE_STUDY, [
        r"/case-study",
        r"/case-studies",
        r"/success-stor",
        r"/customer-stor",
    ]),
    (CATEGORY_BLOG, [
        r"/blog",
        r"/insights",
        r"/articles?",
        r"/news",
        r"/resources",
        r"/posts?/",
    ]),
    (CATEGORY_PORTFOLIO, [
        r"/our-work",
        r"/portfolio",
        r"/projects?/",
        r"/work/",
        r"/showcase",
    ]),
    (CATEGORY_TEAM, [
        r"/our-team",
        r"/team",
        r"/people",
        r"/leadership",
        r"/management",
    ]),
    (CATEGORY_HIRING, [
        r"/hire-",
        r"/careers?",
        r"/jobs?/",
        r"/openings",
        r"/join-us",
        r"/work-with-us",
    ]),
    (CATEGORY_INDUSTRY, [
        r"/industr",
        r"/sectors?/",
        r"/verticals?/",
    ]),
    (CATEGORY_SOLUTION, [
        r"/solution",
        r"/products?/",
        r"/platforms?/",
        r"/features?/",
    ]),
    (CATEGORY_ABOUT, [
        r"/about",
        r"/company",
        r"/who-we-are",
        r"/our-story",
        r"/mission",
    ]),
    (CATEGORY_CONTACT, [
        r"/contact",
        r"/get-in-touch",
        r"/reach-us",
        r"/enquiry",
        r"/inquiry",
    ]),
    (CATEGORY_FAQ, [
        r"/faq",
        r"/help",
        r"/support",
        r"/knowledge-base",
    ]),
    (CATEGORY_PRICING, [
        r"/pricing",
        r"/plans?/",
        r"/packages",
        r"/cost",
    ]),
    (CATEGORY_LEGAL, [
        r"/privacy",
        r"/terms",
        r"/legal",
        r"/disclaimer",
        r"/cookie",
        r"/gdpr",
    ]),
]

# --- Title keyword rules (fallback if URL doesn't match) ---

TITLE_RULES: list[tuple[str, list[str]]] = [
    (CATEGORY_CASE_STUDY, [
        "case study", "success story", "customer story", "client story",
    ]),
    (CATEGORY_BLOG, [
        "blog", "how to", "guide", "tips", "tutorial", "what is",
        "why you should", "best practices", "steps for",
    ]),
    (CATEGORY_HIRING, [
        "hire", "hiring", "developer for hire", "engineer for hire",
        "careers", "job opening",
    ]),
    (CATEGORY_SERVICE, [
        "service", "development", "consulting", "solutions",
        "management", "optimization", "implementation",
        "integration", "migration", "testing",
    ]),
    (CATEGORY_INDUSTRY, [
        "industry", "healthcare", "fintech", "education",
        "ecommerce", "real estate", "travel", "fitness",
        "logistics", "manufacturing", "retail",
    ]),
    (CATEGORY_PORTFOLIO, [
        "portfolio", "our work", "project", "showcase",
    ]),
    (CATEGORY_ABOUT, [
        "about us", "who we are", "our story", "our mission",
        "company overview",
    ]),
    (CATEGORY_CONTACT, [
        "contact us", "get in touch", "reach us",
    ]),
    (CATEGORY_FAQ, [
        "faq", "frequently asked", "help center",
    ]),
    # Title-based pricing detection must be conservative: bare "plans"/"cost"
    # misfires on content like "Types of Lesson Plans" or "How much does X cost".
    (CATEGORY_PRICING, [
        "pricing", "plans & pricing", "pricing plans",
    ]),
]


class PageClassifier:
    """Classify pages based on URL patterns, titles, and headings."""

    def classify(self, url: str, title: str | None, headings: dict | None) -> str:
        """
        Classify a page into a category.

        Priority order:
        1. Homepage check
        2. URL path patterns
        3. URL contains /case-study/ segment (nested case studies)
        4. Title keywords
        5. Heading keywords
        6. Default to service (for service-like domains) or other
        """
        path = urlparse(url).path.rstrip("/") or "/"

        # 1. Homepage
        if path == "/":
            return CATEGORY_HOMEPAGE

        path_lower = path.lower()

        # 2. URL pattern matching
        for category, patterns in URL_RULES:
            for pattern in patterns:
                if re.search(pattern, path_lower):
                    return category

        # 3. Check for nested case-study in path (e.g., /service-name/123/case-study/title)
        if "/case-study/" in path_lower or "/case-studies/" in path_lower:
            return CATEGORY_CASE_STUDY

        # 4. Check for solution-shorts / solutions-explainer in path
        if "/solution" in path_lower:
            return CATEGORY_SOLUTION

        # 5. Title-based classification
        if title:
            title_lower = title.lower()
            for category, keywords in TITLE_RULES:
                for keyword in keywords:
                    if keyword in title_lower:
                        return category

        # 6. Heading-based classification (check h1 tags)
        if headings:
            h1_list = headings.get("h1", [])
            h1_text = " ".join(h1_list).lower() if h1_list else ""
            if h1_text:
                for category, keywords in TITLE_RULES:
                    for keyword in keywords:
                        if keyword in h1_text:
                            return category

        # 7. Default: if the path looks like a service page (short path, no deep nesting)
        path_segments = [s for s in path.split("/") if s]
        if len(path_segments) <= 2:
            return CATEGORY_SERVICE

        return CATEGORY_OTHER

    def classify_page_data(self, page_data: dict) -> str:
        """Classify from a page data dict (as stored in DB)."""
        return self.classify(
            url=page_data.get("url", ""),
            title=page_data.get("title"),
            headings=page_data.get("headings"),
        )
