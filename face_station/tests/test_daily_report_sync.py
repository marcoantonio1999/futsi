from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import numpy as np
import requests
from face_station.app.store import LocalStore
from face_station.app.synchronizer import (
    BUSINESS_TIME_ZONE,
    MATCH_SCHEDULE_PENDING_STATE,
    StationSynchronizer,
)


def normalized(seed: int) -> np.ndarray:
    generator = np.random.default_rng(seed)
    value = generator.normal(size=512).astype(np.float32)
    return value / np.linalg.norm(value)
class RecordingClient:
    def __init__(self):
        self.payloads: list[dict] = []

    def sync_daily_report(self, payload: dict) -> dict:
        self.payloads.append(payload)
        return {
            "status": "stored",
            "duplicate": False,
            "revision": payload["revision"],
            "payload_sha256": f"server-{len(self.payloads)}",
            "rows": len(payload["rows"]),
        }


class FailsOneDateClient(RecordingClient):
    def __init__(self, rejected_date: str):
        super().__init__()
        self.rejected_date = rejected_date

    def sync_daily_report(self, payload: dict) -> dict:
        if payload["report_date"] == self.rejected_date:
            raise RuntimeError("rechazo de prueba")
        return super().sync_daily_report(payload)


class RecordingScheduleClient:
    def __init__(self):
        self.items: list[list[dict]] = []

    def update_match_schedule_template(self, items: list[dict]) -> dict:
        self.items.append(items)
        return {
            "site_id": 1,
            "site_name": "Sede QA",
            "customized": True,
            "items": items,
        }


class HttpFailureClient(RecordingClient):
    def __init__(self, status=400, rejection=None):
        super().__init__()
        self.status = status
        self.rejection = rejection or {"detail": "Invalid identity"}
        self.calls = 0

    def sync_daily_report(self, payload):
        self.calls += 1
        response = requests.Response()
        response.status_code = self.status
        response._content = json.dumps(self.rejection).encode()
        raise requests.HTTPError("Failed report", response=response)


def test_rejected_report_waits_across_restart_and_retries_when_source_changes(tmp_path):
    store = LocalStore(tmp_path)
    day = datetime.now(BUSINESS_TIME_ZONE) - timedelta(days=1)
    store.upsert_presence("unknown-retry", "unknown", day, 0.7, "test.jpg")
    client = HttpFailureClient()
    for _ in range(3):
        StationSynchronizer(build_runtime(LocalStore(tmp_path)))._sync_daily_reports(client)
    assert client.calls == 1
    key = f"daily_report_sync:{day.date().isoformat()}"
    state = json.loads(store.runtime_state(key))
    assert state["http_status"] == 400
    assert datetime.fromisoformat(state["next_attempt_at"]) > datetime.now(timezone.utc) + timedelta(hours=23)
    store.upsert_presence("unknown-retry", "unknown", day, 0.8, "test.jpg")
    success = RecordingClient()
    StationSynchronizer(build_runtime(store))._sync_daily_reports(success)
    assert success.payloads[0]["revision"] == 1
    assert "next_attempt_at" not in json.loads(store.runtime_state(key))


def test_conflict_saves_server_revision_then_retries_with_correct_base(tmp_path):
    store = LocalStore(tmp_path)
    day = datetime.now(BUSINESS_TIME_ZONE) - timedelta(days=1)
    store.upsert_presence("unknown-conflict", "unknown", day, 0.7, "test.jpg")
    client = HttpFailureClient(409, {"code": "revision_conflict", "current_revision": 8, "payload_sha256": "server-8"})
    sync = StationSynchronizer(build_runtime(store))
    sync._sync_daily_reports(client)
    sync._sync_daily_reports(client)
    assert client.calls == 1
    key = f"daily_report_sync:{day.date().isoformat()}"
    state = json.loads(store.runtime_state(key))
    state["next_attempt_at"] = datetime.now(timezone.utc).isoformat()
    store.set_runtime_state(key, json.dumps(state))
    success = RecordingClient()
    sync._sync_daily_reports(success)
    assert success.payloads[0]["base_revision"] == 8
    assert success.payloads[0]["base_payload_sha256"] == "server-8"
    assert success.payloads[0]["revision"] == 9


