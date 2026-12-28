from typing import Literal

from fastapi import APIRouter
from sqlalchemy import select

from app.api.deps import CurrentUser, Db, Paging
from app.models import RawMaterial
from app.repositories.inventory import LotRepository, MaterialRepository, MovementRepository
from app.schemas.common import Page
from app.schemas.inventory import (
    InventoryAlerts, LotStatusUpdate, LotUsage, MaterialCreate, MaterialDetail, MaterialOut, MaterialUpdate, MovementCreate, MovementOut, ReceiptCreate,
    SupplierCreate, SupplierDetail, SupplierFields, SupplierOut,
)
from app.schemas.product import IngredientMaterial
from app.services.inventory import InventoryService
from app.services.suppliers import SupplierService

router = APIRouter(tags=["Inventory"])


@router.get("/inventory/materials")
def list_materials(db: Db, _: CurrentUser, paging: Paging, q: str | None = None, category: str | None = None, supplier_id: int | None = None,
                   state: Literal["ok", "low", "out", "expiring", "expired"] | None = None) -> Page[MaterialOut]:
    items, total = InventoryService(db).list_materials(paging, q=q, category=category, supplier_id=supplier_id, state=state)
    return Page(items=items, total=total, page=paging.page, size=paging.size)


@router.post("/inventory/materials", status_code=201)
def create_material(data: MaterialCreate, db: Db, user: CurrentUser) -> MaterialDetail:
    return InventoryService(db).create_material(data, user)


@router.get("/inventory/categories")
def list_categories(db: Db, _: CurrentUser) -> list[str]:
    return MaterialRepository(db).categories()


@router.get("/inventory/ingredients")
def list_ingredients(db: Db, _: CurrentUser) -> list[IngredientMaterial]:
    """Every material a formula can use, including purified water."""
    return list(db.scalars(select(RawMaterial).order_by(RawMaterial.name)))


@router.get("/inventory/alerts")
def alerts(db: Db, _: CurrentUser) -> InventoryAlerts:
    return InventoryService(db).alerts()


@router.get("/inventory/materials/{material_id}")
def get_material(material_id: int, db: Db, _: CurrentUser) -> MaterialDetail:
    return InventoryService(db).material_detail(material_id)


@router.patch("/inventory/materials/{material_id}")
def update_material(material_id: int, data: MaterialUpdate, db: Db, user: CurrentUser) -> MaterialDetail:
    return InventoryService(db).update_material(material_id, data, user)


@router.get("/inventory/materials/{material_id}/movements")
def list_movements(material_id: int, db: Db, _: CurrentUser, paging: Paging) -> Page[MovementOut]:
    items, total = MovementRepository(db).for_material(material_id, paging)
    return Page(items=items, total=total, page=paging.page, size=paging.size)


@router.post("/inventory/materials/{material_id}/receipts", status_code=201)
def receive_stock(material_id: int, data: ReceiptCreate, db: Db, user: CurrentUser) -> MaterialDetail:
    return InventoryService(db).receive(material_id, data, user)


@router.post("/inventory/movements", status_code=201)
def register_movement(data: MovementCreate, db: Db, user: CurrentUser) -> MaterialDetail:
    return InventoryService(db).register_movement(data, user)


@router.patch("/inventory/lots/{lot_id}")
def set_lot_status(lot_id: int, data: LotStatusUpdate, db: Db, user: CurrentUser) -> MaterialDetail:
    return InventoryService(db).set_lot_status(lot_id, data.status, user)


@router.get("/inventory/lots/{lot_id}/usage")
def lot_usage(lot_id: int, db: Db, _: CurrentUser) -> list[LotUsage]:
    """Forward traceability: the production batches made with this lot."""
    return [LotUsage(batch_id=b.id, batch_number=b.batch_number, product_name=b.order.product.name, status=b.status.value, quantity_consumed=q)
            for b, q in LotRepository(db).batches_using(lot_id)]


@router.get("/suppliers", tags=["Suppliers"])
def list_suppliers(db: Db, _: CurrentUser, paging: Paging, q: str | None = None) -> Page[SupplierOut]:
    items, total = SupplierService(db).list_suppliers(paging, q)
    return Page(items=items, total=total, page=paging.page, size=paging.size)


@router.post("/suppliers", status_code=201, tags=["Suppliers"])
def create_supplier(data: SupplierCreate, db: Db, user: CurrentUser) -> SupplierDetail:
    return SupplierService(db).create(data, user)


@router.get("/suppliers/{supplier_id}", tags=["Suppliers"])
def get_supplier(supplier_id: int, db: Db, _: CurrentUser) -> SupplierDetail:
    return SupplierService(db).detail(supplier_id)


@router.put("/suppliers/{supplier_id}", tags=["Suppliers"])
def update_supplier(supplier_id: int, data: SupplierFields, db: Db, user: CurrentUser) -> SupplierDetail:
    return SupplierService(db).update(supplier_id, data, user)
