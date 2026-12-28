from sqlalchemy import CheckConstraint, Index, String, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import ProposalStatus
from app.models.base import Base, TimestampMixin, fk, pk, status_column, timestamp
from app.models.identity import User


class AgentSetting(TimestampMixin, Base):
    """When an agent runs on its own. The rules of each agent are in the code."""

    __tablename__ = "agent_settings"

    key: Mapped[str] = mapped_column(String(24), primary_key=True)
    enabled: Mapped[bool] = mapped_column(default=True)
    interval_minutes: Mapped[int] = mapped_column(default=60)
    last_run_at: Mapped[timestamp | None]

    __table_args__ = (CheckConstraint("interval_minutes >= 15", name="interval_reasonable"),)


class AgentRun(Base):
    __tablename__ = "agent_runs"

    id: Mapped[pk]
    agent: Mapped[str] = mapped_column(String(24))
    trigger: Mapped[str] = mapped_column(String(12))
    ok: Mapped[bool] = mapped_column(default=True)
    checked: Mapped[int] = mapped_column(default=0)  # records read
    created: Mapped[int] = mapped_column(default=0)  # new proposals
    trace: Mapped[list] = mapped_column(JSONB, default=list)  # what the agent looked at, in order
    started_at: Mapped[timestamp]
    finished_at: Mapped[timestamp]
    triggered_by_id: Mapped[int | None] = fk("users.id")

    triggered_by: Mapped[User | None] = relationship()

    __table_args__ = (
        CheckConstraint("trigger IN ('manual', 'schedule')", name="trigger_known"),
        Index("ix_agent_runs_agent_time", "agent", "started_at"),
    )


class AgentProposal(Base):
    """A change prepared by an agent. Nothing is written elsewhere until a person approves it."""

    __tablename__ = "agent_proposals"

    id: Mapped[pk]
    agent: Mapped[str] = mapped_column(String(24))
    kind: Mapped[str] = mapped_column(String(32))
    fingerprint: Mapped[str] = mapped_column(String(80), index=True)
    status: Mapped[ProposalStatus] = status_column(ProposalStatus, default=ProposalStatus.PENDING, index=True)
    severity: Mapped[str] = mapped_column(String(12))
    content: Mapped[dict] = mapped_column(JSONB)  # {"en": {title, reason, effect, lines}, "fr": {...}}
    payload: Mapped[dict] = mapped_column(JSONB)  # the exact parameters of the change
    evidence: Mapped[list] = mapped_column(JSONB, default=list)
    created_at: Mapped[timestamp]
    updated_at: Mapped[timestamp]
    decided_at: Mapped[timestamp | None]
    decided_by_id: Mapped[int | None] = fk("users.id")
    note: Mapped[str] = mapped_column(String(300), default="")

    decided_by: Mapped[User | None] = relationship()

    __table_args__ = (
        CheckConstraint("severity IN ('critical', 'high', 'medium')", name="severity_known"),
        Index("uq_agent_proposals_pending", "fingerprint", unique=True, postgresql_where=text("status = 'pending'")),
    )
