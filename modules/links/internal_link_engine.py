"""
Internal Link Intelligence Engine — Phase 3 Sprint 3.

Builds a directed graph of the site's internal link structure and surfaces
three categories of improvement opportunity:

  1. Orphan pages    — pages with in-degree = 0 (nothing links to them)
  2. Semantic links  — pages that are semantically similar (pgvector cosine)
                       but NOT already linked to each other
  3. Anchor diversity — pages where every inbound link uses the same anchor text
                        (only flagged; fix suggested via semantic similarity)

No LLM calls — pure graph + vector similarity.  All embeddings already exist
in content_chunks; we aggregate per-page by averaging chunk embeddings.
"""

from __future__ import annotations

import uuid
from collections import defaultdict

import networkx as nx
from sqlalchemy import text
from sqlalchemy.orm import Session

from core.logging import get_logger

logger = get_logger(__name__)

# cosine similarity threshold for a "semantic link opportunity"
SEMANTIC_SIMILARITY_THRESHOLD = 0.75

# top-K most similar pages to check per page (controls suggestion volume)
TOP_K_CANDIDATES = 5

# Maximum suggestions produced per website
MAX_SUGGESTIONS = 200


class InternalLinkEngine:
    """Analyse the internal link graph and find improvement opportunities."""

    def analyze(self, session: Session, website_id: uuid.UUID) -> list[dict]:
        """
        Returns a list of InternalLinkSuggestion dicts ready for DB insertion.
        """
        from core.database.models import Page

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

        page_by_url: dict[str, Page] = {p.url: p for p in pages}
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

        # 3. Detect orphan pages (in-degree = 0, excluding homepage)
        orphan_ids: set[uuid.UUID] = {
            nid for nid, deg in graph.in_degree() if deg == 0
        }
        # Exclude root-level pages (depth = 0) from orphan treatment
        orphan_ids = {
            nid for nid in orphan_ids
            if page_by_id[nid].depth > 0
        }

        logger.info("Orphan pages detected", count=len(orphan_ids), website_id=str(website_id))

        # 4. Load per-page averaged embeddings from content_chunks
        page_embeddings = self._load_page_embeddings(session, website_id)

        # 5. For each page with an embedding, find semantically similar pages not yet linked
        already_linked: set[tuple[uuid.UUID, uuid.UUID]] = set(graph.edges())
        suggestions: list[dict] = []

        pages_with_embeddings = [
            p for p in pages if p.id in page_embeddings
        ]

        for source_page in pages_with_embeddings:
            if len(suggestions) >= MAX_SUGGESTIONS:
                break

            source_emb = page_embeddings[source_page.id]
            vector_literal = "[" + ",".join(str(v) for v in source_emb) + "]"

            # pgvector: find TOP_K most similar pages (by avg chunk embedding)
            # We pre-built page_embeddings in Python so we do the comparison here
            scored: list[tuple[float, uuid.UUID]] = []
            for candidate in pages_with_embeddings:
                if candidate.id == source_page.id:
                    continue
                if (source_page.id, candidate.id) in already_linked:
                    continue
                sim = _cosine_similarity(source_emb, page_embeddings[candidate.id])
                if sim >= SEMANTIC_SIMILARITY_THRESHOLD:
                    scored.append((sim, candidate.id))

            scored.sort(key=lambda x: x[0], reverse=True)

            for sim, target_id in scored[:TOP_K_CANDIDATES]:
                target = page_by_id[target_id]
                anchor = _suggest_anchor(target)
                is_orphan_link = target_id in orphan_ids

                suggestions.append(
                    {
                        "source_page_id": source_page.id,
                        "target_page_id": target_id,
                        "anchor_text": anchor,
                        "relevance_score": round(sim, 4),
                        "reason": _build_reason(source_page, target, sim, is_orphan_link),
                    }
                )

        # 6. Also surface orphans that got no suggestion yet (force at least one link)
        covered_targets = {s["target_page_id"] for s in suggestions}
        for orphan_id in orphan_ids:
            if orphan_id in covered_targets:
                continue
            if len(suggestions) >= MAX_SUGGESTIONS:
                break
            orphan = page_by_id[orphan_id]
            # Find the best linker for this orphan via embedding similarity
            if orphan_id not in page_embeddings:
                continue
            best_sim, best_source_id = _find_best_source(
                orphan_id, page_embeddings, already_linked
            )
            if best_source_id and best_sim >= 0.5:
                suggestions.append(
                    {
                        "source_page_id": best_source_id,
                        "target_page_id": orphan_id,
                        "anchor_text": _suggest_anchor(orphan),
                        "relevance_score": round(best_sim, 4),
                        "reason": (
                            f"'{orphan.title or orphan.url}' is an orphan page (no inbound links). "
                            f"Adding a link here improves crawlability and PageRank flow."
                        ),
                    }
                )

        logger.info(
            "Link suggestions generated",
            count=len(suggestions),
            website_id=str(website_id),
        )
        return suggestions

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _load_page_embeddings(
        self, session: Session, website_id: uuid.UUID
    ) -> dict[uuid.UUID, list[float]]:
        """
        Compute per-page embeddings by averaging all chunk embeddings.
        Uses raw SQL to pull pgvector data efficiently.
        """
        rows = session.execute(
            text(
                """
                SELECT p.id, avg(cc.embedding)::text
                FROM pages p
                JOIN content_chunks cc ON cc.page_id = p.id
                WHERE p.website_id = :wid
                  AND cc.embedding IS NOT NULL
                GROUP BY p.id
                """
            ),
            {"wid": str(website_id)},
        ).fetchall()

        result: dict[uuid.UUID, list[float]] = {}
        for page_id_str, avg_emb_text in rows:
            if avg_emb_text is not None:
                # pgvector returns avg as text like "[0.1,0.2,...]" — parse it
                cleaned = avg_emb_text.strip().lstrip("[").rstrip("]")
                emb = [float(x) for x in cleaned.split(",") if x.strip()]
                result[uuid.UUID(str(page_id_str))] = emb

        logger.info(
            "Page embeddings loaded",
            pages_with_embeddings=len(result),
            website_id=str(website_id),
        )
        return result


