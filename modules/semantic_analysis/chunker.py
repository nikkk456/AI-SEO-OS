"""
Semantic section chunker.

Splits HTML content into meaningful sections based on:
- Heading boundaries (h1-h6)
- Semantic HTML elements (section, article)
- FAQ blocks, feature blocks

Does NOT chunk by fixed token size.
"""

from bs4 import BeautifulSoup, NavigableString, Tag

from core.logging import get_logger

logger = get_logger(__name__)

# Tags to remove entirely before chunking
REMOVE_TAGS = [
    "script", "style", "noscript", "iframe", "svg",
    "canvas", "video", "audio", "form", "input",
    "button", "select", "textarea", "img", "picture",
]

# Boilerplate container tags to remove
BOILERPLATE_TAGS = ["header", "footer", "nav", "aside"]

# Heading tag names
HEADING_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6"}

# Minimum chunk size in characters to keep
MIN_CHUNK_CHARS = 50

# Maximum chunk size before splitting by paragraph
MAX_CHUNK_CHARS = 3000


def chunk_page(raw_html: str, page_title: str | None = None) -> list[dict]:
    """
    Split a page's HTML into semantic sections.

    Returns a list of dicts:
        {
            "heading": str | None,  # The heading that starts this section
            "content": str,         # The text content of the section
            "section_type": str,    # "intro", "section", "faq", "list", etc.
        }
    """
    if not raw_html:
        return []

    soup = BeautifulSoup(raw_html, "lxml")

    # Remove noise
    for tag_name in REMOVE_TAGS:
        for tag in soup.find_all(tag_name):
            tag.decompose()

    for tag_name in BOILERPLATE_TAGS:
        for tag in soup.find_all(tag_name):
            tag.decompose()

    # Find main content area
    main = soup.find("main") or soup.find("article") or soup.find("body")
    if not main:
        return []

    # Walk DOM and split at heading boundaries
    raw_chunks = _split_by_headings(main)

    # Post-process: filter small, split large
    chunks = []
    for i, chunk in enumerate(raw_chunks):
        content = chunk["content"].strip()
        if len(content) < MIN_CHUNK_CHARS:
            continue

        # Split very large chunks by paragraph
        if len(content) > MAX_CHUNK_CHARS:
            sub_chunks = _split_large_chunk(content, chunk["heading"])
            chunks.extend(sub_chunks)
        else:
            chunks.append({
                "heading": chunk["heading"],
                "content": content,
                "section_type": _detect_section_type(chunk["heading"], content),
            })

    # If first chunk has no heading, label it with page title
    if chunks and chunks[0]["heading"] is None and page_title:
        chunks[0]["heading"] = page_title

    return chunks


def _split_by_headings(element: Tag) -> list[dict]:
    """Walk the DOM tree and split content at heading boundaries."""
    chunks = []
    current_heading = None
    current_texts: list[str] = []

    def flush():
        text = "\n".join(current_texts).strip()
        if text:
            chunks.append({"heading": current_heading, "content": text})

    for child in element.descendants:
        if isinstance(child, Tag) and child.name in HEADING_TAGS:
            # Flush previous section
            flush()
            current_heading = child.get_text(strip=True) or None
            current_texts = []
        elif isinstance(child, NavigableString):
            # Skip strings inside headings (already captured)
            if child.parent and child.parent.name in HEADING_TAGS:
                continue
            # Skip strings inside removed/irrelevant tags
            if child.parent and child.parent.name in REMOVE_TAGS:
                continue
            text = child.strip()
            if text:
                current_texts.append(text)

    # Don't forget the last section
    flush()
    return chunks


def _split_large_chunk(content: str, heading: str | None) -> list[dict]:
    """Split an oversized chunk by paragraphs, keeping heading context."""
    paragraphs = [p.strip() for p in content.split("\n") if p.strip()]
    sub_chunks = []
    current_block: list[str] = []
    current_len = 0

    for para in paragraphs:
        if current_len + len(para) > MAX_CHUNK_CHARS and current_block:
            sub_chunks.append({
                "heading": heading,
                "content": "\n".join(current_block),
                "section_type": _detect_section_type(heading, "\n".join(current_block)),
            })
            current_block = []
            current_len = 0
        current_block.append(para)
        current_len += len(para)

    if current_block:
        text = "\n".join(current_block)
        if len(text) >= MIN_CHUNK_CHARS:
            sub_chunks.append({
                "heading": heading,
                "content": text,
                "section_type": _detect_section_type(heading, text),
            })

    return sub_chunks


def _detect_section_type(heading: str | None, content: str) -> str:
    """Detect what type of section this is based on heading and content."""
    heading_lower = (heading or "").lower()
    content_lower = content.lower()

    # FAQ detection
    faq_signals = ["faq", "frequently asked", "common questions", "q&a", "q & a"]
    if any(s in heading_lower for s in faq_signals) or content_lower.count("?") >= 3:
        return "faq"

    # Pricing detection
    if any(s in heading_lower for s in ["pricing", "plans", "cost", "price"]):
        return "pricing"

    # Features detection
    if any(s in heading_lower for s in ["features", "capabilities", "what we offer"]):
        return "features"

    # Testimonials
    if any(s in heading_lower for s in ["testimonial", "review", "what our", "what people"]):
        return "testimonials"

    # Contact
    if any(s in heading_lower for s in ["contact", "get in touch", "reach us"]):
        return "contact"

    # About
    if any(s in heading_lower for s in ["about us", "who we are", "our story", "our mission"]):
        return "about"

    # If no heading, it's likely an intro
    if heading is None:
        return "intro"

    return "section"
