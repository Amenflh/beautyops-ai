from datetime import date
from io import BytesIO
from typing import Annotated, Any, Literal

import segno
from fastapi import APIRouter, File, Form, Query, Response, UploadFile

from app.api.deps import CurrentUser, Db, Paging
from app.core.config import get_settings
from app.core.enums import BatchStatus, DevelopmentStage, InspectionStatus, NCCategory, ProductCategory, ProductStatus, TestCategory
from app.core.errors import NotFound, RuleViolation
from app.models import Document, Product, ProductionBatch, QualityInspection
from app.repositories.quality import DocumentRepository
from app.schemas.common import Page
from app.schemas.product import DocumentOut, FormulationCreate, FormulationOut, FormulationStatusUpdate, ProductCreate, ProductDetail, ProductOut, ProductUpdate
from app.schemas.production import BatchCreate, BatchDetail, BatchOut, BatchTransition, Traceability
from app.schemas.quality import (
    ActionCreate, ActionUpdate, InspectionCreate, InspectionOut, InspectionValidate, NonConformityCreate, NonConformityOut, NonConformityUpdate, QualityKpis,
)
from app.services import activity, demo
from app.services.production import ProductionService
from app.services.products import ProductService
from app.services.quality import QualityService
from app.services.recall import RecallService

router = APIRouter()
products, production, quality, documents = (APIRouter(tags=[t]) for t in ("Products", "Production", "Quality", "Documents"))
MAX_UPLOAD = 5 * 1024 * 1024
UPLOAD_TYPES = {"application/pdf", "text/plain", "text/csv", "image/png", "image/jpeg"}


# ---- products ----
@products.get("/products")
def list_products(db: Db, _: CurrentUser, paging: Paging, q: str | None = None, category: ProductCategory | None = None, status: ProductStatus | None = None,
                  stage: DevelopmentStage | None = None) -> Page[ProductOut]:
    items, total = ProductService(db).list_products(paging, q=q, category=category, status=status, stage=stage)
    return Page(items=items, total=total, page=paging.page, size=paging.size)


@products.post("/products", status_code=201)
def create_product(data: ProductCreate, db: Db, user: CurrentUser) -> ProductDetail:
    return ProductService(db).create(data, user)


@products.get("/products/{product_id}")
def get_product(product_id: int, db: Db, _: CurrentUser) -> ProductDetail:
    return ProductService(db).detail(product_id)


@products.put("/products/{product_id}")
def update_product(product_id: int, data: ProductUpdate, db: Db, user: CurrentUser) -> ProductDetail:
    return ProductService(db).update(product_id, data, user)


@products.post("/products/{product_id}/formulations", status_code=201)
def add_formulation(product_id: int, data: FormulationCreate, db: Db, user: CurrentUser) -> FormulationOut:
    return ProductService(db).add_formulation(product_id, data, user)


@products.patch("/formulations/{formulation_id}")
def set_formulation_status(formulation_id: int, data: FormulationStatusUpdate, db: Db, user: CurrentUser) -> FormulationOut:
    return ProductService(db).set_formulation_status(formulation_id, data.status, user)


# ---- production ----
@production.get("/production/batches")
def list_batches(db: Db, _: CurrentUser, paging: Paging, q: str | None = None, status: BatchStatus | None = None, category: ProductCategory | None = None,
                 product_id: int | None = None, start: date | None = None, end: date | None = None, late: bool = False) -> Page[BatchOut]:
    items, total = ProductionService(db).list_batches(paging, q=q, status=status, category=category, product_id=product_id, start=start, end=end, late=late)
    return Page(items=items, total=total, page=paging.page, size=paging.size)


@production.post("/production/batches", status_code=201)
def create_batch(data: BatchCreate, db: Db, user: CurrentUser) -> BatchDetail:
    return ProductionService(db).create(data, user)


@production.get("/production/batches/{batch_id}")
def get_batch(batch_id: int, db: Db, _: CurrentUser) -> BatchDetail:
    return ProductionService(db).detail(batch_id)


@production.get("/production/batches/{batch_id}/traceability")
def get_traceability(batch_id: int, db: Db, _: CurrentUser) -> Traceability:
    return ProductionService(db).traceability(batch_id=batch_id)


@production.get("/production/batches/{batch_id}/qr.svg", response_class=Response)
def batch_qr(batch_id: int, db: Db, _: CurrentUser) -> Response:
    """QR code of the batch label. It holds the address of the batch page, which asks to sign in."""
    batch = ProductionService(db).detail(batch_id)
    out = BytesIO()
    segno.make(f"{get_settings().public_url.rstrip('/')}/production/{batch['id']}", error="m").save(out, kind="svg", scale=4, border=2, xmldecl=False)
    return Response(out.getvalue(), media_type="image/svg+xml")


@quality.get("/recall/lots")
def recall_lots(db: Db, _: CurrentUser, q: Annotated[str | None, Query(max_length=80)] = None) -> list[dict[str, Any]]:
    return RecallService(db).lots(q)


@quality.get("/recall/lots/{lot_id}")
def simulate_recall(lot_id: int, db: Db, _: CurrentUser) -> dict[str, Any]:
    """Batches, products and clients concerned if this raw material lot is faulty. Nothing is changed."""
    return RecallService(db).simulate(lot_id=lot_id)


@production.post("/production/batches/{batch_id}/transition")
def transition_batch(batch_id: int, data: BatchTransition, db: Db, user: CurrentUser) -> BatchDetail:
    """Starting a batch issues its raw materials, first expired first out."""
    return ProductionService(db).transition(batch_id, data, user)


