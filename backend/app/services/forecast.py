"""Forecasts built from the records: production volume, stock per material, end date of open batches.

Three simple methods compete on the past and the most accurate one is used, so the page can show
how wrong the forecast usually is. Nothing here calls a language model.
"""
from collections import defaultdict
from collections.abc import Callable
from datetime import UTC, date, datetime, time, timedelta
from math import ceil
from statistics import median

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import today
from app.core.enums import BatchStatus, LotStatus, StepStatus
from app.core.i18n import short_date
from app.models import MaterialLot, ProductionBatch, ProductionStep
from app.repositories.inventory import usable_lot
from app.services.analytics import AnalyticsService
from app.services.production import ProductionService

BLOCK = 28  # four whole weeks: every period has the same number of working days
HISTORY_BLOCKS = 12
TESTED = 5  # last periods predicted again from what came before them
FUTURE_BLOCKS = 3
COVER_DAYS = 45  # an order must last until this many days after its arrival
S = BatchStatus


# ---- the three methods ----
def average(values: list[float], ahead: int = 1) -> float:
    recent = values[-3:]
    return sum(recent) / len(recent)


def smoothing(values: list[float], ahead: int = 1, alpha: float = 0.4) -> float:
    level = values[0]
    for v in values[1:]:
        level = alpha * v + (1 - alpha) * level
    return level


def trend(values: list[float], ahead: int = 1) -> float:
    n = len(values)
    mean_x, mean_y = (n - 1) / 2, sum(values) / n
    slope = sum((x - mean_x) * (y - mean_y) for x, y in enumerate(values)) / sum((x - mean_x) ** 2 for x in range(n))
    return max(mean_y + slope * (n - 1 + ahead - mean_x), 0)


METHODS: dict[str, Callable[..., float]] = {"average": average, "smoothing": smoothing, "trend": trend}


def test_error(method: Callable[..., float], values: list[float], tested: int = TESTED) -> float:
    """Mean absolute error when each of the last periods is predicted from the periods before it."""
    points = range(len(values) - tested, len(values))
    return sum(abs(method(values[:i]) - values[i]) for i in points) / tested


test_error.__test__ = False  # not a pytest function


def project_stock(lots: list[tuple[date | None, float]], receipts: dict[date, float], needs: dict[date, float], start: date, days: int) -> dict:
    """Day by day: deliveries come in, expired lots go out, needs take the lot that expires first."""
    stock = sorted(([expiry or date.max, quantity] for expiry, quantity in lots), key=lambda x: x[0])
    levels, wasted, missing, first_missing = [], 0.0, 0.0, None
    for offset in range(days + 1):
        day = start + timedelta(days=offset)
        if arriving := receipts.get(day):
            stock.append([date.max, arriving])
        wasted += sum(q for expiry, q in stock if expiry < day)
        stock = [x for x in stock if x[0] >= day]
        need = needs.get(day, 0.0)
        for lot in stock:
            taken = min(lot[1], need)
            lot[1] -= taken
            need -= taken
        if need > 1e-6:
            missing += need
            first_missing = first_missing or day
        levels.append(round(sum(q for _, q in stock), 3))
    return {"levels": levels, "wasted": round(wasted, 3), "missing": round(missing, 3), "stockout": first_missing}


