from contextlib import contextmanager
import importlib
import sys
from datetime import date
from concurrent.futures import ThreadPoolExecutor
import sqlite3

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from face_station.app.attendance_base import attendance_base, attendance_month_bounds
from face_station.app.attendance_base_api import attendance_base_router
from face_station.app.store import LocalStore


@pytest.fixture
def store(tmp_path):
    return LocalStore(tmp_path)


def subject(store, key, name=None, status="consolidated", linked=None, merged=None):
    with store.connection() as db:
        db.execute(
            """insert into unknown_subjects
               (subject_id,temporary_name,status,centroid,first_seen_at,last_seen_at,updated_at,linked_person_key,merged_into)
               values (?,?,?,?,'2026-01-01','2026-11-04','2026-11-04',?,?)""",
            (key, name or f"Desconocido {key}", status, b"", linked, merged),
        )


def presence(store, key, day, session=-1, kind="unknown", detections=10):
    with store.connection() as db:
        db.execute(
            """insert into daily_presence
               (subject_key,presence_date,subject_kind,first_seen_at,last_seen_at,detection_count,session_id)
               values (?,?,?,?,?,?,?)""",
            (key, day, kind, f"{day}T10:00:00-06:00", f"{day}T11:00:00-06:00", detections, session),
        )


def crop(store, key, day, suffix, selected=1):
    with store.connection() as db:
        return db.execute(
            """insert into face_crops
               (subject_key,subject_kind,seen_at,crop_path,created_at,evidence_selected)
               values (?,'unknown',?,?,?,?)""",
            (key, f"{day}T11:00:00-06:00", f"{store.faces_dir}/{suffix}.jpg", f"{day}T11:00:00-06:00", selected),
        ).lastrowid


@pytest.mark.parametrize("month,months,start,end", [
    ("2026-11", 1, "2026-11-01", "2026-12-01"),
    ("2026-11", 6, "2026-06-01", "2026-12-01"),
    ("2024-02", 6, "2023-09-01", "2024-03-01"),
    ("2026-01", 6, "2025-08-01", "2026-02-01"),
])
def test_month_boundaries(month, months, start, end):
    assert attendance_month_bounds(month, months) == (date.fromisoformat(start), date.fromisoformat(end))


@pytest.mark.parametrize("month,months", [("2026-13", 1), ("2026-1", 1), ("bad", 6), ("2026-11", 2), ("0001-01", 6), ("9999-12", 1)])
def test_invalid_periods(month, months):
    with pytest.raises(ValueError):
        attendance_month_bounds(month, months)


def test_counts_distinct_days_not_sessions_or_detections(store):
    subject(store, "a")
    presence(store, "a", "2026-11-01", session=1, detections=80)
    presence(store, "a", "2026-11-01", session=2, detections=200)
    presence(store, "a", "2026-11-03", detections=15)
    presence(store, "a", "2026-10-31")
    result = attendance_base(store, "2026-11")
    assert result["total"] == 1
    assert result["items"][0]["attendance_days"] == 2
    assert result["items"][0]["detection_count"] == 295
    assert result["items"][0]["first_date"] == "2026-11-01"
    assert result["items"][0]["last_date"] == "2026-11-03"


def test_six_months_include_boundaries_and_exclude_registered_or_discarded(store):
    for key, status, linked, merged in [
        ("a", "consolidated", None, None), ("b", "candidate", None, None),
        ("linked", "linked", "student:1", None), ("linked-candidate", "candidate", "student:2", None),
        ("ignored", "ignored", None, None), ("quarantine", "quarantined", None, None),
        ("archived", "archived", None, "a"), ("merged", "candidate", None, "a"),
    ]:
        subject(store, key, status=status, linked=linked, merged=merged)
        presence(store, key, "2026-11-01")
    presence(store, "a", "2026-06-01")
    presence(store, "a", "2026-05-31")
    presence(store, "a", "2026-12-01")
    presence(store, "student:1", "2026-11-01", kind="known")
    result = attendance_base(store, "2026-11", months=6)
    assert result["start_date"] == "2026-06-01"
    assert result["end_date"] == "2026-11-30"
    assert [(r["subject_key"], r["attendance_days"]) for r in result["items"]] == [("a", 2), ("b", 1)]
    assert result["summary"] == {"people": 2, "attendance_days": 3}


def test_search_pagination_sort_and_empty_pages(store):
    for key in ("3", "1", "2"):
        subject(store, key)
        presence(store, key, "2026-11-01")
    first = attendance_base(store, "2026-11", limit=2)
    second = attendance_base(store, "2026-11", limit=2, offset=2)
    assert [r["subject_key"] for r in first["items"] + second["items"]] == ["1", "2", "3"]
    assert first["total"] == second["total"] == 3
    assert attendance_base(store, "2026-11", offset=100)["total"] == 3
    assert attendance_base(store, "2026-11", offset=100)["items"] == []
    assert attendance_base(store, "2026-11", query="DESCONOCIDO 2")["total"] == 1
    assert attendance_base(store, "2026-11", query="%")["total"] == 0
    assert attendance_base(store, "2026-11", query="' or 1=1 --")["total"] == 0
    assert attendance_base(store, "2026-11", order="name")["total"] == 3
    assert attendance_base(store, "2026-11", order="recent")["total"] == 3
    with pytest.raises(ValueError):
        attendance_base(store, "2026-11", order="name;drop table people")