def test_unchanged_current_month_report_is_not_resent_next_day(tmp_path):
    store = LocalStore(tmp_path)
    day = datetime.now(BUSINESS_TIME_ZONE) - timedelta(days=1)
    store.upsert_presence("unknown-unchanged", "unknown", day, 0.7, "test.jpg")
    sync = StationSynchronizer(build_runtime(store))
    client = RecordingClient()
    sync._sync_daily_reports(client)
    key = f"daily_report_sync:{day.date().isoformat()}"
    state = json.loads(store.runtime_state(key))
    state["last_synced_date"] = day.date().isoformat()
    store.set_runtime_state(key, json.dumps(state))
    sync._sync_daily_reports(client)
    assert len(client.payloads) == 1


def build_runtime(store: LocalStore, monthly_fee=1000.0):
    return SimpleNamespace(
        store=store,
        config_manager=SimpleNamespace(
            config=SimpleNamespace(monthly_fee_amount=monthly_fee)
        ),
    )


def test_daily_report_sync_retries_changes_and_removes_obsolete_day(tmp_path):
    store = LocalStore(tmp_path)
    now = datetime.now(BUSINESS_TIME_ZONE)
    store.replace_bootstrap(
        [
            {
                "key": "student:17",
                "type": "student",
                "id": 17,
                "name": "Alumno QA",
                "group_name": "Sub-12",
                "team_name": "",
            }
        ],
        [],
        [],
    )
    crop_path = store.faces_dir / "student.jpg"
    crop_path.write_bytes(b"student")
    store.save_person_embedding(
        "student:17",
        crop_path,
        normalized(17),
    )
    store.upsert_presence(
        "student:17",
        "known",
        now,
        0.81,
        str(crop_path),
    )
    runtime = build_runtime(store)
    synchronizer = StationSynchronizer(runtime)
    client = RecordingClient()

    synchronizer._sync_daily_reports(client)
    synchronizer._sync_daily_reports(client)

    assert len(client.payloads) == 1
    assert client.payloads[0]["base_revision"] == 0
    assert client.payloads[0]["rows"][0]["canonical_person_key"] == "student:17"
    assert client.payloads[0]["rows"][0]["detection_count"] == 1

    store.upsert_presence(
        "student:17",
        "known",
        now,
        0.84,
        str(crop_path),
    )
    synchronizer._sync_daily_reports(client)

    assert len(client.payloads) == 2
    assert client.payloads[-1]["revision"] == 2
    assert client.payloads[-1]["base_revision"] == 1
    assert client.payloads[-1]["base_payload_sha256"] == "server-1"
    assert client.payloads[-1]["rows"][0]["detection_count"] == 2

    with store.connection() as db:
        db.execute(
            "delete from daily_presence where presence_date=?",
            (now.date().isoformat(),),
        )
    synchronizer._sync_daily_reports(client)

    assert len(client.payloads) == 3
    assert client.payloads[-1]["revision"] == 3
    assert client.payloads[-1]["base_revision"] == 2
    assert client.payloads[-1]["rows"] == []


def test_historical_policy_stays_frozen_when_current_fee_changes(tmp_path):
    store = LocalStore(tmp_path)
    past = datetime.now(BUSINESS_TIME_ZONE) - timedelta(days=40)
    store.upsert_presence(
        "unknown-policy",
        "unknown",
        past,
        0.72,
        str(tmp_path / "unknown.jpg"),
    )
    runtime = build_runtime(store)
    client = RecordingClient()
    synchronizer = StationSynchronizer(runtime)

    synchronizer._sync_daily_reports(client)
    runtime.config_manager.config.monthly_fee_amount = 2500.0
    synchronizer._sync_daily_reports(client)

    assert len(client.payloads) == 1
    assert client.payloads[0]["policy"]["monthly_fee_amount"] == 1000.0


