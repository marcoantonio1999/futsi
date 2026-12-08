from __future__ import annotations

import json
import importlib
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Event

import pytest

from face_station.app import recorded_retention as retention
from face_station.app.config import ConfigManager
from face_station.app.processor import StationRuntime


@pytest.fixture
def old_video(tmp_path, monkeypatch):
    # Simulate an old creation time too; os.utime only changes mtime on Windows.
    monkeypatch.setattr(retention, "_creation_time", lambda info: info.st_mtime)
    def create(root, number=1, age=30):
        recorded = datetime.now(timezone.utc) - timedelta(days=age)
        path = root / "primary" / recorded.date().isoformat() / f"{recorded:%Y%m%d}-120000-{number:08x}.avi"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"video-original")
        os.utime(path, (recorded.timestamp(), recorded.timestamp()))
        return path
    return create


def add_job(video, status, **fields):
    path = video.with_suffix(video.suffix + ".job.json")
    payload = {
        "path": str(video), "camera_key": "primary", "status": status,
        "started_at": (datetime.now(timezone.utc) - timedelta(days=30)).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(), **fields,
    }
    path.write_text(json.dumps(payload), encoding="utf-8")
    return path, payload


def test_orphan_cleanup_protects_every_queue_state_proxies_recent_and_external_references(tmp_path, old_video):
    root = tmp_path / "segments"
    orphan = old_video(root, 1)
    jobs = [add_job(old_video(root, number), state) for number, state in enumerate(("pending", "processing", "indexing", "error", "done"), 2)]
    protected = old_video(root, 10)
    recent = old_video(root, 11, age=2)
    original_partial = old_video(root, 12)
    partial = original_partial.with_name("20260101-120000-00000012.partial.avi")
    original_partial.rename(partial)
    proxy = root / "_match-evidence" / "retained" / "2020-01-01" / "evidence.mp4"
    proxy.parent.mkdir(parents=True)
    proxy.write_bytes(b"keep")
    plan = retention.orphan_recording_plan((root,), jobs, protected_paths=[str(protected)])
    assert [item["path"] for item in plan] == [str(orphan.resolve())]
    result = retention.purge_orphan_recordings(plan, (root,), tmp_path / "audit")
    assert result["deleted"] == 1
    assert not orphan.exists()
    assert protected.exists() and recent.exists() and partial.exists() and proxy.exists()
    assert all(Path(payload["path"]).exists() for _, payload in jobs)
    assert json.loads(Path(result["audit_path"]).read_text())["result"]["deleted"] == 1


def test_orphan_plan_preserves_cross_tier_and_corrupt_job_names(tmp_path, old_video):
    root, hot = tmp_path / "archive", tmp_path / "hot"
    protected = old_video(root, 1)
    other = old_video(root, 2)
    job, payload = add_job(old_video(hot, 3), "error", evidence_video_path=str(protected))
    corrupt = hot / "primary" / other.parent.name / (other.name + ".job.json")
    corrupt.parent.mkdir(parents=True, exist_ok=True)
    corrupt.write_text("{bad json")
    assert retention.orphan_recording_plan((hot, root), [(job, payload), (corrupt, {})]) == []


def test_orphan_apply_skips_changed_files_new_jobs_and_paths_outside_roots(tmp_path, old_video):
    root = tmp_path / "segments"
    changed = old_video(root, 1)
    claimed = old_video(root, 2)
    external = old_video(tmp_path / "not-authorized", 3)
    plan = retention.orphan_recording_plan((root,), [])
    changed.write_bytes(b"changed after planning")
    add_job(claimed, "pending")
    info = external.stat()
    plan.append({"path": str(external), "file_bytes": info.st_size, "mtime_ns": info.st_mtime_ns})
    result = retention.purge_orphan_recordings(plan, (root,), tmp_path / "audit")
    assert result["deleted"] == 0
    assert result["skipped"] == 3
    assert changed.exists() and claimed.exists() and external.exists()


