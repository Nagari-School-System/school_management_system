"""Privacy-conscious request logs for the school API."""

import json
import logging
import time
import uuid
from datetime import datetime, timezone


logger = logging.getLogger("school.request")


class RequestLoggingMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        supplied_id = request.headers.get("X-Request-ID", "")
        try:
            request_id = str(uuid.UUID(supplied_id))
        except (ValueError, AttributeError):
            request_id = str(uuid.uuid4())

        started = time.monotonic()
        response = self.get_response(request)
        response["X-Request-ID"] = request_id

        # Route templates omit student IDs; never log query strings or bodies.
        match = getattr(request, "resolver_match", None)
        route = getattr(match, "route", None) or "<unmatched>"
        status = response.status_code
        event = {
            "timestamp": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
            "service": "school-portal-api",
            "event": "http_request",
            "request_id": request_id,
            "method": request.method,
            "route": route,
            "status": status,
            "duration_ms": round((time.monotonic() - started) * 1000, 1),
        }
        level = logging.ERROR if status >= 500 else logging.WARNING if status >= 400 else logging.INFO
        logger.log(level, json.dumps(event, separators=(",", ":")))
        return response
