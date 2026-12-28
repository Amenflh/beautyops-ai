from datetime import date, datetime, timedelta

from sqlalchemy import Select, and_, case, func, or_, select
from sqlalchemy.orm import joinedload

from app.core.db import today
from app.core.enums import LotStatus, MovementType
from app.models import BatchMaterial, MaterialLot, ProductionBatch, ProductionOrder, RawMaterial, StockMovement, Supplier
from app.repositories.base import PageParams, Repository, contains

EXPIRY_WARNING_DAYS = 30


def usable_lot(on: date | None = None):
    """A lot production may use: released and not past its expiry date."""
    return and_(
        MaterialLot.status == LotStatus.RELEASED,
        or_(MaterialLot.expiry_date.is_(None), MaterialLot.expiry_date >= (on or today())),
    )


class MaterialRepository(Repository[RawMaterial]):
    model = RawMaterial
    label = "Raw material"
    default_sort = "name"

    def __init__(self, db):
        super().__init__(db)
        now = today()
        in_stock = MaterialLot.quantity_remaining > 0
        expired = and_(MaterialLot.expiry_date < now, in_stock, MaterialLot.status != LotStatus.EXPECTED)

        def total(condition):
            return func.coalesce(func.sum(case((condition, MaterialLot.quantity_remaining), else_=0)), 0)

        self.levels = (
            select(
                MaterialLot.material_id,
                total(usable_lot(now)).label("usable"),
                func.sum(MaterialLot.quantity_remaining).label("on_hand"),
                total(expired).label("expired"),
                func.min(case((and_(usable_lot(now), in_stock), MaterialLot.expiry_date))).label("next_expiry"),
                func.count(case((and_(usable_lot(now), in_stock), 1))).label("open_lots"),
            )
            .group_by(MaterialLot.material_id)
            .subquery()
        )
        self.usable = func.coalesce(self.levels.c.usable, 0)
        self.on_hand = func.coalesce(self.levels.c.on_hand, 0)
        self.state = case(
            (self.usable <= 0, "out"),
            (self.usable < RawMaterial.min_stock, "low"),
            else_="ok",
        )
        self.sortable = {
            "name": RawMaterial.name,
            "sku": RawMaterial.sku,
            "category": RawMaterial.category,
            "usable": self.usable,
            "min_stock": RawMaterial.min_stock,
            "next_expiry": self.levels.c.next_expiry,
            "stock_value": self.on_hand * RawMaterial.unit_cost,
            "coverage": self.usable / func.nullif(RawMaterial.min_stock, 0),
        }

    def with_levels(self) -> Select:
        return (
            select(
                RawMaterial,
                self.usable.label("usable"),
                self.on_hand.label("on_hand"),
                func.coalesce(self.levels.c.expired, 0).label("expired"),
                self.levels.c.next_expiry,
                func.coalesce(self.levels.c.open_lots, 0).label("open_lots"),
                self.state.label("state"),
            )
            .outerjoin(self.levels, self.levels.c.material_id == RawMaterial.id)
            .where(RawMaterial.is_utility.is_(False))
            .options(joinedload(RawMaterial.supplier))
        )

    def search(
        self,
        params: PageParams,
        *,
        q: str | None = None,
        category: str | None = None,
        supplier_id: int | None = None,
        state: str | None = None,
    ):
        stmt = self.with_levels()
        if q:
            lot_match = select(MaterialLot.material_id).where(contains(MaterialLot.lot_number, q))
            stmt = stmt.where(
                or_(
                    contains(RawMaterial.name, q),
                    contains(RawMaterial.inci_name, q),
                    contains(RawMaterial.sku, q),
                    RawMaterial.id.in_(lot_match),
                )
            )
        if category:
            stmt = stmt.where(RawMaterial.category == category)
        if supplier_id:
            stmt = stmt.where(RawMaterial.supplier_id == supplier_id)
        if state == "expiring":
            stmt = stmt.where(self.levels.c.next_expiry <= today() + timedelta(days=EXPIRY_WARNING_DAYS))
        elif state == "expired":
            stmt = stmt.where(self.levels.c.expired > 0)
        elif state == "low":  # an empty stock is also below the minimum
            stmt = stmt.where(self.usable < RawMaterial.min_stock)
        elif state:
            stmt = stmt.where(self.state == state)
        return self.paginate(stmt, params)

    def level(self, material_id: int):
        return self.db.execute(self.with_levels().where(RawMaterial.id == material_id)).unique().one_or_none()

    def all_levels(self):
        return self.db.execute(self.with_levels().order_by(RawMaterial.name)).unique().all()

    def categories(self) -> list[str]:
        stmt = select(RawMaterial.category).where(RawMaterial.is_utility.is_(False)).distinct().order_by(RawMaterial.category)
        return list(self.db.scalars(stmt))

    def consumption_stats(self, since: datetime, material_id: int | None = None) -> dict[int, tuple[float, int, datetime]]:
        """material id -> (quantity consumed, number of movements, first movement)."""
        stmt = (
            select(
                StockMovement.material_id,
                -func.sum(StockMovement.quantity),
                func.count(),
                func.min(StockMovement.occurred_at),
            )
            .where(StockMovement.movement_type == MovementType.CONSUMPTION, StockMovement.occurred_at >= since)
            .group_by(StockMovement.material_id)
        )
        if material_id:
            stmt = stmt.where(StockMovement.material_id == material_id)
        return {row[0]: (float(row[1]), row[2], row[3]) for row in self.db.execute(stmt)}


