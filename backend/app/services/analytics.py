"""Period analytics. Rows come from the repositories, Pandas does the grouping."""
from datetime import UTC, date, datetime, time, timedelta

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import today
from app.core.enums import BatchStatus, InspectionStatus, MovementType, NCCategory, ProductCategory, Severity
from app.core.i18n import short_date
from app.models import Product, ProductionBatch, ProductionOrder, RawMaterial, StockMovement
from app.repositories.production import BatchRepository
from app.repositories.quality import InspectionRepository, NonConformityRepository
from app.services.production import days_late
from app.services.suppliers import SupplierService

CATEGORIES = [c.value for c in ProductCategory]


def day_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    return datetime.combine(start, time.min, UTC), datetime.combine(end, time.max, UTC)


class Buckets:
    """Weekly points for short periods, monthly points for long ones."""

    def __init__(self, start: date, end: date):
        self.freq = "W-SUN" if (end - start).days <= 92 else "M"
        self.index = pd.period_range(start, end, freq=self.freq)

    def of(self, dates: pd.Series) -> pd.Series:
        return pd.to_datetime(dates).dt.to_period(self.freq)

    def label(self, period: pd.Period) -> str:
        return short_date(period.start_time.date(), with_day=self.freq.startswith("W"))

    def rows(self, frame: pd.DataFrame) -> list[dict]:
        frame = frame.reindex(self.index).fillna(0).round(2)
        return [
            {"period": str(p.start_time.date()), "label": self.label(p), **{str(k): float(v) for k, v in row.items()}}
            for p, row in frame.iterrows()
        ]


