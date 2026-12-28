from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from app.core.enums import ActionStatus, InspectionStatus, NCCategory, NCStatus, Severity, TestCategory
from app.schemas.common import Schema, UserRef

Measure = Annotated[float, Field(ge=-1_000_000, le=10_000_000)]


class InspectionBatch(Schema):
    id: int
    batch_number: str
    product_name: str


class InspectionOut(Schema):
    id: int
    reference: str
    batch: InspectionBatch
    test_category: TestCategory
    test_name: str
    unit: str
    expected_min: float | None
    expected_max: float | None
    measured_value: float | None
    status: InspectionStatus
    comments: str
    inspector: UserRef | None
    inspected_at: datetime
    validated_by: UserRef | None
    validated_at: datetime | None


class InspectionCreate(Schema):
    batch_id: int
    test_category: TestCategory
    test_name: Annotated[str, Field(min_length=2, max_length=120)]
    unit: Annotated[str, Field(max_length=24)] = ""
    expected_min: Measure | None = None
    expected_max: Measure | None = None
    measured_value: Measure | None = None
    comments: Annotated[str, Field(max_length=2000)] = ""

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.expected_min is not None and self.expected_max is not None and self.expected_min > self.expected_max:
            raise ValueError("The minimum must be below the maximum")
        return self


class InspectionValidate(Schema):
    decision: Literal[InspectionStatus.PASSED, InspectionStatus.FAILED, InspectionStatus.REQUIRES_REVIEW]
    measured_value: Measure | None = None
    comments: Annotated[str, Field(max_length=2000)] = ""


class ActionOut(Schema):
    id: int
    description: str
    due_date: date
    status: ActionStatus
    completed_at: datetime | None
    owner: UserRef | None


class NonConformityOut(Schema):
    id: int
    reference: str
    batch: InspectionBatch
    inspection_id: int | None
    inspection_reference: str | None
    category: NCCategory
    severity: Severity
    status: NCStatus
    description: str
    resolution: str
    detected_at: datetime
    resolved_at: datetime | None
    reported_by: UserRef | None
    actions: list[ActionOut]


class NonConformityCreate(Schema):
    batch_id: int
    inspection_id: int | None = None
    category: NCCategory
    severity: Severity
    description: Annotated[str, Field(min_length=5, max_length=2000)]


class NonConformityUpdate(Schema):
    status: NCStatus
    resolution: Annotated[str, Field(max_length=2000)] = ""

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.status == NCStatus.RESOLVED and len(self.resolution) < 5:
            raise ValueError("Describe the resolution")
        return self


class ActionCreate(Schema):
    description: Annotated[str, Field(min_length=5, max_length=1000)]
    due_date: date
    owner_id: int | None = None


class ActionUpdate(Schema):
    status: ActionStatus


class QualityKpis(Schema):
    pending: int
    requires_review: int
    pass_rate: float | None
    decided: int
    open_non_conformities: int
    critical_open: int
    overdue_actions: int
    average_resolution_days: float | None
