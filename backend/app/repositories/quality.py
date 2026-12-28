from datetime import datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import joinedload, selectinload

from app.core.enums import NCStatus
from app.models import CorrectiveAction, Document, NonConformity, Product, ProductionBatch, ProductionOrder, QualityInspection
from app.repositories.base import PageParams, Repository, contains


class InspectionRepository(Repository[QualityInspection]):
    model = QualityInspection
    label = "Inspection"
    default_sort = "-inspected_at"
    sortable = {
        "inspected_at": QualityInspection.inspected_at, "reference": QualityInspection.reference,
        "status": QualityInspection.status, "test_name": QualityInspection.test_name,
    }

    def _base(self):
        return (
            select(QualityInspection)
            .join(QualityInspection.batch).join(ProductionBatch.order).join(ProductionOrder.product)
            .options(
                joinedload(QualityInspection.batch).joinedload(ProductionBatch.order).joinedload(ProductionOrder.product),
                joinedload(QualityInspection.inspector),
                joinedload(QualityInspection.validated_by),
            )
        )

    def search(self, params: PageParams, *, q=None, status=None, test_category=None, batch_id=None):
        stmt = self._base()
        if q:
            stmt = stmt.where(
                or_(
                    contains(QualityInspection.reference, q), contains(QualityInspection.test_name, q),
                    contains(ProductionBatch.batch_number, q),
                )
            )
        if status:
            stmt = stmt.where(QualityInspection.status == status)
        if test_category:
            stmt = stmt.where(QualityInspection.test_category == test_category)
        if batch_id:
            stmt = stmt.where(QualityInspection.batch_id == batch_id)
        rows, total = self.paginate(stmt, params)
        return [r[0] for r in rows], total

    def for_batch(self, batch_id: int) -> list[QualityInspection]:
        stmt = self._base().where(QualityInspection.batch_id == batch_id).order_by(QualityInspection.inspected_at)
        return list(self.db.scalars(stmt).unique())

    def between(self, start: datetime, end: datetime, category: str | None = None) -> list[QualityInspection]:
        stmt = self._base().where(QualityInspection.inspected_at.between(start, end))
        if category:
            stmt = stmt.where(Product.category == category)
        return list(self.db.scalars(stmt.order_by(QualityInspection.inspected_at)).unique())


class NonConformityRepository(Repository[NonConformity]):
    model = NonConformity
    label = "Non-conformity"
    default_sort = "-detected_at"
    sortable = {"detected_at": NonConformity.detected_at, "severity": NonConformity.severity}

    def _base(self):
        return (
            select(NonConformity)
            .join(NonConformity.batch).join(ProductionBatch.order).join(ProductionOrder.product)
            .options(
                joinedload(NonConformity.batch).joinedload(ProductionBatch.order).joinedload(ProductionOrder.product),
                joinedload(NonConformity.inspection),
                joinedload(NonConformity.reported_by),
                selectinload(NonConformity.actions).joinedload(CorrectiveAction.owner),
            )
        )

    def search(self, params: PageParams, *, status=None, category=None):
        stmt = self._base()
        if status == "unresolved":
            stmt = stmt.where(NonConformity.status != NCStatus.RESOLVED)
        elif status:
            stmt = stmt.where(NonConformity.status == status)
        if category:
            stmt = stmt.where(NonConformity.category == category)
        rows, total = self.paginate(stmt, params)
        return [r[0] for r in rows], total

    def full(self, id_: int) -> NonConformity:
        self.get(id_)
        return self.db.scalars(
            self._base().where(NonConformity.id == id_).execution_options(populate_existing=True)
        ).unique().one()

    def for_batch(self, batch_id: int, *, unresolved_only: bool = False) -> list[NonConformity]:
        stmt = self._base().where(NonConformity.batch_id == batch_id).order_by(NonConformity.detected_at)
        if unresolved_only:
            stmt = stmt.where(NonConformity.status != NCStatus.RESOLVED)
        return list(self.db.scalars(stmt).unique())

    def between(self, start: datetime, end: datetime, category: str | None = None) -> list[NonConformity]:
        stmt = self._base().where(NonConformity.detected_at.between(start, end))
        if category:
            stmt = stmt.where(Product.category == category)
        return list(self.db.scalars(stmt.order_by(NonConformity.detected_at)).unique())


class DocumentRepository(Repository[Document]):
    model = Document
    label = "Document"

    def for_parent(self, *, product_id=None, batch_id=None, inspection_id=None) -> list[Document]:
        stmt = select(Document).options(joinedload(Document.uploaded_by)).order_by(Document.created_at.desc())
        for column, value in (
            (Document.product_id, product_id), (Document.batch_id, batch_id), (Document.inspection_id, inspection_id)
        ):
            if value is not None:
                stmt = stmt.where(column == value)
        return list(self.db.scalars(stmt))
