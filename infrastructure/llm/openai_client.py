import json

from openai import OpenAI
from tenacity import retry, stop_after_attempt, wait_exponential, retry_if_exception_type
from openai import APIError, APIConnectionError, RateLimitError

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


class OpenAIClient:
    """Thin wrapper around OpenAI API for chat completions and embeddings."""

    def __init__(self):
        self.client = OpenAI(api_key=settings.openai_api_key)
        self.model = settings.openai_model

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(min=1, max=30),
        retry=retry_if_exception_type((APIError, APIConnectionError, RateLimitError)),
    )
    def chat(
        self,
        prompt: str,
        system: str = "",
        temperature: float = 0.2,
        json_mode: bool = False,
        model: str | None = None,
        max_tokens: int | None = None,
    ) -> str:
        """Send a chat completion request. Returns the response text."""
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        chosen_model = model or self.model
        kwargs = {
            "model": chosen_model,
            "messages": messages,
            "temperature": temperature,
        }
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        if max_tokens is not None:
            # GPT-5 family (and reasoning models) require `max_completion_tokens`;
            # older chat models accept `max_tokens`. Pick the right one.
            if chosen_model.startswith(("gpt-5", "o1", "o3", "o4")):
                kwargs["max_completion_tokens"] = max_tokens
            else:
                kwargs["max_tokens"] = max_tokens

        response = self.client.chat.completions.create(**kwargs)
        return response.choices[0].message.content

    def chat_json(
        self,
        prompt: str,
        system: str = "",
        temperature: float = 0.1,
        model: str | None = None,
        max_tokens: int | None = None,
    ) -> dict:
        """Chat completion that returns parsed JSON."""
        if system and "json" not in system.lower():
            system += "\nRespond with valid JSON only."
        elif not system:
            system = "Respond with valid JSON only."

        text = self.chat(
            prompt, system=system, temperature=temperature,
            json_mode=True, model=model, max_tokens=max_tokens,
        )
        return json.loads(text)

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(min=1, max=30),
        retry=retry_if_exception_type((APIError, APIConnectionError, RateLimitError)),
    )
    def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        """
        Embed a batch of texts in a single API call. Used for Topic Registry /
        identity dedup only (NOT content chunking).

        Cost mandate: always batch — one call per pipeline run, not one per
        topic. Embed identity text only (short strings: canonical name + a
        little context), and store the result; never re-embed on read.

        Returns one 1536-dim vector per input, in the same order. Empty strings
        are embedded as the API requires non-empty input, so callers should pass
        meaningful identity text. Returns [] for an empty input list.
        """
        if not texts:
            return []
        chosen_model = model or settings.embedding_model
        # OpenAI rejects empty strings; substitute a single space defensively.
        cleaned = [(t or " ").strip() or " " for t in texts]
        response = self.client.embeddings.create(model=chosen_model, input=cleaned)
        # API guarantees response.data is index-aligned to input order.
        return [item.embedding for item in response.data]

