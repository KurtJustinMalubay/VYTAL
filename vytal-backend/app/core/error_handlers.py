from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.exceptions import VytalException


def _error_payload(code: str, message: str, details=None):
    return {"error": {"code": code, "message": message, "details": details}}


async def vytal_exception_handler(request: Request, exc: VytalException):
    return JSONResponse(
        status_code=exc.status_code,
        content=_error_payload(exc.code, exc.message, exc.details),
    )


def _json_safe(value):
    if isinstance(value, Exception):
        return str(value)
    if isinstance(value, dict):
        return {k: _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(v) for v in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


async def validation_exception_handler(request: Request, exc: RequestValidationError):
    details = {"errors": _json_safe(exc.errors())}
    return JSONResponse(
        status_code=400,
        content=_error_payload("VALIDATION_ERROR", "Request validation failed", details),
    )


async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    code = "UNAUTHORIZED" if exc.status_code == 401 else "INTERNAL_ERROR"
    if exc.status_code == 404:
        code = "RESOURCE_NOT_FOUND"
    elif exc.status_code == 403:
        code = "FORBIDDEN"
    return JSONResponse(
        status_code=exc.status_code,
        content=_error_payload(code, str(exc.detail), None),
    )


async def unhandled_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content=_error_payload("INTERNAL_ERROR", "Unexpected server error", None),
    )


def register_exception_handlers(app: FastAPI) -> None:
    app.add_exception_handler(VytalException, vytal_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)
