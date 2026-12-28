from datetime import date

from sqlalchemy import or_, select
from sqlalchemy.orm import joinedload, selectinload

from app.core.db import today
from app.core.enums import BatchStatus
from app.models import (
    BatchMaterial, Formulation, FormulationIngredient, MaterialLot, Product, ProductionBatch, ProductionOrder,
)
from app.repositories.base import PageParams, Repository, contains

WITH_PRODUCT = joinedload(ProductionBatch.order).joinedload(ProductionOrder.product)


class ProductRepository(Repository[Product]):
    model = Product
    label = "Product"
    default_sort = "name"
    sortable = {
        "name": Product.name, "reference": Product.reference, "category": Product.category,
        "client_brand": Product.client_brand, "created_at": Product.created_at,
    }

    def search(self, params: PageParams, *, q=None, category=None, status=None, stage=None):
        stmt = select(Product).options(joinedload(Product.responsible), selectinload(Product.formulations))
        if q:
            stmt = stmt.where(or_(contains(Product.name, q), contains(Product.reference, q), contains(Product.client_brand, q)))
        for column, value in ((Product.category, category), (Product.status, status), (Product.development_stage, stage)):
            if value:
                stmt = stmt.where(column == value)
        rows, total = self.paginate(stmt, params)
        return [r[0] for r in rows], total


class FormulationRepository(Repository[Formulation]):
    model = Formulation
    label = "Formulation"

    def full(self, id_: int) -> Formulation:
        self.get(id_)
        stmt = (
            select(Formulation)
            .where(Formulation.id == id_)
            .options(
                joinedload(Formulation.author),
                selectinload(Formulation.ingredients).joinedload(FormulationIngredient.material),
            )
        )
        return self.db.scalars(stmt).unique().one()

    def for_product(self, product_id: int) -> list[Formulation]:
        stmt = (
            select(Formulation)
            .where(Formulation.product_id == product_id)
            .options(
                joinedload(Formulation.author),
                selectinload(Formulation.ingredients).joinedload(FormulationIngredient.material),
            )
            .order_by(Formulation.version.desc())
        )
        return list(self.db.scalars(stmt).unique())


class BatchRepository(Repository[ProductionBatch]):
    model = ProductionBatch
    label = "Production batch"
    default_sort = "-planned_start"
    sortable = {
        "batch_number": ProductionBatch.batch_number, "planned_start": ProductionBatch.planned_start,
        "planned_end": ProductionBatch.planned_end, "planned_quantity": ProductionBatch.planned_quantity,
        "status": ProductionBatch.status,
    }

    def _base(self):
        return select(ProductionBatch).options(
            WITH_PRODUCT, joinedload(ProductionBatch.operator), selectinload(ProductionBatch.steps)
        )

    def search(
        self, params: PageParams, *, q=None, status=None, category=None, product_id=None,
        start: date | None = None, end: date | None = None, late: bool = False,
    ):
        stmt = self._base().join(ProductionBatch.order).join(ProductionOrder.product)
        if q:
            stmt = stmt.where(
                or_(contains(ProductionBatch.batch_number, q), contains(Product.name, q), contains(Product.reference, q))
            )
        if status:
            stmt = stmt.where(ProductionBatch.status == status)
        if category:
            stmt = stmt.where(Product.category == category)
        if product_id:
            stmt = stmt.where(Product.id == product_id)
        if start:
            stmt = stmt.where(ProductionBatch.planned_end >= start)
        if end:
            stmt = stmt.where(ProductionBatch.planned_start <= end)
        if late:
            stmt = stmt.where(ProductionBatch.status != BatchStatus.COMPLETED, ProductionBatch.planned_end < today())
        rows, total = self.paginate(stmt, params)
        return [r[0] for r in rows], total

    def full(self, *, id_: int | None = None, number: str | None = None) -> ProductionBatch | None:
        where = ProductionBatch.id == id_ if id_ is not None else ProductionBatch.batch_number == number
        stmt = (
            select(ProductionBatch)
            .where(where)
            .options(
                WITH_PRODUCT,
                joinedload(ProductionBatch.order).joinedload(ProductionOrder.formulation),
                joinedload(ProductionBatch.operator),
                selectinload(ProductionBatch.steps),
                selectinload(ProductionBatch.materials).joinedload(BatchMaterial.material),
                selectinload(ProductionBatch.materials).joinedload(BatchMaterial.lot).joinedload(MaterialLot.supplier),
            )
            .execution_options(populate_existing=True)
        )
        return self.db.scalars(stmt).unique().one_or_none()

    def between(self, start: date, end: date, category: str | None = None) -> list[ProductionBatch]:
        """Batches whose planned window overlaps the period."""
        stmt = self._base().join(ProductionBatch.order).join(ProductionOrder.product).where(
            ProductionBatch.planned_end >= start, ProductionBatch.planned_start <= end
        )
        if category:
            stmt = stmt.where(Product.category == category)
        return list(self.db.scalars(stmt.order_by(ProductionBatch.planned_start)).unique())

    def with_status(self, *statuses: BatchStatus) -> list[ProductionBatch]:
        stmt = self._base().where(ProductionBatch.status.in_(statuses)).order_by(ProductionBatch.planned_end)
        return list(self.db.scalars(stmt).unique())
