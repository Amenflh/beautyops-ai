from alembic import context

from app.core.db import engine
from app.models import Base

target_metadata = Base.metadata


def run(connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


# Tests pass their own connection; the command line uses DATABASE_URL.
if (provided := context.config.attributes.get("connection")) is not None:
    run(provided)
else:
    with engine.connect() as conn:
        run(conn)