def test_directory_uses_one_read_only_query_without_images_or_writer_lock(store, monkeypatch):
    subject(store, "a")
    presence(store, "a", "2026-11-01")
    original = store.read_connection
    statements = []

    @contextmanager
    def guarded_reader():
        with original() as db:
            db.set_trace_callback(statements.append)
            db.set_authorizer(lambda action, table, column, *_: sqlite3.SQLITE_DENY
                if action == sqlite3.SQLITE_READ and (table == "face_crops" or column in ("centroid", "embedding", "photo_path", "best_crop_path"))
                else sqlite3.SQLITE_OK)
            yield db

    monkeypatch.setattr(store, "read_connection", guarded_reader)
    with store._lock:
        with ThreadPoolExecutor(max_workers=1) as pool:
            result = pool.submit(attendance_base, store, "2026-11").result(timeout=2)
    assert result["total"] == 1
    assert len(statements) == 1
    assert set(result["items"][0]) == {"subject_key", "name", "status", "attendance_days", "first_date", "last_date", "detection_count"}


def test_directory_reads_while_capture_has_an_uncommitted_write(store):
    subject(store, "a")
    presence(store, "a", "2026-11-01")
    with store.connection(immediate=True) as writer:
        writer.execute("update daily_presence set detection_count=777 where subject_key='a'")
        assert attendance_base(store, "2026-11")["items"][0]["detection_count"] == 10
    assert attendance_base(store, "2026-11")["items"][0]["detection_count"] == 777


def test_period_evidence_pages_every_retained_crop_and_protects_cursor(store):
    subject(store, "a")
    for day in ("2026-05-31", "2026-06-01", "2026-07-03", "2026-10-01", "2026-11-02", "2026-12-01"):
        presence(store, "a", day)
        crop(store, "a", day, day)
    crop(store, "a", "2026-11-02", "unselected", selected=0)
    first = store.detection_detail("unknown", "a", selected_month="2026-11", selected_months=6, include_all_crops=True, limit=2)
    late_id = crop(store, "a", "2026-11-03", "late")
    second = store.detection_detail("unknown", "a", selected_month="2026-11", selected_months=6, include_all_crops=True, limit=2, cursor=first["next_cursor"])
    third = store.detection_detail("unknown", "a", selected_month="2026-11", selected_months=6, include_all_crops=True, limit=2, cursor=second["next_cursor"])
    evidence = first["crops"] + second["crops"] + third["crops"]
    assert first["scope"] == "period"
    assert first["month"] == "2026-11" and first["months"] == 6
    assert first["summary"]["attendance_days"] == 4
    assert len(evidence) == len({c["id"] for c in evidence}) == 5
    assert late_id not in {c["id"] for c in evidence}
    assert {c["date"] for c in evidence} == {"2026-06-01", "2026-07-03", "2026-10-01", "2026-11-02"}
    assert third["next_cursor"] is None
    with pytest.raises(ValueError, match="no corresponde"):
        store.detection_detail("unknown", "a", selected_month="2026-11", cursor=first["next_cursor"])
    with pytest.raises(ValueError):
        store.detection_detail("unknown", "a", "2026-11-01", selected_months=6)


def test_api_accepts_six_months_and_rejects_invalid_input(store):
    subject(store, "a")
    presence(store, "a", "2026-06-01")
    app = FastAPI()
    app.include_router(attendance_base_router(store))
    client = TestClient(app)
    response = client.get("/api/attendance/base", params={"month": "2026-11", "months": 6})
    assert response.status_code == 200, response.text
    assert response.json()["total"] == 1
    assert client.get("/api/attendance/base", params={"month": "2026-11", "limit": 101}).status_code == 422
    assert client.get("/api/attendance/base", params={"month": "2026-13"}).status_code == 400
    assert client.get("/api/attendance/base", params={"month": "2026-11", "months": 2}).status_code in (400, 422)


def test_main_routes_register_directory_and_full_period_detail(tmp_path, monkeypatch):
    # Test HTTP parameter wiring without starting the engine or touching the
    # production database. TestClient outside a context does not run lifespan.
    monkeypatch.setenv("FUTSI_FACE_DATA_DIR", str(tmp_path))
    sys.modules.pop("face_station.app.main", None)
    main = importlib.import_module("face_station.app.main")
    subject(main.runtime.store, "a")
    presence(main.runtime.store, "a", "2026-06-01")
    presence(main.runtime.store, "a", "2026-11-01")
    client = TestClient(main.app)
    listing = client.get("/api/attendance/base", params={"month": "2026-11", "months": 6})
    assert listing.status_code == 200
    assert listing.json()["items"][0]["attendance_days"] == 2
    detail = client.get("/api/detections/unknown/a", params={"month": "2026-11", "months": 6})
    assert detail.status_code == 200, detail.text
    assert detail.json()["scope"] == "period"
    assert detail.json()["summary"]["attendance_days"] == 2
