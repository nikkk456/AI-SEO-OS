"""
Internal Link Intelligence Engine — Phase 3.

Builds a directed graph of the site's internal link structure and surfaces
two categories of improvement opportunity:

  1. Orphan pages    — pages with in-degree = 0 (nothing links to them)
  2. Topical links   — pages in the same topic cluster not yet linked to each other
"""

from __future__ import annotations

import uuid
from collections import defaultdict

import networkx as nx
from sqlalchemy.orm import Session

from core.logging import get_logger

logger = get_logger(__name__)

MAX_SUGGESTIONS = 200


class InternalLinkEngine:
    """Analyse the internal link graph and find improvement opportunities."""

    def analyze(self, session: Session, website_id: uuid.UUID) -> list[dict]:
        """
        Returns a list of InternalLinkSuggestion dicts ready for DB insertion.
        """
        from core.database.models import Page, PageTopic, Topic

        # 1. Load all completed pages for the website
        pages = (
            session.query(Page)
            .filter(
                Page.website_id == website_id,
                Page.processing_status == "completed",
            )
            .all()
        )

        if len(pages) < 2:
            logger.warning(
                "Not enough pages for link analysis", count=len(pages), website_id=str(website_id)
            )
            return []

        page_by_id: dict[uuid.UUID, Page] = {p.id: p for p in pages}
        url_to_id: dict[str, uuid.UUID] = {p.url: p.id for p in pages}

        # 2. Build NetworkX DiGraph from existing internal_links JSON
        graph = nx.DiGraph()
        for page in pages:
            graph.add_node(page.id)

        for page in pages:
            links = page.internal_links or {}
            link_list = links if isinstance(links, list) else links.get("links", [])
            for link in link_list:
                target_url = link if isinstance(link, str) else link.get("url", "")
                target_id = url_to_id.get(target_url)
                if target_id and target_id != page.id:
                    graph.add_edge(page.id, target_id)

        logger.info(
            "Link graph built",
            nodes=graph.number_of_nodes(),
            edges=graph.number_of_edges(),
            website_id=str(website_id),
        )

        # 3. Detect orphan pages (in-degree = 0, excluding root-level pages)
        orphan_ids: set[uuid.UUID] = {
            nid for nid, deg in graph.in_degree()
            if deg == 0 and page_by_id[nid].depth > 0
        }

        logger.info("Orphan pages detected", count=len(orphan_ids), website_id=str(website_id))

        already_linked: set[tuple[uuid.UUID, uuid.UUID]] = set(graph.edges())
        suggestions: list[dict] = []

        # 4. Build topic → pages map for topical link suggestions
        page_topic_rows = (
            session.query(PageTopic)
            .filter(PageTopic.page_id.in_([p.id for p in pages]))
            .all()
        )
        topic_to_pages: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
        page_to_topics: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
        for pt in page_topic_rows:
            topic_to_pages[pt.topic_id].append(pt.page_id)
            page_to_topics[pt.page_id].append(pt.topic_id)

        # 5. Suggest links between pages in the same topic cluster not yet linked
        for topic_id, topic_page_ids in topic_to_pages.items():
            if len(suggestions) >= MAX_SUGGESTIONS:
                break
            if len(topic_page_ids) < 2:
                continue

            for i, source_id in enumerate(topic_page_ids):
                if len(suggestions) >= MAX_SUGGESTIONS:
                    break
                source = page_by_id.get(source_id)
                if not source:
                    continue

                for target_id in topic_page_ids[i + 1:]:
                    if (source_id, target_id) in already_linked:
                        continue
                    target = page_by_id.get(target_id)
                    if not target:
                        continue

                    is_orphan = target_id in orphan_ids
                    suggestions.append({
                        "source_page_id": source_id,
                        "target_page_id": target_id,
                        "anchor_text": _suggest_anchor(target),
                        "relevance_score": 0.80,
                        "reason": _build_reason(source, target, is_orphan),
                    })

        # 6. Force at least one suggestion for any orphan still uncovered
        covered_targets = {s["target_page_id"] for s in suggestions}
        for orphan_id in orphan_ids:
            if orphan_id in covered_targets or len(suggestions) >= MAX_SUGGESTIONS:
                continue
            orphan = page_by_id[orphan_id]
            # Find a page in the same topic cluster as the best linker
            orphan_topics = page_to_topics.get(orphan_id, [])
            best_source: Page | None = None
            for tid in orphan_topics:
                for candidate_id in topic_to_pages.get(tid, []):
                    if candidate_id == orphan_id:
                        continue
                    if (candidate_id, orphan_id) in already_linked:
                        continue
                    best_source = page_by_id.get(candidate_id)
                    break
                if best_source:
                    break

            if best_source:
                suggestions.append({
                    "source_page_id": best_source.id,
                    "target_page_id": orphan_id,
                    "anchor_text": _suggest_anchor(orphan),
                    "relevance_score": 0.70,
                    "reason": (
                        f"'{orphan.title or orphan.url}' is an orphan page (no inbound links). "
                        "Adding this link improves crawlability and PageRank flow."
                    ),
                })

        logger.info(
            "Link suggestions generated",
            count=len(suggestions),
            website_id=str(website_id),
        )
        return suggestions


# ---------------------------------------------------------------------------
# Pure-Python helpers
# ---------------------------------------------------------------------------

def _suggest_anchor(page: object) -> str:
    title = getattr(page, "title", None)
    if title:
        return title[:80].strip()
    url = getattr(page, "url", "")
    path = url.rstrip("/").rsplit("/", 1)[-1].replace("-", " ").replace("_", " ")
    return path.title()[:80] if path else "Learn more"


def _build_reason(source: object, target: object, is_orphan: bool) -> str:
    src_title = getattr(source, "title", None) or getattr(source, "url", "source page")
    tgt_title = getattr(target, "title", None) or getattr(target, "url", "target page")
    base = (
        f"'{src_title}' and '{tgt_title}' belong to the same topic cluster "
        "but are not currently linked."
    )
    if is_orphan:
        base += f" '{tgt_title}' is an orphan page — this link improves crawlability."
    return base
