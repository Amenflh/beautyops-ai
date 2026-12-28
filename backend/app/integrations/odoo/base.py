from dataclasses import dataclass
from typing import Any, Protocol

from app.core.errors import RuleViolation

# The only models this application may write to, whatever the Odoo user is allowed to do.
WRITABLE_MODELS = frozenset({"product.template"})


@dataclass(frozen=True)
class ConnectionInfo:
    ok: bool
    message: str
    version: str | None = None
    protocol: str | None = None


class OdooAdapter(Protocol):
    """What the business code knows about Odoo. Real and demo adapters are interchangeable."""

    mode: str

    def test_connection(self) -> ConnectionInfo: ...

    def fields(self, model: str) -> set[str] | None:
        """Field names of a model, or None when the model is not installed or not readable."""

    def search_read(self, model: str, domain: list, fields: list[str], limit: int = 500) -> list[dict[str, Any]]: ...

    def search_count(self, model: str) -> int: ...

    def create(self, model: str, values: dict[str, Any]) -> int: ...

    def write(self, model: str, record_id: int, values: dict[str, Any]) -> None: ...


def check_writable(model: str) -> None:
    if model not in WRITABLE_MODELS:
        raise RuleViolation(f"Writing to {model} is not allowed.")
