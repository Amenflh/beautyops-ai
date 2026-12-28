"""Simulated Odoo. No network call is made, and every result says so.

It answers with records shaped like Odoo's, built from the local data plus a few remote changes, so the
synchronisation code runs for real.
"""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.integrations.odoo.base import ConnectionInfo, check_writable
from app.models import MaterialLot, Product, ProductionBatch, Supplier

NEW_PARTNER = {"id": 590, "name": "Cap Bon Aromatics", "ref": "SUP-09", "email": "sales@capbon.example", "phone": "+000 55 01 09 63", "city": "Kelibia", "country_id": [224, "Tunisia"]}
NEW_PRODUCT = {"id": 990, "name": "Aloe Calm Mist", "default_code": "SK-107", "categ_id": [12, "All / Skincare"], "weight": 0.1}
CHANGED_PHONE = {"SUP-03": "+000 55 01 03 99"}


class DemoOdooAdapter:
    mode = "demo"
    _fields = {
        "res.partner": {"name", "ref", "email", "phone", "city", "country_id", "supplier_rank"},
        "product.template": {"name", "default_code", "categ_id", "weight", "sale_ok"},
        "product.product": set(), "stock.quant": set(), "stock.lot": set(), "mrp.production": set(), "purchase.order": set(),
    }

    def __init__(self, db: Session):
        self.db = db

    def test_connection(self) -> ConnectionInfo:
        return ConnectionInfo(True, "Demo mode: simulated connection, no Odoo server was contacted.", "demo", "simulated")

    def fields(self, model):
        return self._fields.get(model)

    def search_read(self, model, domain, fields, limit=500):
        if model == "res.partner":
            rows = [
                {"id": s.odoo_id, "name": s.name, "ref": s.code, "email": s.email, "phone": CHANGED_PHONE.get(s.code, s.phone), "city": s.city, "country_id": [1, s.country]}
                for s in self.db.scalars(select(Supplier).where(Supplier.odoo_id.is_not(None)))
            ]
            return rows if any(r["ref"] == NEW_PARTNER["ref"] for r in rows) else [*rows, NEW_PARTNER]
        if model == "product.template":
            rows = [
                {"id": p.odoo_id, "name": p.name, "default_code": p.reference, "categ_id": [1, f"All / {p.category.value.capitalize()}"], "weight": p.unit_size_g / 1000}
                for p in self.db.scalars(select(Product).where(Product.odoo_id.is_not(None)))
            ]
            return rows if any(r["default_code"] == NEW_PRODUCT["default_code"] for r in rows) else [*rows, NEW_PRODUCT]
        return []

    def search_count(self, model):
        table = {"product.product": Product, "stock.quant": MaterialLot, "stock.lot": MaterialLot, "mrp.production": ProductionBatch}.get(model)
        return self.db.scalar(select(func.count()).select_from(table)) if table else 0

    def create(self, model, values):
        check_writable(model)
        return 2000 + (self.db.scalar(select(func.max(Product.id))) or 0)

    def write(self, model, record_id, values):
        check_writable(model)
