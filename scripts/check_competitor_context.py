"""
Isolation harness for Stage 1d — competitor citation context.

Validates the highest-risk module against real queries BEFORE it is wired into the
restructure pipeline. Run inside the worker/api container (it needs Tavily,
DataForSEO and OpenAI keys from the environment):

    docker compose exec worker python scripts/check_competitor_context.py
    docker compose exec worker python scripts/check_competitor_context.py "best crm for startups"

It prints the assembled context + the distilled gap summary, and exercises the
graceful-degradation path (empty query).
"""

import json
import sys

from modules.content_generation.restructure.competitor import (
    fetch_competitor_context,
    format_for_prompt,
)

DEFAULT_QUERIES = [
    "how to improve website speed",
    "best project management software",
    "what is retrieval augmented generation",
]


def _run(query: str) -> None:
    print("=" * 80)
    print(f"QUERY: {query!r}")
    print("=" * 80)
    ctx = fetch_competitor_context(query)
    if ctx is None:
        print("→ returned None (graceful degradation / no usable data)\n")
        return
    print(json.dumps(ctx, indent=2, ensure_ascii=False)[:4000])
    print("\n--- format_for_prompt ---")
    print(format_for_prompt(ctx))
    print()


def main() -> None:
    queries = [" ".join(sys.argv[1:])] if len(sys.argv) > 1 else DEFAULT_QUERIES
    for q in queries:
        _run(q)

    # Degradation check: empty query must return None, not raise.
    print("=" * 80)
    print("DEGRADATION CHECK: empty query")
    assert fetch_competitor_context("") is None, "empty query should return None"
    assert format_for_prompt(None).startswith("No competitor"), "None → sentinel"
    print("→ OK: empty query returns None; format_for_prompt(None) gives sentinel\n")


if __name__ == "__main__":
    main()