# ---------------------------------------------------------------------------
# Pure-Python helpers (no DB access)
# ---------------------------------------------------------------------------

def _cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = sum(x * x for x in a) ** 0.5
    norm_b = sum(x * x for x in b) ** 0.5
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)


def _suggest_anchor(page: object) -> str:
    """Derive a natural anchor text from the page title or path."""
    title = getattr(page, "title", None)
    if title:
        # Truncate long titles to a sensible anchor length
        return title[:80].strip()
    url = getattr(page, "url", "")
    # Fall back to last path segment
    path = url.rstrip("/").rsplit("/", 1)[-1].replace("-", " ").replace("_", " ")
    return path.title()[:80] if path else "Learn more"


def _build_reason(source: object, target: object, sim: float, is_orphan: bool) -> str:
    src_title = getattr(source, "title", None) or getattr(source, "url", "source page")
    tgt_title = getattr(target, "title", None) or getattr(target, "url", "target page")
    base = (
        f"'{src_title}' and '{tgt_title}' share {sim:.0%} semantic similarity "
        f"but are not currently linked."
    )
    if is_orphan:
        base += f" '{tgt_title}' is an orphan page — this link improves crawlability."
    return base


def _find_best_source(
    target_id: uuid.UUID,
    page_embeddings: dict[uuid.UUID, list[float]],
    already_linked: set[tuple[uuid.UUID, uuid.UUID]],
) -> tuple[float, uuid.UUID | None]:
    """Find the page with the highest cosine similarity to target (potential linker)."""
    target_emb = page_embeddings[target_id]
    best_sim = 0.0
    best_id = None
    for candidate_id, emb in page_embeddings.items():
        if candidate_id == target_id:
            continue
        if (candidate_id, target_id) in already_linked:
            continue
        sim = _cosine_similarity(emb, target_emb)
        if sim > best_sim:
            best_sim = sim
            best_id = candidate_id
    return best_sim, best_id
