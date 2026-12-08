from datetime import datetime, timedelta
from hashlib import sha256
from types import SimpleNamespace

import pytest
import numpy as np

from face_station.experiments import beverage_gpu_replay as replay
from face_station.experiments.beverage_capture import LOCAL, atomic_json, read_json
from face_station.experiments.beverage_trial import PROMPT, chunk_attention_queries


def capture_fixture(tmp_path, count=16):
    run_dir, models_dir = tmp_path / "capture", tmp_path / "models"
    images, model = run_dir / "images" / "primary", models_dir / "dino"
    images.mkdir(parents=True)
    model.mkdir(parents=True)
    (model / "model.safetensors").touch()
    atomic_json(models_dir / "manifest.json", {"models": {"dino": {"revision": "test", "path": str(model)}}})
    atomic_json(run_dir / "capture.json", {"state": "captured", "counts": {"captured": count}})
    samples = []
    for i in range(count):
        image = images / f"{i:02d}.jpg"
        payload = str(i).encode()
        image.write_bytes(payload)
        row = {"path": image.relative_to(run_dir).as_posix(), "camera": "primary", "status": "captured",
               "minute": f"2026-11-09T19:{i:02d}:00-06:00", "width": 1280, "height": 720,
               "sha256": sha256(payload).hexdigest()}
        atomic_json(image.with_suffix(".json"), row)
        samples.append(row)
    cpu = {"state": "completed", "device": "cpu", "prompt": PROMPT, "slimsam": False,
           "box_threshold": .35, "text_threshold": .25, "model_revisions": {"dino": "test"},
           "results": [{**samples[0], "status": "analyzed", "total_seconds": 32.8, "detections": []}]}
    atomic_json(run_dir / "analysis-cpu.json", cpu)
    return run_dir, models_dir, samples


def ready_status():
    return {"running": True, "state": "running", "crop_queue": {
        "automatic": {"completed_date": "2026-11-12"},
        "manual": {"requested": False}, "pending": 0, "processing": 0,
        "embedding_precompute": {"state": "waiting_crops"}},
        "recorded_pipeline": {"state": "recording", "queue": {"pending": 0, "processing": 0}}}


def test_only_a_night_with_finished_faceguard_work_can_start(tmp_path, monkeypatch):
    for hour, minute, expected in [(0, 29, "outside_night"), (0, 30, ""), (8, 29, ""), (8, 30, "outside_night")]:
        monkeypatch.setattr(replay, "local_now", lambda: datetime(2026, 11, 12, hour, minute, tzinfo=LOCAL))
        assert replay.window_reason(tmp_path) == expected
    (tmp_path / "STOP").touch()
    assert replay.window_reason(tmp_path) == "stopped"
    status = ready_status()
    assert replay.production_reason(status, "2026-11-12") == ""
    assert replay.production_reason(status, "2026-11-13") == "waiting_nightly_attendance"
    status["crop_queue"]["manual"]["requested"] = True
    assert replay.production_reason(status, "2026-11-12") == "waiting_manual_attendance"
    status["crop_queue"]["manual"]["requested"] = False
    status["recorded_pipeline"]["state"] = "processing"
    assert replay.production_reason(status, "2026-11-12") == "waiting_video_pipeline"
    status["recorded_pipeline"]["state"] = "recording"
    status["crop_queue"]["embedding_precompute"]["state"] = "preparing"
    assert replay.production_reason(status, "2026-11-12") == "waiting_vectors"


def test_low_vram_blocks_before_loading_cuda(tmp_path, monkeypatch):
    monkeypatch.setattr(replay, "local_now", lambda: datetime(2026, 11, 12, 4, tzinfo=LOCAL))
    monkeypatch.setattr(replay, "system_memory_mib", lambda: 4096)
    monkeypatch.setattr(replay.subprocess, "run", lambda *args, **kwargs: SimpleNamespace(stdout="2211"))
    response = SimpleNamespace(json=ready_status, raise_for_status=lambda: None)
    session = SimpleNamespace(get=lambda *args, **kwargs: response)
    monkeypatch.setattr(replay, "TrialDetector", lambda *args, **kwargs: pytest.fail("CUDA was loaded before the guard"))
    report = replay.attempt(tmp_path, tmp_path, session)
    assert report["waiting_for"] == "waiting_gpu_memory"


def test_daytime_window_is_only_available_for_a_bounded_explicit_run(tmp_path, monkeypatch):
    now = datetime(2026, 11, 11, 14, tzinfo=LOCAL)
    monkeypatch.setattr(replay, "local_now", lambda: now)
    assert replay.window_reason(tmp_path) == "outside_night"
    assert replay.window_reason(tmp_path, until=now + timedelta(minutes=30)) == ""
    assert replay.window_reason(tmp_path, until=now) == "outside_immediate_window"
    assert replay.window_reason(tmp_path, until=now + timedelta(hours=2)) == "outside_immediate_window"


