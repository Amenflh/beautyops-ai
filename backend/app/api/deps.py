from datetime import date, timedelta
from typing import Annotated

from fastapi import Cookie, Depends, HTTPException, Query, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.db import get_db, today
from app.core.enums import ProductCategory, RoleName
from app.core.errors import RuleViolation
from app.core.security import decode_access_token
from app.models import User
from app.repositories.base import PageParams

COOKIE = "beautyops_session"
bearer = OAuth2PasswordBearer(tokenUrl="/api/auth/token", auto_error=False)
Db = Annotated[Session, Depends(get_db)]


def current_user(db: Db, token: Annotated[str | None, Depends(bearer)] = None, session: Annotated[str | None, Cookie(alias=COOKIE)] = None) -> User:
    """Browser sessions use an HttpOnly cookie, API clients use the Authorization header."""
    user_id = decode_access_token(token or session or "")
    user = db.get(User, user_id) if user_id else None
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in.", {"WWW-Authenticate": "Bearer"})
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def admin_user(user: CurrentUser) -> User:
    if user.role.name != RoleName.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only an administrator can do this.")
    return user


AdminUser = Annotated[User, Depends(admin_user)]


def page_params(page: Annotated[int, Query(ge=1)] = 1, size: Annotated[int, Query(ge=1, le=100)] = 20,
                sort: Annotated[str | None, Query(pattern=r"^-?[a-z_]+$", description="Field name, with '-' for descending")] = None) -> PageParams:
    return PageParams(page, size, sort)


Paging = Annotated[PageParams, Depends(page_params)]


class Period:
    def __init__(self, start: date | None = None, end: date | None = None, category: ProductCategory | None = None):
        self.end = end or today()
        self.start = start or self.end - timedelta(days=180)
        self.category = category.value if category else None
        if self.start > self.end:
            raise RuleViolation("The start date must be before the end date.")
        if (self.end - self.start).days > 1100:
            raise RuleViolation("Choose a period of 3 years or less.")


PeriodDep = Annotated[Period, Depends()]
