from datetime import datetime, timedelta
import sqlite3

import pytest

from face_station.experiments.measure_night_cache import (
    calibration_allowed, compact_status, read_only, readonly_cache, save_report, summarize,
)
from face_station.app.embedding_cache import CropEmbeddingCache, crop_source_key
from face_station.app.time_utils import BUSINESS_TIME_ZONE
from face_station.tests.test_embedding_precompute import enqueue, make_runtime


def snapshot(**automatic):
    return {"observed_at": "2026-10-12T06:35:00+00:00", "automatic": automatic,
            "cache": {"cache_hits": 100}, "processed": 80, "discarded": 20, "failed": 0,
            "running": True, "video_pending": 0, "video_processing": 0, "processing": 0}


def test_waiting_does_not_claim_saved_minutes_or_completed():
    result = summarize([snapshot(completed_date="2026-10-10")], {"status": "measured"}, "2026-10-12")
    assert result["status"] == "waiting_start"
    assert "estimated_saved_seconds" not in result


def test_exact_elapsed_uses_service_timestamps_not_poll_time():
    before = snapshot(completed_date="2026-10-10")
    before["cache"]["cache_hits"] = 10
    after = snapshot(active=False, completed_date="2026-10-12", started_at="2026-10-12T06:30:00+00:00",
                     finished_at="2026-10-12T06:34:00+00:00")
    calibration = {"status": "measured", "arcface_seconds_per_vector": .02, "cache_seconds_per_vector": .005}
    result = summarize([before, after], calibration, "2026-10-12")
    assert result["status"] == "completed"
    assert result["measured_elapsed_seconds"] == 240
    assert result["cache_hits_observed"] == 90
    assert result["estimated_saved_seconds"] == pytest.approx(1.35)
    assert result["estimate_is_not_full_night_ab"] is True


def test_restart_disables_unreliable_saved_time_estimate():
    first = snapshot(active=True, run_date="2026-10-12", started_at="2026-10-12T06:30:00+00:00")
    second = snapshot(active=True, run_date="2026-10-12", started_at="2026-10-12T06:34:00+00:00")
    result = summarize([first, second], {"status": "measured"}, "2026-10-12")
    assert result["multiple_run_starts"] is True
    assert "estimated_saved_seconds" not in result


def test_quality_and_current_maintenance_are_measured_separately():
    during = snapshot(active=True, run_date="2026-10-12", started_at="2026-10-12T06:30:00+00:00")
    during["quality"] = {"quality_latency_ms": 45000, "quality_evaluated": 100}
    during["evidence_maintenance"] = {"started_at": "2026-10-12T06:33:00+00:00",
                                       "finished_at": "2026-10-12T06:34:00+00:00"}
    result = summarize([during], {}, "2026-10-12")
    assert result["measured_quality_seconds"] == 45
    assert result["measured_evidence_maintenance_seconds"] == 60
    during["evidence_maintenance"]["started_at"] = "2026-10-10T06:33:00+00:00"
    assert "measured_evidence_maintenance_seconds" not in summarize([during], {}, "2026-10-12")


def test_slow_cache_is_not_reported_as_a_speedup():
    before = snapshot()
    before["cache"]["cache_hits"] = 0
    during = snapshot(active=True, run_date="2026-10-12", started_at="2026-10-12T06:30:00+00:00")
    calibration = {"status": "measured", "arcface_seconds_per_vector": .005, "cache_seconds_per_vector": .02}
    assert summarize([before, during], calibration, "2026-10-12")["estimated_saved_seconds"] < 0


@pytest.mark.parametrize("field", ["video_pending", "video_processing", "processing"])
def test_gpu_calibration_yields_to_work(field):
    deadline = datetime(2026, 10, 12, 0, 30, tzinfo=BUSINESS_TIME_ZONE)
    value = snapshot()
    value[field] = 1
    assert calibration_allowed(value, deadline, deadline - timedelta(minutes=10)) is False


def test_gpu_calibration_is_forbidden_near_start_and_during_night():
    deadline = datetime(2026, 10, 12, 0, 30, tzinfo=BUSINESS_TIME_ZONE)
    assert calibration_allowed(snapshot(), deadline, deadline - timedelta(minutes=6)) is True
    assert calibration_allowed(snapshot(), deadline, deadline - timedelta(minutes=5)) is False
    assert calibration_allowed(snapshot(active=True), deadline, deadline - timedelta(minutes=10)) is False


def test_gpu_calibration_yields_to_live_vector_preparation():
    deadline = datetime(2026, 10, 12, 0, 30, tzinfo=BUSINESS_TIME_ZONE)
    value = snapshot()
    value["cache"]["state"] = "preparing"
    assert calibration_allowed(value, deadline, deadline - timedelta(minutes=10)) is False


def test_report_never_contains_camera_credentials(tmp_path):
    result = compact_status({"running": True, "station_token": "secret", "cameras": {
        "primary": {"camera_url": "http://secret:password@camera", "capture_pipeline": {"recording": True}},
    }})
    path = tmp_path / "measurement.json"
    save_report(path, result)
    assert result["recording_cameras"] == 1
    assert "secret" not in path.read_text()
    assert not path.with_suffix(".json.tmp").exists()


def test_calibration_connection_rejects_writes(tmp_path):
    path = tmp_path / "isolated.sqlite3"
    with sqlite3.connect(path) as db:
        db.execute("create table example(id integer)")
    with read_only(path) as db:
        with pytest.raises(sqlite3.OperationalError):
            db.execute("insert into example values (1)")


def test_readonly_lookup_uses_production_logic_and_keeps_pending(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    item = enqueue(runtime)
    actual = CropEmbeddingCache(tmp_path / "cache")
    actual.save_batch("model", [(item, engine.embedding, crop_source_key(item))])
    cache = readonly_cache(actual.path)
    assert cache.get_many("model", [item])[item["id"]].tobytes() == engine.embedding.tobytes()
    assert runtime.store.crop_queue_total_summary()["pending"] == 1
    with cache._connection() as db:
        with pytest.raises(sqlite3.OperationalError):
            db.execute("delete from embeddings")
