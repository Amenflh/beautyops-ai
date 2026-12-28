from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import EmailStr, Field

from app.core.enums import RoleName, SyncStatus
from app.core.i18n import Translated
from app.schemas.common import Schema, UserRef

Password = Annotated[str, Field(min_length=10, max_length=72)]


class LoginIn(Schema):
    email: Annotated[str, Field(max_length=255)]
    password: Annotated[str, Field(max_length=200)]


class UserOut(Schema):
    id: int
    email: str
    full_name: str
    job_title: str
    role: RoleName
    is_active: bool
    last_login_at: datetime | None


class LoginOut(Schema):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreate(Schema):
    email: EmailStr
    full_name: Annotated[str, Field(min_length=2, max_length=120)]
    job_title: Annotated[str, Field(max_length=120)] = ""
    role: RoleName = RoleName.MANAGER
    password: Password


class UserUpdate(Schema):
    role: RoleName | None = None
    is_active: bool | None = None


class PasswordChange(Schema):
    current_password: Annotated[str, Field(max_length=200)]
    new_password: Password


class ChatIn(Schema):
    message: Annotated[str, Field(min_length=2, max_length=1000)]
    conversation_id: int | None = None
    provider: Literal["auto", "demo"] = "auto"


class ConversationOut(Schema):
    id: int
    title: str
    updated_at: datetime


class MessageOut(Schema):
    id: int
    role: str
    content: str
    payload: dict[str, Any] | None
    created_at: datetime


class ConversationDetail(ConversationOut):
    messages: list[MessageOut]


class OdooSettingsOut(Schema):
    mode: Literal["demo", "odoo"]
    url: str
    database: str
    username: str
    has_secret: bool
    last_test_at: datetime | None
    last_test_ok: bool | None
    last_test_message: Translated
    last_sync_at: datetime | None


class OdooSettingsUpdate(Schema):
    mode: Literal["demo", "odoo"]
    url: Annotated[str, Field(max_length=255, pattern=r"^$|^https?://\S+$")] = ""
    database: Annotated[str, Field(max_length=120)] = ""
    username: Annotated[str, Field(max_length=255)] = ""
    secret: Annotated[str, Field(max_length=255, description="Write only. Leave empty to keep the stored key.")] = ""


class SyncLogOut(Schema):
    id: int
    run_id: str
    mode: str
    model: str
    direction: str
    status: SyncStatus
    records_read: int
    records_created: int
    records_updated: int
    message: Translated
    started_at: datetime
    finished_at: datetime
    triggered_by: UserRef | None


class SyncRunOut(Schema):
    run_id: str
    mode: str
    ok: bool
    created: int
    updated: int
    logs: list[SyncLogOut]


class ConnectionTestOut(Schema):
    ok: bool
    message: Translated
    version: str | None
    protocol: str | None
    mode: str
