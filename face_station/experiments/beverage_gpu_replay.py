"""Complete a saved beverage trial on CUDA, below FaceGuard in priority."""
from __future__ import annotations

import argparse
from collections import deque
from datetime import datetime, time as wall_time, timedelta
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from typing import Callable

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from face_station.experiments.beverage_capture import LOCAL, atomic_json, read_json
from face_station.experiments.beverage_trial import PROMPT, TrialDetector, performance_summary, readiness_reason, select_samples
from face_station.experiments.publish_beverage_report import GALLERY, publish

REPORT = "analysis-gpu.json"
STATION_URL = "http://127.0.0.1:8765/api/status"
NIGHT_START, NIGHT_END = wall_time(0, 30), wall_time(8, 30)
CUDA_BUDGET_MIB, CUDA_RESERVE_MIB = 2048, 1024
IMMEDIATE_BUDGET_MIB, CUDA_CONTEXT_MARGIN_MIB = 896, 224
CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def local_now() -> datetime:
    return datetime.now(LOCAL)


def window_reason(run_dir: Path, *, until: datetime | None = None) -> str:
    if (run_dir / "STOP").exists():
        return "stopped"
    if until is not None:
        return "" if timedelta(0) < until - local_now() <= timedelta(minutes=90) else "outside_immediate_window"
    return "" if NIGHT_START <= local_now().time() < NIGHT_END else "outside_night"


def production_reason(status: dict, night_date: str) -> str:
    reason = readiness_reason(status, night_date)
    if reason:
        return reason
    if status["crop_queue"].get("manual", {}).get("requested"):
        return "waiting_manual_attendance"
    if status.get("capture", {}).get("detection_paused"):
        return "waiting_capture_resume"
    video = status["recorded_pipeline"]
    if video.get("state") != "recording" or "processing" not in video["queue"]:
        return "waiting_video_pipeline"
    return ""


def system_memory_mib() -> int:
    import psutil

    return psutil.virtual_memory().available // 1024**2


def work_block(session: requests.Session, run_dir: Path, *, resident: bool = False, until: datetime | None = None,
               daily: bool = False) -> str:
    reason = window_reason(run_dir, until=until)
    if reason:
        return reason
    try:
        response = session.get(STATION_URL, timeout=(2, 4))
        response.raise_for_status()
        reason = production_reason(response.json(), local_now().date().isoformat())
    except (requests.RequestException, ValueError, AttributeError, KeyError, TypeError):
        return "station_unavailable"
    if reason:
        return reason
    if system_memory_mib() < (1536 if resident else 3072):
        return "waiting_system_memory"
    try:
        result = subprocess.run(["nvidia-smi", "--id=0", "--query-gpu=memory.free",
                                 "--format=csv,noheader,nounits"], check=True,
                                capture_output=True, text=True, timeout=3, creationflags=CREATE_NO_WINDOW)
        free_mib = int(result.stdout.strip())
    except (OSError, subprocess.SubprocessError, ValueError):
        return "gpu_unavailable"
    budget = IMMEDIATE_BUDGET_MIB + CUDA_CONTEXT_MARGIN_MIB if daily or until is not None else CUDA_BUDGET_MIB
    needed = CUDA_RESERVE_MIB + (0 if resident else budget)
    return "waiting_gpu_memory" if free_mib < needed else window_reason(run_dir, until=until)


def saved_inputs(run_dir: Path, models_dir: Path) -> tuple[dict, dict, dict]:
    capture = read_json(run_dir / "capture.json")
    if capture.get("state") not in {"captured", "stopped", "storage_limit"}:
        raise ValueError("The stored capture has not finished")
    captured = int(capture["counts"]["captured"])
    stored = select_samples(run_dir, captured + 1)
    samples = {sample["path"]: sample for sample in stored}
    if not captured or len(stored) != len(samples) or len(samples) != captured or any(not row.get("sha256") for row in stored):
        raise ValueError("The saved captures do not match their inventory")
    dino = read_json(models_dir / "manifest.json")["models"]["dino"]
    weights = Path(dino["path"]).resolve()
    if not weights.is_relative_to(models_dir.resolve()) or not (weights / "model.safetensors").is_file():
        raise ValueError("Missing local Grounding DINO weights")
    profile = {"prompt": PROMPT, "box_threshold": .35, "text_threshold": .25,
               "slimsam": False, "model_revisions": {"dino": dino["revision"]}}
    rows = {}
    for filename in ("analysis-cpu.json", REPORT):
        old = read_json(run_dir / filename)
        if filename != REPORT and (old.get("state") != "completed" or old.get("device") != "cpu"):
            continue
        compatible = all(old.get(key) == value for key, value in profile.items() if key != "model_revisions")
        compatible &= old.get("model_revisions", {}).get("dino") == dino["revision"]
        if not compatible:
            if filename == REPORT and old.get("results"):
                raise ValueError("Existing CUDA checkpoint used different detector settings")
            continue
        for row in old.get("results", []):
            path = row.get("path")
            sample = samples.get(path)
            device = row.get("inference_device") if filename == REPORT else "cpu"
            if (sample and device in {"cpu", "cuda"} and row.get("status") == "analyzed"
                    and isinstance(row.get("detections"), list) and isinstance(row.get("total_seconds"), (int, float))
                    and all(row.get(key) == sample.get(key) for key in ("sha256", "camera", "minute", "width", "height"))):
                rows[path] = {**row, "inference_device": device}
    return profile, samples, rows


