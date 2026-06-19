"""
DOM Content Extractor.

Extracts meaningful page content from raw HTML by:
1. Removing boilerplate (header, footer, nav, sidebar, cookie banners)
2. Removing scripts, styles, and hidden elements
3. Extracting main content area text
4. Deduplicating repeated content across pages (footer/header text)

Uses Trafilatura as primary extractor with BeautifulSoup fallback.
"""

import hashlib
import re

from bs4 import BeautifulSoup, Comment

try:
    import trafilatura
except ImportError:
    trafilatura = None

from core.logging import get_logger

logger = get_logger(__name__)

# Tags that typically contain boilerplate/repeated content
BOILERPLATE_TAGS = [
    "header", "footer", "nav", "aside",
]

# CSS class/id patterns indicating boilerplate
BOILERPLATE_PATTERNS = [
    r"footer", r"header", r"nav(bar|igation)?", r"sidebar",
    r"menu", r"breadcrumb", r"cookie", r"banner",
    r"social[-_]?(media|share|links)", r"share[-_]?button",
    r"subscribe", r"newsletter", r"popup", r"modal",
    r"advertisement", r"ads?[-_]", r"sponsor",
    r"widget", r"related[-_]?posts",
    r"comment(s|[-_]section)?", r"disqus",
    r"copyright", r"legal", r"disclaimer",
    r"top[-_]?bar", r"bottom[-_]?bar",
    r"skip[-_]?to[-_]?content",
]

BOILERPLATE_REGEX = re.compile(
    "|".join(BOILERPLATE_PATTERNS), re.IGNORECASE
)

# Elements to remove entirely
REMOVE_TAGS = [
    "script", "style", "noscript", "iframe",
    "svg", "canvas", "video", "audio",
    "form", "input", "button", "select", "textarea",
]


