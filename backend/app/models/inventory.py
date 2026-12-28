from datetime import date

from sqlalchemy import CheckConstraint, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import LotStatus, MovementType
from app.models.base import Base, TimestampMixin, fk, pk, quantity, status_column, timestamp


class Supplier(TimestampMixin, Base):
    __tablename__ = "suppliers"

    id: Mapped[pk]
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(160), index=True)
    country: Mapped[str] = mapped_column(String(80), default="")
    city: Mapped[str] = mapped_column(String(80), default="")
    contact_name: Mapped[str] = mapped_column(String(120), default="")
    email: Mapped[str] = mapped_column(String(255), default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    specialty: Mapped[str] = mapped_column(String(120), default="")
    lead_time_days: Mapped[int] = mapped_column(default=14)
    is_active: Mapped[bool] = mapped_column(default=True)
    odoo_id: Mapped[int | None] = mapped_column(unique=True)

    materials: Mapped[list["RawMaterial"]] = relationship(back_populates="supplier")

    __table_args__ = (CheckConstraint("lead_time_days >= 0", name="lead_time_positive"),)


class RawMaterial(TimestampMixin, Base):
    __tablename__ = "raw_materials"

    id: Mapped[pk]
    sku: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(160), index=True)
    inci_name: Mapped[str] = mapped_column(String(255))
    category: Mapped[str] = mapped_column(String(60), index=True)
    unit: Mapped[str] = mapped_column(String(12), default="kg")
    min_stock: Mapped[quantity] = mapped_column(default=0)
    unit_cost: Mapped[quantity] = mapped_column(default=0)
    storage_conditions: Mapped[str] = mapped_column(String(160), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    # Purified water is made on site: it counts in formulas but has no lots or stock.
    is_utility: Mapped[bool] = mapped_column(default=False)
    supplier_id: Mapped[int | None] = fk("suppliers.id")
    odoo_id: Mapped[int | None] = mapped_column(unique=True)

    supplier: Mapped[Supplier | None] = relationship(back_populates="materials")
    lots: Mapped[list["MaterialLot"]] = relationship(back_populates="material")

    __table_args__ = (
        CheckConstraint("min_stock >= 0", name="min_stock_positive"),
        CheckConstraint("unit_cost >= 0", name="unit_cost_positive"),
    )


class MaterialLot(TimestampMixin, Base):
    __tablename__ = "material_lots"

    id: Mapped[pk]
    lot_number: Mapped[str] = mapped_column(String(48), unique=True)
    material_id: Mapped[int] = fk("raw_materials.id")
    supplier_id: Mapped[int | None] = fk("suppliers.id")
    status: Mapped[LotStatus] = status_column(LotStatus, index=True)
    quantity_ordered: Mapped[quantity]
    quantity_remaining: Mapped[quantity] = mapped_column(default=0)
    expected_date: Mapped[date]
    received_date: Mapped[date | None]
    expiry_date: Mapped[date | None] = mapped_column(index=True)
    certificate_ref: Mapped[str] = mapped_column(String(64), default="")

    material: Mapped[RawMaterial] = relationship(back_populates="lots")
    supplier: Mapped[Supplier | None] = relationship()

    __table_args__ = (
        CheckConstraint("quantity_remaining >= 0", name="remaining_not_negative"),
        CheckConstraint("quantity_ordered > 0", name="ordered_positive"),
        CheckConstraint("(status = 'expected') = (received_date IS NULL)", name="received_unless_expected"),
    )


class StockMovement(Base):
    """Ledger: the sum of a lot's movements always equals its remaining quantity."""

    __tablename__ = "stock_movements"

    id: Mapped[pk]
    material_id: Mapped[int] = fk("raw_materials.id")
    lot_id: Mapped[int] = fk("material_lots.id")
    batch_id: Mapped[int | None] = fk("production_batches.id")
    user_id: Mapped[int | None] = fk("users.id")
    movement_type: Mapped[MovementType] = status_column(MovementType)
    quantity: Mapped[quantity]  # signed: positive in, negative out
    note: Mapped[str] = mapped_column(String(255), default="")
    occurred_at: Mapped[timestamp]

    material: Mapped[RawMaterial] = relationship()
    lot: Mapped[MaterialLot] = relationship()
    batch: Mapped["ProductionBatch | None"] = relationship()  # noqa: F821
    user: Mapped["User | None"] = relationship()  # noqa: F821

    __table_args__ = (
        CheckConstraint("quantity <> 0", name="quantity_not_zero"),
        Index("ix_stock_movements_material_time", "material_id", "occurred_at"),
        Index("ix_stock_movements_type_time", "movement_type", "occurred_at"),
    )
