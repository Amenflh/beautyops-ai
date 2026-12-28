from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.db import utcnow
from app.models import ActivityLog, User


def log(db: Session, user: User | None, action: str, entity_type: str, entity_id: int | None, description: str) -> None:
    """Adds an audit line to the current transaction."""
    db.add(
        ActivityLog(
            user_id=user.id if user else None, action=action, entity_type=entity_type,
            entity_id=entity_id, description=description[:500], created_at=utcnow(),
        )
    )


def recent(db: Session, limit: int = 12, entity_type: str | None = None, entity_id: int | None = None) -> list[ActivityLog]:
    stmt = select(ActivityLog).options(joinedload(ActivityLog.user)).order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
    if entity_type:
        stmt = stmt.where(ActivityLog.entity_type == entity_type)
    if entity_id:
        stmt = stmt.where(ActivityLog.entity_id == entity_id)
    return list(db.scalars(stmt.limit(limit)))
