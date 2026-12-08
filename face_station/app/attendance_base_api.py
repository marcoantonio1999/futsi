from __future__ import annotations

from typing import TYPE_CHECKING, Literal

from fastapi import APIRouter, HTTPException, Query

from .attendance_base import attendance_base

if TYPE_CHECKING:
    from .store import LocalStore


def attendance_base_router(store: LocalStore) -> APIRouter:
    router = APIRouter()

    @router.get("/api/attendance/base")
    def directory(
        month: str = Query(pattern=r"^\d{4}-\d{2}$"),
        months: int = Query(default=1, ge=1, le=6),
        q: str = Query(default="", max_length=100),
        order: Literal["attendance", "recent", "name"] = Query(default="attendance"),
        offset: int = Query(default=0, ge=0),
        limit: int = Query(default=50, ge=1, le=100),
    ):
        try:
            return attendance_base(store, month, months=months, query=q, order=order, offset=offset, limit=limit)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    return router
