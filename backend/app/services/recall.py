"""Recall simulation: from one raw material lot to every batch, product and client concerned. It reads and changes nothing."""
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.enums import BatchStatus
from app.core.errors import NotFound
from app.models import BatchMaterial, MaterialLot, ProductionBatch, RawMaterial, Supplier
from app.repositories.inventory import LotRepository


class RecallService:
    def __init__(self, db: Session):
        self.db = db

    def lots(self, q: str | None = None, limit: int = 60) -> list[dict]:
        """Lots already used in production, the most widely used first."""
        used = func.count(func.distinct(BatchMaterial.batch_id))
        released = used.filter(ProductionBatch.status == BatchStatus.COMPLETED)
        stmt = (
            select(MaterialLot, used, released)
            .join(BatchMaterial, BatchMaterial.lot_id == MaterialLot.id).join(ProductionBatch, ProductionBatch.id == BatchMaterial.batch_id)
            .join(RawMaterial, RawMaterial.id == MaterialLot.material_id).outerjoin(Supplier, Supplier.id == MaterialLot.supplier_id)
            .where(BatchMaterial.quantity_consumed > 0)
            .group_by(MaterialLot.id).order_by(used.desc(), MaterialLot.received_date.desc(), MaterialLot.id)
            .options(joinedload(MaterialLot.material), joinedload(MaterialLot.supplier)).limit(limit)
        )
        if q and q.strip():
            word = q.strip()
            stmt = stmt.where(or_(*(c.icontains(word, autoescape=True) for c in (MaterialLot.lot_number, RawMaterial.name, RawMaterial.inci_name, Supplier.name))))
        return [{**self._lot(lot), "batches": n, "released": out} for lot, n, out in self.db.execute(stmt)]

    def example(self) -> str | None:
        """A telling lot for a demonstration: some batches have left the site, others have not."""
        rows = self.lots()
        return next((r["lot_number"] for r in rows if 0 < r["released"] < r["batches"]), rows[0]["lot_number"] if rows else None)

    @staticmethod
    def _lot(lot: MaterialLot) -> dict:
        return {"id": lot.id, "lot_number": lot.lot_number, "status": lot.status.value, "material_id": lot.material_id, "material": lot.material.name, "unit": lot.material.unit,
                "supplier": lot.supplier.name if lot.supplier else None, "received_date": lot.received_date, "expiry_date": lot.expiry_date, "certificate_ref": lot.certificate_ref,
                "remaining": lot.quantity_remaining}

    def simulate(self, *, lot_id: int | None = None, number: str | None = None) -> dict:
        where = MaterialLot.id == lot_id if lot_id is not None else MaterialLot.lot_number == (number or "").upper()
        lot = self.db.scalar(select(MaterialLot).where(where).options(joinedload(MaterialLot.material), joinedload(MaterialLot.supplier)))
        if lot is None:
            raise NotFound("This raw material lot does not exist.")
        batches = [self._batch(b, q) for b, q in LotRepository(self.db).batches_using(lot.id)]
        batches.sort(key=lambda b: not b["released"])  # what has left the site comes first
        released = [b for b in batches if b["released"]]
        clients: dict[str, dict] = {}
        for b in released:
            entry = clients.setdefault(b["client"], {"name": b["client"], "units": 0, "batches": 0})
            entry["units"] += b["units"]
            entry["batches"] += 1
        return {
            "lot": self._lot(lot), "batches": batches, "clients": sorted(clients.values(), key=lambda c: -c["units"]),
            "kpis": {"batches": len(batches), "released_batches": len(released), "released_units": sum(b["units"] for b in released), "held_batches": len(batches) - len(released),
                     "held_units": sum(b["units"] for b in batches if not b["released"]), "products": len({b["product"]["id"] for b in batches}), "clients": len(clients)},
        }

    @staticmethod
    def _batch(batch: ProductionBatch, consumed: float) -> dict:
        product, released = batch.order.product, batch.status == BatchStatus.COMPLETED
        return {
            "id": batch.id, "batch_number": batch.batch_number, "status": batch.status.value, "released": released, "consumed": consumed, "client": product.client_brand,
            "units": (batch.actual_quantity or 0) if released else batch.planned_quantity, "completed_at": batch.completed_at,
            "product": {"id": product.id, "reference": product.reference, "name": product.name, "category": product.category.value},
        }
