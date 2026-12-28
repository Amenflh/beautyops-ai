from datetime import date, datetime
from typing import Annotated, Self

from pydantic import Field, model_validator

from app.core.enums import DevelopmentStage, FormulationStatus, ProductCategory, ProductStatus
from app.schemas.common import ActivityOut, Name, Positive, Schema, UserRef
from app.schemas.inventory import MaterialRef, Sku


class ProductFields(Schema):
    name: Name
    category: ProductCategory
    status: ProductStatus = ProductStatus.DEVELOPMENT
    development_stage: DevelopmentStage = DevelopmentStage.BRIEF
    client_brand: Annotated[str, Field(max_length=120)] = ""
    description: Annotated[str, Field(max_length=2000)] = ""
    unit_size_g: Positive
    launch_date: date | None = None


class ProductCreate(ProductFields):
    reference: Sku


class ProductUpdate(ProductFields):
    pass


class ProductOut(ProductFields):
    id: int
    reference: str
    created_at: datetime
    responsible: UserRef | None
    odoo_id: int | None
    current_version: int | None = None
    current_version_status: FormulationStatus | None = None


class IngredientIn(Schema):
    material_id: int
    percentage: Annotated[float, Field(gt=0, le=100)]
    phase: Annotated[str, Field(min_length=1, max_length=4)] = "A"
    function: Annotated[str, Field(max_length=80)] = ""


class FormulationCreate(Schema):
    revision_notes: Annotated[str, Field(min_length=3, max_length=2000)]
    ingredients: Annotated[list[IngredientIn], Field(min_length=1, max_length=60)]

    @model_validator(mode="after")
    def check(self) -> Self:
        ids = [i.material_id for i in self.ingredients]
        if len(ids) != len(set(ids)):
            raise ValueError("Each ingredient can appear only once")
        total = round(sum(i.percentage for i in self.ingredients), 3)
        if abs(total - 100) > 0.01:
            raise ValueError(f"The composition must total 100 % (currently {total:g} %)")
        return self


class FormulationStatusUpdate(Schema):
    status: FormulationStatus


class IngredientMaterial(MaterialRef):
    inci_name: str
    is_utility: bool


class IngredientOut(Schema):
    id: int
    percentage: float
    phase: str
    function: str
    material: IngredientMaterial


class FormulationOut(Schema):
    id: int
    product_id: int
    version: int
    status: FormulationStatus
    revision_notes: str
    created_at: datetime
    author: UserRef | None
    ingredients: list[IngredientOut]
    total_percentage: float = 0

    @model_validator(mode="after")
    def compute_total(self) -> Self:
        self.total_percentage = round(sum(i.percentage for i in self.ingredients), 3)
        return self


class DocumentOut(Schema):
    id: int
    title: str
    doc_type: str
    file_name: str
    mime_type: str
    size_bytes: int
    created_at: datetime
    uploaded_by: UserRef | None


class ProductDetail(ProductOut):
    formulations: list[FormulationOut]
    documents: list[DocumentOut]
    activity: list[ActivityOut]
