from datetime import date

from sqlalchemy import CheckConstraint, LargeBinary, String, Text
from sqlalchemy.orm import Mapped, deferred, mapped_column, relationship

from app.core.enums import ActionStatus, InspectionStatus, NCCategory, NCStatus, Severity, TestCategory
from app.models.base import Base, TimestampMixin, fk, pk, quantity, status_column, timestamp
from app.models.identity import User
from app.models.production import ProductionBatch


class QualityInspection(TimestampMixin, Base):
    __tablename__ = "quality_inspections"

    id: Mapped[pk]
    reference: Mapped[str] = mapped_column(String(32), unique=True)
    batch_id: Mapped[int] = fk("production_batches.id")
    test_category: Mapped[TestCategory] = status_column(TestCategory)
    test_name: Mapped[str] = mapped_column(String(120))
    unit: Mapped[str] = mapped_column(String(24), default="")
    # Acceptance limits are always typed in by a user, never produced by the AI.
    expected_min: Mapped[quantity | None]
    expected_max: Mapped[quantity | None]
    measured_value: Mapped[quantity | None]
    status: Mapped[InspectionStatus] = status_column(InspectionStatus, index=True)
    comments: Mapped[str] = mapped_column(Text, default="")
    inspector_id: Mapped[int | None] = fk("users.id")
    inspected_at: Mapped[timestamp] = mapped_column(index=True)
    validated_by_id: Mapped[int | None] = fk("users.id")
    validated_at: Mapped[timestamp | None]

    batch: Mapped[ProductionBatch] = relationship()
    inspector: Mapped[User | None] = relationship(foreign_keys=[inspector_id])
    validated_by: Mapped[User | None] = relationship(foreign_keys=[validated_by_id])

    __table_args__ = (
        CheckConstraint("expected_min IS NULL OR expected_max IS NULL OR expected_min <= expected_max", name="range_ordered"),
    )


class NonConformity(TimestampMixin, Base):
    __tablename__ = "non_conformities"

    id: Mapped[pk]
    reference: Mapped[str] = mapped_column(String(32), unique=True)
    batch_id: Mapped[int] = fk("production_batches.id")
    inspection_id: Mapped[int | None] = fk("quality_inspections.id")
    category: Mapped[NCCategory] = status_column(NCCategory, index=True)
    severity: Mapped[Severity] = status_column(Severity)
    status: Mapped[NCStatus] = status_column(NCStatus, index=True)
    description: Mapped[str] = mapped_column(Text)
    resolution: Mapped[str] = mapped_column(Text, default="")
    reported_by_id: Mapped[int | None] = fk("users.id")
    detected_at: Mapped[timestamp] = mapped_column(index=True)
    resolved_at: Mapped[timestamp | None]

    batch: Mapped[ProductionBatch] = relationship()
    inspection: Mapped[QualityInspection | None] = relationship()
    reported_by: Mapped[User | None] = relationship()
    actions: Mapped[list["CorrectiveAction"]] = relationship(
        back_populates="non_conformity", cascade="all, delete-orphan", order_by="CorrectiveAction.id"
    )


class CorrectiveAction(TimestampMixin, Base):
    __tablename__ = "corrective_actions"

    id: Mapped[pk]
    non_conformity_id: Mapped[int] = fk("non_conformities.id", ondelete="CASCADE")
    description: Mapped[str] = mapped_column(Text)
    owner_id: Mapped[int | None] = fk("users.id")
    due_date: Mapped[date]
    status: Mapped[ActionStatus] = status_column(ActionStatus)
    completed_at: Mapped[timestamp | None]

    non_conformity: Mapped[NonConformity] = relationship(back_populates="actions")
    owner: Mapped[User | None] = relationship()


class Document(TimestampMixin, Base):
    __tablename__ = "documents"

    id: Mapped[pk]
    title: Mapped[str] = mapped_column(String(200))
    doc_type: Mapped[str] = mapped_column(String(60))
    file_name: Mapped[str] = mapped_column(String(200))
    mime_type: Mapped[str] = mapped_column(String(100), default="text/plain")
    size_bytes: Mapped[int]
    content: Mapped[bytes] = deferred(mapped_column(LargeBinary))
    product_id: Mapped[int | None] = fk("products.id", ondelete="CASCADE")
    batch_id: Mapped[int | None] = fk("production_batches.id", ondelete="CASCADE")
    inspection_id: Mapped[int | None] = fk("quality_inspections.id", ondelete="CASCADE")
    uploaded_by_id: Mapped[int | None] = fk("users.id")

    uploaded_by: Mapped[User | None] = relationship()

    __table_args__ = (
        CheckConstraint("num_nonnulls(product_id, batch_id, inspection_id) >= 1", name="has_parent"),
    )
