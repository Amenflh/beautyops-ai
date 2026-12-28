import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException

from app.api.deps import Db
from app.api.routes import auth, intelligence, inventory, operations, planning
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.i18n import LanguageMiddleware, tr
from app.core.scheduler import every
from app.services import automation

log = logging.getLogger("beautyops")



@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """The agents work while the API is up. Tests do not start them."""
    if not get_settings().automation:
        yield
        return
    with every(30, automation.tick):
        yield


app = FastAPI(
    lifespan=lifespan, title="BeautyOps AI API", version="1.0.0", docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json",
    description="Operations platform for a cosmetics laboratory. All demo data is synthetic. Use **Authorize** with a demo account to try the endpoints.",
)

app.add_middleware(LanguageMiddleware)


@app.exception_handler(AppError)
def business_error(_: Request, error: AppError) -> JSONResponse:
    return JSONResponse({"code": error.code, "detail": tr(error.message)}, error.status_code)


@app.exception_handler(HTTPException)
def http_error(_: Request, error: HTTPException) -> JSONResponse:
    return JSONResponse({"detail": tr(str(error.detail))}, error.status_code, headers=error.headers)


@app.exception_handler(RequestValidationError)
def invalid_request(_: Request, error: RequestValidationError) -> JSONResponse:
    details = [{"loc": e["loc"], "msg": tr(e["msg"].removeprefix("Value error, ")), "type": e["type"]} for e in error.errors()]
    return JSONResponse({"code": "validation_error", "detail": jsonable_encoder(details)}, 422)


@app.exception_handler(IntegrityError)
def integrity_error(_: Request, error: IntegrityError) -> JSONResponse:
    log.warning("integrity error: %s", error.orig)
    return JSONResponse({"code": "conflict", "detail": tr("This change conflicts with existing data. Refresh and try again.")}, 409)


@app.exception_handler(Exception)
def unexpected_error(request: Request, error: Exception) -> JSONResponse:
    log.exception("unhandled error on %s %s", request.method, request.url.path, exc_info=error)
    return JSONResponse({"code": "internal_error", "detail": tr("Something went wrong on the server.")}, 500)


@app.get("/api/health", tags=["System"])
def health(db: Db) -> dict[str, str | bool]:
    db.execute(text("SELECT 1"))
    return {"status": "ok", "demo_tools": get_settings().demo_tools}


for module in (auth, inventory, operations, planning, intelligence):
    app.include_router(module.router, prefix="/api")
