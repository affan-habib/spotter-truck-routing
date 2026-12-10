"""
Turns errors into JSON responses with a `detail` message the driver can read (LLD section 1).

| Status | When |
|--------|------|
| 400 | Validation failed; `errors` lists the messages by field |
| 422 | A place could not be found, no drivable route exists, or both places are the same |
| 429 | Too many plans from one address |
| 502 | A provider failed or timed out after one retry |
| 503 | A provider is busy or over its quota |
"""

from __future__ import annotations

import logging
import math
from typing import Any

import sentry_sdk
from django.core.cache import cache
from rest_framework import status
from rest_framework.exceptions import Throttled, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler

from ..providers.base import PlanningError, ProviderBusy, ProviderError

logger = logging.getLogger(__name__)

REPORT_EVERY = 600  # seconds


def status_for(error: PlanningError) -> int:
    if isinstance(error, ProviderBusy):
        return status.HTTP_503_SERVICE_UNAVAILABLE
    if isinstance(error, ProviderError):
        return status.HTTP_502_BAD_GATEWAY
    return status.HTTP_422_UNPROCESSABLE_ENTITY


def report_provider_failure(error: ProviderError) -> None:
    """
    Tells Sentry about a provider that keeps plans from being made, at most every ten minutes: a
    spent daily quota fails every plan until the next day, and would use up Sentry's quota too.
    """
    if not cache.add(f"reported:{type(error).__name__}:{error.service}", True, REPORT_EVERY):
        return
    # Sentry shows `error.message`, which is written for the driver, so add the cause. What follows
    # the colon is the provider's own text, which can repeat the place or position it was asked for.
    sentry_sdk.capture_exception(error, extras={"cause": error.detail.split(":")[0]})


def handle_exception(exc: Exception, context: dict[str, Any]) -> Response | None:
    if isinstance(exc, PlanningError):
        code = status_for(exc)
        if isinstance(exc, ProviderError):
            logger.warning("Planning failed: %s", exc)
            # Suggestions fail on every few keys typed, and only cost the driver a convenience.
            if getattr(context.get("view"), "throttle_scope", None) == "plan":
                report_provider_failure(exc)
        return Response({"detail": exc.message}, status=code)

    if isinstance(exc, ValidationError):
        errors = exc.detail if isinstance(exc.detail, dict) else {"non_field_errors": exc.detail}
        messages = [
            str(message)
            for field_errors in errors.values()
            for message in (field_errors if isinstance(field_errors, list) else [field_errors])
        ]
        return Response(
            {"detail": messages[0] if messages else "Check the trip details.", "errors": errors},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if isinstance(exc, Throttled):
        wait = math.ceil(exc.wait) if exc.wait else None
        retry = f"Try again in {wait} seconds." if wait else "Try again shortly."
        response = Response(
            {"detail": f"Too many plans from this address in a short time. {retry}"},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )
        if wait:
            response["Retry-After"] = str(wait)
        return response

    response = exception_handler(exc, context)
    if response is None:
        logger.error("Unexpected error while planning", exc_info=exc)
        sentry_sdk.capture_exception(exc)
        return Response(
            {"detail": "Something went wrong while planning the trip. Try again."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
    return response