def test_query_chunking_keeps_the_order_and_values():
    points = np.arange(42).reshape(2, 7, 3)
    weights = np.linspace(.1, 1, 42).reshape(2, 7, 3)
    calls = []

    def kernel(value, shapes, shape_list, start_indices, queries, query_weights, step):
        calls.append(queries.shape[1])
        return (queries * query_weights).sum(axis=-1)

    def cat(arrays, *, dim):
        return np.concatenate(arrays, axis=dim)

    chunked = chunk_attention_queries(kernel, cat, chunk_size=3)
    output = chunked(None, None, None, None, points, weights, 64)
    assert calls == [3, 3, 1]
    np.testing.assert_array_equal(output, (points * weights).sum(axis=-1))


def test_gpu_yields_and_resumes_without_reprocessing_cpu_or_cuda_rows(tmp_path, monkeypatch):
    run_dir, models_dir, samples = capture_fixture(tmp_path)
    seen = []

    class Detector:
        def __init__(self, _models, use_sam, *, device, cuda_memory_mib):
            assert device == "cuda" and not use_sam
            assert cuda_memory_mib == replay.CUDA_BUDGET_MIB

        def analyze(self, _run, sample):
            seen.append(sample["path"])
            return {**sample, "status": "analyzed", "detections": [], "total_seconds": .1}

    monkeypatch.setattr(replay, "TrialDetector", Detector)
    monkeypatch.setattr(replay, "window_reason", lambda *args, **kwargs: "")
    monkeypatch.setattr(replay, "work_block",
                        lambda *args, **kwargs: "waiting_videos" if len(seen) >= 12 else "")
    report = replay.attempt(run_dir, models_dir, None)
    assert report["state"] == "incomplete" and report["waiting_for"] == "waiting_videos"
    assert report["performance"]["analyzed"] == 13 and report["gpu_performance"]["analyzed"] == 12
    monkeypatch.setattr(replay, "work_block", lambda *args, **kwargs: "")
    report = replay.attempt(run_dir, models_dir, None)
    assert report["state"] == "completed" and report["target"] == 16 and report["cpu_reused"] == 1
    assert report["gpu_performance"]["analyzed"] == 15
    assert report["gpu_performance"]["mean_seconds_per_image"] == .1
    assert seen == [sample["path"] for sample in samples[1:]]
    assert read_json(run_dir / "analysis-cpu.json")["results"][0]["total_seconds"] == 32.8


def test_missing_original_is_not_silently_excluded_from_the_total(tmp_path):
    run_dir, models_dir, samples = capture_fixture(tmp_path)
    (run_dir / samples[-1]["path"]).unlink()
    with pytest.raises(ValueError, match="inventory"):
        replay.saved_inputs(run_dir, models_dir)


def test_daily_gpu_mode_uses_proven_mixed_precision_without_extra_image_copies(tmp_path, monkeypatch):
    run_dir, models_dir, samples = capture_fixture(tmp_path, count=2)
    (run_dir / "analysis-cpu.json").unlink()
    analyzed = []

    class Detector:
        def __init__(self, _models, use_sam, *, device, cuda_memory_mib, half):
            assert device == "cuda" and half and not use_sam
            assert cuda_memory_mib == replay.IMMEDIATE_BUDGET_MIB

        def analyze(self, _run, sample, *, annotate):
            assert not annotate
            analyzed.append(sample["path"])
            return {**sample, "status": "analyzed", "detections": [], "total_seconds": .1}

    monkeypatch.setattr(replay, "TrialDetector", Detector)
    monkeypatch.setattr(replay, "window_reason", lambda *args, **kwargs: "")
    monkeypatch.setattr(replay, "work_block", lambda *args, **kwargs: "" if kwargs.get("daily") else "wrong_profile")
    report = replay.attempt(run_dir, models_dir, None, daily=True)
    assert report["state"] == "completed" and report["cpu_reused"] == 0
    assert analyzed == [sample["path"] for sample in samples]


def test_controller_publishes_only_after_cuda_process_exits_and_only_once(tmp_path, monkeypatch):
    report_path = tmp_path / replay.REPORT
    events = []

    def worker(args, **_kwargs):
        assert "attempt" in args
        atomic_json(report_path, {"state": "completed", "performance": {"analyzed": 988},
                                 "gpu_performance": {"analyzed": 888}})
        events.append("cuda_exited")
        return SimpleNamespace(returncode=0)

    def publish(*_args, **_kwargs):
        assert events == ["cuda_exited"]
        events.append("published")

    monkeypatch.setattr(replay, "window_reason", lambda *args, **kwargs: "")
    monkeypatch.setattr(replay, "work_block", lambda *args, **kwargs: "")
    monkeypatch.setattr(replay.subprocess, "run", worker)
    monkeypatch.setattr(replay, "publish", publish)
    replay.run_window(tmp_path, tmp_path, None)
    replay.run_window(tmp_path, tmp_path, None)
    assert events == ["cuda_exited", "published"]
    assert read_json(report_path)["published_analyzed"] == 988
