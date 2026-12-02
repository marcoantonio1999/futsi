import hashlib
import json
import logging
import time
from pathlib import Path

from django.conf import settings
from django.db import DatabaseError
from django.db.models import F, Value
from django.db.models.functions import Greatest
from django.utils import timezone

from core.app_error_models import AppErrorLog

logger = logging.getLogger(__name__)
_retry_after = 0.0


def record_app_error(source, area, kind, location="", status_code=None):
    global _retry_after
    if time.monotonic() < _retry_after:
        return
    now = timezone.now()
    fingerprint = hashlib.sha256(json.dumps([source, area, kind, location, status_code]).encode()).hexdigest()
    try:
        row, created = AppErrorLog.objects.get_or_create(
            day=timezone.localdate(now), fingerprint=fingerprint,
            defaults={
                "source": source, "area": area, "kind": kind, "location": location,
                "status_code": status_code, "first_seen_at": now, "last_seen_at": now,
            },
        )
        if not created:
            AppErrorLog.objects.filter(pk=row.pk).update(
                occurrences=F("occurrences") + 1, last_seen_at=Greatest("last_seen_at", Value(now)),
            )
    except DatabaseError:
        _retry_after = time.monotonic() + 60
        logger.warning("No se pudo escribir la bitácora de fallos de Futsi.")


def server_error_location(exception):
    location = ""
    frame = exception.__traceback__
    while frame:
        path = Path(frame.tb_frame.f_code.co_filename)
        if path.is_relative_to(settings.BASE_DIR / "core") or path.is_relative_to(settings.BASE_DIR / "futsi_api"):
            location = f"{path.relative_to(settings.BASE_DIR).as_posix()}:{frame.tb_lineno}"[:200]
        frame = frame.tb_next
    return location


class UnexpectedAppErrorMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def process_exception(self, request, exception):
        request._app_error = (type(exception).__name__[:80], server_error_location(exception))

    def __call__(self, request):
        response = self.get_response(request)
        match = request.resolver_match
        status = response.status_code
        exception = getattr(request, "_app_error", None)
        if request.path_info.startswith("/api/") and (status in (500, 502, 504) or (status >= 500 and exception)):
            kind, location = exception or (f"HTTP_{status}", "")
            record_app_error("api", match.route[:240] if match else "api/unresolved", kind, location, status)
        return response
