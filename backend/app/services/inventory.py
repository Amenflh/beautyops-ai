from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.core.db import today, utcnow
from app.core.enums import LotStatus, MovementType
from app.core.errors import Conflict, RuleViolation
from app.core.i18n import tr
from app.models import MaterialLot, RawMaterial, StockMovement, User
from app.repositories.base import PageParams
from app.repositories.inventory import (
    EXPIRY_WARNING_DAYS, LotRepository, MaterialRepository, MovementRepository, SupplierRepository,
)
from app.schemas.inventory import MaterialCreate, MaterialUpdate, MovementCreate, ReceiptCreate
from app.services import activity

FORECAST_WINDOW_DAYS = 90
FORECAST_MIN_MOVEMENTS = 4
FORECAST_MIN_HISTORY_DAYS = 30


class InventoryService:
    def __init__(self, db: Session):
        self.db = db
        self.materials = MaterialRepository(db)
        self.lots = LotRepository(db)
        self.movements = MovementRepository(db)
        self.suppliers = SupplierRepository(db)

    # ---- reads ----
    @staticmethod
    def _row(row) -> dict:
        m: RawMaterial = row.RawMaterial
        return {
            "id": m.id, "sku": m.sku, "name": m.name, "inci_name": m.inci_name, "category": m.category, "unit": m.unit,
            "min_stock": m.min_stock, "unit_cost": m.unit_cost, "storage_conditions": m.storage_conditions,
            "description": m.description, "supplier_id": m.supplier_id, "supplier_name": m.supplier.name if m.supplier else None,
            "lead_time_days": m.supplier.lead_time_days if m.supplier else None,
            "usable": float(row.usable), "on_hand": float(row.on_hand), "expired": float(row.expired),
            "next_expiry": row.next_expiry, "open_lots": row.open_lots, "state": row.state,
            "stock_value": round(float(row.on_hand) * m.unit_cost, 2),
        }

    def list_materials(self, params: PageParams, **filters) -> tuple[list[dict], int]:
        rows, total = self.materials.search(params, **filters)
        forecasts = self.forecasts()
        items = [self._row(r) for r in rows]
        for item in items:
            item["days_of_cover"] = forecasts.get(item["id"], {}).get("days_of_cover")
        return items, total

    def material_detail(self, material_id: int) -> dict:
        self.materials.get(material_id)
        item = self._row(self.materials.level(material_id))
        forecast = self.forecast(material_id)
        return {**item, "days_of_cover": forecast["days_of_cover"], "forecast": forecast, "lots": self.lots.for_material(material_id)}

    def levels(self) -> list[dict]:
        forecasts = self.forecasts()
        return [{**(item := self._row(r)), "forecast": forecasts[item["id"]]} for r in self.materials.all_levels()]

    def forecasts(self) -> dict[int, dict]:
        stats = self.materials.consumption_stats(utcnow() - timedelta(days=FORECAST_WINDOW_DAYS))
        return {
            r.RawMaterial.id: self._forecast(float(r.usable), r.RawMaterial.unit, stats.get(r.RawMaterial.id))
            for r in self.materials.all_levels()
        }

    def forecast(self, material_id: int) -> dict:
        row = self.materials.level(material_id)
        stats = self.materials.consumption_stats(utcnow() - timedelta(days=FORECAST_WINDOW_DAYS), material_id)
        return self._forecast(float(row.usable), row.RawMaterial.unit, stats.get(material_id))

    @staticmethod
    def _forecast(usable: float, unit: str, stats) -> dict:
        """Average-consumption projection. Returns no figure when the history is too short."""
        consumed, count, first = stats or (0.0, 0, None)
        history_days = (utcnow() - first).days if first else 0
        if count < FORECAST_MIN_MOVEMENTS or history_days < FORECAST_MIN_HISTORY_DAYS:
            return {
                "available": False, "average_daily": None, "days_of_cover": None, "projected_stockout": None,
                "basis": f"Not enough history: {count} consumption movements over {history_days} days "
                         f"(needs {FORECAST_MIN_MOVEMENTS} over {FORECAST_MIN_HISTORY_DAYS}).",
            }
        daily = consumed / FORECAST_WINDOW_DAYS
        cover = int(usable / daily)
        return {
            "available": True, "average_daily": round(daily, 3), "days_of_cover": cover,
            "projected_stockout": today() + timedelta(days=cover),
            "basis": f"{consumed:.1f} {unit} consumed in {count} movements over the last {FORECAST_WINDOW_DAYS} days, "
                     f"about {daily:.2f} {unit} per day. Assumes the same pace and no new delivery.",
        }

    def alerts(self) -> dict:
        levels = self.levels()
        return {
            "low_stock": sorted(
                (m for m in levels if m["usable"] < m["min_stock"]), key=lambda m: m["usable"] / (m["min_stock"] or 1)
            ),
            "expiring": self.lots.expiring(EXPIRY_WARNING_DAYS),
            "expired": self.lots.expired(),
            "overdue_deliveries": self.lots.overdue_deliveries(),
        }

    # ---- writes ----
    def create_material(self, data: MaterialCreate, user: User) -> dict:
        if self.materials.exists(RawMaterial.sku == data.sku):
            raise Conflict(f"SKU {data.sku} already exists.")
        if data.supplier_id:
            self.suppliers.get(data.supplier_id)
        material = self.materials.add(RawMaterial(**data.model_dump()))
        activity.log(self.db, user, "created", "material", material.id, f"Added raw material {material.name} ({material.sku})")
        self.db.commit()
        return self.material_detail(material.id)

    def update_material(self, material_id: int, data: MaterialUpdate, user: User) -> dict:
        material = self.materials.get(material_id)
        if data.supplier_id:
            self.suppliers.get(data.supplier_id)
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(material, key, value)
        activity.log(self.db, user, "updated", "material", material.id, f"Updated raw material {material.name}")
        self.db.commit()
        return self.material_detail(material_id)

    def _move(self, lot: MaterialLot, kind: MovementType, delta: float, user: User | None, note: str = "", batch_id: int | None = None):
        remaining = round(lot.quantity_remaining + delta, 3)
        if remaining < 0:
            raise RuleViolation(f"Lot {lot.lot_number} only has {lot.quantity_remaining:g} left.")
        lot.quantity_remaining = remaining
        self.db.add(
            StockMovement(
                material_id=lot.material_id, lot_id=lot.id, batch_id=batch_id, user_id=user.id if user else None,
                movement_type=kind, quantity=round(delta, 3), note=note, occurred_at=utcnow(),
            )
        )

    def register_movement(self, data: MovementCreate, user: User) -> dict:
        lot = self.lots.get(data.lot_id, lock=True)
        if lot.status == LotStatus.EXPECTED:
            raise RuleViolation("This lot is not delivered yet. Register the delivery first.")
        delta = data.quantity if data.movement_type == MovementType.ADJUSTMENT else -abs(data.quantity)
        self._move(lot, data.movement_type, delta, user, data.note)
        material = lot.material
        activity.log(
            self.db, user, "stock_movement", "material", material.id,
            f"{data.movement_type.value.capitalize()} of {delta:+g} {material.unit} on {material.name}, lot {lot.lot_number}",
        )
        self.db.commit()
        return self.material_detail(material.id)

    def receive(self, material_id: int, data: ReceiptCreate, user: User) -> dict:
        """Receives an expected lot, or records a new one."""
        material = self.materials.get(material_id)
        if material.is_utility:
            raise RuleViolation(f"{material.name} is produced on site and is not stocked.")
        if data.expiry_date and data.expiry_date <= today():
            raise RuleViolation("The expiry date must be in the future.")
        if data.lot_id:
            lot = self.lots.get(data.lot_id, lock=True)
            if lot.material_id != material_id or lot.status != LotStatus.EXPECTED:
                raise RuleViolation("This lot is not an expected delivery for this material.")
            lot.received_date = today()
            lot.expiry_date = data.expiry_date or lot.expiry_date
        else:
            if self.lots.exists(MaterialLot.lot_number == data.lot_number):
                raise Conflict(f"Lot {data.lot_number} already exists.")
            lot = MaterialLot(
                lot_number=data.lot_number, material_id=material_id, supplier_id=data.supplier_id or material.supplier_id,
                quantity_ordered=data.quantity, quantity_remaining=0, expected_date=today(), received_date=today(),
                expiry_date=data.expiry_date, status=LotStatus.RELEASED,
            )
        lot.certificate_ref = data.certificate_ref or lot.certificate_ref or ""
        lot.status = LotStatus.QUARANTINE if data.quarantine else LotStatus.RELEASED
        self.lots.add(lot)
        self._move(lot, MovementType.RECEIPT, data.quantity, user, data.note or "Goods receipt")
        activity.log(
            self.db, user, "received", "material", material.id,
            f"Received {data.quantity:g} {material.unit} of {material.name}, lot {lot.lot_number}",
        )
        self.db.commit()
        return self.material_detail(material_id)

    def set_lot_status(self, lot_id: int, status: LotStatus, user: User) -> dict:
        lot = self.lots.get(lot_id, lock=True)
        if LotStatus.EXPECTED in (lot.status, status):
            raise RuleViolation("Use the goods receipt to change an expected delivery.")
        lot.status = status
        activity.log(self.db, user, "lot_status", "material", lot.material_id, f"Lot {lot.lot_number} set to {status.value}")
        self.db.commit()
        return self.material_detail(lot.material_id)

    def order(self, supplier_id: int, lines: list[dict], expected: date, user: User) -> list[str]:
        """Records expected deliveries. Nothing is sent to the supplier."""
        supplier, numbers = self.suppliers.get(supplier_id), []
        for line in lines:
            material = self.materials.get(line["material_id"])
            number = self.lots.next_number(MaterialLot.lot_number, f"{material.sku.removeprefix('RM-')}-CMD-", 2)
            self.lots.add(MaterialLot(
                lot_number=number, material_id=material.id, supplier_id=supplier.id, status=LotStatus.EXPECTED,
                quantity_ordered=line["quantity"], quantity_remaining=0, expected_date=expected,
            ))
            activity.log(self.db, user, "ordered", "material", material.id, f"Expected delivery {number} recorded: {line['quantity']:g} {material.unit} from {supplier.name}")
            numbers.append(number)
        self.db.commit()
        return numbers

    def discard(self, lot_id: int, user: User) -> None:
        """Rejects an expired lot and takes what is left out of stock, in one transaction."""
        lot = self.lots.get(lot_id, lock=True)
        if lot.status == LotStatus.EXPECTED or not lot.expiry_date or lot.expiry_date >= today() or lot.quantity_remaining <= 0:
            raise RuleViolation("Only an expired lot with stock left can be discarded.")
        quantity, lot.status = lot.quantity_remaining, LotStatus.REJECTED
        self._move(lot, MovementType.SCRAP, -quantity, user, tr("Expired lot"))
        activity.log(self.db, user, "discarded", "material", lot.material_id, f"Expired lot {lot.lot_number} discarded: {quantity:g} {lot.material.unit}")
        self.db.commit()

    def shortages(self, needs: dict[int, float]) -> list[dict]:
        """Materials whose usable stock does not cover the needs (material id -> quantity)."""
        missing = []
        for material_id, needed in needs.items():
            available = sum(lot.quantity_remaining for lot in self.lots.usable_first_expired(material_id))
            if available + 1e-6 < needed:
                m = self.materials.get(material_id)
                missing.append({
                    "material_id": m.id, "sku": m.sku, "name": m.name, "unit": m.unit,
                    "needed": round(needed, 3), "available": round(available, 3),
                })
        return missing

    def consume_fefo(self, material_id: int, needed: float, user: User | None, batch_id: int, note: str) -> list[tuple[MaterialLot, float]]:
        """Takes the quantity from the lots that expire first. The caller owns the transaction."""
        used = []
        for lot in self.lots.usable_first_expired(material_id, lock=True):
            take = round(min(needed, lot.quantity_remaining), 3)
            if take <= 0:
                continue
            self._move(lot, MovementType.CONSUMPTION, -take, user, note, batch_id)
            used.append((lot, take))
            needed = round(needed - take, 3)
            if needed <= 0:
                return used
        raise RuleViolation(f"Not enough usable stock of {self.materials.get(material_id).name}.")
