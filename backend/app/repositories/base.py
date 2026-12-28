from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.core.errors import NotFound


ACCENTS, PLAIN = "àâäçéèêëîïôöùûüñœ", "aaaceeeeiioouuuno"


def contains(column, text: str):
    """Case and accent insensitive search: "serum" finds "Sérum"."""
    needle = text.strip().lower().translate(str.maketrans(ACCENTS, PLAIN))
    return func.translate(func.lower(column), ACCENTS, PLAIN).contains(needle, autoescape=True)


@dataclass(frozen=True)
class PageParams:
    page: int = 1
    size: int = 20
    sort: str | None = None  # "field" or "-field"


class Repository[T]:
    """Reads and writes for one model. Subclasses add the queries that are specific to it."""

    model: type[T]
    label = "Record"
    sortable: dict[str, object] = {}
    default_sort: str = "id"

    def __init__(self, db: Session):
        self.db = db

    def get(self, id_: int, *, lock: bool = False) -> T:
        obj = self.db.get(self.model, id_, with_for_update=lock)
        if obj is None:
            raise NotFound(f"{self.label} {id_} was not found.")
        return obj

    def add(self, obj: T) -> T:
        self.db.add(obj)
        self.db.flush()
        return obj

    def exists(self, *where) -> bool:
        return self.db.scalar(select(self.model.id).where(*where).limit(1)) is not None

    def order(self, stmt: Select, sort: str | None) -> Select:
        key = sort or self.default_sort
        column = self.sortable.get(key.lstrip("-"))
        if column is None:
            column = self.sortable.get(self.default_sort.lstrip("-"), self.model.id)
            key = self.default_sort
        ordered = column.desc().nulls_last() if key.startswith("-") else column.asc().nulls_last()
        return stmt.order_by(ordered, self.model.id)

    def paginate(self, stmt: Select, params: PageParams) -> tuple[Sequence, int]:
        total = self.db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
        rows = self.db.execute(self.order(stmt, params.sort).limit(params.size).offset((params.page - 1) * params.size))
        return rows.unique().all(), total

    def next_number(self, column, prefix: str, width: int = 3) -> str:
        """Next free number such as LOT-2026-019. The unique constraint catches a race."""
        last = self.db.scalar(select(func.max(column)).where(column.like(f"{prefix}%"), func.length(column) == len(prefix) + width))
        return f"{prefix}{(int(last[len(prefix):]) + 1 if last else 1):0{width}d}"
