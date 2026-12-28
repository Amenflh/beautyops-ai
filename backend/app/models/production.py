from datetime import date

from sqlalchemy import CheckConstraint, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import BatchStatus, DelayCause, StepStatus
from app.models.base import Base, TimestampMixin, fk, pk, quantity, status_column, timestamp
from app.models.identity import User
from app.models.inventory import MaterialLot, RawMaterial
from app.models.product import Formulation, Product


class ProductionOrder(TimestampMixin, Base):
    __tablename__ = "production_orders"

    id: Mapped[pk]
    order_number: Mapped[str] = mapped_column(String(32), unique=True)
    product_id: Mapped[int] = fk("products.id")
    formulation_id: Mapped[int] = fk("formulations.id")
    quantity: Mapped[int]
    due_date: Mapped[date] = mapped_column(index=True)
    created_by_id: Mapped[int | None] = fk("users.id")

    product: Mapped[Product] = relationship()
    formulation: Mapped[Formulation] = relationship()
    batches: Mapped[list["ProductionBatch"]] = relationship(back_populates="order")

    __table_args__ = (CheckConstraint("quantity > 0", name="quantity_positive"),)


class ProductionBatch(TimestampMixin, Base):
    __tablename__ = "production_batches"

    id: Mapped[pk]
    batch_number: Mapped[str] = mapped_column(String(32), unique=True)
    order_id: Mapped[int] = fk("production_orders.id")
    status: Mapped[BatchStatus] = status_column(BatchStatus, index=True)
    planned_quantity: Mapped[int]  # finished units
    actual_quantity: Mapped[int | None]
    planned_start: Mapped[date]
    planned_end: Mapped[date] = mapped_column(index=True)
    started_at: Mapped[timestamp | None]
    completed_at: Mapped[timestamp | None] = mapped_column(index=True)
    production_line: Mapped[str] = mapped_column(String(60), default="")
    operator_id: Mapped[int | None] = fk("users.id")
    delay_cause: Mapped[DelayCause | None] = status_column(DelayCause)
    block_reason: Mapped[str] = mapped_column(Text, default="")
    blocked_at: Mapped[timestamp | None]

    order: Mapped[ProductionOrder] = relationship(back_populates="batches")
    operator: Mapped[User | None] = relationship()
    materials: Mapped[list["BatchMaterial"]] = relationship(back_populates="batch", cascade="all, delete-orphan")
    steps: Mapped[list["ProductionStep"]] = relationship(
        back_populates="batch", cascade="all, delete-orphan", order_by="ProductionStep.sequence"
    )

    __table_args__ = (
        CheckConstraint("planned_quantity > 0", name="planned_positive"),
        CheckConstraint("planned_end >= planned_start", name="dates_ordered"),
        CheckConstraint("status <> 'completed' OR completed_at IS NOT NULL", name="completed_has_date"),
        CheckConstraint("status <> 'blocked' OR block_reason <> ''", name="blocked_has_reason"),
    )


class BatchMaterial(Base):
    """One row per material and lot. lot_id stays empty until production starts."""

    __tablename__ = "batch_materials"

    id: Mapped[pk]
    batch_id: Mapped[int] = fk("production_batches.id", ondelete="CASCADE")
    material_id: Mapped[int] = fk("raw_materials.id")
    lot_id: Mapped[int | None] = fk("material_lots.id")
    quantity_planned: Mapped[quantity]
    quantity_consumed: Mapped[quantity] = mapped_column(default=0)

    batch: Mapped[ProductionBatch] = relationship(back_populates="materials")
    material: Mapped[RawMaterial] = relationship()
    lot: Mapped[MaterialLot | None] = relationship()

    __table_args__ = (UniqueConstraint("batch_id", "material_id", "lot_id", name="uq_batch_materials_lot"),)


class ProductionStep(Base):
    __tablename__ = "production_steps"

    id: Mapped[pk]
    batch_id: Mapped[int] = fk("production_batches.id", ondelete="CASCADE")
    sequence: Mapped[int]
    name: Mapped[str] = mapped_column(String(120))
    status: Mapped[StepStatus] = status_column(StepStatus)
    started_at: Mapped[timestamp | None]
    completed_at: Mapped[timestamp | None]
    operator_id: Mapped[int | None] = fk("users.id")
    notes: Mapped[str] = mapped_column(String(255), default="")

    batch: Mapped[ProductionBatch] = relationship(back_populates="steps")
    operator: Mapped[User | None] = relationship()

    __table_args__ = (UniqueConstraint("batch_id", "sequence", name="uq_production_steps_sequence"),)
