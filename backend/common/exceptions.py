from typing import Any

from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import (
    AuthenticationFailed,
    NotAuthenticated,
    NotFound,
    PermissionDenied,
    ValidationError,
)
from rest_framework.response import Response
from rest_framework.views import exception_handler


class ApiDomainError(Exception):
    """Base domain exception mapped to a structured JSON error envelope."""

    status_code: int = status.HTTP_400_BAD_REQUEST
    code: str = "VALIDATION_ERROR"

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        status_code: int | None = None,
        details: dict[str, Any] | list[Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        if code is not None:
            self.code = code
        if status_code is not None:
            self.status_code = status_code
        self.details = details or {}


class CaseNotFoundError(ApiDomainError):
    status_code = status.HTTP_404_NOT_FOUND
    code = "CASE_NOT_FOUND"


class UnauthorizedCaseAccessError(ApiDomainError):
    status_code = status.HTTP_403_FORBIDDEN
    code = "UNAUTHORIZED_CASE_ACCESS"


class InvalidStatusTransitionError(ApiDomainError):
    status_code = status.HTTP_400_BAD_REQUEST
    code = "INVALID_STATUS_TRANSITION"


class DomainValidationError(ApiDomainError):
    status_code = status.HTTP_400_BAD_REQUEST
    code = "VALIDATION_ERROR"


def custom_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    """Return consistent {code, message, details} payloads for all API errors."""
    if isinstance(exc, ApiDomainError):
        return Response(
            {"code": exc.code, "message": exc.message, "details": exc.details},
            status=exc.status_code,
        )

    response = exception_handler(exc, context)
    if response is None:
        return None

    if isinstance(exc, (NotAuthenticated, AuthenticationFailed)):
        return Response(
            {
                "code": "AUTHENTICATION_FAILED",
                "message": str(exc.detail) if hasattr(exc, "detail") else "Authentication failed.",
                "details": {},
            },
            status=status.HTTP_401_UNAUTHORIZED,
        )

    if isinstance(exc, PermissionDenied):
        return Response(
            {
                "code": "UNAUTHORIZED_CASE_ACCESS",
                "message": str(exc.detail) if hasattr(exc, "detail") else "Permission denied.",
                "details": {},
            },
            status=status.HTTP_403_FORBIDDEN,
        )

    if isinstance(exc, (NotFound, Http404)):
        return Response(
            {
                "code": "CASE_NOT_FOUND",
                "message": "Requested resource was not found.",
                "details": {},
            },
            status=status.HTTP_404_NOT_FOUND,
        )

    if isinstance(exc, ValidationError):
        details = response.data if isinstance(response.data, dict) else {"non_field_errors": response.data}
        return Response(
            {
                "code": "VALIDATION_ERROR",
                "message": "Invalid input data.",
                "details": details,
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    return Response(
        {
            "code": "VALIDATION_ERROR",
            "message": "Request error.",
            "details": response.data if isinstance(response.data, dict) else {"error": response.data},
        },
        status=response.status_code,
    )