class ForecastService:
    def __init__(self, db: Session):
        self.db = db
        self.production = ProductionService(db)
        self.inventory = self.production.inventory

    def overview(self, days: int = 30, demand: int = 100, delay: int = 7) -> dict:
        """demand: percentage of the usual pace. delay: days added to every expected delivery."""
        volume, batches = self.volume(demand), self.batches()
        materials = self.materials(days, demand, delay)
        running = [b for b in batches if b["status"] != S.DRAFT.value]
        soon = today() + timedelta(days=BLOCK)
        planned = sum(b["expected_units"] for b in batches if b["predicted_end"] <= soon)
        next_units = volume["points"][HISTORY_BLOCKS]["forecast"]
        orders = [m for m in materials if m["order"]]
        return {
            "days": days, "demand": demand, "delay": delay, "volume": volume, "batches": batches, "materials": materials,
            "kpis": {
                "next_units": next_units, "last_units": volume["points"][HISTORY_BLOCKS - 1]["units"], "planned_units": planned,
                "load_rate": round(planned * demand / next_units) if next_units else None,  # against the usual pace, whatever the scenario
                "on_time_rate": round(100 * sum(not b["predicted_late"] for b in running) / len(running)) if running else None,
                "late_batches": sum(b["predicted_late"] > 0 for b in running), "open_batches": len(running),
                "stockouts": sum(m["stockout"] is not None for m in materials), "materials": len(materials),
                "first_stockout": min((m["stockout"] for m in materials if m["stockout"]), default=None),
                "order_budget": round(sum(m["order"]["cost"] for m in orders)), "orders": len(orders),
                "waste_value": round(sum(m["wasted_value"] for m in materials)), "waste_lots": sum(m["wasted"] > 0 for m in materials),
                "error_rate": volume["error_rate"],
            },
        }

    # ---- production volume ----
    def volume(self, demand: int = 100) -> dict:
        end = today()
        starts = [end - timedelta(days=BLOCK * i - 1) for i in range(HISTORY_BLOCKS, 0, -1)]
        done = AnalyticsService(self.db).completed_frame(starts[0], end)
        units = [0.0] * HISTORY_BLOCKS
        for finished, quantity in zip(done["completed_at"], done["actual"], strict=True):
            units[min((finished.date() - starts[0]).days // BLOCK, HISTORY_BLOCKS - 1)] += quantity
        errors = {name: test_error(method, units) for name, method in METHODS.items()}
        best = min(errors, key=errors.get)
        error, level = errors[best], sum(units[-TESTED:]) / TESTED
        points = [{"start": s, "label": short_date(s, with_day=True), "units": round(u), "forecast": None, "low": None, "high": None} for s, u in zip(starts, units, strict=True)]
        for ahead in range(1, FUTURE_BLOCKS + 1):
            begin, value = end + timedelta(days=BLOCK * (ahead - 1) + 1), METHODS[best](units, ahead) * demand / 100
            points.append({"start": begin, "label": short_date(begin, with_day=True), "units": None, "forecast": round(value),
                           "low": round(max(value - error, 0)), "high": round(value + error)})
        return {"points": points, "method": best, "error": round(error), "error_rate": round(100 * error / level, 1) if level else None,
                "tested": TESTED, "block_days": BLOCK, "errors": {k: round(v) for k, v in errors.items()}}

    # ---- open batches ----
    def _remaining(self) -> tuple[dict[str, float], float, float]:
        """On released batches: usual days from the start of each step to the release, from the last step to the release, and yield.

        Medians, so that one long stop does not weigh on every other batch.
        """
        released = self.db.execute(select(ProductionBatch.id, ProductionBatch.completed_at, ProductionBatch.actual_quantity, ProductionBatch.planned_quantity)
                                   .where(ProductionBatch.status == S.COMPLETED, ProductionBatch.completed_at.is_not(None))).all()
        completed = {b.id: b.completed_at for b in released}
        spans, last = defaultdict(list), {}
        for batch_id, name, started, finished in self.db.execute(
                select(ProductionStep.batch_id, ProductionStep.name, ProductionStep.started_at, ProductionStep.completed_at)
                .where(ProductionStep.started_at.is_not(None), ProductionStep.completed_at.is_not(None))):
            if batch_id in completed:
                spans[name].append((completed[batch_id] - started).total_seconds() / 86400)
                last[batch_id] = max(last.get(batch_id, finished), finished)
        waits = [(completed[id_] - end).total_seconds() / 86400 for id_, end in last.items()]
        planned = sum(b.planned_quantity for b in released)
        return ({name: max(median(v), 0) for name, v in spans.items()}, max(median(waits), 0) if waits else 1.0,
                sum(b.actual_quantity or 0 for b in released) / planned if planned else 1.0)

    def batches(self) -> list[dict]:
        remaining, release, yield_rate = self._remaining()
        now, rows = datetime.combine(today(), time(8), UTC), []
        for b in self.production.batches.with_status(S.DRAFT, S.PLANNED, S.IN_PROGRESS, S.BLOCKED, S.QUALITY_CHECK):
            left = [s.name for s in sorted(b.steps, key=lambda s: s.sequence) if s.status != StepStatus.DONE]
            begin = now if b.started_at else max(now, datetime.combine(b.planned_start, time(8), UTC))
            days = remaining.get(left[0], release + len(left)) if left else release
            predicted = (begin + timedelta(days=days)).date()
            rows.append({
                "id": b.id, "batch_number": b.batch_number, "product": b.order.product.name, "status": b.status.value, "planned_start": b.planned_start,
                "planned_end": b.planned_end, "predicted_end": predicted, "predicted_late": max((predicted - b.planned_end).days, 0),
                "steps_left": len(left), "expected_units": round(b.planned_quantity * yield_rate),
                "uncertain": b.status == S.BLOCKED,  # the date supposes that the batch is released today
            })
        return sorted(rows, key=lambda r: (-r["predicted_late"], r["planned_end"]))

    # ---- raw materials ----
    def materials(self, days: int = 30, demand: int = 100, delay: int = 7) -> list[dict]:
        now, waiting = today(), self.production.needs_of_waiting_batches()
        lots, coming = defaultdict(list), defaultdict(list)
        for lot in self.db.scalars(select(MaterialLot).where(usable_lot(), MaterialLot.quantity_remaining > 0)):
            lots[lot.material_id].append((lot.expiry_date, lot.quantity_remaining))
        for lot in self.db.scalars(select(MaterialLot).where(MaterialLot.status == LotStatus.EXPECTED)):
            coming[lot.material_id].append(lot)
        planned_until = max([b.planned_start for group in waiting.values() for b, _ in group], default=now)
        rows = [self._material(m, lots[m["id"]], coming[m["id"]], waiting.get(m["id"], []), planned_until, days, demand, delay) for m in self.inventory.levels()]
        return sorted(rows, key=lambda r: (r["stockout"] or date.max, r["below_min"] or date.max, r["name"]))

    @staticmethod
    def _material(m: dict, lots, coming, waiting, planned_until: date, days: int, demand: int, delay: int) -> dict:
        now = today()
        pace = (m["forecast"]["average_daily"] or 0) * demand / 100
        lead = max(m["lead_time_days"] or 14, 1)
        needs, receipts, events = defaultdict(float), defaultdict(float), []
        for batch, quantity in waiting:
            day = max(batch.planned_start, now)
            needs[day] += quantity
            events.append({"day": day, "kind": "batch", "label": batch.batch_number, "quantity": -round(quantity, 3)})
        for lot in coming:
            day = max(lot.expected_date, now) + timedelta(days=delay)
            receipts[day] += lot.quantity_ordered
            events.append({"day": day, "kind": "delivery", "label": lot.lot_number, "quantity": lot.quantity_ordered})
        # Known batches first, then the usual pace: the same need is never counted twice.
        horizon = max(days, lead + COVER_DAYS)
        for offset in range(1, horizon + 1):
            if (day := now + timedelta(days=offset)) > planned_until:
                needs[day] += pace
        full = project_stock(lots, receipts, needs, now, horizon)
        levels = full["levels"][: days + 1]
        shown = project_stock(lots, receipts, needs, now, days)
        below = next((now + timedelta(days=i) for i, v in enumerate(levels) if v < m["min_stock"]), None)
        limit = now + timedelta(days=days)
        events += [{"day": expiry + timedelta(days=1), "kind": "expiry", "label": "", "quantity": 0} for expiry, _ in lots if expiry and expiry < limit]

        order = None
        # Order when the stock falls under its minimum before a new delivery could arrive, or within the period shown.
        if below:
            gap = sum(needs[now + timedelta(days=i)] for i in range(horizon + 1)) + m["min_stock"] - sum(q for _, q in lots) - sum(receipts.values()) + full["wasted"]
            if gap > 0:
                size = 1 if gap < 20 else 5
                quantity = ceil(gap / size) * size
                order = {"quantity": quantity, "cost": round(quantity * m["unit_cost"], 2), "before": max(below - timedelta(days=lead), now), "arrives": now + timedelta(days=lead)}
        return {
            "id": m["id"], "name": m["name"], "sku": m["sku"], "unit": m["unit"], "min_stock": m["min_stock"], "usable": m["usable"], "daily": round(pace, 3),
            "supplier_id": m["supplier_id"], "supplier_name": m["supplier_name"], "lead_time_days": lead, "levels": levels, "stockout": shown["stockout"], "missing": shown["missing"],
            "below_min": below, "wasted": shown["wasted"], "wasted_value": round(shown["wasted"] * m["unit_cost"], 2),
            "events": sorted((e for e in events if e["day"] <= limit), key=lambda e: e["day"]), "order": order, "enough_history": m["forecast"]["available"],
        }