def attempt(run_dir: Path, models_dir: Path, session: requests.Session, *, until: datetime | None = None,
            daily: bool = False) -> dict:
    """Only the child process owns CUDA. Returning releases its entire context."""
    report_path = run_dir / REPORT
    report = read_json(report_path)
    if reason := work_block(session, run_dir, until=until, daily=daily):
        report.update(state="incomplete", waiting_for=reason, updated_at=local_now().isoformat())
        atomic_json(report_path, report)
        return report
    profile, samples, rows = saved_inputs(run_dir, models_dir)
    pending = deque(sample for path, sample in samples.items() if path not in rows)
    gpu_rows = [row for row in rows.values() if row["inference_device"] == "cuda"]
    cpu_count = len(rows) - len(gpu_rows)
    report.update(profile, device="cuda", cpu_reused=cpu_count, target=len(samples),
                  waiting_for="", gpu_gate_is_advisory=True)
    report.setdefault("started_at", local_now().isoformat())
    report.pop("error", None)
    mixed = daily or until is not None
    last_checkpoint = time.monotonic()

    def checkpoint(state: str, reason: str = "") -> dict:
        results = list(rows.values())
        performance = performance_summary(gpu_rows, len(samples) - cpu_count)
        performance["total_image_seconds"] = round(sum(row["total_seconds"] for row in gpu_rows), 3)
        performance["total_forward_seconds"] = round(sum(row.get("forward_seconds", 0) for row in gpu_rows), 3)
        report.update(state=state, waiting_for=reason, updated_at=local_now().isoformat(),
                      results=results, performance={"analyzed": len(results), "captured": len(samples)},
                      gpu_performance=performance)
        atomic_json(report_path, report)
        return report

    detector = None
    try:
        while pending:
            if reason := work_block(session, run_dir, resident=detector is not None, until=until, daily=daily):
                return checkpoint("incomplete", reason)
            if detector is None:
                started = time.perf_counter()
                options = {"half": True} if mixed else {}
                budget = IMMEDIATE_BUDGET_MIB if mixed else CUDA_BUDGET_MIB
                detector = TrialDetector(models_dir, False, device="cuda", cuda_memory_mib=budget, **options)
                report["last_model_load_seconds"] = round(time.perf_counter() - started, 3)
                continue  # Recheck FaceGuard after loading, before inference.
            burst_at = time.perf_counter()
            for _ in range(min(12, len(pending))):
                if reason := window_reason(run_dir, until=until):
                    return checkpoint("incomplete", reason)
                sample = pending.popleft()
                report.setdefault("first_inference_at", local_now().isoformat())
                row = detector.analyze(run_dir, sample, annotate=False) if daily else detector.analyze(run_dir, sample)
                row["inference_device"] = "cuda"
                row["inference_precision"] = "mixed-fp16" if mixed else "fp32"
                rows[sample["path"]] = row
                gpu_rows.append(row)
                if time.perf_counter() - burst_at >= 5:
                    break
            if pending and (not daily or time.monotonic() - last_checkpoint >= 30):
                checkpoint("analyzing")
                last_checkpoint = time.monotonic()
    except RuntimeError as exc:
        if "out of memory" not in str(exc).lower() and type(exc).__name__ != "OutOfMemoryError":
            raise
        report["last_cuda_memory_error"] = str(exc)[:600]
        return checkpoint("incomplete", "cuda_memory_exhausted")
    report["finished_at"] = local_now().isoformat()
    return checkpoint("completed")


