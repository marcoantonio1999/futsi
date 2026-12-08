from __future__ import annotations

import os
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from threading import Thread

import cv2
import numpy as np
import pytest

from face_station.app.config import ConfigManager
from face_station.app.embedding_cache import CropEmbeddingCache, crop_source_key, model_cache_key
from face_station.app.processor import AUTOMATIC_BATCH_COMPLETED_STATE_KEY, StationRuntime
from face_station.app.time_utils import BUSINESS_TIME_ZONE


POINTS = [[45, 62], [110, 61], [78, 91], [52, 124], [104, 123]]


def vector(seed=1):
    value = np.random.default_rng(seed).normal(size=512).astype(np.float32)
    return value / np.linalg.norm(value)


class EmbeddingEngine:
    def __init__(self, model_path):
        self.app = SimpleNamespace(models={"recognition": SimpleNamespace(model_file=str(model_path))})
        self.batch_calls = 0
        self.individual_calls = 0
        self.embedding = vector()

    def embeddings_from_landmarks_batch(self, images, points):
        self.batch_calls += 1
        assert len(images) == len(points)
        return [self.embedding.copy() for _ in images]

    def embedding_from_landmarks(self, image, points):
        self.individual_calls += 1
        return self.embedding.copy()

    def detect(self, image):
        raise AssertionError("El preparador no debe repetir SCRFD.")


def make_runtime(tmp_path):
    manager = ConfigManager(tmp_path / "station")
    manager.update({
        "embedding_precompute_enabled": True,
        "embedding_cache_dir": str(tmp_path / "vectors"),
        "embedding_precompute_idle_seconds": 0,
        "recorded_detection_enabled": True,
        "recorded_video_dir": str(tmp_path / "videos"),
        "night_embedding_batch_size": 64,
        "quality_filter_enabled": False,
    })
    runtime = StationRuntime(manager)
    model_path = tmp_path / "weights.onnx"
    model_path.write_bytes(b"isolated-model-weights")
    engine = EmbeddingEngine(model_path)
    runtime._engine = engine
    return runtime, engine


def enqueue(runtime, index=0, *, points=POINTS, captured_at=None):
    path = runtime.store.spool_dir / f"crop-{index}.jpg"
    assert cv2.imwrite(str(path), np.full((180, 160, 3), 80 + index, dtype=np.uint8))
    row = runtime.store.enqueue_crop_for_processing(
        captured_at=captured_at or datetime(2026, 10, 10, 20, 55, tzinfo=BUSINESS_TIME_ZONE),
        camera_key="primary", camera_label="ELP 1", crop_path=str(path),
        file_bytes=path.stat().st_size, crop_width=160, crop_height=180,
        det_score=0.94, bbox=(0, 0, 160, 180), landmarks=points,
    )
    return runtime.store.pending_embedding_batch(64)[-1]