def test_one_rejected_date_does_not_block_later_reports(tmp_path):
    store = LocalStore(tmp_path)
    first = datetime.now(BUSINESS_TIME_ZONE) - timedelta(days=2)
    second = first + timedelta(days=1)
    for index, seen_at in enumerate((first, second), start=1):
        store.upsert_presence(
            f"unknown-{index}",
            "unknown",
            seen_at,
            0.7,
            str(tmp_path / f"unknown-{index}.jpg"),
        )
    runtime = build_runtime(store)
    client = FailsOneDateClient(first.date().isoformat())

    StationSynchronizer(runtime)._sync_daily_reports(client)

    assert [payload["report_date"] for payload in client.payloads] == [
        second.date().isoformat()
    ]


def test_presence_date_uses_mexico_business_day(tmp_path):
    store = LocalStore(tmp_path)
    after_midnight_utc = datetime(
        2026,
        7,
        28,
        1,
        30,
        tzinfo=timezone.utc,
    )

    store.upsert_presence(
        "unknown-time-zone",
        "unknown",
        after_midnight_utc,
        0.73,
        str(tmp_path / "unknown.jpg"),
    )

    assert store.attendance_report_dates() == ["2026-07-27"]


def test_remote_schedule_template_replaces_local_cache(tmp_path):
    store = LocalStore(tmp_path)
    runtime = build_runtime(store)
    client = RecordingScheduleClient()
    remote_items = [
        {
            "weekday": 2,
            "starts_at": "18:00",
            "duration_minutes": 60,
            "category": "academy",
            "label": "Academia central",
        }
    ]

    StationSynchronizer(runtime)._sync_match_schedule_template(
        client,
        {"customized": True, "items": remote_items},
    )

    cached = store.match_schedule_template()
    assert cached["customized"] is True
    assert cached["items"][0]["label"] == "Academia central"
    assert client.items == []


def test_existing_local_schedule_seeds_empty_central_template(tmp_path):
    store = LocalStore(tmp_path)
    saved = store.replace_match_schedule_template(
        [
            {
                "weekday": 4,
                "starts_at": "20:00",
                "duration_minutes": 50,
                "category": "registered",
                "label": "Torneo existente",
            }
        ]
    )
    runtime = build_runtime(store)
    client = RecordingScheduleClient()

    StationSynchronizer(runtime)._sync_match_schedule_template(
        client,
        {"customized": False, "items": []},
    )

    assert len(client.items) == 1
    assert client.items[0][0]["label"] == "Torneo existente"
    assert store.match_schedule_template()["items"] == saved["items"]


def test_pending_local_schedule_wins_over_stale_remote_template(tmp_path):
    store = LocalStore(tmp_path)
    saved = store.replace_match_schedule_template(
        [
            {
                "weekday": 6,
                "starts_at": "21:00",
                "duration_minutes": 60,
                "category": "registered",
                "label": "Cambio sin conexión",
            }
        ]
    )
    store.set_runtime_state(
        MATCH_SCHEDULE_PENDING_STATE,
        json.dumps({"items": saved["items"]}),
    )
    runtime = build_runtime(store)
    client = RecordingScheduleClient()

    StationSynchronizer(runtime)._sync_match_schedule_template(
        client,
        {
            "customized": True,
            "items": [
                {
                    "weekday": 0,
                    "starts_at": "08:00",
                    "duration_minutes": 60,
                    "category": "academy",
                    "label": "Versión anterior",
                }
            ],
        },
    )

    assert client.items[0][0]["label"] == "Cambio sin conexión"
    assert store.runtime_state(MATCH_SCHEDULE_PENDING_STATE) == ""
