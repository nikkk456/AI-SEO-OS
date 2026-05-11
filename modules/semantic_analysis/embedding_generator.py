"""
Embedding generator.

Generates embeddings for ContentChunks using OpenAI text-embedding-3-small.
Processes in batches to respect API limits.
"""

from infrastructure.llm.openai_client import OpenAIClient
from core.logging import get_logger

logger = get_logger(__name__)

# OpenAI embedding API supports up to 2048 inputs per request,
# but we use a smaller batch for safety and memory
BATCH_SIZE = 100


class EmbeddingGenerator:
    """Generate embeddings for text chunks."""

    def __init__(self):
        self.client = OpenAIClient()

    def generate_for_chunks(self, chunks: list[dict]) -> list[list[float]]:
        """
        Generate embeddings for a list of chunk dicts.

        Each chunk should have 'heading' and 'content' keys.
        Returns a list of embedding vectors in the same order.
        """
        texts = []
        for chunk in chunks:
            heading = chunk.get("heading") or ""
            content = chunk.get("content", "")
            # Prepend heading for better semantic context
            text = f"{heading}\n{content}" if heading else content
            texts.append(text)

        if not texts:
            return []

        return self._embed_batched(texts)

    def generate_for_texts(self, texts: list[str]) -> list[list[float]]:
        """Generate embeddings for a list of raw text strings."""
        if not texts:
            return []
        return self._embed_batched(texts)

    def _embed_batched(self, texts: list[str]) -> list[list[float]]:
        """Process embeddings in batches."""
        all_embeddings = []

        for i in range(0, len(texts), BATCH_SIZE):
            batch = texts[i : i + BATCH_SIZE]
            logger.info(
                "Generating embeddings batch",
                batch_start=i,
                batch_size=len(batch),
                total=len(texts),
            )
            embeddings = self.client.embed_batch(batch)
            all_embeddings.extend(embeddings)

        return all_embeddings