@production.post("/production/batches/{batch_id}/advance")
def advance_step(batch_id: int, db: Db, user: CurrentUser) -> BatchDetail:
    return ProductionService(db).advance_step(batch_id, user)


# ---- quality ----
@quality.get("/quality/kpis")
def quality_kpis(db: Db, _: CurrentUser) -> QualityKpis:
    return QualityService(db).kpis()


@quality.get("/quality/inspections")
def list_inspections(db: Db, _: CurrentUser, paging: Paging, q: str | None = None, status: InspectionStatus | None = None, test_category: TestCategory | None = None,
                     batch_id: int | None = None) -> Page[InspectionOut]:
    items, total = QualityService(db).list_inspections(paging, q=q, status=status, test_category=test_category, batch_id=batch_id)
    return Page(items=items, total=total, page=paging.page, size=paging.size)


@quality.post("/quality/inspections", status_code=201)
def create_inspection(data: InspectionCreate, db: Db, user: CurrentUser) -> InspectionOut:
    return QualityService(db).create_inspection(data, user)


@quality.get("/quality/inspections/{inspection_id}")
def get_inspection(inspection_id: int, db: Db, _: CurrentUser) -> InspectionOut:
    return QualityService(db).get_inspection(inspection_id)


@quality.post("/quality/inspections/{inspection_id}/validate")
def validate_inspection(inspection_id: int, data: InspectionValidate, db: Db, user: CurrentUser) -> InspectionOut:
    return QualityService(db).validate_inspection(inspection_id, data, user)


@quality.get("/quality/non-conformities")
def list_non_conformities(db: Db, _: CurrentUser, paging: Paging, status: Literal["open", "investigating", "resolved", "unresolved"] | None = None,
                          category: NCCategory | None = None) -> Page[NonConformityOut]:
    items, total = QualityService(db).list_non_conformities(paging, status=status, category=category)
    return Page(items=items, total=total, page=paging.page, size=paging.size)


@quality.post("/quality/non-conformities", status_code=201)
def create_non_conformity(data: NonConformityCreate, db: Db, user: CurrentUser) -> NonConformityOut:
    return QualityService(db).create_non_conformity(data, user)


@quality.get("/quality/non-conformities/{nc_id}")
def get_non_conformity(nc_id: int, db: Db, _: CurrentUser) -> NonConformityOut:
    return QualityService(db).get_non_conformity(nc_id)


@quality.patch("/quality/non-conformities/{nc_id}")
def update_non_conformity(nc_id: int, data: NonConformityUpdate, db: Db, user: CurrentUser) -> NonConformityOut:
    return QualityService(db).update_non_conformity(nc_id, data, user)


@quality.post("/quality/non-conformities/{nc_id}/actions", status_code=201)
def add_action(nc_id: int, data: ActionCreate, db: Db, user: CurrentUser) -> NonConformityOut:
    return QualityService(db).add_action(nc_id, data, user)


@quality.patch("/quality/actions/{action_id}")
def update_action(action_id: int, data: ActionUpdate, db: Db, user: CurrentUser) -> NonConformityOut:
    return QualityService(db).update_action(action_id, data.status, user)


# ---- documents ----
@documents.post("/documents", status_code=201)
def upload_document(db: Db, user: CurrentUser, file: Annotated[UploadFile, File()], title: Annotated[str, Form(min_length=2, max_length=200)],
                    doc_type: Annotated[str, Form(max_length=60)] = "Other", product_id: Annotated[int | None, Form()] = None,
                    batch_id: Annotated[int | None, Form()] = None, inspection_id: Annotated[int | None, Form()] = None) -> DocumentOut:
    demo.refuse_if_public()
    parents = {Product: product_id, ProductionBatch: batch_id, QualityInspection: inspection_id}
    if not any(parents.values()):
        raise RuleViolation("Attach the document to a product, a batch or an inspection.")
    for model, id_ in parents.items():
        if id_ and db.get(model, id_) is None:
            raise NotFound("The record to attach the document to was not found.")
    if file.content_type not in UPLOAD_TYPES:
        raise RuleViolation("Use a PDF, text, CSV, PNG or JPEG file.")
    content = file.file.read(MAX_UPLOAD + 1)
    if not content or len(content) > MAX_UPLOAD:
        raise RuleViolation("The file is empty or larger than 5 MB.")
    document = DocumentRepository(db).add(Document(
        title=title, doc_type=doc_type, file_name=(file.filename or "document").replace("\\", "/").split("/")[-1][:200], mime_type=file.content_type, size_bytes=len(content),
        content=content, product_id=product_id, batch_id=batch_id, inspection_id=inspection_id, uploaded_by_id=user.id))
    kind = "batch" if batch_id else "product" if product_id else "inspection"
    activity.log(db, user, "uploaded", kind, batch_id or product_id or inspection_id, f"Added document {title}")
    db.commit()
    return document


@documents.get("/documents/{document_id}")
def download_document(document_id: int, db: Db, _: CurrentUser) -> Response:
    document = DocumentRepository(db).get(document_id)
    safe = "".join(c if c.isascii() and (c.isalnum() or c in "-_. ") else "_" for c in document.file_name)
    return Response(document.content, media_type=document.mime_type, headers={"Content-Disposition": f'attachment; filename="{safe}"', "X-Content-Type-Options": "nosniff"})


for part in (products, production, quality, documents):
    router.include_router(part)