class AnalyticsService:
    def __init__(self, db: Session):
        self.db = db
        self.batches = BatchRepository(db)

    # ---- frames ----
    def completed_frame(self, start: date, end: date, category: str | None = None) -> pd.DataFrame:
        low, high = day_bounds(start, end)
        stmt = (
            select(
                ProductionBatch.id, ProductionBatch.batch_number, ProductionBatch.completed_at, ProductionBatch.started_at,
                ProductionBatch.planned_end, ProductionBatch.planned_quantity, ProductionBatch.actual_quantity,
                Product.category, Product.name.label("product"),
            )
            .join(ProductionBatch.order).join(ProductionOrder.product)
            .where(ProductionBatch.status == BatchStatus.COMPLETED, ProductionBatch.completed_at.between(low, high))
        )
        if category:
            stmt = stmt.where(Product.category == category)
        columns = ["id", "batch_number", "completed_at", "started_at", "planned_end", "planned", "actual", "category", "product"]
        df = pd.DataFrame([tuple(r) for r in self.db.execute(stmt)], columns=columns)
        df["completed_at"] = pd.to_datetime(df["completed_at"], utc=True).dt.tz_localize(None)
        df["started_at"] = pd.to_datetime(df["started_at"], utc=True).dt.tz_localize(None)
        df["category"] = [getattr(c, "value", c) for c in df["category"]]
        df["on_time"] = df["completed_at"].dt.normalize() <= pd.to_datetime(df["planned_end"])
        df["cycle_days"] = (df["completed_at"] - df["started_at"]).dt.total_seconds() / 86400
        return df

    def consumption_frame(self, start: date, end: date) -> pd.DataFrame:
        low, high = day_bounds(start, end)
        stmt = (
            select(StockMovement.occurred_at, RawMaterial.name, -StockMovement.quantity, -StockMovement.quantity * RawMaterial.unit_cost)
            .join(StockMovement.material)
            .where(StockMovement.movement_type == MovementType.CONSUMPTION, StockMovement.occurred_at.between(low, high))
        )
        df = pd.DataFrame([(a, b, float(q), float(v)) for a, b, q, v in self.db.execute(stmt)], columns=["at", "material", "quantity", "value"])
        df["at"] = pd.to_datetime(df["at"], utc=True).dt.tz_localize(None)
        return df

    # ---- blocks shared by the dashboard and the analytics page ----
    def production_volume(self, start: date, end: date, category: str | None = None) -> list[dict]:
        buckets, df = Buckets(start, end), self.completed_frame(start, end, category)
        table = pd.DataFrame(0.0, index=buckets.index, columns=[*CATEGORIES, "units", "planned", "batches"])
        if not df.empty:
            df["bucket"] = buckets.of(df["completed_at"])
            by_category = df.pivot_table(index="bucket", columns="category", values="actual", aggfunc="sum")
            for c in by_category.columns:
                table[c] = by_category[c]
            grouped = df.groupby("bucket")
            table["units"], table["planned"], table["batches"] = grouped["actual"].sum(), grouped["planned"].sum(), grouped.size()
        return buckets.rows(table)

    def status_distribution(self, start: date, end: date, category: str | None = None) -> list[dict]:
        batches = self.batches.between(start, end, category)
        return [
            {"status": s.value, "count": sum(b.status == s for b in batches),
             "units": sum(b.planned_quantity for b in batches if b.status == s)}
            for s in BatchStatus
        ]

    def consumption(self, start: date, end: date, top: int = 5) -> dict:
        buckets, df = Buckets(start, end), self.consumption_frame(start, end)
        if df.empty:
            return {"series": [], "points": buckets.rows(pd.DataFrame(index=buckets.index)), "ranking": []}
        totals = df.groupby("material")[["quantity", "value"]].sum().sort_values("quantity", ascending=False)
        leaders = list(totals.index[:top])
        df["bucket"] = buckets.of(df["at"])
        df["group"] = df["material"].where(df["material"].isin(leaders), "Other")
        pivot = df.pivot_table(index="bucket", columns="group", values="quantity", aggfunc="sum")
        series = [*leaders, *(["Other"] if "Other" in pivot.columns else [])]
        return {
            "series": series, "points": buckets.rows(pivot[series]),
            "ranking": [{"material": m, "quantity": round(r.quantity, 1), "value": round(r.value, 2)} for m, r in totals.iterrows()],
        }

    def quality_results(self, start: date, end: date, category: str | None = None) -> list[dict]:
        buckets = Buckets(start, end)
        rows = InspectionRepository(self.db).between(*day_bounds(start, end), category)
        table = pd.DataFrame(0.0, index=buckets.index, columns=[s.value for s in InspectionStatus])
        if rows:
            df = pd.DataFrame({"at": [i.inspected_at.replace(tzinfo=None) for i in rows], "status": [i.status.value for i in rows]})
            counts = pd.crosstab(buckets.of(df["at"]), df["status"])
            for c in counts.columns:
                table[c] = counts[c]
        points = buckets.rows(table)
        for p in points:
            decided = p["passed"] + p["failed"]
            p["pass_rate"] = round(100 * p["passed"] / decided, 1) if decided else None
        return points

    def non_conformities(self, start: date, end: date, category: str | None = None) -> list[dict]:
        rows = NonConformityRepository(self.db).between(*day_bounds(start, end), category)
        table = [
            {"category": c.value, **{s.value: sum(n.category == c and n.severity == s for n in rows) for s in Severity},
             "total": sum(n.category == c for n in rows)}
            for c in NCCategory
        ]
        return sorted((r for r in table if r["total"]), key=lambda r: -r["total"])

    def delay_causes(self, start: date, end: date, category: str | None = None) -> list[dict]:
        """Late or blocked batches grouped by the cause entered by the team."""
        groups: dict[str, dict] = {}
        for b in self.batches.between(start, end, category):
            late = days_late(b)
            if b.status != BatchStatus.BLOCKED and not late:
                continue
            cause = b.delay_cause.value if b.delay_cause else "not_recorded"
            g = groups.setdefault(cause, {"cause": cause, "batches": 0, "days_lost": 0, "refs": []})
            g["batches"] += 1
            g["days_lost"] += late
            g["refs"].append({"id": b.id, "batch_number": b.batch_number, "days_late": late, "status": b.status.value})
        return sorted(groups.values(), key=lambda g: (-g["batches"], -g["days_lost"]))

    def production_kpis(self, start: date, end: date, category: str | None = None) -> dict:
        df = self.completed_frame(start, end, category)
        if df.empty:
            return {"units": 0, "batches": 0, "yield_rate": None, "on_time_rate": None, "cycle_days": None}
        return {
            "units": int(df["actual"].sum()), "batches": len(df),
            "yield_rate": round(100 * df["actual"].sum() / df["planned"].sum(), 1),
            "on_time_rate": round(100 * df["on_time"].mean(), 1), "cycle_days": round(df["cycle_days"].mean(), 1),
        }

    # ---- analytics page ----
    def overview(self, start: date, end: date, category: str | None = None) -> dict:
        length = end - start
        previous = (start - length - timedelta(days=1), start - timedelta(days=1))
        df = self.completed_frame(start, end, category)
        buckets, trends = Buckets(start, end), []
        table = pd.DataFrame(index=buckets.index, columns=["on_time_rate", "cycle_days", "yield_rate"], dtype=float)
        products = []
        if not df.empty:
            df["bucket"] = buckets.of(df["completed_at"])
            grouped = df.groupby("bucket")
            table["on_time_rate"] = grouped["on_time"].mean() * 100
            table["cycle_days"] = grouped["cycle_days"].mean()
            table["yield_rate"] = 100 * grouped["actual"].sum() / grouped["planned"].sum()
            per_product = df.groupby(["product", "category"]).agg(
                units=("actual", "sum"), planned=("planned", "sum"), batches=("id", "size"), on_time=("on_time", "mean")
            ).reset_index().sort_values("units", ascending=False)
            products = [
                {"product": r.product, "category": r.category, "units": int(r.units), "batches": int(r.batches),
                 "yield_rate": round(100 * r.units / r.planned, 1), "on_time_rate": round(100 * r.on_time, 1)}
                for r in per_product.itertuples()
            ]
        for p, row in table.iterrows():
            trends.append({"period": str(p.start_time.date()), "label": buckets.label(p),
                           **{k: None if pd.isna(v) else round(float(v), 1) for k, v in row.items()}})
        quality = self.quality_results(start, end, category)

        def pass_rate(rows: list[dict]) -> float | None:
            passed, decided = sum(q["passed"] for q in rows), sum(q["passed"] + q["failed"] for q in rows)
            return round(100 * passed / decided, 1) if decided else None

        return {
            "start": start, "end": end, "category": category,
            "kpis": {**self.production_kpis(start, end, category),
                     "pass_rate": pass_rate(quality)},
            "previous_kpis": {**self.production_kpis(*previous, category), "pass_rate": pass_rate(self.quality_results(*previous, category))},
            "production": self.production_volume(start, end, category), "trends": trends, "products": products,
            "consumption": self.consumption(start, end), "quality": quality,
            "non_conformities": self.non_conformities(start, end, category),
            "delay_causes": self.delay_causes(start, end, category),
            "suppliers": SupplierService(self.db).ranking(start, min(end, today())),
        }

    def export(self, dataset: str, start: date, end: date) -> str:
        """CSV text. Cells that a spreadsheet would run as a formula are neutralised."""
        if dataset == "production":
            df = self.completed_frame(start, end).drop(columns=["id"])
        elif dataset == "consumption":
            df = self.consumption_frame(start, end).rename(columns={"value": "value_tnd"})
        elif dataset == "quality":
            rows = InspectionRepository(self.db).between(*day_bounds(start, end))
            df = pd.DataFrame([{
                "reference": i.reference, "batch": i.batch.batch_number, "test": i.test_name, "measured": i.measured_value, "unit": i.unit,
                "min": i.expected_min, "max": i.expected_max, "status": i.status.value, "date": i.inspected_at.date(),
            } for i in rows])
        else:
            df = pd.DataFrame([{"supplier": s["name"], "country": s["country"], **s["performance"]}
                               for s in SupplierService(self.db).ranking(start, end)])
        for column in df.select_dtypes(include=["object", "string"]):
            df[column] = [("'" + v) if isinstance(v, str) and v[:1] in "=+-@\t\r" else v for v in df[column]]
        return df.to_csv(index=False)
