from datetime import datetime, timedelta
from hashlib import sha256
from io import BytesIO

import pytest
from PIL import Image

from face_station.experiments import beverage_capture as capture, beverage_daily as daily
from face_station.experiments.beverage_capture import LOCAL, atomic_json, read_json


def jpeg_bytes():
    buffer = BytesIO()
    Image.new("RGB", (640, 360)).save(buffer, format="JPEG")
    return buffer.getvalue()


def test_two_distinct_slots_in_a_minute_and_recovery_inventory(tmp_path, monkeypatch):
    payload = jpeg_bytes()

    class Response:
        def __enter__(self): return self
        def __exit__(self, *_args): pass
        def raise_for_status(self): pass
        def iter_content(self, _size): return [payload]

    class Session(Response):
        def get(self, _url, **_kwargs): return Response()

    monkeypatch.setattr(capture.requests, "Session", Session)
    camera = {"connected": True, "capture_pipeline": {"recording": True}}
    config = {"camera_url": "rtsp://example.invalid/preview"}
    first = datetime(2026, 11, 12, 16, 3, 18, tzinfo=LOCAL)
    a = capture.sample_slot(first, 30)
    b = capture.sample_slot(first + timedelta(seconds=16), 30)
    rows = [capture.capture_one(config, "primary", camera, tmp_path, slot, 30) for slot in (a, b)]
    assert [a.second, b.second] == [0, 30]
    assert all(row["status"] == "captured" for row in rows)
    assert rows[0]["path"] != rows[1]["path"]
    assert capture.capture_one(config, "primary", camera, tmp_path, b, 30)["status"] == "existing"
    assert capture.capture_inventory(tmp_path) == (2, len(payload) * 2)


def test_midnight_samples_before_cutoff_stay_with_the_previous_evening():
    cutoff = datetime(2026, 11, 13, 0, 30, tzinfo=LOCAL)
    assert daily.capture_window(cutoff - timedelta(seconds=1)) == ("2026-11-12", cutoff)
    assert daily.capture_window(cutoff) == ("2026-11-13", cutoff + timedelta(days=1))


def test_history_lists_capture_and_report_dates_without_reading_their_contents(tmp_path):
    gallery = tmp_path / "gallery"
    (gallery / "2026-11-13" / "frames").mkdir(parents=True)
    (gallery / "months").mkdir()
    atomic_json(gallery / "2026-11-12" / "capture.json", {"state": "collecting"})
    atomic_json(gallery / "2026-11-09" / "index.json", {"state": "completed"})
    daily.publish_history(gallery)
    history = gallery / "history.json"
    assert read_json(history) == {"version": 1, "days": ["2026-11-12", "2026-11-09"]}
    before = history.stat().st_mtime_ns
    daily.publish_history(gallery)
    assert history.stat().st_mtime_ns == before


def test_restart_closes_a_previous_capture_without_touching_the_active_day(tmp_path):
    root, gallery = tmp_path / "runs", tmp_path / "gallery"
    now = datetime(2026, 11, 13, 4, tzinfo=LOCAL)
    for at in (now, now - timedelta(days=1)):
        day, until = daily.capture_window(at)
        atomic_json(root / day / "capture.json", {"state": "collecting", "until": until.isoformat(), "counts": {"captured": 4}})
    daily.close_interrupted_days(root, gallery, now)
    assert read_json(root / "2026-11-13" / "capture.json")["state"] == "collecting"
    assert read_json(root / "2026-11-12" / "capture.json")["state"] == "captured"
    assert read_json(gallery / "2026-11-12" / "capture.json")["captured"] == 0


def test_only_published_negatives_from_daily_run_are_removed(tmp_path, monkeypatch):
    run = tmp_path / "runs" / "2026-11-30"
    gallery = tmp_path / "gallery"
    images = run / "images" / "primary"
    images.mkdir(parents=True)
    start = "2026-11-30T21:05:00-06:00"
    end = "2026-12-01T00:30:00-06:00"
    atomic_json(run / "capture.json", {"started_at": start, "until": end, "counts": {"captured": 2}})
    positive, negative = [images / f"20261130-2105{sec:02d}.jpg" for sec in (0, 30)]
    payload = jpeg_bytes()
    for file in (positive, negative):
        file.write_bytes(payload)
    row = {"status": "analyzed", "camera": "primary", "minute": start, "width": 640, "height": 360,
           "sha256": sha256(payload).hexdigest()}
    first = {**row, "path": positive.relative_to(run).as_posix(),
             "detections": [{"box": [10, 10, 20, 40], "prompt_label": "a can"}]}
    second = {**row, "path": negative.relative_to(run).as_posix(), "detections": []}
    report = {"state": "incomplete", "results": [second], "performance": {"analyzed": 1}, "target": 2}
    atomic_json(run / daily.replay.REPORT, report)
    monkeypatch.setattr(daily, "MIN_PREVIEW_FREE_BYTES", 0)
    daily.publish_day(run, gallery)
    assert positive.exists() and negative.exists() and not (run / "published.json").exists()
    report.update(state="completed", results=[first, second], performance={"analyzed": 2})
    atomic_json(run / daily.replay.REPORT, report)
    daily.publish_day(run, gallery)
    manifest = read_json(gallery / run.name / "index.json")
    assert manifest["analyzed"] == 2 and len(manifest["items"]) == 1
    assert read_json(gallery / "history.json")["days"] == [run.name]
    assert positive.exists() and not negative.exists()
    assert read_json(gallery / "months" / "2026-11.json")["days"][run.name] == [[manifest["items"][0]["id"]]]
    assert read_json(gallery / "months" / "2026-12.json")["days"][run.name] == []
    assert read_json(run / "published.json")["negative_frames_removed"] == 1


