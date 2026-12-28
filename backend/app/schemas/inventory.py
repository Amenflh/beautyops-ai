from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from app.core.enums import LotStatus, MovementType
from app.core.i18n import Translated
from app.schemas.common import Name, NonNegative, Positive, Schema, UserRef

Sku = Annotated[str, Field(pattern=r"^[A-Z0-9][A-Z0-9-]{2,31}$", description="Capital letters, digits and dashes")]


class MaterialFields(Schema):
    name: Name
    inci_name: Annotated[str, Field(min_length=2, max_length=255)]
    category: Annotated[str, Field(min_length=2, max_length=60)]
    unit: Literal["kg", "g", "L"] = "kg"
    min_stock: NonNegative = 0
    unit_cost: NonNegative = 0
    storage_conditions: Annotated[str, Field(max_length=160)] = ""
    description: Annotated[str, Field(max_length=2000)] = ""
    supplier_id: int | None = None


class MaterialCreate(MaterialFields):
    sku: Sku


class MaterialUpdate(Schema):
    name: Name | None = None
    inci_name: Annotated[str, Field(min_length=2, max_length=255)] | None = None
    category: Annotated[str, Field(min_length=2, max_length=60)] | None = None
    min_stock: NonNegative | None = None
    unit_cost: NonNegative | None = None
    storage_conditions: Annotated[str, Field(max_length=160)] | None = None
    description: Annotated[str, Field(max_length=2000)] | None = None
    supplier_id: int | None = None

    @model_validator(mode="after")
    def no_null(self) -> Self:
        for field in self.model_fields_set - {"supplier_id"}:
            if getattr(self, field) is None:
                raise ValueError(f"{field} cannot be empty")
        return self


class Forecast(Schema):
    available: bool
    average_daily: float | None
    days_of_cover: int | None
    projected_stockout: date | None
    basis: Translated


class MaterialOut(MaterialFields):
    id: int
    sku: str
    supplier_name: str | None
    usable: float
    on_hand: float
    expired: float
    next_expiry: date | None
    open_lots: int
    state: Literal["ok", "low", "out"]
    stock_value: float
    days_of_cover: int | None = None


class SupplierRef(Schema):
    id: int
    code: str
    name: str


class LotOut(Schema):
    id: int
    lot_number: str
    status: LotStatus
    quantity_ordered: float
    quantity_remaining: float
    expected_date: date
    received_date: date | None
    expiry_date: date | None
    certificate_ref: str
    supplier: SupplierRef | None


class MaterialRef(Schema):
    id: int
    sku: str
    name: str
    unit: str


class LotAlert(LotOut):
    material: MaterialRef


class MaterialDetail(MaterialOut):
    forecast: Forecast
    lots: list[LotOut]


class LotRef(Schema):
    id: int
    lot_number: str


class BatchRef(Schema):
    id: int
    batch_number: str


class MovementOut(Schema):
    id: int
    movement_type: MovementType
    quantity: float
    note: str
    occurred_at: datetime
    lot: LotRef
    batch: BatchRef | None
    user: UserRef | None


class MovementCreate(Schema):
    lot_id: int
    movement_type: Literal[MovementType.CONSUMPTION, MovementType.ADJUSTMENT, MovementType.SCRAP]
    quantity: Annotated[float, Field(ge=-1_000_000, le=1_000_000, description="Signed for an adjustment, positive otherwise")]
    note: Annotated[str, Field(max_length=255)] = ""

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.quantity == 0:
            raise ValueError("The quantity cannot be zero")
        if self.movement_type != MovementType.ADJUSTMENT and self.quantity < 0:
            raise ValueError("Only an adjustment can be negative")
        return self


class ReceiptCreate(Schema):
    lot_id: int | None = Field(None, description="An expected delivery. Leave empty to record a new lot.")
    lot_number: Annotated[str, Field(min_length=3, max_length=48)] | None = None
    quantity: Positive
    supplier_id: int | None = None
    expiry_date: date | None = None
    certificate_ref: Annotated[str, Field(max_length=64)] = ""
    quarantine: bool = False
    note: Annotated[str, Field(max_length=255)] = ""

    @model_validator(mode="after")
    def check(self) -> Self:
        if not self.lot_id and not self.lot_number:
            raise ValueError("Give a lot number")
        return self


class LotStatusUpdate(Schema):
    status: Literal[LotStatus.RELEASED, LotStatus.QUARANTINE, LotStatus.REJECTED]


class InventoryAlerts(Schema):
    low_stock: list[MaterialOut]
    expiring: list[LotAlert]
    expired: list[LotAlert]
    overdue_deliveries: list[LotAlert]


class LotUsage(Schema):
    batch_id: int
    batch_number: str
    product_name: str
    status: str
    quantity_consumed: float


class SupplierFields(Schema):
    name: Name
    country: Annotated[str, Field(max_length=80)] = ""
    city: Annotated[str, Field(max_length=80)] = ""
    contact_name: Annotated[str, Field(max_length=120)] = ""
    email: Annotated[str, Field(max_length=255, pattern=r"^$|^[^@\s]+@[^@\s]+\.[^@\s]+$")] = ""
    phone: Annotated[str, Field(max_length=40)] = ""
    specialty: Annotated[str, Field(max_length=120)] = ""
    lead_time_days: Annotated[int, Field(ge=0, le=365)] = 14
    is_active: bool = True


class SupplierCreate(SupplierFields):
    code: Sku


class SupplierPerformance(Schema):
    deliveries: int
    received: int
    late: int
    overdue: int
    rejected: int
    on_time_rate: float | None
    average_delay_days: float | None


class SupplierOut(SupplierFields):
    id: int
    code: str
    odoo_id: int | None
    material_count: int
    performance: SupplierPerformance


class SupplierDetail(SupplierOut):
    materials: list[MaterialRef]
    recent_deliveries: list[LotAlert]
