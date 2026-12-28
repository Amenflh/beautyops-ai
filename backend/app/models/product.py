from datetime import date

from sqlalchemy import CheckConstraint, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import DevelopmentStage, FormulationStatus, ProductCategory, ProductStatus
from app.models.base import Base, TimestampMixin, fk, pk, quantity, status_column
from app.models.identity import User
from app.models.inventory import RawMaterial


class Product(TimestampMixin, Base):
    __tablename__ = "products"

    id: Mapped[pk]
    reference: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(160), index=True)
    category: Mapped[ProductCategory] = status_column(ProductCategory, index=True)
    status: Mapped[ProductStatus] = status_column(ProductStatus, index=True)
    development_stage: Mapped[DevelopmentStage] = status_column(DevelopmentStage)
    client_brand: Mapped[str] = mapped_column(String(120), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    unit_size_g: Mapped[quantity]
    launch_date: Mapped[date | None]
    responsible_id: Mapped[int | None] = fk("users.id")
    odoo_id: Mapped[int | None] = mapped_column(unique=True)

    responsible: Mapped[User | None] = relationship()
    formulations: Mapped[list["Formulation"]] = relationship(back_populates="product", order_by="Formulation.version.desc()")

    __table_args__ = (CheckConstraint("unit_size_g > 0", name="unit_size_positive"),)


class Formulation(TimestampMixin, Base):
    __tablename__ = "formulations"

    id: Mapped[pk]
    product_id: Mapped[int] = fk("products.id", ondelete="CASCADE")
    version: Mapped[int]
    status: Mapped[FormulationStatus] = status_column(FormulationStatus)
    revision_notes: Mapped[str] = mapped_column(Text, default="")
    author_id: Mapped[int | None] = fk("users.id")

    product: Mapped[Product] = relationship(back_populates="formulations")
    author: Mapped[User | None] = relationship()
    ingredients: Mapped[list["FormulationIngredient"]] = relationship(
        back_populates="formulation", cascade="all, delete-orphan", order_by="FormulationIngredient.percentage.desc()"
    )

    __table_args__ = (UniqueConstraint("product_id", "version", name="uq_formulations_product_version"),)


class FormulationIngredient(Base):
    __tablename__ = "formulation_ingredients"

    id: Mapped[pk]
    formulation_id: Mapped[int] = fk("formulations.id", ondelete="CASCADE")
    material_id: Mapped[int] = fk("raw_materials.id")
    percentage: Mapped[quantity]
    phase: Mapped[str] = mapped_column(String(4), default="A")
    function: Mapped[str] = mapped_column(String(80), default="")

    formulation: Mapped[Formulation] = relationship(back_populates="ingredients")
    material: Mapped[RawMaterial] = relationship()

    __table_args__ = (
        UniqueConstraint("formulation_id", "material_id", name="uq_formulation_ingredients_material"),
        CheckConstraint("percentage > 0 AND percentage <= 100", name="percentage_range"),
    )
