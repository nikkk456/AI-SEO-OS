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
        self.embedding_model = settings.openai_embedding_model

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
    ) -> str:
        """Send a chat completion request. Returns the response text."""
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        kwargs = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
        }
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}

        response = self.client.chat.completions.create(**kwargs)
        return response.choices[0].message.content

    def chat_json(self, prompt: str, system: str = "", temperature: float = 0.1) -> dict:
        """Chat completion that returns parsed JSON."""
        if system and "json" not in system.lower():
            system += "\nRespond with valid JSON only."
        elif not system:
            system = "Respond with valid JSON only."

        text = self.chat(prompt, system=system, temperature=temperature, json_mode=True)
        return json.loads(text)

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(min=1, max=30),
        retry=retry_if_exception_type((APIError, APIConnectionError, RateLimitError)),
    )
    def embed_batch(self, texts: list[str]) -> list[list[float]]:
        """Generate embeddings for a batch of texts."""
        response = self.client.embeddings.create(
            model=self.embedding_model,
            input=texts,
        )
        return [item.embedding for item in response.data]

    def embed(self, text: str) -> list[float]:
        """Generate embedding for a single text."""
        return self.embed_batch([text])[0]
