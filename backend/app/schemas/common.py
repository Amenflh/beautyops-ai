from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from app.core.i18n import Translated


class Schema(BaseModel):
    model_config = ConfigDict(from_attributes=True, str_strip_whitespace=True)


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    size: int


class UserRef(Schema):
    id: int
    full_name: str
    job_title: str = ""


class ErrorOut(BaseModel):
    code: str
    message: str


class ActivityOut(Schema):
    id: int
    action: str
    entity_type: str
    entity_id: int | None
    description: Translated
    created_at: datetime
    user: UserRef | None


Name = Annotated[str, Field(min_length=2, max_length=160)]
Positive = Annotated[float, Field(gt=0, le=1_000_000)]
NonNegative = Annotated[float, Field(ge=0, le=1_000_000)]
