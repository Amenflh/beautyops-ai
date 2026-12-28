"""Keeps the fictional data of an online demo complete and dated around today."""
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app import seed
from app.core.config import get_settings
from app.core.db import today
from app.core.errors import RuleViolation
from app.models import User
from app.services.automation import AutomationService

LOCK = 730_147  # two visitors arriving together must not fill the database twice


def is_fresh(db: Session) -> bool:
    created = db.scalar(select(User.created_at).order_by(User.id).limit(1))
    return created is not None and created.date() >= today()


def refresh(db: Session, *, force: bool = False) -> bool:
    """Loads the original records again when they are missing or from an earlier day. True when it did."""
    if not force and is_fresh(db):
        return False
    db.execute(text("SELECT pg_advisory_xact_lock(:id)"), {"id": LOCK})
    if not force and is_fresh(db):  # another visitor has just done it
        db.commit()
        return False
    seed.clear(db)
    seed.seed(db)
    db.commit()  # visitors keep seeing the previous records until here
    AutomationService(db).run_due()
    return True


def refuse_if_public() -> None:
    """Everybody shares one account online: nobody may lock the others out or publish files."""
    if get_settings().public_demo:
        raise RuleViolation("This action is disabled in the public demo.")
