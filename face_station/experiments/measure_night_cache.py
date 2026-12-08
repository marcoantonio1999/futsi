"""One-off, read-only measurement: no engine restart or attendance writes.

The complete night is OBSERVED, not run twice. Saved time is an estimate from
a bounded paired ArcFace/cache calibration; never call it a measured A/B night.
Only the measurement report is written. GPU calibration yields to video work
and is forbidden within five minutes of the scheduled nightly start.
"""
from __future__ import annotations

import argparse
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sqlite3
import statistics
import subprocess
import sys
import time
from types import SimpleNamespace

for variable in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[variable] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import numpy as np
import requests

from face_station.app.config import StationConfig
from face_station.app.embedding_cache import CropEmbeddingCache, model_cache_key
from face_station.app.time_utils import BUSINESS_TIME_ZONE


def save_report(path: Path, report: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(path)


def read_only(path: Path):
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=2)
    db.row_factory = sqlite3.Row
    db.execute("pragma query_only=ON")
    return db


def readonly_cache(path: Path) -> CropEmbeddingCache:
    # Exercise the production lookup unchanged, but prohibit cache writes.
    cache = object.__new__(CropEmbeddingCache)
    cache.path = path
    @contextmanager
    def connection():
        db = read_only(path)
        try:
            yield db
        finally:
            db.close()
    cache._connection = connection
    return cache


def compact_status(status: dict) -> dict:
    queue = status.get("crop_queue", {})
    video = status.get("recorded_pipeline", {}).get("queue", {})
    maintenance = queue.get("evidence_maintenance", {})
    return {
        "observed_at": datetime.now(timezone.utc).isoformat(),
        "running": status.get("running", False),
        "automatic": dict(queue.get("automatic", {})),
        "batch_state": queue.get("batch_state", ""),
        "pending": queue.get("pending", 0),
        "processing": queue.get("processing", 0),
        "processed": queue.get("batch_processed", 0),
        "discarded": queue.get("batch_discarded", 0),
        "failed": queue.get("batch_failed", 0),
        "direct_embeddings": queue.get("direct_embeddings", 0),
        "detection_fallbacks": queue.get("detection_fallbacks", 0),
        "embedding_batches": queue.get("embedding_batches", 0),
        "embedding_batch_failures": queue.get("embedding_batch_failures", 0),
        "quality": dict(status.get("reference_admission", {}).get("comparison_first", {})),
        "sqlite_writes": dict(queue.get("sqlite_writes", {})),
        "evidence_maintenance": {key: maintenance.get(key, "") for key in
                                 ("status", "started_at", "finished_at", "last_error")},
        "cache": dict(queue.get("embedding_precompute", {})),
        "video_pending": video.get("pending", 0),
        "video_processing": video.get("processing", 0),
        "video_errors": video.get("error", 0),
        "recording_cameras": sum(bool(c.get("capture_pipeline", {}).get("recording"))
                                 for c in status.get("cameras", {}).values()),
    }


def get_status(url: str) -> dict:
    started = time.perf_counter()
    response = requests.get(url.rstrip("/") + "/api/status", timeout=(3, 45))
    response.raise_for_status()
    result = compact_status(response.json())
    result["observer_query_seconds"] = time.perf_counter() - started
    return result


def calibration_allowed(snapshot: dict, deadline: datetime, now: datetime | None = None) -> bool:
    now = now or datetime.now(BUSINESS_TIME_ZONE)
    return bool(now < deadline - timedelta(minutes=5) and snapshot["running"]
                and not snapshot["automatic"].get("active")
                and snapshot["cache"].get("state") != "preparing"
                and not snapshot["video_pending"] and not snapshot["video_processing"]
                and not snapshot["processing"])


