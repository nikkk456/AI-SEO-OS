"""
Vector similarity search using pgvector.

Wraps the content_chunks + pages tables with an OpenAI embed → cosine search flow.
Used only by the async API routes (returns raw dicts, no SQLAlchemy models).
"""
import openai

from core.config import settings


async def embed_query(query: str) -> list[float]:
    """Embed a query string using the same model as chunks (text-embedding-3-small)."""
    client = openai.AsyncOpenAI(api_key=settings.openai_api_key)
    resp = await client.embeddings.create(
        model="text-embedding-3-small",
        input=query[:8192],  # guard against oversized input
    )
    return resp.data[0].embedding


def embedding_to_pg(embedding: list[float]) -> str:
    """Convert a Python float list to a Postgres vector literal."""
    return f"[{','.join(str(x) for x in embedding)}]"
