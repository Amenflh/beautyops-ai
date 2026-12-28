import re
from collections.abc import Callable
from datetime import datetime
from uuid import uuid4

from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.db import utcnow
from app.core.enums import DevelopmentStage, ProductCategory, ProductStatus, SyncStatus
from app.core.errors import AppError, RuleViolation
from app.core.security import decrypt_secret, encrypt_secret
from app.integrations.odoo.base import OdooAdapter
from app.integrations.odoo.demo import DemoOdooAdapter
from app.integrations.odoo.rpc import OdooRpcAdapter
from app.models import OdooSettings, OdooSyncLog, Product, RawMaterial, Supplier, User
from app.schemas.system import OdooSettingsUpdate
from app.services import activity

# Read and counted, but left in Odoo: this application keeps its own stock ledger and batch history.
READ_ONLY_MODELS = ("product.product", "stock.quant", "stock.lot", "mrp.production", "purchase.order", "quality.check")


class OdooService:
    def __init__(self, db: Session, adapter: OdooAdapter | None = None):
        self.db, self._adapter = db, adapter

    # ---- configuration ----
    def settings(self) -> OdooSettings:
        row = self.db.get(OdooSettings, 1)
        if row is None:
            env = get_settings()
            row = OdooSettings(id=1, mode=env.odoo_mode, url=env.odoo_url, database=env.odoo_db, username=env.odoo_username)
            self.db.add(row)
            self.db.commit()
        return row

    def _secret(self, row: OdooSettings) -> str:
        return (decrypt_secret(row.encrypted_secret) if row.encrypted_secret else None) or get_settings().odoo_api_key

    def settings_out(self) -> dict:
        row = self.settings()
        last = self.db.scalar(select(OdooSyncLog.finished_at).where(OdooSyncLog.mode == row.mode).order_by(OdooSyncLog.finished_at.desc()).limit(1))
        return {**{f: getattr(row, f) for f in ("mode", "url", "database", "username", "last_test_at", "last_test_ok", "last_test_message")},
                "has_secret": bool(self._secret(row)), "last_sync_at": last}

    def update_settings(self, data: OdooSettingsUpdate, user: User) -> dict:
        row = self.settings()
        if data.mode != row.mode:  # record ids of one server mean nothing on another
            self._forget_links()
        elif (data.url, data.database) != (row.url, row.database) and data.mode == "odoo":
            self._forget_links()
        row.mode, row.url, row.database, row.username = data.mode, data.url.rstrip("/"), data.database, data.username
        if data.secret:
            row.encrypted_secret = encrypt_secret(data.secret)
        row.last_test_at = row.last_test_ok = None
        row.last_test_message = ""
        activity.log(self.db, user, "updated", "odoo", None, f"Odoo settings updated ({data.mode} mode)")
        self.db.commit()
        return self.settings_out()

    def _forget_links(self) -> None:
        for model in (Supplier, Product, RawMaterial):
            self.db.execute(update(model).values(odoo_id=None))

    @property
    def adapter(self) -> OdooAdapter:
        if self._adapter is None:
            row = self.settings()
            self._adapter = DemoOdooAdapter(self.db) if row.mode == "demo" else OdooRpcAdapter(row.url, row.database, row.username, self._secret(row))
        return self._adapter

    def test_connection(self, user: User) -> dict:
        info, row = self.adapter.test_connection(), self.settings()
        row.last_test_at, row.last_test_ok, row.last_test_message = utcnow(), info.ok, info.message
        activity.log(self.db, user, "tested", "odoo", None, f"Odoo connection test: {info.message}")
        self.db.commit()
        return {"ok": info.ok, "message": info.message, "version": info.version, "protocol": info.protocol, "mode": self.adapter.mode}

    # ---- synchronisation ----
    def logs(self, limit: int = 60) -> list[OdooSyncLog]:
        return list(self.db.scalars(select(OdooSyncLog).options(joinedload(OdooSyncLog.triggered_by)).order_by(OdooSyncLog.started_at.desc(), OdooSyncLog.id.desc()).limit(limit)))

    def sync(self, user: User) -> dict:
        """Imports suppliers and products, then counts the read-only models. One log line per model."""
        info = self.adapter.test_connection()
        run_id = str(uuid4())
        if not info.ok:
            self._log(run_id, "connection", "pull", SyncStatus.FAILED, user, utcnow(), message=info.message)
            self.db.commit()
            return self._summary(run_id)
        for model, importer in (("res.partner", self._import_suppliers), ("product.template", self._import_products)):
            self._run(run_id, model, importer, user)
        for model in READ_ONLY_MODELS:
            self._run(run_id, model, None, user)
        activity.log(self.db, user, "synchronised", "odoo", None, f"Odoo synchronisation ({self.adapter.mode} mode)")
        self.db.commit()
        return self._summary(run_id)

    def _summary(self, run_id: str) -> dict:
        logs = list(self.db.scalars(select(OdooSyncLog).where(OdooSyncLog.run_id == run_id).order_by(OdooSyncLog.id)))
        return {"run_id": run_id, "mode": self.adapter.mode, "logs": logs, "ok": all(x.status != SyncStatus.FAILED for x in logs),
                "created": sum(x.records_created for x in logs), "updated": sum(x.records_updated for x in logs)}

    def _log(self, run_id, model, direction, status, user, started: datetime, read=0, created=0, updated=0, message="") -> None:
        if self.adapter.mode == "demo":
            message = f"Simulated: {message or 'no Odoo server was contacted.'}"
        self.db.add(OdooSyncLog(run_id=run_id, mode=self.adapter.mode, model=model, direction=direction, status=status, records_read=read, records_created=created,
                                records_updated=updated, message=message[:500], started_at=started, finished_at=utcnow(), triggered_by_id=user.id))

    def _run(self, run_id: str, model: str, importer: Callable | None, user: User) -> None:
        started = utcnow()
        try:
            available = self.adapter.fields(model)
            if available is None:
                self._log(run_id, model, "pull", SyncStatus.PARTIAL, user, started, message="Model not installed or not readable: skipped.")
                return
            if importer is None:
                self._log(run_id, model, "pull", SyncStatus.SUCCESS, user, started, read=self.adapter.search_count(model), message="Counted only, records stay in Odoo.")
                return
            with self.db.begin_nested():  # a failure on one model does not undo the others
                read, created, updated, skipped, other = importer(available)
            self._log(run_id, model, "pull", SyncStatus.PARTIAL if skipped else SyncStatus.SUCCESS, user, started, read, created, updated,
                      " ".join(text for n, text in ((other, f"{other} products outside the cosmetics families were ignored."), (skipped, f"{skipped} records without a reference were skipped.")) if n))
        except AppError as error:
            self._log(run_id, model, "pull", SyncStatus.FAILED, user, started, message=error.message)

    @staticmethod
    def _apply(obj, values: dict) -> bool:
        """True when something changed. Empty Odoo values (False) never erase local data."""
        changes = {k: v for k, v in values.items() if v and getattr(obj, k) != v}
        for key, value in changes.items():
            setattr(obj, key, value)
        return bool(changes)

    def _import_suppliers(self, available: set[str]) -> tuple[int, int, int, int, int]:
        """Updates known suppliers and creates the new ones that carry a reference in Odoo. A contact without one may have nothing to do with cosmetics."""
        wanted = [f for f in ("name", "ref", "email", "phone", "city", "country_id") if f in available]
        # supplier_rank only exists when an accounting or purchase module is installed
        domain = [["supplier_rank", ">", 0]] if "supplier_rank" in available else [["is_company", "=", True]]
        rows, created, updated, skipped = self.adapter.search_read("res.partner", domain, wanted), 0, 0, 0
        for row in rows:
            code = re.sub(r"[^A-Z0-9-]", "-", str(row.get("ref") or "").upper())[:32]
            values = {"name": row["name"][:160], "email": row.get("email"), "phone": row.get("phone"), "city": row.get("city"),
                      "country": (row.get("country_id") or [0, ""])[1], "odoo_id": row["id"]}
            supplier = self.db.scalar(select(Supplier).where(Supplier.odoo_id == row["id"])) or (self.db.scalar(select(Supplier).where(Supplier.code == code)) if code else None)
            if supplier is None and not code:
                skipped += 1
            elif supplier is None:
                self.db.add(Supplier(code=code, **{k: v or "" for k, v in values.items()}))
                created += 1
            else:
                updated += self._apply(supplier, values)
        return len(rows), created, updated, skipped, 0

    def _import_products(self, available: set[str]) -> tuple[int, int, int, int, int]:
        """Links known products and creates the new ones whose Odoo category names one of our families. Names are managed here, so a link never renames a product."""
        wanted = [f for f in ("name", "default_code", "categ_id", "weight") if f in available]
        rows = self.adapter.search_read("product.template", [["sale_ok", "=", True]], wanted)
        created = updated = skipped = other = 0
        for row in rows:
            code = row.get("default_code")
            product = self.db.scalar(select(Product).where(Product.odoo_id == row["id"]))
            if product is None and code:
                product = self.db.scalar(select(Product).where(Product.reference == code[:32]))
            if product is not None:
                updated += self._apply(product, {"odoo_id": row["id"]})
                continue
            label = (row.get("categ_id") or [0, ""])[1].lower()
            category = next((c for c in ProductCategory if c.value in label), None)
            if category is None:
                other += 1  # Odoo also holds furniture, services, spare parts
            elif code:
                self.db.add(Product(reference=code[:32], name=row["name"][:160], category=category, status=ProductStatus.DEVELOPMENT, development_stage=DevelopmentStage.BRIEF,
                                    unit_size_g=round((row.get("weight") or 0) * 1000, 3) or 50, description="Imported from Odoo. Check the unit size.", odoo_id=row["id"]))
                created += 1
            else:
                skipped += 1  # no internal reference: nothing safe to match on
        return len(rows), created, updated, skipped, other

    def push_product(self, product_id: int, user: User) -> dict:
        """The only write to Odoo. A signed-in user asks for it explicitly, never the AI."""
        product = self.db.get(Product, product_id)
        if product is None:
            raise RuleViolation("This product does not exist.")
        started, run_id = utcnow(), str(uuid4())
        values = {"name": product.name, "default_code": product.reference, "weight": product.unit_size_g / 1000}
        info = self.adapter.test_connection()
        if not info.ok:
            raise RuleViolation(info.message)
        existing = [{"id": product.odoo_id}] if product.odoo_id else (
            self.adapter.search_read("product.template", [["default_code", "=", product.reference]], ["id"], 1) if self.adapter.mode == "odoo" else [])
        if existing:
            product.odoo_id = existing[0]["id"]
            self.adapter.write("product.template", product.odoo_id, values)
        else:
            product.odoo_id = self.adapter.create("product.template", values)
        self._log(run_id, "product.template", "push", SyncStatus.SUCCESS, user, started, 0, int(not existing), int(bool(existing)), f"{product.reference} sent to Odoo.")
        prefix = "Simulated sending of" if self.adapter.mode == "demo" else "Sent"
        activity.log(self.db, user, "pushed", "product", product.id, f"{prefix} {product.name} to Odoo")
        self.db.commit()
        return self._summary(run_id)