def summarize(samples: list[dict], calibration: dict, run_date: str) -> dict:
    relevant = [s for s in samples if s["automatic"].get("run_date") == run_date
                or (s["automatic"].get("completed_date") == run_date
                    and s["automatic"].get("started_at"))]
    if not relevant:
        return {"status": "waiting_start", "estimate_is_not_full_night_ab": True}
    latest = relevant[-1]
    starts = {s["automatic"].get("started_at") for s in relevant}
    starts.discard("")
    automatic = latest["automatic"]
    completed = bool(not automatic.get("active") and automatic.get("completed_date") == run_date
                     and automatic.get("finished_at"))
    baseline = int(samples[0]["cache"].get("cache_hits", 0)) if samples else 0
    hits = max(0, int(latest["cache"].get("cache_hits", 0)) - baseline)
    result = {"status": "completed" if completed else "running", "cache_hits_observed": hits,
              "processed": latest["processed"], "discarded": latest["discarded"],
              "failed": latest["failed"], "last_error": automatic.get("last_error", ""),
              "started_at": automatic.get("started_at", ""),
              "finished_at": automatic.get("finished_at", ""),
              "multiple_run_starts": len(starts) > 1, "estimate_is_not_full_night_ab": True}
    result["measured_quality_seconds"] = float(latest.get("quality", {}).get("quality_latency_ms", 0)) / 1000
    result["quality_evaluated"] = latest.get("quality", {}).get("quality_evaluated", 0)
    result["sqlite_writes"] = dict(latest.get("sqlite_writes", {}))
    maintenance = latest.get("evidence_maintenance", {})
    if maintenance.get("started_at") and automatic.get("started_at"):
        start = datetime.fromisoformat(maintenance["started_at"])
        if start >= datetime.fromisoformat(automatic["started_at"]):
            end = datetime.fromisoformat(maintenance.get("finished_at") or latest["observed_at"])
            result["measured_evidence_maintenance_seconds"] = max(0, (end - start).total_seconds())
    if automatic.get("started_at"):
        end = automatic.get("finished_at") if completed else latest["observed_at"]
        result["measured_elapsed_seconds"] = max(0, (datetime.fromisoformat(end)
            - datetime.fromisoformat(automatic["started_at"])).total_seconds())
    if calibration.get("status") == "measured" and len(starts) == 1:
        result["estimated_saved_seconds"] = hits * (calibration["arcface_seconds_per_vector"]
                                                    - calibration["cache_seconds_per_vector"])
        result["estimate_basis"] = "Paired warm 64-crop sample; image reads excluded from BOTH paths."
    return result


