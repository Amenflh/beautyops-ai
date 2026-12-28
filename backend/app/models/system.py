from sqlalchemy import CheckConstraint, Index, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import SyncStatus
from app.models.base import Base, TimestampMixin, fk, pk, status_column, timestamp
from app.models.identity import User


class AIConversation(TimestampMixin, Base):
    __tablename__ = "ai_conversations"

    id: Mapped[pk]
    user_id: Mapped[int] = fk("users.id", ondelete="CASCADE")
    title: Mapped[str] = mapped_column(String(160))

    messages: Mapped[list["AIMessage"]] = relationship(
        back_populates="conversation", cascade="all, delete-orphan", order_by="AIMessage.id"
    )


class AIMessage(TimestampMixin, Base):
    __tablename__ = "ai_messages"

    id: Mapped[pk]
    conversation_id: Mapped[int] = fk("ai_conversations.id", ondelete="CASCADE")
    role: Mapped[str] = mapped_column(String(16))
    content: Mapped[str] = mapped_column(Text)
    payload: Mapped[dict | None] = mapped_column(JSONB)  # structured answer: records, figures, sources

    conversation: Mapped[AIConversation] = relationship(back_populates="messages")

    __table_args__ = (CheckConstraint("role IN ('user', 'assistant')", name="role_known"),)


class OdooSettings(TimestampMixin, Base):
    """Single row. The API key is encrypted and never leaves the server."""

    __tablename__ = "odoo_settings"

    id: Mapped[pk]
    mode: Mapped[str] = mapped_column(String(8), default="demo")
    url: Mapped[str] = mapped_column(String(255), default="")
    database: Mapped[str] = mapped_column(String(120), default="")
    username: Mapped[str] = mapped_column(String(255), default="")
    encrypted_secret: Mapped[str] = mapped_column(Text, default="")
    last_test_at: Mapped[timestamp | None]
    last_test_ok: Mapped[bool | None]
    last_test_message: Mapped[str] = mapped_column(String(500), default="")

    __table_args__ = (
        CheckConstraint("id = 1", name="single_row"),
        CheckConstraint("mode IN ('demo', 'odoo')", name="mode_known"),
    )


class OdooSyncLog(Base):
    __tablename__ = "odoo_sync_logs"

    id: Mapped[pk]
    run_id: Mapped[str] = mapped_column(String(36), index=True)
    mode: Mapped[str] = mapped_column(String(8))
    model: Mapped[str] = mapped_column(String(64))
    direction: Mapped[str] = mapped_column(String(8), default="pull")
    status: Mapped[SyncStatus] = status_column(SyncStatus)
    records_read: Mapped[int] = mapped_column(default=0)
    records_created: Mapped[int] = mapped_column(default=0)
    records_updated: Mapped[int] = mapped_column(default=0)
    message: Mapped[str] = mapped_column(String(500), default="")
    started_at: Mapped[timestamp] = mapped_column(index=True)
    finished_at: Mapped[timestamp]
    triggered_by_id: Mapped[int | None] = fk("users.id")

    triggered_by: Mapped[User | None] = relationship()


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id: Mapped[pk]
    user_id: Mapped[int | None] = fk("users.id")
    action: Mapped[str] = mapped_column(String(48))
    entity_type: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[int | None]
    description: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[timestamp] = mapped_column(index=True)

    user: Mapped[User | None] = relationship()

    __table_args__ = (Index("ix_activity_logs_entity", "entity_type", "entity_id"),)
