from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.db import today
from app.core.enums import LotStatus
from app.core.errors import Conflict
from app.models import MaterialLot, RawMaterial, Supplier, User
from app.repositories.base import PageParams
from app.repositories.inventory import SupplierRepository
from app.schemas.inventory import SupplierCreate, SupplierFields
from app.services import activity


def performance(lots: list[MaterialLot]) -> dict:
    """Promised date against delivery date. A missing delivery past its date counts as late."""
    received = [lot for lot in lots if lot.received_date]
    late = [lot for lot in received if lot.received_date > lot.expected_date]
    overdue = [lot for lot in lots if not lot.received_date and lot.expected_date < today()]
    judged = len(received) + len(overdue)
    delays = [(lot.received_date - lot.expected_date).days for lot in late] + [(today() - lot.expected_date).days for lot in overdue]
    return {
        "deliveries": len(lots), "received": len(received), "late": len(late), "overdue": len(overdue),
        "rejected": sum(lot.status == LotStatus.REJECTED for lot in lots),
        "on_time_rate": round(100 * (judged - len(late) - len(overdue)) / judged, 1) if judged else None,
        "average_delay_days": round(sum(delays) / len(delays), 1) if delays else (0.0 if judged else None),
    }


class SupplierService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = SupplierRepository(db)

    def _deliveries(self, start: date | None, end: date | None) -> dict[int, list[MaterialLot]]:
        by_supplier = defaultdict(list)
        for lot in self.repo.deliveries(start or today() - timedelta(days=365), end or today() + timedelta(days=60)):
            by_supplier[lot.supplier_id].append(lot)
        return by_supplier

    def _row(self, s: Supplier, lots: list[MaterialLot], materials: int) -> dict:
        fields = ("id", "code", "name", "country", "city", "contact_name", "email", "phone", "specialty", "lead_time_days", "is_active", "odoo_id")
        return {**{f: getattr(s, f) for f in fields}, "material_count": materials, "performance": performance(lots)}

    def _material_counts(self) -> dict[int, int]:
        return dict(self.db.execute(select(RawMaterial.supplier_id, func.count()).group_by(RawMaterial.supplier_id)).all())

    def list_suppliers(self, params: PageParams, q: str | None = None):
        stmt = select(Supplier)
        if q:
            like = f"%{q.strip()}%"
            stmt = stmt.where(or_(Supplier.name.ilike(like), Supplier.code.ilike(like), Supplier.country.ilike(like)))
        rows, total = self.repo.paginate(stmt, params)
        lots, counts = self._deliveries(None, None), self._material_counts()
        return [self._row(r[0], lots[r[0].id], counts.get(r[0].id, 0)) for r in rows], total

    def ranking(self, start: date | None = None, end: date | None = None) -> list[dict]:
        """Every supplier with deliveries in the period, least reliable first."""
        lots, counts = self._deliveries(start, end), self._material_counts()
        rows = [self._row(s, lots[s.id], counts.get(s.id, 0)) for s in self.db.scalars(select(Supplier)) if lots[s.id]]
        return sorted(rows, key=lambda r: (-(r["performance"]["late"] + r["performance"]["overdue"]), r["performance"]["on_time_rate"] or 0))

    def detail(self, supplier_id: int) -> dict:
        supplier = self.repo.get(supplier_id)
        lots = self._deliveries(None, None)[supplier_id]
        return {
            **self._row(supplier, lots, len(supplier.materials)),
            "materials": sorted(supplier.materials, key=lambda m: m.name), "recent_deliveries": lots[:12],
        }

    def create(self, data: SupplierCreate, user: User) -> dict:
        if self.repo.exists(Supplier.code == data.code):
            raise Conflict(f"Supplier code {data.code} already exists.")
        supplier = self.repo.add(Supplier(**data.model_dump()))
        activity.log(self.db, user, "created", "supplier", supplier.id, f"Added supplier {supplier.name}")
        self.db.commit()
        return self.detail(supplier.id)

    def update(self, supplier_id: int, data: SupplierFields, user: User) -> dict:
        supplier = self.repo.get(supplier_id)
        for key, value in data.model_dump().items():
            setattr(supplier, key, value)
        activity.log(self.db, user, "updated", "supplier", supplier.id, f"Updated supplier {supplier.name}")
        self.db.commit()
        return self.detail(supplier_id)