def test_recently_copied_old_original_is_not_an_orphan_candidate(tmp_path, old_video, monkeypatch):
    root = tmp_path / "segments"
    path = old_video(root)
    monkeypatch.setattr(retention, "_creation_time", lambda info: datetime.now(timezone.utc).timestamp())
    assert retention.orphan_recording_plan((root,), []) == []
    assert path.exists()


def test_cleanup_removes_legacy_completed_original_without_touching_backlog(tmp_path, old_video):
    runtime = StationRuntime(ConfigManager(tmp_path / "data"))
    root = tmp_path / "segments"
    runtime._recorded_storage_roots = (root,)
    completed = old_video(root, 1)
    pending = old_video(root, 2)
    add_job(completed, "done", original_deleted=False)
    add_job(pending, "pending")
    runtime._cleanup_recorded_originals()
    assert not completed.exists()
    assert pending.exists()
    assert runtime._storage_maintenance_status["originals_deleted"] == 1


def test_candidate_waits_for_unprocessed_video_day_and_expired_retained_clip_does_not(tmp_path, old_video, monkeypatch):
    runtime = StationRuntime(ConfigManager(tmp_path / "data"))
    root = tmp_path / "segments"
    runtime._recorded_storage_roots = (root,)
    candidate = old_video(root, 1)
    queued = old_video(root, 2)
    expired = old_video(root, 3)
    add_job(candidate, "done", evidence_status="candidate_fallback", evidence_video_path=str(candidate))
    add_job(queued, "pending")
    add_job(expired, "done", evidence_status="retained", evidence_video_path=str(expired), evidence_delete_after=(datetime.now(timezone.utc)-timedelta(days=1)).isoformat())
    monkeypatch.setattr(runtime.store, "match_video_decision", lambda *a: pytest.fail("A video day is still pending"))
    runtime._reconcile_match_video_evidence(datetime.now(timezone.utc))
    assert candidate.exists() and queued.exists()
    assert not expired.exists()


def test_janitor_runs_while_engine_is_stopped_or_failed(tmp_path, monkeypatch):
    runtime = StationRuntime(ConfigManager(tmp_path / "data"))
    runtime._stop.set()
    runtime._state = "error"
    ran = Event()
    monkeypatch.setattr(runtime, "_cleanup_recorded_originals", ran.set)
    runtime.start_storage_maintenance()
    worker = runtime._storage_maintenance_thread
    runtime.start_storage_maintenance()
    assert runtime._storage_maintenance_thread is worker
    try:
        assert ran.wait(2)
        assert worker.is_alive()
    finally:
        runtime.stop_storage_maintenance()
    assert not worker.is_alive()


def test_one_locked_original_does_not_block_other_cleanup(tmp_path, old_video, monkeypatch):
    runtime = StationRuntime(ConfigManager(tmp_path / "data"))
    root = tmp_path / "segments"
    runtime._recorded_storage_roots = (root,)
    locked = old_video(root, 1)
    removable = old_video(root, 2)
    add_job(locked, "done")
    add_job(removable, "done")
    original_unlink = Path.unlink
    def unlink(path, *args, **kwargs):
        if path == locked:
            raise PermissionError("locked for this test")
        return original_unlink(path, *args, **kwargs)
    monkeypatch.setattr(Path, "unlink", unlink)
    runtime._cleanup_recorded_originals()
    assert locked.exists() and not removable.exists()
    assert "locked for this test" in runtime._storage_maintenance_status["last_error"]


def test_failed_engine_health_is_not_reported_as_http_success(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    monkeypatch.setenv("FUTSI_FACE_DATA_DIR", str(tmp_path))
    sys.modules.pop("face_station.app.main", None)
    main = importlib.import_module("face_station.app.main")
    monkeypatch.setattr(main.runtime, "health_status", lambda: {"running": False, "state": "error", "camera_connected": False, "online": True})
    response = TestClient(main.app).get("/health")
    assert response.status_code == 503
    assert response.json()["ok"] is False
    monkeypatch.setattr(main.runtime, "health_status", lambda: {"running": False, "state": "loading_model", "camera_connected": True, "online": True})
    assert TestClient(main.app).get("/health").status_code == 200
