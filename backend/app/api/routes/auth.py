import re
from collections import defaultdict, deque
from time import monotonic
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select

from app.api.deps import COOKIE, AdminUser, CurrentUser, Db
from app.core.config import get_settings
from app.core.db import utcnow
from app.core.errors import Conflict, NotFound, RuleViolation
from app.core.security import create_access_token, hash_password, verify_password
from app.models import Role, User
from app.schemas.system import LoginIn, LoginOut, PasswordChange, UserCreate, UserOut, UserUpdate
from app.services import activity, demo

router = APIRouter(tags=["Authentication"])
MAX_FAILURES, WINDOW = 8, 300
_failures: dict[str, deque[float]] = defaultdict(deque)  # per process, enough for a single instance
_DUMMY_HASH = hash_password("unused-password-for-constant-time")


def user_out(user: User) -> UserOut:
    return UserOut(id=user.id, email=user.email, full_name=user.full_name, job_title=user.job_title, role=user.role.name, is_active=user.is_active, last_login_at=user.last_login_at)


def _login(db: Db, request: Request, response: Response, email: str, password: str) -> LoginOut:
    key = f"{request.client.host if request.client else ''}:{email.lower()}"
    recent = _failures[key]
    while recent and monotonic() - recent[0] > WINDOW:
        recent.popleft()
    if len(recent) >= MAX_FAILURES:
        raise HTTPException(429, "Too many attempts. Try again in a few minutes.")
    user = db.scalar(select(User).where(func.lower(User.email) == email.lower()))
    # Always check a hash, so the answer time does not reveal which accounts exist.
    if not verify_password(password, user.hashed_password if user else _DUMMY_HASH) or user is None or not user.is_active:
        recent.append(monotonic())
        raise HTTPException(401, "Wrong email or password.")
    _failures.pop(key, None)
    user.last_login_at = utcnow()
    db.commit()
    return LoginOut(access_token=_open_session(response, user), user=user_out(user))


def _open_session(response: Response, user: User) -> str:
    settings = get_settings()
    token = create_access_token(user.id, user.role.name)
    response.set_cookie(COOKIE, token, max_age=settings.access_token_minutes * 60, httponly=True, samesite="lax", secure=settings.cookie_secure, path="/")
    return token


@router.post("/auth/login")
def login(data: LoginIn, db: Db, request: Request, response: Response) -> LoginOut:
    return _login(db, request, response, data.email, data.password)


@router.get("/auth/demo", include_in_schema=False)
def open_demo(db: Db, next: str = "/dashboard") -> RedirectResponse:
    """Public demo only: opens the application as the production manager, never as an administrator."""
    if not get_settings().public_demo:
        raise HTTPException(404, "Demo tools are disabled.")
    demo.refresh(db)
    user = db.scalars(select(User).where(User.email == "manager@beautyops.demo")).one()
    user.last_login_at = utcnow()
    db.commit()
    response = RedirectResponse(next if re.match(r"/(?![/\\])", next) else "/dashboard", 303, {"Cache-Control": "no-store"})
    _open_session(response, user)
    return response


@router.post("/auth/token", include_in_schema=False)
def token(form: Annotated[OAuth2PasswordRequestForm, Depends()], db: Db, request: Request, response: Response) -> LoginOut:
    """Used by the Authorize button of Swagger."""
    return _login(db, request, response, form.username, form.password)


@router.post("/auth/logout", status_code=204)
def logout(response: Response) -> None:
    response.delete_cookie(COOKIE, path="/")


@router.get("/auth/me")
def me(user: CurrentUser) -> UserOut:
    return user_out(user)


@router.post("/auth/password", status_code=204)
def change_password(data: PasswordChange, db: Db, user: CurrentUser) -> None:
    demo.refuse_if_public()
    if not verify_password(data.current_password, user.hashed_password):
        raise RuleViolation("The current password is wrong.")
    user.hashed_password = hash_password(data.new_password)
    db.commit()


@router.get("/users")
def list_users(db: Db, _: CurrentUser) -> list[UserOut]:
    return [user_out(u) for u in db.scalars(select(User).order_by(User.full_name)).unique()]


@router.post("/users", status_code=201)
def create_user(data: UserCreate, db: Db, admin: AdminUser) -> UserOut:
    if db.scalar(select(User.id).where(func.lower(User.email) == data.email.lower())):
        raise Conflict("This email is already used.")
    role = db.scalars(select(Role).where(Role.name == data.role)).one()
    user = User(email=data.email.lower(), full_name=data.full_name, job_title=data.job_title, role=role, hashed_password=hash_password(data.password))
    db.add(user)
    db.flush()
    activity.log(db, admin, "created", "user", user.id, f"Created user {user.full_name}")
    db.commit()
    return user_out(user)


@router.patch("/users/{user_id}")
def update_user(user_id: int, data: UserUpdate, db: Db, admin: AdminUser) -> UserOut:
    user = db.get(User, user_id)
    if user is None:
        raise NotFound("User not found.")
    if user.id == admin.id:
        raise RuleViolation("You cannot change your own role or status.")
    if data.role:
        user.role = db.scalars(select(Role).where(Role.name == data.role)).one()
    if data.is_active is not None:
        user.is_active = data.is_active
    activity.log(db, admin, "updated", "user", user.id, f"Updated user {user.full_name}")
    db.commit()
    return user_out(user)