class LotRepository(Repository[MaterialLot]):
    model = MaterialLot
    label = "Lot"

    def for_material(self, material_id: int) -> list[MaterialLot]:
        stmt = (
            select(MaterialLot)
            .where(MaterialLot.material_id == material_id)
            .options(joinedload(MaterialLot.supplier))
            .order_by(MaterialLot.quantity_remaining.desc(), MaterialLot.expected_date.desc())
        )
        return list(self.db.scalars(stmt))

    def usable_first_expired(self, material_id: int, *, lock: bool = False) -> list[MaterialLot]:
        """FEFO order: the lot that expires first is used first."""
        stmt = (
            select(MaterialLot)
            .where(MaterialLot.material_id == material_id, usable_lot(), MaterialLot.quantity_remaining > 0)
            .order_by(MaterialLot.expiry_date.asc().nulls_last(), MaterialLot.id)
        )
        return list(self.db.scalars(stmt.with_for_update(of=MaterialLot) if lock else stmt))

    def _open(self, *where) -> list[MaterialLot]:
        stmt = (
            select(MaterialLot)
            .where(*where)
            .options(joinedload(MaterialLot.material), joinedload(MaterialLot.supplier))
            .order_by(MaterialLot.expiry_date.asc().nulls_last(), MaterialLot.expected_date)
        )
        return list(self.db.scalars(stmt))

    def expiring(self, days: int) -> list[MaterialLot]:
        return self._open(usable_lot(), MaterialLot.quantity_remaining > 0, MaterialLot.expiry_date <= today() + timedelta(days=days))

    def expired(self) -> list[MaterialLot]:
        return self._open(
            MaterialLot.status != LotStatus.EXPECTED, MaterialLot.quantity_remaining > 0, MaterialLot.expiry_date < today()
        )

    def overdue_deliveries(self) -> list[MaterialLot]:
        return self._open(MaterialLot.status == LotStatus.EXPECTED, MaterialLot.expected_date < today())

    def batches_using(self, lot_id: int) -> list[tuple[ProductionBatch, float]]:
        """Forward traceability: every batch made with this lot (recall scope)."""
        stmt = (
            select(ProductionBatch, BatchMaterial.quantity_consumed)
            .join(BatchMaterial, BatchMaterial.batch_id == ProductionBatch.id)
            .where(BatchMaterial.lot_id == lot_id, BatchMaterial.quantity_consumed > 0)
            .options(joinedload(ProductionBatch.order).joinedload(ProductionOrder.product))
            .order_by(ProductionBatch.planned_start.desc())
        )
        return [(b, q) for b, q in self.db.execute(stmt).unique()]


class MovementRepository(Repository[StockMovement]):
    model = StockMovement
    default_sort = "-occurred_at"
    sortable = {"occurred_at": StockMovement.occurred_at, "quantity": StockMovement.quantity}

    def for_material(self, material_id: int, params: PageParams):
        stmt = (
            select(StockMovement)
            .where(StockMovement.material_id == material_id)
            .options(joinedload(StockMovement.lot), joinedload(StockMovement.batch), joinedload(StockMovement.user))
        )
        rows, total = self.paginate(stmt, params)
        return [r[0] for r in rows], total


class SupplierRepository(Repository[Supplier]):
    model = Supplier
    label = "Supplier"
    default_sort = "name"
    sortable = {"name": Supplier.name, "code": Supplier.code}

    def deliveries(self, start: date, end: date) -> list[MaterialLot]:
        """Lots whose delivery was promised in the period, delivered or not."""
        stmt = (
            select(MaterialLot)
            .where(MaterialLot.supplier_id.is_not(None), MaterialLot.expected_date.between(start, end))
            .options(joinedload(MaterialLot.supplier), joinedload(MaterialLot.material))
            .order_by(MaterialLot.expected_date.desc())
        )
        return list(self.db.scalars(stmt))
