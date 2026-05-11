import json

import google.generativeai as genai
from tenacity import retry, stop_after_attempt, wait_exponential, retry_if_exception_type

from core.config import settings
from core.logging import get_logger

logger = get_logger(__name__)


class GeminiClient:
    """Thin wrapper around Google Gemini API for chat completions."""

    def __init__(self):
        genai.configure(api_key=settings.gemini_api_key)
        self.model = genai.GenerativeModel(settings.gemini_model)

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(min=1, max=30),
    )
    def chat(
        self,
        prompt: str,
        system: str = "",
        temperature: float = 0.2,
    ) -> str:
        """Send a generation request. Returns the response text."""
        contents = f"{system}\n\n{prompt}" if system else prompt

        response = self.model.generate_content(
            contents,
            generation_config=genai.types.GenerationConfig(
                temperature=temperature,
            ),
        )
        return response.text

    def chat_json(self, prompt: str, system: str = "", temperature: float = 0.1) -> dict:
        """Generation that returns parsed JSON."""
        if system:
            system += "\nRespond with valid JSON only. No markdown, no code fences."
        else:
            system = "Respond with valid JSON only. No markdown, no code fences."

        text = self.chat(prompt, system=system, temperature=temperature)

        # Strip markdown code fences if present
        text = text.strip()
        if text.startswith("```"):
            lines = text.split("\n")
            # Remove first line (```json) and last line (```)
            lines = [l for l in lines if not l.strip().startswith("```")]
            text = "\n".join(lines)

        return json.loads(text)
