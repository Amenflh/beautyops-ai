from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from app.core.enums import BatchStatus, DelayCause, ProductCategory, StepStatus
from app.schemas.common import ActivityOut, Schema, UserRef
from app.schemas.inventory import LotOut, MaterialRef
from app.schemas.product import DocumentOut
from app.schemas.quality import InspectionOut, NonConformityOut


class BatchProduct(Schema):
    id: int
    reference: str
    name: str
    category: ProductCategory
    client_brand: str
    unit_size_g: float


class BatchOut(Schema):
    id: int
    batch_number: str
    order_number: str
    product: BatchProduct
    status: BatchStatus
    planned_quantity: int
    actual_quantity: int | None
    planned_start: date
    planned_end: date
    started_at: datetime | None
    completed_at: datetime | None
    production_line: str
    operator: UserRef | None
    delay_cause: DelayCause | None
    block_reason: str
    blocked_at: datetime | None
    progress: int
    days_late: int
    current_step: str | None
    steps_done: int


class StepOut(Schema):
    id: int
    sequence: int
    name: str
    status: StepStatus
    started_at: datetime | None
    completed_at: datetime | None
    operator: UserRef | None
    notes: str


class BatchMaterialOut(Schema):
    id: int
    material: MaterialRef
    lot: LotOut | None
    quantity_planned: float
    quantity_consumed: float


class Shortage(Schema):
    material_id: int
    sku: str
    name: str
    unit: str
    needed: float
    available: float


class BatchDetail(BatchOut):
    formulation_version: int
    due_date: date
    materials: list[BatchMaterialOut]
    steps: list[StepOut]
    inspections: list[InspectionOut]
    non_conformities: list[NonConformityOut]
    documents: list[DocumentOut]
    activity: list[ActivityOut]
    shortages: list[Shortage]
    allowed_transitions: list[BatchStatus]


class BatchCreate(Schema):
    product_id: int
    planned_quantity: Annotated[int, Field(gt=0, le=500_000)]
    planned_start: date
    planned_end: date
    production_line: Annotated[str, Field(max_length=60)] = ""

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.planned_end < self.planned_start:
            raise ValueError("The end date must be after the start date")
        return self


class BatchTransition(Schema):
    status: BatchStatus
    reason: Annotated[str, Field(max_length=1000)] = ""
    delay_cause: DelayCause | None = None
    actual_quantity: Annotated[int, Field(ge=0, le=500_000)] | None = None

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.status == BatchStatus.BLOCKED and (len(self.reason) < 5 or not self.delay_cause):
            raise ValueError("Give a reason and a cause to block a batch")
        return self


class TraceLot(Schema):
    lot_id: int
    lot_number: str
    lot_status: str
    material_id: int
    material_name: str
    inci_name: str
    sku: str
    unit: str
    quantity_consumed: float
    supplier: str | None
    received_date: date | None
    expiry_date: date | None
    certificate_ref: str
    other_batches: list[str]


class TraceEvent(Schema):
    at: datetime
    kind: Literal["material", "plan", "production", "quality", "issue", "release"]
    title: str
    detail: str
    tone: Literal["neutral", "good", "warn", "bad"]


class Traceability(Schema):
    batch_id: int
    batch_number: str
    status: BatchStatus
    product_name: str
    product_reference: str
    client_brand: str
    formulation_version: int
    order_number: str
    complete: bool = Field(description="Every stocked ingredient is linked to a lot")
    lots: list[TraceLot]
    events: list[TraceEvent]
