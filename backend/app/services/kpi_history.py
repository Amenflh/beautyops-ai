"""Weekly history of the dashboard KPIs, rebuilt from dated records.

Nothing is stored for this: stock comes from the movements, batches and inspections from their own dates.
The last point is today, so it always equals the figure shown on the dashboard.
"""
from collections import defaultdict
from datetime import date, datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import today, utcnow
from app.core.enums import BatchStatus, InspectionStatus, LotStatus
from app.models import MaterialLot, ProductionBatch, QualityInspection, RawMaterial, StockMovement

WEEKS = 12


def _moment(day: date, now: datetime) -> datetime:
    return now if day >= now.date() else datetime.combine(day, time.max, now.tzinfo)


def kpi_history(db: Session, weeks: int = WEEKS) -> dict:
    now = utcnow()
    days = [today() - timedelta(days=7 * i) for i in range(weeks - 1, -1, -1)]
    history: dict[str, list] = defaultdict(list)

    batches = db.execute(select(ProductionBatch.status, ProductionBatch.started_at, ProductionBatch.completed_at, ProductionBatch.blocked_at, ProductionBatch.actual_quantity)).all()
    inspections = db.execute(select(QualityInspection.status, QualityInspection.inspected_at, QualityInspection.validated_at)
                             .where(QualityInspection.status != InspectionStatus.REQUIRES_REVIEW)).all()
    materials = {m.id: m for m in db.scalars(select(RawMaterial).where(RawMaterial.is_utility.is_(False)))}
    lots = {x.id: x for x in db.scalars(select(MaterialLot))}
    later: dict[int, list[tuple[datetime, float]]] = defaultdict(list)
    for lot_id, quantity, when in db.execute(select(StockMovement.lot_id, StockMovement.quantity, StockMovement.occurred_at).where(StockMovement.occurred_at > _moment(days[0], now))):
        later[lot_id].append((when, quantity))

    for day in days:
        moment = _moment(day, now)
        month = moment - timedelta(days=30)
        history["monthly_units"].append(sum(b.actual_quantity or 0 for b in batches if b.completed_at and month < b.completed_at <= moment))
        history["active_batches"].append(sum(
            1 for b in batches
            if b.started_at and b.started_at <= moment and (b.completed_at is None or b.completed_at > moment) and not (b.status == BatchStatus.BLOCKED and b.blocked_at and b.blocked_at <= moment)
        ))
        history["pending_checks"].append(sum(1 for i in inspections if i.inspected_at and i.inspected_at <= moment and (i.validated_at is None or i.validated_at > moment)))
        usable, value = dict.fromkeys(materials, 0.0), 0.0
        for lot in lots.values():
            if lot.material_id not in materials:
                continue
            quantity = lot.quantity_remaining - sum(q for when, q in later[lot.id] if when > moment)  # undo what happened after that day
            value += quantity * materials[lot.material_id].unit_cost
            if lot.status == LotStatus.RELEASED and (lot.expiry_date is None or lot.expiry_date >= day):
                usable[lot.material_id] += quantity
        history["stock_value"].append(round(value, 2))
        history["critical_stock"].append(sum(1 for id_, quantity in usable.items() if round(quantity, 3) < materials[id_].min_stock or quantity <= 0))
    return {"days": days, **history}
