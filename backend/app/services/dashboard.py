from datetime import date, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.db import today, utcnow
from app.core.enums import BatchStatus, ProductStatus
from app.core.i18n import current_lang
from app.models import Product, ProductionBatch, RawMaterial, Supplier
from app.repositories.base import contains
from app.services import activity
from app.services.analytics import AnalyticsService
from app.services.inventory import InventoryService
from app.services.kpi_history import kpi_history
from app.services.production import ProductionService, batch_out
from app.services.quality import QualityService
from app.services.risks import operational_risks

S = BatchStatus


def overview(db: Session, start: date, end: date, category: str | None = None) -> dict:
    inventory, production, analytics = InventoryService(db), ProductionService(db), AnalyticsService(db)
    levels, quality, risks = inventory.levels(), QualityService(db).kpis(), operational_risks(db, current_lang())
    active = production.batches.with_status(S.IN_PROGRESS, S.QUALITY_CHECK)
    blocked = production.batches.with_status(S.BLOCKED)
    now = today()
    month = analytics.production_kpis(now - timedelta(days=29), now, category)
    before = analytics.production_kpis(now - timedelta(days=59), now - timedelta(days=30), category)
    products = dict(db.execute(select(Product.status, func.count()).group_by(Product.status)).all())
    out_or_low = [m for m in levels if m["state"] != "ok"]
    critical = [r for r in risks if r["severity"] == "critical"]
    upcoming = [
        b for b in production.batches.with_status(S.PLANNED, S.IN_PROGRESS, S.QUALITY_CHECK, S.BLOCKED)
        if b.planned_end <= now + timedelta(days=30) and (not category or b.order.product.category == category)
    ]
    return {
        "generated_at": utcnow(), "start": start, "end": end, "category": category,
        "kpis": {
            "total_products": sum(products.values()), "products_in_development": products.get(ProductStatus.DEVELOPMENT, 0),
            "active_batches": len(active), "blocked_batches": len(blocked),
            "stock_value": round(sum(m["stock_value"] for m in levels), 2),
            "expired_value": round(sum(m["expired"] * m["unit_cost"] for m in levels), 2),
            "pending_checks": quality["pending"], "requires_review": quality["requires_review"], "pass_rate": quality["pass_rate"],
            "critical_stock": len(out_or_low), "critical_risks": len(critical),
            "monthly_units": month["units"], "previous_monthly_units": before["units"], "monthly_batches": month["batches"],
        },
        "kpi_history": kpi_history(db),
        "production_volume": analytics.production_volume(start, end, category),
        "status_distribution": analytics.status_distribution(start, end, category),
        "consumption": analytics.consumption(start, end),
        "quality_results": analytics.quality_results(start, end, category),
        "non_conformities": analytics.non_conformities(start, end, category),
        "stock_levels": sorted(
            ({"id": m["id"], "name": m["name"], "unit": m["unit"], "usable": m["usable"], "min_stock": m["min_stock"], "state": m["state"],
              "ratio": round(100 * m["usable"] / m["min_stock"], 1) if m["min_stock"] else None,
              "days_of_cover": m["forecast"]["days_of_cover"]} for m in levels),
            key=lambda m: m["ratio"] if m["ratio"] is not None else 1e9,
        ),
        "risks": risks,
        "deadlines": [batch_out(b) for b in upcoming],
        "activities": activity.recent(db, 14),
    }


def search(db: Session, q: str, limit: int = 5) -> list[dict]:
    hits: list[dict] = []

    def find(stmt, build):
        hits.extend(build(o) for o in db.scalars(stmt.limit(limit)))

    find(select(ProductionBatch).where(contains(ProductionBatch.batch_number, q)).order_by(ProductionBatch.batch_number),
         lambda b: {"type": "batch", "title": b.batch_number, "subtitle": b.order.product.name, "href": f"/production/{b.id}"})
    find(select(RawMaterial).where(RawMaterial.is_utility.is_(False), or_(contains(RawMaterial.name, q), contains(RawMaterial.inci_name, q), contains(RawMaterial.sku, q))).order_by(func.length(RawMaterial.inci_name + RawMaterial.name)),  # the closest match first
         lambda m: {"type": "material", "title": m.name, "subtitle": f"{m.sku}, {m.inci_name}", "href": f"/inventory?material={m.id}"})
    find(select(Product).where(or_(contains(Product.name, q), contains(Product.reference, q), contains(Product.client_brand, q))).order_by(Product.name),
         lambda p: {"type": "product", "title": p.name, "subtitle": f"{p.reference}, {p.client_brand}", "href": f"/products/{p.id}"})
    find(select(Supplier).where(or_(contains(Supplier.name, q), contains(Supplier.code, q))).order_by(Supplier.name),
         lambda s: {"type": "supplier", "title": s.name, "subtitle": s.country, "href": f"/suppliers?supplier={s.id}"})
    return hits
