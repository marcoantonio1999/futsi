from datetime import datetime, timedelta, timezone
from io import BytesIO
import json
from pathlib import Path

from PIL import Image
import pytest

from face_station.experiments.beverage_capture import (
    capture_one, collect, jpeg_metadata, snapshot_online, snapshot_source,
)
from face_station.experiments.beverage_trial import (
    performance_summary, readiness_reason, select_samples, suppress_duplicates, write_viewer,
)


def ready():
    return {"running": True, "state": "running", "crop_queue": {
        "automatic": {"completed_date": "2026-11-10", "active": False},
        "pending": 0, "processing": 0, "embedding_precompute": {"state": "waiting_crops"}},
        "recorded_pipeline": {"queue": {"pending": 0, "processing": 0, "error": 9}}}


def test_sources_are_snapshots_not_video_streams_and_credentials_are_not_in_url():
    url, auth, kind = snapshot_source({"camera_url": "http://192.168.1.42:8080/stream"}, "primary")
    assert url == "http://192.168.1.42:8080/snapshot"
    assert auth is None and kind == "relay_snapshot"
    url, auth, kind = snapshot_source({"secondary_camera_url": "rtsp://user:password@192.168.1.55:554/cam/realmonitor?channel=2&subtype=0"}, "secondary")
    assert url == "http://192.168.1.55/cgi-bin/snapshot.cgi?channel=2"
    assert "password" not in url
    assert auth.username == "user" and kind == "dahua_snapshot"


def test_both_relay_state_formats_fail_closed():
    assert snapshot_online({"online": True})
    assert snapshot_online({"ok": True, "result": {"source": {"online": True}}})
    for state in ({}, {"online": False}, {"online": "true"}, {"result": {"source": {"online": False}}}):
        assert not snapshot_online(state)


def test_jpeg_keeps_original_dimensions_and_rejects_preview_or_partial():
    stream = BytesIO()
    Image.new("RGB", (1920, 1080)).save(stream, format="JPEG")
    info = jpeg_metadata(stream.getvalue())
    assert (info["width"], info["height"]) == (1920, 1080)
    assert len(info["sha256"]) == 64
    with pytest.raises(ValueError):
        jpeg_metadata(stream.getvalue()[:-2])
    tiny = BytesIO()
    Image.new("RGB", (320, 180)).save(tiny, format="JPEG")
    with pytest.raises(ValueError):
        jpeg_metadata(tiny.getvalue())


def test_inactive_camera_does_not_open_any_connection(tmp_path):
    result = capture_one({}, "primary", {"connected": True, "capture_pipeline": {"recording": False}}, tmp_path,
                         datetime.now(timezone.utc))
    assert result["reason"] == "not_recording"
    assert not list(tmp_path.iterdir())


def test_one_day_duration_is_bounded_before_any_network(tmp_path):
    with pytest.raises(ValueError):
        collect(tmp_path, tmp_path / "config.json", datetime.now(timezone.utc) + timedelta(days=3), "http://not-used")


def test_gpu_gate_waits_for_the_actual_night_and_all_face_work():
    status = ready()
    assert readiness_reason(status, "2026-11-10") == ""
    assert readiness_reason(status, "2026-11-09") == "waiting_nightly_attendance"
    status["crop_queue"]["automatic"]["active"] = True
    assert readiness_reason(status, "2026-11-10") == "waiting_nightly_attendance"
    status = ready()
    status["crop_queue"]["pending"] = 1
    assert readiness_reason(status, "2026-11-10") == "waiting_face_crops"
    status = ready()
    status["crop_queue"]["embedding_precompute"]["state"] = "preparing"
    assert readiness_reason(status, "2026-11-10") == "waiting_vectors"
    status = ready()
    status["recorded_pipeline"]["queue"]["processing"] = 1
    assert readiness_reason(status, "2026-11-10") == "waiting_videos"
    status["recorded_pipeline"]["queue"] = {}
    assert readiness_reason(status, "2026-11-10") == "missing_queue_status"


def test_sampling_is_distributed_across_all_cameras_and_capture_times(tmp_path):
    for camera in ("primary", "secondary", "tertiary"):
        directory = tmp_path / "images" / camera
        directory.mkdir(parents=True)
        for minute in range(20):
            target = directory / f"{minute:02d}.jpg"
            target.write_bytes(b"test image")
            target.with_suffix(".json").write_text(json.dumps({"status": "captured", "camera": camera,
                "minute": f"2026-11-09T19:{minute:02d}:00-06:00", "path": str(target.relative_to(tmp_path))}), encoding="utf-8")
    rows = select_samples(tmp_path, 12)
    assert len(rows) == 12
    for camera in ("primary", "secondary", "tertiary"):
        samples = [row for row in rows if row["camera"] == camera]
        assert len(samples) == 4
        assert samples[0]["minute"].endswith("19:00:00-06:00")
        assert samples[-1]["minute"].endswith("19:19:00-06:00")
    assert len({row["path"] for row in rows}) == 12


def test_sampling_rejects_paths_outside_experiment(tmp_path):
    outside = tmp_path / "outside.jpg"
    outside.write_bytes(b"test")
    root = tmp_path / "trial"
    camera = root / "images" / "primary"
    camera.mkdir(parents=True)
    (camera / "bad.json").write_text(json.dumps({"status": "captured", "path": str(outside)}), encoding="utf-8")
    assert select_samples(root, 100) == []


def test_the_same_bottle_under_two_prompts_is_not_counted_twice():
    rows = suppress_duplicates([{"box": [1, 1, 20, 30], "score": .6},
                                {"box": [2, 2, 20, 30], "score": .8},
                                {"box": [100, 1, 120, 30], "score": .5}])
    assert len(rows) == 2
    assert rows[0]["score"] == .8


def test_cost_is_labeled_as_projection_not_a_full_scan():
    rows = [{"status": "analyzed", "total_seconds": 10, "detections": []},
            {"status": "analyzed", "total_seconds": 1, "detections": [{"box": []}]},
            {"status": "analyzed", "total_seconds": 3, "detections": []}]
    result = performance_summary(rows, 1000)
    assert result["first_image_seconds"] == 10
    assert result["mean_seconds_per_image"] == 2
    assert result["estimated_all_image_seconds"] == 2000
    assert result["sample_is_not_full_day_scan"]
    assert result["images_with_detections"] == 1
    assert performance_summary([], 100)["estimated_all_image_seconds"] is None


def test_viewer_shows_positive_evidence_and_negative_samples_without_unsafe_html(tmp_path):
    row = {"path": "images/primary/one.jpg", "camera": "primary", "label": "<script>", "minute": "19:00",
           "detections": [{"box": [0, 0, 1, 1]}], "annotated_path": "detections/primary/one.jpg"}
    write_viewer(tmp_path, {"results": [row], "performance": {"analyzed": 1}})
    content = (tmp_path / "report.html").read_text(encoding="utf-8")
    assert "<script>" not in content
    assert "&lt;script&gt;" in content
    assert "incluidas las que no tuvieron coincidencias" in content
    assert "no confirman alcohol" in content
