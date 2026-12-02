"""One error shape for every endpoint: {"error": {"code", "message", "fields"?}}."""

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


class AppError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message: str, fields: dict[str, str] | None = None):
        super().__init__(message)
        self.message = message
        self.fields = fields or {}


class ValidationFailed(AppError):
    status_code = 400
    code = "validation_failed"

    def __init__(self, fields: dict[str, str], message: str = "Some fields are missing or invalid"):
        super().__init__(message, fields)


class NotAuthenticated(AppError):
    status_code = 401
    code = "not_authenticated"


class Forbidden(AppError):
    status_code = 403
    code = "forbidden"


class NotFound(AppError):
    status_code = 404
    code = "not_found"


class Conflict(AppError):
    status_code = 409
    code = "conflict"


class ImportInvalid(AppError):
    status_code = 422
    code = "import_invalid"


_HTTP_CODES = {401: "not_authenticated", 403: "forbidden", 404: "not_found", 405: "method_not_allowed"}


def error_body(code: str, message: str, fields: dict[str, str] | None = None) -> dict[str, Any]:
    error: dict[str, Any] = {"code": code, "message": message}
    if fields:
        error["fields"] = fields
    return {"error": error}


def format_validation_errors(errors: list[dict[str, Any]]) -> dict[str, str]:
    """Turn Pydantic errors into {"field": "message"}, keeping the first message per field."""
    fields: dict[str, str] = {}
    for err in errors:
        parts = [str(p) for p in err.get("loc", ()) if p not in ("body", "query", "path")]
        name = ".".join(parts) or "body"
        if err.get("type") == "missing":
            message = f"{name} is required"
        else:
            message = str(err.get("msg", "Invalid value")).removeprefix("Value error, ")
        fields.setdefault(name, message)
    return fields


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
        return JSONResponse(error_body(exc.code, exc.message, exc.fields), exc.status_code, headers=headers)

    @app.exception_handler(RequestValidationError)
    async def handle_validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        fields = format_validation_errors(list(exc.errors()))
        return JSONResponse(error_body("validation_failed", "Some fields are missing or invalid", fields), 400)

    @app.exception_handler(StarletteHTTPException)
    async def handle_http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = _HTTP_CODES.get(exc.status_code, "error")
        return JSONResponse(error_body(code, str(exc.detail)), exc.status_code)
