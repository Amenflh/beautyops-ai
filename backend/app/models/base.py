from datetime import datetime
from enum import StrEnum
from typing import Annotated

from sqlalchemy import DateTime, Enum, ForeignKey, Numeric, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

pk = Annotated[int, mapped_column(primary_key=True)]
quantity = Annotated[float, mapped_column(Numeric(14, 3, asdecimal=False))]
timestamp = Annotated[datetime, mapped_column(DateTime(timezone=True))]


def fk(target: str, *, ondelete: str = "RESTRICT", **kw):
    """Indexed foreign key: PostgreSQL does not index them on its own."""
    return mapped_column(ForeignKey(target, ondelete=ondelete), index=True, **kw)


def status_column(enum: type[StrEnum], **kw):
    """Controlled text column with a CHECK constraint (easier to extend than a native enum)."""
    return mapped_column(
        Enum(
            enum,
            native_enum=False,
            length=32,
            create_constraint=True,
            name=enum.__name__.lower(),
            values_callable=lambda e: [m.value for m in e],
        ),
        **kw,
    )


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


__all__ = ["Base", "TimestampMixin", "fk", "pk", "quantity", "status_column", "timestamp"]