def test_cleanup_rejects_escape_before_removing_any_file(tmp_path):
    outside = tmp_path / "outside.jpg"
    outside.touch()
    with pytest.raises(ValueError, match="sample path"):
        daily.prune_negative_frames(tmp_path / "run", {
            "state": "completed", "results": [{"status": "analyzed", "detections": [],
                                                "camera": "primary", "path": "../outside.jpg"}],
        }, {"state": "completed", "analyzed": 1, "captured": 1})
    assert outside.exists()


def test_refilter_updates_gallery_and_monthly_counts_without_reanalyzing_or_removing_photos(tmp_path):
    gallery, backup = tmp_path / "gallery", tmp_path / "undo"
    daily_dir = gallery / "daily"
    day = "2026-11-30"
    report = {"version": 1, "state": "completed", "started_at": f"{day}T15:40:00-06:00",
              "ended_at": "2026-12-01T00:30:00-06:00", "analyzed": 2, "captured": 2, "target": 2}
    frame_name = "a" * 24 + ".jpg"
    gate = {"id": "gate", "camera": "tertiary", "kind": "container", "file": frame_name,
            "width": 1280, "height": 720, "box": [50, 6, 1126, 712], "captured_at": f"{day}T15:43:00-06:00"}
    small = {**gate, "id": "keep", "kind": "can", "box": [120, 250, 154, 302]}
    report["items"] = [gate, small]
    report_file = daily_dir / day / "index.json"
    frame = daily_dir / day / "frames" / frame_name
    month_file = daily_dir / "months" / "2026-11.json"
    month = {"version": 1, "days": {"2026-11-29": ["not-affected"], day: ["gate", "keep"]}}
    atomic_json(report_file, report)
    atomic_json(month_file, month)
    frame.parent.mkdir()
    frame.write_bytes(b"unchanged JPEG placeholder")

    preview = daily.refilter_published(gallery)
    assert preview == {"applied": False, "reports": [{"report": day, "before": 2, "after": 1, "filtered": {"elp2_oversized": 1}}]}
    assert read_json(report_file) == report and read_json(month_file) == month and not backup.exists()
    assert daily.refilter_published(gallery, backup_dir=backup)["reports"] == preview["reports"]
    assert read_json(report_file) == {**report, "items": [small], "groups": [["keep"]]}
    assert read_json(month_file) == {"version": 2, "days": {"2026-11-29": [["not-affected"]], day: [["keep"]]}}
    assert read_json(daily_dir / "months" / "2026-12.json")["days"] == {day: []}
    assert read_json(backup / "daily" / day / "index.json") == report
    assert read_json(backup / "daily" / "months" / "2026-11.json") == month
    assert frame.read_bytes() == b"unchanged JPEG placeholder"
    assert daily.refilter_published(gallery)["reports"][0]["filtered"] == {}


def test_regroup_keeps_all_photos_and_counts_a_cross_midnight_group_once(tmp_path):
    gallery = tmp_path / "gallery"
    day = "2026-11-30"
    report_file = gallery / "daily" / day / "index.json"
    first = {"id": "first", "camera": "secondary", "file": "one.jpg", "width": 100,
             "height": 100, "box": [10, 20, 30, 40], "captured_at": f"{day}T23:59:50-06:00"}
    last = {**first, "id": "last", "file": "two.jpg", "captured_at": "2026-12-01T00:00:20-06:00"}
    report = {"version": 1, "state": "completed", "started_at": first["captured_at"], "ended_at": last["captured_at"],
              "items": [last, first]}
    atomic_json(report_file, report)
    frames = report_file.parent / "frames"
    frames.mkdir()
    for name in ("one.jpg", "two.jpg"):
        (frames / name).write_bytes(name.encode())
    preview = daily.regroup_published(gallery)
    assert not preview["applied"] and preview["reports"][0]["groups"] == 1
    assert read_json(report_file) == report
    backup = tmp_path / "metadata"
    assert daily.regroup_published(gallery, backup_dir=backup)["applied"]
    assert read_json(backup / report_file.relative_to(gallery)) == report
    assert read_json(report_file) == {**report, "groups": [["first", "last"]]}
    months = gallery / "daily" / "months"
    assert read_json(months / "2026-11.json")["days"] == {day: [["first", "last"]]}
    assert read_json(months / "2026-12.json")["days"] == {day: []}
    assert [(frames / name).read_bytes() for name in ("one.jpg", "two.jpg")] == [b"one.jpg", b"two.jpg"]