def calibrate(args, deadline: datetime) -> dict:
    import cv2
    import onnxruntime as ort
    from insightface import model_zoo
    from face_station.app.recognition import FaceEngine, _preload_gpu_dependencies, validate_insightface_landmarks

    snapshot = get_status(args.url)
    if not calibration_allowed(snapshot, deadline):
        return {"status": "skipped", "reason": "Video/night priority or calibration deadline."}
    config = StationConfig.from_dict(json.loads((args.data_dir / "config.json").read_text(encoding="utf-8")))
    model = args.model_path
    model_key = model_cache_key(config.model_name, model, args.data_dir / "station.sqlite3")
    cache = readonly_cache(Path(config.embedding_cache_dir) / "crop-embeddings.sqlite3")
    with read_only(cache.path) as db:
        count = db.execute("select count(*) from embeddings where model_key=?", (model_key,)).fetchone()[0]
        ids = []
        for offset in (0, count // 3, 2 * count // 3):
            ids.extend(int(r[0]) for r in db.execute(
                "select queue_id from embeddings where model_key=? order by queue_id limit 128 offset ?",
                (model_key, offset)))
    if not ids:
        return {"status": "skipped", "reason": "No compatible cached vectors."}
    with read_only(args.data_dir / "station.sqlite3") as db:
        marks = ",".join("?" for _ in ids)
        rows = [dict(row) for row in db.execute(
            f"select * from crop_processing_queue where status='pending' and id in ({marks})", ids)]
    for row in rows:
        row["landmarks"] = json.loads(row.pop("landmarks_json"))
    hits = cache.get_many(model_key, rows)
    groups = {}
    for row in rows:
        if row["id"] in hits:
            groups.setdefault(row["camera_key"], []).append(row)
    selected = []
    while groups and len(selected) < 64:
        for camera in list(groups):
            selected.append(groups[camera].pop(0))
            if not groups[camera]:
                del groups[camera]
            if len(selected) == 64:
                break
    items, images, points = [], [], []
    image_started = time.perf_counter()
    for row in selected:
        image = cv2.imread(row["crop_path"])
        landmark = np.asarray(row["landmarks"], dtype=np.float32)
        if image is None:
            continue
        try:
            validate_insightface_landmarks(image, landmark)
        except ValueError:
            continue
        items.append(row); images.append(image); points.append(landmark)
    image_seconds = time.perf_counter() - image_started
    if len(items) < 16:
        return {"status": "skipped", "reason": "Insufficient valid paired samples."}
    if not calibration_allowed(get_status(args.url), deadline):
        return {"status": "skipped", "reason": "Video work arrived before GPU calibration."}
    _preload_gpu_dependencies(ort)
    if "CUDAExecutionProvider" not in ort.get_available_providers():
        return {"status": "skipped", "reason": "CUDA unavailable; no misleading CPU baseline."}
    model_object = model_zoo.get_model(str(model), providers=["CUDAExecutionProvider", "CPUExecutionProvider"])
    model_object.prepare(ctx_id=0)
    if "CUDAExecutionProvider" not in model_object.session.get_providers():
        return {"status": "skipped", "reason": "The recognition session did not activate CUDA."}
    engine = FaceEngine(config)
    engine.app = SimpleNamespace(models={"recognition": model_object})
    if not calibration_allowed(get_status(args.url), deadline):
        return {"status": "skipped", "reason": "Video/night priority before warmup."}
    engine.embeddings_from_landmarks_batch(images, points)  # warmup excluded
    arcface_times, cache_times, similarities = [], [], []
    for trial in range(3):
        if not calibration_allowed(get_status(args.url), deadline):
            return {"status": "skipped", "reason": "Yielded to video/night work; incomplete paired trial."}
        # Alternate order to limit order/warm-cache bias; JPEGs stay identical.
        vectors, cached = None, None
        for method in ("arcface", "cache") if trial % 2 == 0 else ("cache", "arcface"):
            started = time.perf_counter()
            if method == "arcface":
                vectors = engine.embeddings_from_landmarks_batch(images, points)
                arcface_times.append(time.perf_counter() - started)
            else:
                cached = cache.get_many(model_key, items)
                cache_times.append(time.perf_counter() - started)
        if len(cached) != len(items):
            return {"status": "skipped", "reason": "Source changed during calibration."}
        similarities.extend(float(np.dot(v, cached[row["id"]])) for row, v in zip(items, vectors))
    if min(similarities) < 0.9999:
        return {"status": "invalid", "reason": "Cached/recomputed vectors were not equivalent.",
                "minimum_cosine": min(similarities)}
    return {"status": "measured", "samples": len(items), "trials": 3, "provider": "CUDAExecutionProvider",
            "camera_counts": dict(Counter(row["camera_key"] for row in items)),
            "image_read_seconds_excluded_from_both_paths": image_seconds,
            "arcface_trial_seconds": arcface_times, "cache_trial_seconds": cache_times,
            "arcface_seconds_per_vector": statistics.median(arcface_times) / len(items),
            "cache_seconds_per_vector": statistics.median(cache_times) / len(items),
            "minimum_cosine": min(similarities), "model_key": model_key,
            "scope": "Alignment+ArcFace+normalization versus validated cache lookup; warm sample, not whole-night A/B."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8765")
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--model-path", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--run-date", required=True)
    parser.add_argument("--interval", type=float, default=180)
    parser.add_argument("--max-hours", type=float, default=30)
    parser.add_argument("--calibration-only", action="store_true")
    parser.add_argument("--resume", action="store_true", help="Keep the existing calibration and observations; no GPU work.")
    args = parser.parse_args()
    config = StationConfig.from_dict(json.loads((args.data_dir / "config.json").read_text(encoding="utf-8")))
    deadline = datetime.fromisoformat(args.run_date + "T" + config.night_batch_start_time).replace(tzinfo=BUSINESS_TIME_ZONE)
    if args.calibration_only:
        save_report(args.output, calibrate(args, deadline))
        return
    if args.resume:
        report = json.loads(args.output.read_text(encoding="utf-8"))
        if report.get("run_date") != args.run_date:
            raise ValueError("The existing report belongs to a different night.")
    else:
        report = {"created_at": datetime.now(timezone.utc).isoformat(), "run_date": args.run_date,
                  "scheduled_at": deadline.isoformat(), "service_restarted": False,
                  "report_kind": "observed_night_plus_estimated_cache_saving",
                  "calibration": {"status": "pending"}, "samples": [], "observation_errors": []}
        save_report(args.output, report)
        calibration_path = args.output.with_name(args.output.stem + "-calibration.json")
        command = [sys.executable, str(Path(__file__).resolve()), "--calibration-only", "--url", args.url,
                   "--data-dir", str(args.data_dir), "--model-path", str(args.model_path),
                   "--output", str(calibration_path), "--run-date", args.run_date]
        try:
            report["samples"].append(get_status(args.url))
            result = subprocess.run(command, timeout=150, capture_output=True, text=True,
                                    creationflags=0x08000000 if os.name == "nt" else 0)
            if result.returncode == 0 and calibration_path.exists():
                report["calibration"] = json.loads(calibration_path.read_text(encoding="utf-8"))
            else:
                report["calibration"] = {"status": "error", "detail": (result.stderr or result.stdout)[-1500:]}
        except Exception as exc:
            report["calibration"] = {"status": "unavailable", "detail": str(exc)}
    report["summary"] = summarize(report["samples"], report["calibration"], args.run_date)
    save_report(args.output, report)
    expiry = time.monotonic() + args.max_hours * 3600
    while time.monotonic() < expiry:
        # Slow sampling: exact start/end timestamps come from the running app.
        # Never query the large status response every few seconds.
        try:
            report["samples"].append(get_status(args.url))
            report["summary"] = summarize(report["samples"], report["calibration"], args.run_date)
        except Exception as exc:
            report["observation_errors"].append({"at": datetime.now(timezone.utc).isoformat(), "error": str(exc)})
        save_report(args.output, report)
        if report["summary"]["status"] == "completed":
            return
        time.sleep(max(60, args.interval))
    report["observer_status"] = "timed_out_without_claiming_completion"
    save_report(args.output, report)


if __name__ == "__main__":
    main()
