"""Tests run on a separate PostgreSQL database. Each test is rolled back."""
import os
from pathlib import Path

import pytest
from sqlalchemy import create_engine, make_url, text

os.environ.setdefault("APP_SECRET", "test-secret-that-is-long-enough-for-hs256")
os.environ.setdefault("DEMO_PASSWORD", "Test-Password-2026")
os.environ.update(AI_PROVIDER="demo", DEMO_TOOLS="true", ODOO_API_KEY="", ODOO_MODE="demo")

from app.core.config import get_settings  # noqa: E402

url = make_url(get_settings().database_url)
# TEST_DB_SUFFIX lets two halves of the suite run at the same time
test_url = url.set(database=f"{url.database}_test{os.environ.get('TEST_DB_SUFFIX', '')}")
os.environ["DATABASE_URL"] = test_url.render_as_string(hide_password=False)
get_settings.cache_clear()

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import seed  # noqa: E402
from app.core.db import engine, get_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def database():
    server = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with server.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{test_url.database}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{test_url.database}"'))
    command.upgrade(Config(Path(__file__).parents[1] / "alembic.ini"), "head")
    with Session(engine) as db:
        seed.seed(db)
        db.commit()
    yield engine
    engine.dispose()


@pytest.fixture
def db(database):
    with database.connect() as connection:
        outer = connection.begin()
        with Session(connection, join_transaction_mode="create_savepoint", expire_on_commit=False) as session:
            yield session
        outer.rollback()


@pytest.fixture
def anonymous(db):
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture(scope="session")
def tokens(database):
    from app.core.security import create_access_token
    return {"admin": create_access_token(1, "admin"), "manager": create_access_token(2, "manager")}


@pytest.fixture
def manager(anonymous, tokens):
    anonymous.headers["Authorization"] = f"Bearer {tokens['manager']}"
    return anonymous


@pytest.fixture
def admin(anonymous, tokens):
    anonymous.headers["Authorization"] = f"Bearer {tokens['admin']}"
    return anonymous


@pytest.fixture
def batch_id(manager):
    """Id of a seeded batch from the end of its number."""
    def find(suffix: str) -> int:
        items = manager.get("/api/production/batches", params={"q": f"-{suffix}", "size": 100}).json()["items"]
        return next(b["id"] for b in items if b["batch_number"].startswith("LOT-") and b["batch_number"].endswith(suffix))
    return find


@pytest.fixture
def material(manager):
    def find(name: str) -> dict:
        return manager.get("/api/inventory/materials", params={"q": name}).json()["items"][0]
    return find
