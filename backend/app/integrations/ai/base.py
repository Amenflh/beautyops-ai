from dataclasses import dataclass, field
from typing import Protocol


class AIUnavailable(Exception):
    """The provider did not answer or gave an unusable answer. The copilot then falls back to rules."""


@dataclass
class Narrative:
    answer: str
    recommendations: list[str] = field(default_factory=list)


class AIProvider(Protocol):
    name: str
    model: str | None

    def select_tools(self, question: str, history: list[dict], tools: list[dict]) -> list[tuple[str, dict]]: ...

    def write(self, question: str, facts: str, lang: str) -> Narrative: ...
