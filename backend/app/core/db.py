from collections.abc import Iterator
from datetime import UTC, date, datetime

from sqlalchemy import MetaData, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    # Named constraints keep Alembic migrations reversible.
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


# FastAPI answers up to 40 requests at once. With fewer connections than that, requests waiting for one
# would hold every thread, and the finished ones could not give theirs back.
_url = get_settings().database_url
# A transaction pooler (hosted PostgreSQL) changes server between transactions: prepared statements would be lost.
_options = {"prepare_threshold": None} if "-pooler." in _url else {}
engine = create_engine(_url, connect_args=_options, pool_pre_ping=True, pool_size=10, max_overflow=40, pool_timeout=10)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session


def utcnow() -> datetime:
    return datetime.now(UTC)


def today() -> date:
    return datetime.now(UTC).date()
