"""The online demo: open without a password, always filled, and safe to share."""
from datetime import timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.config import Settings, get_settings
from app.core.db import utcnow
from app.models import AgentProposal, ProductionBatch, User
from app.services import demo


@pytest.fixture
def public(monkeypatch):
    monkeypatch.setattr(get_settings(), "public_demo", True)
    monkeypatch.setattr(get_settings(), "cron_secret", "cron-secret-for-tests")


def make_old(db):
    db.execute(update(User).values(created_at=utcnow() - timedelta(days=3)))


def test_the_demo_door_is_closed_by_default(anonymous):
    assert anonymous.get("/api/auth/demo", follow_redirects=False).status_code == 404


def test_a_visitor_enters_as_manager_without_a_password(anonymous, public):
    answer = anonymous.get("/api/auth/demo?next=/recall", follow_redirects=False)
    assert answer.status_code == 303 and answer.headers["location"] == "/recall"
    assert anonymous.get("/api/auth/me").json()["role"] == "manager"
    assert anonymous.post("/api/demo/reset").status_code == 403


@pytest.mark.parametrize("target", ["https://evil.example", "//evil.example", "/\\evil.example"])
def test_the_door_never_leads_to_another_site(anonymous, public, target):
    assert anonymous.get("/api/auth/demo", params={"next": target}, follow_redirects=False).headers["location"] == "/dashboard"


def test_old_records_are_renewed_when_a_visitor_arrives(anonymous, public, db):
    db.query(AgentProposal).delete()
    make_old(db)
    anonymous.get("/api/auth/demo", follow_redirects=False)
    assert demo.is_fresh(db)
    assert db.scalar(select(func.count()).select_from(ProductionBatch)) == 46
    assert db.scalar(select(func.count()).select_from(AgentProposal)) > 0  # the agents have worked on the new records
    assert demo.refresh(db) is False


def test_the_daily_refresh_needs_the_secret(anonymous, public, db):
    make_old(db)
    assert anonymous.get("/api/demo/refresh").status_code == 401
    assert anonymous.get("/api/demo/refresh", headers={"Authorization": "Bearer nope"}).status_code == 401
    assert anonymous.get("/api/demo/refresh", headers={"Authorization": "Bearer cron-secret-for-tests"}).json() == {"refreshed": True}


def test_the_daily_refresh_is_closed_without_a_configured_secret(anonymous):
    assert anonymous.get("/api/demo/refresh", headers={"Authorization": "Bearer "}).status_code == 401


def test_a_visitor_cannot_lock_the_others_out_or_publish_files(manager, public):
    change = manager.post("/api/auth/password", json={"current_password": get_settings().demo_password, "new_password": "another-password-1"})
    upload = manager.post("/api/documents", data={"title": "File", "product_id": 1}, files={"file": ("a.txt", b"x", "text/plain")})
    for answer in (change, upload):
        assert answer.status_code == 422 and "public demo" in answer.text


def test_visitors_do_not_read_each_other_questions(manager, public):
    manager.post("/api/ai/chat", json={"message": "Which batches are blocked?", "provider": "demo"})
    assert manager.get("/api/ai/conversations").json() == []


def test_a_hosted_database_address_gets_its_driver():
    assert Settings(database_url="postgres://u:p@h/db").database_url == "postgresql+psycopg://u:p@h/db"
