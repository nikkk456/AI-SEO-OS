"""
Topic Registry (Signal-Validated Gap Architecture, Components 1 & 2).

The registry is the single source of truth for every topic in the system.
Every engine writes topics through the registry writer, which embeds the raw
topic, finds the nearest existing entry by cosine similarity, and either updates
that record or creates a new one. Nothing creates a topic outside this table.
"""

from modules.registry.topic_registry import (
    TopicRegistry,
    RegistryDecision,
    SAME_TOPIC_THRESHOLD,
    RELATED_TOPIC_THRESHOLD,
)
from modules.registry.canonicaliser import (
    TopicCanonicaliser,
    CanonResult,
    ADOPT_THRESHOLD,
    VALID_INTENTS,
)
from modules.registry.demand_scorer import DemandScorer, DemandResult, WEIGHTS
from modules.registry.validation_gate import ValidationGate, GateResult
from modules.registry.page_embedder import embed_pages, page_identity_text
from modules.registry.gap_scorer import UnifiedGapScorer

__all__ = [
    "TopicRegistry",
    "RegistryDecision",
    "SAME_TOPIC_THRESHOLD",
    "RELATED_TOPIC_THRESHOLD",
    "TopicCanonicaliser",
    "CanonResult",
    "ADOPT_THRESHOLD",
    "VALID_INTENTS",
    "DemandScorer",
    "DemandResult",
    "WEIGHTS",
    "ValidationGate",
    "GateResult",
    "embed_pages",
    "page_identity_text",
    "UnifiedGapScorer",
]
