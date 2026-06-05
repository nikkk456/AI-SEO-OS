"""
Page-identity embedding — supports Validation Gate Rule 3 (existing-page coverage).

Embeds each crawled page from a SHORT identity text (title + first paragraph +
h1/h2 headings) rather than the full body. This is enough to answer "does the
site already cover this topic?" and keeps cost negligible (cost mandate). One
batched embedding call per website.

NULL embedding = page not yet embedded; the gate then cannot run Rule 3 for it
and treats the page as absent from the coverage comparison.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from core.database.models import Page
from core.logging import get_logger
from infrastructure.llm.openai_client import OpenAIClient

logger = get_logger(__name__)

# Cap the identity text so we never send large bodies to the embedding API.
_MAX_IDENTITY_CHARS = 600


def page_identity_text(page: Page) -> str:
    """title + first paragraph + h1/h2 headings, truncated. Empty -> ''."""
    parts: list[str] = []
    if page.title:
        parts.append(page.title.strip())
    if page.first_paragraph_text:
        parts.append(page.first_paragraph_text.strip())

    headings = page.headings or {}
    if isinstance(headings, dict):
        for level in ("h1", "h2"):
            vals = headings.get(level) or []
            if isinstance(vals, list):
                parts.extend(str(v).strip() for v in vals if v)

    text = " — ".join(p for p in parts if p)
    return text[:_MAX_IDENTITY_CHARS]


def embed_pages(
    db: Session,
    website_id: uuid.UUID,
    client: OpenAIClient | None = None,
    only_missing: bool = True,
) -> int:
    """
    Embed pages for a website in one batched call. Returns the number embedded.

    only_missing=True (default) skips pages that already have an embedding, so
    this is safe to call repeatedly / as a backfill.
    """
    client = client or OpenAIClient()

    q = db.query(Page).filter(Page.website_id == website_id)
    if only_missing:
        q = q.filter(Page.embedding.is_(None))
    pages = q.all()
    if not pages:
        return 0

    # Build identity texts; skip pages with no usable identity text.
    targets: list[Page] = []
    texts: list[str] = []
    for p in pages:
        t = page_identity_text(p)
        if t:
            targets.append(p)
            texts.append(t)

    if not targets:
        logger.info("page_embed_no_identity_text", website_id=str(website_id), pages=len(pages))
        return 0

    vectors = client.embed(texts)
    for page, vec in zip(targets, vectors):
        page.embedding = vec
    db.commit()

    logger.info("pages_embedded", website_id=str(website_id), embedded=len(targets))
    return len(targets)