class ContentExtractor:
    """
    Extracts clean content from raw HTML.
    
    Handles boilerplate removal and produces clean text
    suitable for analysis and embeddings.
    """

    def __init__(self):
        # Store content hashes to detect repeated blocks (footer/header)
        self._common_blocks: set[str] = set()

    def extract(self, raw_html: str, url: str = "") -> str | None:
        """
        Extract main content from raw HTML.

        Strategy:
        1. Try Trafilatura (best at boilerplate removal)
        2. Fallback to BeautifulSoup manual extraction
        3. Clean and normalize the result
        """
        if not raw_html:
            return None

        # Strategy 1: Trafilatura (handles boilerplate removal natively)
        text = self._extract_with_trafilatura(raw_html, url)

        # Strategy 2: Fallback to manual BS4 extraction
        if not text or len(text.strip()) < 50:
            text = self._extract_with_bs4(raw_html)

        if not text or len(text.strip()) < 20:
            return None

        # Trafilatura drops the page's H1/hero heading as "banner" boilerplate.
        # Prepend it so the page title is never lost (critical for AEO analysis).
        text = self._prepend_page_heading(raw_html, text)

        # Clean up the extracted text
        text = self._normalize_text(text)

        return text

    def extract_without_common_blocks(
        self, raw_html: str, url: str = "", common_hashes: set[str] | None = None
    ) -> str | None:
        """
        Extract content and remove blocks that appear across many pages
        (e.g., footer text that's identical on every page).
        """
        if not raw_html:
            return None

        soup = BeautifulSoup(raw_html, "lxml")

        # Remove known boilerplate elements first
        self._remove_boilerplate(soup)

        # Get the cleaned HTML
        cleaned_html = str(soup)

        # Now extract with Trafilatura on pre-cleaned HTML
        text = self._extract_with_trafilatura(cleaned_html, url)

        if not text or len(text.strip()) < 50:
            text = self._extract_from_soup(soup)

        if not text or len(text.strip()) < 20:
            return None

        # Remove common repeated text blocks if provided
        if common_hashes:
            text = self._remove_repeated_blocks(text, common_hashes)

        # Prepend the page H1 (Trafilatura drops hero headings as boilerplate)
        text = self._prepend_page_heading(raw_html, text)

        text = self._normalize_text(text)
        return text

    def build_common_block_hashes(self, html_pages: list[str], threshold: float = 0.7) -> set[str]:
        """
        Analyze multiple pages to find repeated text blocks (footer, header, etc.).
        
        A block appearing in more than `threshold` fraction of pages is considered common.
        Returns a set of content hashes representing repeated blocks.
        """
        block_counts: dict[str, int] = {}
        total_pages = len(html_pages)

        for html in html_pages:
            soup = BeautifulSoup(html, "lxml")
            # Extract text from potential boilerplate containers
            for tag_name in BOILERPLATE_TAGS:
                for tag in soup.find_all(tag_name):
                    block_text = tag.get_text(separator=" ", strip=True)
                    if len(block_text) > 20:
                        h = self._hash_text(block_text)
                        block_counts[h] = block_counts.get(h, 0) + 1

        # Blocks appearing in >threshold of pages are "common"
        min_count = int(total_pages * threshold)
        common = {h for h, count in block_counts.items() if count >= max(min_count, 2)}

        logger.info(
            "Common blocks identified",
            total_blocks_analyzed=len(block_counts),
            common_blocks=len(common),
            threshold=threshold,
        )
        return common

    def _extract_with_trafilatura(self, html: str, url: str = "") -> str | None:
        """Use Trafilatura for content extraction."""
        if trafilatura is None:
            return None

        try:
            text = trafilatura.extract(
                html,
                url=url,
                include_comments=False,
                include_tables=True,
                include_formatting=True,  # preserve H1/H2/H3 headings in output
                no_fallback=False,
                favor_recall=True,
            )
            return text
        except Exception as e:
            logger.debug("Trafilatura extraction failed", url=url, error=str(e))
            return None

    def _extract_with_bs4(self, html: str) -> str | None:
        """Fallback extraction using BeautifulSoup."""
        soup = BeautifulSoup(html, "lxml")
        self._remove_boilerplate(soup)
        return self._extract_from_soup(soup)

    def _prepend_page_heading(self, raw_html: str, text: str) -> str:
        """
        Ensure the page's main heading (H1) leads the extracted text.

        Trafilatura classifies hero/banner H1s as boilerplate and removes them,
        so the extracted text often starts at a subtitle. We pull the first
        meaningful H1 directly and prepend it as a markdown heading — unless it
        is already present at the top of the extracted text.
        """
        try:
            soup = BeautifulSoup(raw_html, "lxml")
        except Exception:
            return text

        h1 = soup.find("h1")
        if not h1:
            return text

        heading = h1.get_text(separator=" ", strip=True)
        if not heading or len(heading) < 3:
            return text

        # Already present near the start? Don't duplicate.
        norm_heading = re.sub(r"\s+", " ", heading).strip().lower()
        norm_head_of_text = re.sub(r"\s+", " ", (text[:300] or "")).strip().lower()
        if norm_heading in norm_head_of_text:
            return text

        return f"# {heading}\n\n{text}"

    def _extract_from_soup(self, soup: BeautifulSoup) -> str | None:
        """Extract text from a pre-cleaned BeautifulSoup object."""
        # Try to find main content area
        main_content = (
            soup.find("main")
            or soup.find("article")
            or soup.find(attrs={"role": "main"})
            or soup.find(id=re.compile(r"content|main|body", re.I))
            or soup.find(class_=re.compile(r"content|main|body|post|entry", re.I))
        )

        target = main_content if main_content else soup.body if soup.body else soup

        # Extract text with paragraph separation
        paragraphs = []
        for element in target.find_all(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "td", "th", "blockquote", "pre"]):
            text = element.get_text(separator=" ", strip=True)
            if text and len(text) > 10:
                paragraphs.append(text)

        return "\n\n".join(paragraphs) if paragraphs else None

    def _remove_boilerplate(self, soup: BeautifulSoup) -> None:
        """Remove boilerplate elements from soup in place."""
        # Remove script, style, etc.
        for tag_name in REMOVE_TAGS:
            for tag in soup.find_all(tag_name):
                tag.decompose()

        # Remove HTML comments
        for comment in soup.find_all(string=lambda t: isinstance(t, Comment)):
            comment.extract()

        # Remove elements with hidden attributes
        for tag in soup.find_all(attrs={"hidden": True}):
            tag.decompose()
        for tag in soup.find_all(attrs={"aria-hidden": "true"}):
            tag.decompose()
        for tag in soup.find_all(style=re.compile(r"display\s*:\s*none", re.I)):
            tag.decompose()

        # Remove semantic boilerplate tags
        for tag_name in BOILERPLATE_TAGS:
            for tag in soup.find_all(tag_name):
                tag.decompose()

        # Remove elements whose class/id matches boilerplate patterns
        for tag in soup.find_all(True):
            if tag.decomposed if hasattr(tag, 'decomposed') else not tag.parent:
                continue
            classes = " ".join(tag.get("class", []) or [])
            tag_id = tag.get("id", "") or ""
            combined = f"{classes} {tag_id}"
            if combined.strip() and BOILERPLATE_REGEX.search(combined):
                tag.decompose()

    def _remove_repeated_blocks(self, text: str, common_hashes: set[str]) -> str:
        """Remove text paragraphs that match known repeated content."""
        paragraphs = text.split("\n\n")
        filtered = []
        for para in paragraphs:
            para_stripped = para.strip()
            if not para_stripped:
                continue
            h = self._hash_text(para_stripped)
            if h not in common_hashes:
                filtered.append(para)
        return "\n\n".join(filtered)

    def _normalize_text(self, text: str) -> str:
        """Clean up whitespace and normalize text."""
        # Collapse multiple spaces
        text = re.sub(r"[ \t]+", " ", text)
        # Collapse multiple newlines (keep max 2)
        text = re.sub(r"\n{3,}", "\n\n", text)
        # Strip lines
        lines = [line.strip() for line in text.split("\n")]
        text = "\n".join(lines)
        return text.strip()

    @staticmethod
    def _hash_text(text: str) -> str:
        """Create a short hash of normalized text."""
        normalized = re.sub(r"\s+", " ", text.strip().lower())
        return hashlib.md5(normalized.encode()).hexdigest()[:16]