def run_window(run_dir: Path, models_dir: Path, session: requests.Session, *, until: datetime | None = None,
               daily: bool = False, publish_result: Callable[[], None] | None = None) -> None:
    report_path = run_dir / REPORT
    report = read_json(report_path)

    def publish_checkpoint() -> None:
        analyzed = report.get("performance", {}).get("analyzed", 0)
        if not analyzed or (analyzed == report.get("published_analyzed") and report["state"] == report.get("published_state")):
            return
        try:
            if publish_result is not None:
                publish_result()
            else:
                publish(run_dir, REPORT, GALLERY, include_progress=True)
        except (OSError, ValueError) as exc:
            # Publishing can be retried without losing the analysis.
            report["publication_error"] = f"{type(exc).__name__}: {str(exc)[:400]}"
        else:
            report.pop("publication_error", None)
            report.update(published_analyzed=analyzed, published_state=report["state"])
        atomic_json(report_path, report)

    if report.get("state") == "completed":
        publish_checkpoint()
        return
    if until is None and report.get("state") == "error" and report.get("error_mode") == "immediate":
        report.update(state="incomplete", waiting_for="")
        atomic_json(report_path, report)
    oom_attempts = 0
    while not window_reason(run_dir, until=until) and report.get("state") not in {"completed", "error"}:
        if reason := work_block(session, run_dir, until=until, daily=daily):
            if report.get("waiting_for") != reason or report.get("state") != "incomplete":
                report.update(state="incomplete", waiting_for=reason, updated_at=local_now().isoformat())
                atomic_json(report_path, report)
        else:
            before = report.get("gpu_performance", {}).get("analyzed", 0)
            command = [sys.executable, str(Path(__file__).resolve()), "attempt",
                       "--run-dir", str(run_dir), "--models-dir", str(models_dir)]
            if until is not None:
                command.extend(["--until", until.isoformat()])
            if daily:
                command.append("--daily")
            result = subprocess.run(command,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                    creationflags=CREATE_NO_WINDOW)
            report = read_json(report_path)
            if result.returncode and report.get("state") != "error":
                raise RuntimeError(f"CUDA replay worker exited with code {result.returncode}")
            after = report.get("gpu_performance", {}).get("analyzed", 0)
            if report.get("state") != "error" and (after or report.get("state") == "completed"):
                # Copy the evidence only after the child has released CUDA.
                publish_checkpoint()
            if report.get("waiting_for") == "cuda_memory_exhausted":
                oom_attempts = 1 if after > before else oom_attempts + 1
                if oom_attempts >= 3:
                    return  # Keep the checkpoint for the next night.
        if report.get("state") in {"completed", "error"} or window_reason(run_dir, until=until):
            break
        time.sleep(15 if until is not None else 45)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("plan", "night", "attempt"))
    parser.add_argument("--run-dir", required=True, type=Path)
    parser.add_argument("--models-dir", required=True, type=Path)
    parser.add_argument("--until", type=datetime.fromisoformat, help="One-shot daytime deadline; at most 90 minutes")
    parser.add_argument("--daily", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.daily and (args.mode != "attempt" or args.until is not None):
        parser.error("--daily is reserved for the scheduled night worker")
    if args.mode == "plan":
        _, samples, rows = saved_inputs(args.run_dir, args.models_dir)
        print(json.dumps({"captured": len(samples), "cpu_reused": sum(r["inference_device"] == "cpu" for r in rows.values()),
                          "cuda_done": sum(r["inference_device"] == "cuda" for r in rows.values()),
                          "remaining": len(samples) - len(rows), "start": NIGHT_START.isoformat(timespec="minutes"),
                          "end": NIGHT_END.isoformat(timespec="minutes")}))
        return
    if args.until is not None and args.until.tzinfo is None:
        parser.error("--until must include a timezone offset")
    if window_reason(args.run_dir, until=args.until):
        return
    try:
        if os.name == "nt":
            import psutil

            psutil.Process().nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
        with requests.Session() as session:
            session.trust_env = False
            handler = run_window if args.mode == "night" else attempt
            handler(args.run_dir, args.models_dir, session, until=args.until, daily=args.daily)
    except Exception as exc:
        path = args.run_dir / REPORT
        report = read_json(path)
        report.update(state="error", error=f"{type(exc).__name__}: {str(exc)[:400]}",
                      error_mode="immediate" if args.until is not None else "night",
                      updated_at=local_now().isoformat())
        atomic_json(path, report)
        raise


if __name__ == "__main__":
    main()
