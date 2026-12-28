from sqlalchemy.orm import Session

from app.core.enums import FormulationStatus
from app.core.errors import Conflict, NotFound, RuleViolation
from app.models import Formulation, FormulationIngredient, Product, RawMaterial, User
from app.repositories.base import PageParams
from app.repositories.production import FormulationRepository, ProductRepository
from app.repositories.quality import DocumentRepository
from app.schemas.product import FormulationCreate, ProductCreate, ProductUpdate
from app.services import activity

ALLOWED = {
    FormulationStatus.DRAFT: {FormulationStatus.IN_REVIEW, FormulationStatus.ARCHIVED},
    FormulationStatus.IN_REVIEW: {FormulationStatus.APPROVED, FormulationStatus.DRAFT},
    FormulationStatus.APPROVED: {FormulationStatus.ARCHIVED},
    FormulationStatus.ARCHIVED: set(),
}


class ProductService:
    def __init__(self, db: Session):
        self.db = db
        self.products = ProductRepository(db)
        self.formulations = FormulationRepository(db)

    @staticmethod
    def current_formulation(product: Product) -> Formulation | None:
        """The approved version, or the latest one when none is approved."""
        approved = [f for f in product.formulations if f.status == FormulationStatus.APPROVED]
        return next(iter(approved or product.formulations), None)

    def _row(self, product: Product) -> dict:
        current = self.current_formulation(product)
        fields = ("id", "reference", "name", "category", "status", "development_stage", "client_brand", "description",
                  "unit_size_g", "launch_date", "created_at", "responsible", "odoo_id")
        return {
            **{f: getattr(product, f) for f in fields},
            "current_version": current.version if current else None,
            "current_version_status": current.status if current else None,
        }

    def list_products(self, params: PageParams, **filters):
        rows, total = self.products.search(params, **filters)
        return [self._row(p) for p in rows], total

    def detail(self, product_id: int) -> dict:
        product = self.products.get(product_id)
        return {
            **self._row(product),
            "formulations": self.formulations.for_product(product_id),
            "documents": DocumentRepository(self.db).for_parent(product_id=product_id),
            "activity": activity.recent(self.db, 30, "product", product_id),
        }

    def create(self, data: ProductCreate, user: User) -> dict:
        if self.products.exists(Product.reference == data.reference):
            raise Conflict(f"Reference {data.reference} already exists.")
        product = self.products.add(Product(**data.model_dump(), responsible_id=user.id))
        activity.log(self.db, user, "created", "product", product.id, f"Created product {product.name}")
        self.db.commit()
        return self.detail(product.id)

    def update(self, product_id: int, data: ProductUpdate, user: User) -> dict:
        product = self.products.get(product_id)
        for key, value in data.model_dump().items():
            setattr(product, key, value)
        activity.log(self.db, user, "updated", "product", product.id, f"Updated product {product.name}")
        self.db.commit()
        return self.detail(product_id)

    def add_formulation(self, product_id: int, data: FormulationCreate, user: User) -> Formulation:
        product = self.products.get(product_id, lock=True)  # the lock keeps version numbers in order
        for item in data.ingredients:
            if self.db.get(RawMaterial, item.material_id) is None:
                raise NotFound(f"Raw material {item.material_id} was not found.")
        version = max((f.version for f in product.formulations), default=0) + 1
        formulation = self.formulations.add(
            Formulation(
                product_id=product_id, version=version, status=FormulationStatus.DRAFT,
                revision_notes=data.revision_notes, author_id=user.id,
                ingredients=[FormulationIngredient(**i.model_dump()) for i in data.ingredients],
            )
        )
        activity.log(self.db, user, "formulation_created", "product", product_id, f"Added formulation v{version} to {product.name}")
        self.db.commit()
        return self.formulations.full(formulation.id)

    def set_formulation_status(self, formulation_id: int, status: FormulationStatus, user: User) -> Formulation:
        formulation = self.formulations.get(formulation_id)
        if status not in ALLOWED[formulation.status]:
            raise RuleViolation(f"A {formulation.status.value} formulation cannot become {status.value}.")
        if status == FormulationStatus.APPROVED:  # one approved version per product
            for other in formulation.product.formulations:
                if other.status == FormulationStatus.APPROVED:
                    other.status = FormulationStatus.ARCHIVED
        formulation.status = status
        activity.log(
            self.db, user, "formulation_status", "product", formulation.product_id,
            f"Formulation v{formulation.version} of {formulation.product.name} set to {status.value.replace('_', ' ')}",
        )
        self.db.commit()
        return self.formulations.full(formulation_id)