def test_cache_is_durable_and_preserves_vector_bits(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    item = enqueue(runtime)
    cache = CropEmbeddingCache(tmp_path / "isolated-cache")
    assert cache.save_batch("weights-v1", [(item, engine.embedding, crop_source_key(item))],
                            cursor=(item["captured_at"], item["id"])) == 1
    reopened = CropEmbeddingCache(tmp_path / "isolated-cache")
    restored = reopened.get_many("weights-v1", [item])[item["id"]]
    assert restored.tobytes() == engine.embedding.tobytes()
    assert reopened.cursor("weights-v1") == (item["captured_at"], item["id"])
    assert reopened.get_many("weights-v2", [item]) == {}


def test_model_key_tracks_actual_weights_and_station(tmp_path):
    model = tmp_path / "model.onnx"
    model.write_bytes(b"model-one")
    original = model_cache_key("buffalo_l", model, tmp_path / "station.sqlite3")
    assert original == model_cache_key("buffalo_l", model, tmp_path / "station.sqlite3")
    assert original != model_cache_key("other-model", model, tmp_path / "station.sqlite3")
    assert original != model_cache_key("buffalo_l", model, tmp_path / "other.sqlite3")
    model.write_bytes(b"model-two")
    assert original != model_cache_key("buffalo_l", model, tmp_path / "station.sqlite3")


def test_cache_invalidates_changed_alignment_and_replaced_source(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    item = enqueue(runtime)
    cache = CropEmbeddingCache(tmp_path / "isolated-cache")
    cache.save_batch("model", [(item, engine.embedding, crop_source_key(item))])
    changed = {**item, "landmarks": [[46, 62], *POINTS[1:]]}
    assert cache.get_many("model", [changed]) == {}
    path = Path(item["crop_path"])
    info = path.stat()
    os.utime(path, ns=(info.st_atime_ns, info.st_mtime_ns + 1_000_000))
    assert cache.get_many("model", [item]) == {}
    path.unlink()
    assert cache.get_many("model", [item]) == {}


@pytest.mark.parametrize("bad", [np.zeros(512), np.ones(511), np.full(512, np.nan), np.ones(512)])
def test_invalid_vectors_cannot_be_committed_or_advance_cursor(tmp_path, bad):
    runtime, engine = make_runtime(tmp_path)
    item = enqueue(runtime)
    cache = CropEmbeddingCache(tmp_path / "isolated-cache")
    with pytest.raises(ValueError):
        cache.save_batch("model", [(item, bad, crop_source_key(item))], cursor=(item["captured_at"], item["id"]))
    assert cache.cursor("model") == ("", 0)
    assert cache.get_many("model", [item]) == {}


def test_corrupt_blob_is_a_miss_not_a_broken_night(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    item = enqueue(runtime)
    cache = CropEmbeddingCache(tmp_path / "isolated-cache")
    cache.save_batch("model", [(item, engine.embedding, crop_source_key(item))])
    with cache._connection() as db:
        db.execute("update embeddings set vector=?", (b"broken",))
    assert cache.get_many("model", [item]) == {}


def test_source_changed_during_inference_is_not_cached(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    item = enqueue(runtime)
    source_key = crop_source_key(item)
    path = Path(item["crop_path"])
    info = path.stat()
    os.utime(path, ns=(info.st_atime_ns, info.st_mtime_ns + 1_000_000))
    cache = CropEmbeddingCache(tmp_path / "isolated-cache")
    assert cache.save_batch("model", [(item, engine.embedding, source_key)]) == 0


def test_preparation_does_not_assign_crops_and_night_reuses_vectors(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    items = [enqueue(runtime, index) for index in range(4)]
    before = runtime.store.crop_queue_total_summary()
    assert runtime._run_idle_embedding_batch() is True
    assert engine.batch_calls == 1
    assert engine.individual_calls == 0
    assert runtime.store.crop_queue_total_summary() == before
    with runtime.store.read_connection() as db:
        for table in ("daily_presence", "unknown_subjects", "face_crops"):
            assert db.execute(f"select count(*) from {table}").fetchone()[0] == 0
    prepared = runtime._prepare_queued_crop_batch(items)
    assert [entry[0]["id"] for entry in prepared] == [item["id"] for item in items]
    assert all(np.array_equal(entry[2].embedding, engine.embedding) for entry in prepared)
    assert engine.batch_calls == 1
    assert engine.individual_calls == 0
    assert runtime._batch_direct_embeddings == 0
    assert runtime._embedding_precompute_status["cache_hits"] == 4
    assert runtime.store.crop_queue_total_summary() == before


def test_partial_cache_only_computes_missing_vectors(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    items = [enqueue(runtime, index) for index in range(3)]
    cache, model_key = runtime._get_embedding_cache()
    cache.save_batch(model_key, [(items[0], engine.embedding, crop_source_key(items[0]))])
    prepared = runtime._prepare_queued_crop_batch(items)
    assert len(prepared) == 3
    assert engine.batch_calls == 1
    assert runtime._batch_direct_embeddings == 2
    assert runtime._embedding_precompute_status["cache_hits"] == 1


def test_individual_night_path_reuses_durable_cache(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    item = enqueue(runtime)
    runtime._run_idle_embedding_batch()
    runtime._embedding_cache = None
    detected = runtime._embedding_from_queued_crop(item, cv2.imread(item["crop_path"]))
    assert np.array_equal(detected.embedding, engine.embedding)
    assert engine.individual_calls == 0
    assert engine.batch_calls == 1


@pytest.mark.parametrize("reason", ["video", "night", "stop", "defer"])
def test_precompute_yields_before_work(tmp_path, monkeypatch, reason):
    runtime, engine = make_runtime(tmp_path)
    enqueue(runtime)
    if reason == "video":
        monkeypatch.setattr(runtime, "_recorded_jobs_waiting", lambda: True)
    elif reason == "night":
        runtime._automatic_batch_requested.set()
    elif reason == "stop":
        runtime._stop.set()
    else:
        runtime._batch_defer_requested.set()
    assert runtime._run_idle_embedding_batch() is False
    assert engine.batch_calls == 0
    assert not (tmp_path / "vectors").exists()
    assert runtime.store.crop_queue_total_summary()["pending"] == 1


def test_arriving_video_preempts_before_gpu_batch(tmp_path, monkeypatch):
    runtime, engine = make_runtime(tmp_path)
    enqueue(runtime)
    checks = []
    def waiting():
        checks.append(True)
        return len(checks) >= 2
    monkeypatch.setattr(runtime, "_recorded_jobs_waiting", waiting)
    assert runtime._run_idle_embedding_batch() is False
    assert engine.batch_calls == 0
    cache, key = runtime._get_embedding_cache()
    assert cache.cursor(key) == ("", 0)
    assert runtime.store.crop_queue_total_summary()["pending"] == 1


def test_invalid_landmarks_remain_pending_for_night_fallback(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    enqueue(runtime, points=[])
    assert runtime._run_idle_embedding_batch() is True
    assert engine.batch_calls == 0
    assert runtime.store.crop_queue_total_summary()["pending"] == 1
    assert runtime._embedding_precompute_status["prepared"] == 0


def test_watermark_reset_picks_up_late_historical_crops(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    late = datetime(2026, 10, 10, 20, 55, tzinfo=BUSINESS_TIME_ZONE)
    enqueue(runtime, 0, captured_at=late)
    runtime._run_idle_embedding_batch()
    # An empty page resets the cursor without mutating the queue.
    runtime._run_idle_embedding_batch()
    enqueue(runtime, 1, captured_at=late - timedelta(days=1))
    runtime._embedding_precompute_next_at = 0
    assert runtime._run_idle_embedding_batch() is True
    assert runtime._embedding_precompute_status["prepared"] == 2
    assert runtime.store.crop_queue_total_summary()["pending"] == 2


def test_cache_failure_falls_back_to_normal_night_processing(tmp_path, monkeypatch):
    runtime, engine = make_runtime(tmp_path)
    item = enqueue(runtime)
    monkeypatch.setattr(runtime, "_get_embedding_cache", lambda: (_ for _ in ()).throw(OSError("cache offline")))
    assert runtime._run_idle_embedding_batch() is False
    assert runtime._stop.is_set() is False
    prepared = runtime._prepare_queued_crop_batch([item])
    assert prepared[0][2] is not None
    assert engine.individual_calls == 1
    assert runtime.store.crop_queue_total_summary()["pending"] == 1


def test_defer_survives_restart_without_marking_queue_complete(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    item = enqueue(runtime)
    today = datetime.now(BUSINESS_TIME_ZONE)
    run_date = today.date().isoformat()
    runtime._begin_automatic_batch(run_date)
    runtime._manual_detection_ready.set()
    previous_completion = runtime._automatic_batch_completed_date
    response = runtime.request_defer_night_batch()
    runtime._finish_deferred_batch()
    assert response["deferred_date"] == run_date
    assert runtime._detection_paused is False
    assert runtime._automatic_batch_requested.is_set() is False
    assert runtime._automatic_batch_completed_date == previous_completion
    assert runtime.store.runtime_state(AUTOMATIC_BATCH_COMPLETED_STATE_KEY) == previous_completion
    assert runtime.store.crop_processing_result(item["id"])["status"] == "pending"
    reopened = StationRuntime(runtime.config_manager)
    assert reopened._automatic_batch_due_date(today.replace(hour=23, minute=59)) == ""
    tomorrow = (today + timedelta(days=1)).replace(hour=0, minute=30)
    assert reopened._automatic_batch_due_date(tomorrow) == tomorrow.date().isoformat()


def test_consumed_cache_removed_in_batch_but_pending_vector_kept(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    items = [enqueue(runtime, index) for index in range(2)]
    runtime._run_idle_embedding_batch()
    runtime._embedding_cache_consumed_ids = [items[0]["id"]]
    runtime._flush_consumed_embedding_cache()
    cache, key = runtime._get_embedding_cache()
    assert set(cache.get_many(key, items)) == {items[1]["id"]}
    assert runtime._embedding_cache_consumed_ids == []


def test_cached_vector_generates_attendance_for_original_capture_day(tmp_path):
    runtime, engine = make_runtime(tmp_path)
    person = {"person_key": "student:cache", "person_type": "student", "remote_id": 11, "name": "Alumno Prueba"}
    runtime.store.replace_bootstrap([
        {"key": person["person_key"], "type": "student", "id": 11, "name": person["name"],
         "reference_available": False, "reference_version": "isolated-v1"},
    ], [])
    runtime._camera_labels = {"primary": "ELP 1"}
    runtime._camera_ids = {"primary": "cancha_1"}
    engine.match_known = lambda embedding: SimpleNamespace(
        matched=True, person=person, candidates=[person], similarity=0.74, margin=0.14,
    )
    item = enqueue(runtime)
    runtime._run_idle_embedding_batch()
    prepared = runtime._prepare_queued_crop_batch([item])[0]
    claimed = runtime.store.claim_pending_crop(item["id"])
    runtime._process_claimed_queued_crop(
        claimed, manual_run=False, image=prepared[1], detected=prepared[2], embedding_prepared=True,
    )
    assert runtime.store.crop_processing_result(item["id"])["status"] == "processed"
    with runtime.store.read_connection() as db:
        row = db.execute("select presence_date,subject_key from daily_presence").fetchone()
        assert row["presence_date"] == "2026-10-10"
        assert row["subject_key"] == person["person_key"]
        assert db.execute("select count(*) from face_crops").fetchone()[0] == 1
    assert engine.batch_calls == 1
    assert engine.individual_calls == 0
    cache, key = runtime._get_embedding_cache()
    runtime._flush_consumed_embedding_cache()
    with cache._connection() as db:
        assert db.execute("select count(*) from embeddings where model_key=?", (key,)).fetchone()[0] == 0


def test_defer_stops_between_results_without_claiming_the_rest(tmp_path, monkeypatch):
    runtime, engine = make_runtime(tmp_path)
    runtime.config_manager.update({"night_batch_start_time": "00:00"})
    items = [enqueue(runtime, index) for index in range(4)]
    runtime._run_idle_embedding_batch()
    run_date = datetime.now(BUSINESS_TIME_ZONE).date().isoformat()
    runtime._night_roster_prepared_date = run_date
    runtime._begin_automatic_batch(run_date)
    runtime._manual_detection_ready.set()
    calls = []
    def process(item, **kwargs):
        calls.append(item["id"])
        runtime.store.finish_crop_processing(item["id"], status="processed", expected_status="processing")
        runtime.request_defer_night_batch()
    finish = runtime._finish_deferred_batch
    def finish_and_exit():
        finish()
        runtime._stop.set()
    monkeypatch.setattr(runtime, "_process_claimed_queued_crop", process)
    monkeypatch.setattr(runtime, "_finish_deferred_batch", finish_and_exit)
    worker = Thread(target=runtime._batch_loop)
    worker.start()
    worker.join(timeout=5)
    runtime._stop.set()
    assert not worker.is_alive()
    assert calls == [items[0]["id"]]
    summary = runtime.store.crop_queue_total_summary()
    assert summary["processed"] == 1
    assert summary["pending"] == 3
    assert summary["processing"] == 0
    assert runtime._detection_paused is False
    assert runtime.store.runtime_state(AUTOMATIC_BATCH_COMPLETED_STATE_KEY) == ""
