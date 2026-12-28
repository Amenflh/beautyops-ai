import contextlib
import json

import httpx
from pydantic import BaseModel, Field, ValidationError

from app.core.config import get_settings
from app.integrations.ai.base import AIUnavailable, Narrative

SELECT_PROMPT = (
    "You route questions about a cosmetics factory to tools. Call the one tool that answers the question. "
    "Use generate_executive_report for a global analysis, a report or a list of main risks. "
    "Never invent parameters: leave them out when the user did not give them. If no tool fits, do not call any."
)
WRITE_PROMPT = (
    "You are the operations analyst of a cosmetics factory. Answer in {language}, in 2 or 3 short sentences, using ONLY the facts given. "
    "Copy numbers, names and references exactly as written. Do not calculate anything, do not add any number, date or name that is not in the facts. "
    "Each fact stands alone: do not link two records unless one fact names both. "
    "Never say a formula or a product is safe or compliant, and never propose an acceptance limit. "
    "Then give at most 2 short recommended actions that follow from the facts."
)


class Reply(BaseModel):
    answer: str = Field(min_length=10, max_length=1500)
    recommendations: list[str] = Field(default_factory=list, max_length=5)


class OllamaProvider:
    name = "ollama"

    def __init__(self) -> None:
        s = get_settings()
        self.model, self._url, self._timeout = s.ollama_model, s.ollama_base_url.rstrip("/"), s.ollama_timeout

    def available(self) -> bool:
        try:
            tags = httpx.get(f"{self._url}/api/tags", timeout=1.5).raise_for_status().json()
        except (httpx.HTTPError, ValueError):
            return False
        names = {m["name"] for m in tags.get("models", [])}
        return self.model in names or f"{self.model}:latest" in names

    def _chat(self, messages: list[dict], **extra) -> dict:
        body = {"model": self.model, "messages": messages, "stream": False, "keep_alive": "30m",
                "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 320}, **extra}
        try:
            return httpx.post(f"{self._url}/api/chat", json=body, timeout=self._timeout).raise_for_status().json()["message"]
        except (httpx.HTTPError, ValueError, KeyError) as error:
            raise AIUnavailable(f"Ollama did not answer ({type(error).__name__}).") from error

    def warm_up(self, tools: list[dict]) -> None:
        """Loads the model before the first question."""
        with contextlib.suppress(AIUnavailable):
            self.select_tools("Hello", [], tools)

    def select_tools(self, question, history, tools):
        messages = [{"role": "system", "content": SELECT_PROMPT}, *history, {"role": "user", "content": question}]
        calls = self._chat(messages, tools=tools).get("tool_calls") or []
        return [(c["function"]["name"], c["function"].get("arguments") or {}) for c in calls[:2]]

    def write(self, question, facts, lang):
        language = "French" if lang == "fr" else "English"
        message = self._chat(
            [{"role": "system", "content": WRITE_PROMPT.format(language=language)},
             {"role": "user", "content": f"Question: {question}\n\nFacts:\n{facts}\n\nAnswer in {language}."}],
            format=Reply.model_json_schema(),
        )
        try:
            reply = Reply.model_validate(json.loads(message["content"]))
        except (ValidationError, ValueError, KeyError) as error:
            raise AIUnavailable("The model did not return valid JSON.") from error
        return Narrative(reply.answer.strip(), [r.strip() for r in reply.recommendations if r.strip()][:3])
