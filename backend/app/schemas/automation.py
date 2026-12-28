from typing import Annotated, Literal

from pydantic import Field

from app.schemas.common import Schema


class RunIn(Schema):
    agent: Annotated[str, Field(max_length=24)]


class RejectIn(Schema):
    note: Annotated[str, Field(max_length=300)] = ""


class AgentSettingIn(Schema):
    enabled: bool
    interval_minutes: Literal[15, 60, 240, 1440]
