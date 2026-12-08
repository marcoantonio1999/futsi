"""Persistent local beverage sampling and a resumable, lower-priority CUDA night job."""
from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta
import json
from pathlib import Path
import re
import sys
import time

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from face_station.experiments import beverage_gpu_replay as replay
from face_station.experiments.beverage_capture import CAMERAS, LOCAL, atomic_json, capture_inventory, collect, read_json
from face_station.experiments.beverage_groups import group_beverage_candidates
from face_station.experiments.publish_beverage_report import GALLERY, filter_background, publish

DATA = Path(r"F:\FaceGuardData\experiments\beverages")
CONFIG = Path(r"C:\Users\user\Documents\marco\futsi-face-station-data\config.json")
STATION = "http://127.0.0.1:8765"
INTERVAL_SECONDS = 30
PREVIEW_MAX_SIDE = 1280
MIN_PREVIEW_FREE_BYTES = 15 * 1024**3


def capture_window(now: datetime) -> tuple[str, datetime]:
    local = now.astimezone(LOCAL)
    cutoff = datetime.combine(local.date(), replay.NIGHT_START, LOCAL)
    if local < cutoff:
        return (local.date() - timedelta(days=1)).isoformat(), cutoff
    return local.date().isoformat(), cutoff + timedelta(days=1)


def scoped_child(root: Path, name: str) -> Path:
    child = (root / name).resolve()
    if child.parent != root.resolve() or child.name != name:
        raise ValueError("Beverage path is outside its assigned folder")
    return child


def day_directories(root: Path) -> list[Path]:
    days = []
    for path in root.iterdir():
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", path.name) or not path.is_dir():
            continue
        date.fromisoformat(path.name)
        days.append(scoped_child(root, path.name))
    return sorted(days)


def publish_history(gallery: Path) -> None:
    """List available days without opening reports or enumerating their photos."""
    gallery.mkdir(parents=True, exist_ok=True)
    days = [run.name for run in reversed(day_directories(gallery))
            if (run / "index.json").is_file() or (run / "capture.json").is_file()]
    manifest = gallery / "history.json"
    history = {"version": 1, "days": days}
    if read_json(manifest) != history:
        atomic_json(manifest, history)


def public_capture(gallery: Path, day: str, state: dict) -> None:
    atomic_json(scoped_child(gallery, day) / "capture.json", {
        "version": 1, "date": day, "state": state["state"],
        "captured": state["counts"]["captured"], "interval_seconds": INTERVAL_SECONDS,
    })


def close_interrupted_days(root: Path, gallery: Path, now: datetime) -> None:
    for run in day_directories(root):
        path = run / "capture.json"
        state = read_json(path)
        if state.get("state") != "collecting" or datetime.fromisoformat(state["until"]) > now:
            continue
        state["counts"]["captured"], state["bytes"] = capture_inventory(run)
        state.update(state="captured", finished_at=now.isoformat())
        atomic_json(path, state)
        public_capture(gallery, run.name, state)


def capture_daily(root: Path, gallery: Path, config: Path, station: str) -> None:
    while True:
        now = replay.local_now()
        day, until = capture_window(now)
        close_interrupted_days(root, gallery, now)
        run = scoped_child(root, day)
        existing = read_json(run / "capture.json")
        if existing.get("state") not in {"stopped", "storage_limit"}:
            def report(state: dict) -> None:
                try:
                    public_capture(gallery, day, state)
                except OSError:
                    pass  # Display failure must not prevent F: from capturing the samples.

            collect(run, config, until, station, interval_seconds=INTERVAL_SECONDS, on_update=report)
        while replay.local_now() < until:
            time.sleep(min(INTERVAL_SECONDS, max(0, (until - replay.local_now()).total_seconds())))


def beverage_month(timestamp: str) -> str:
    return datetime.fromisoformat(timestamp).astimezone(LOCAL).strftime("%Y-%m")


def candidate_groups_by_month(manifest: dict) -> dict[str, list[list[str]]]:
    by_month: dict[str, list[list[str]]] = {}
    for key in ("started_at", "ended_at"):
        by_month.setdefault(beverage_month(manifest[key]), [])
    item_months = {item["id"]: beverage_month(item["captured_at"]) for item in manifest["items"]}
    for month in item_months.values():
        by_month.setdefault(month, [])
    for ids in manifest.get("groups", [[key] for key in item_months]):
        by_month[item_months[ids[0]]].append(ids)
    return by_month


def group_month_index(value: dict | None) -> dict:
    if value is None:
        return {"version": 2, "days": {}}
    version, days = value.get("version"), value.get("days")
    if version not in (1, 2) or not isinstance(days, dict) or not all(isinstance(ids, list) for ids in days.values()):
        raise ValueError("Invalid beverage month index")
    return {"version": 2, "days": {day: [[key] for key in ids] if version == 1 else ids for day, ids in days.items()}}


def summarize_day(gallery: Path, day: str, manifest: dict) -> None:
    """One small month index: no need to open every daily report on the Dashboard."""
    directory = scoped_child(gallery, "months")
    for month, groups in candidate_groups_by_month(manifest).items():
        path = directory / f"{month}.json"
        index = group_month_index(read_json(path) if path.is_file() else None)
        index["days"][day] = groups
        atomic_json(path, index)


def published_reports(gallery: Path):
    daily = scoped_child(gallery, "daily")
    reports: list[tuple[str | None, Path]] = [(None, scoped_child(gallery, "index.json"))]
    if daily.is_dir():
        reports.extend((day.name, scoped_child(day, "index.json")) for day in day_directories(daily))
    for day, path in reports:
        if not path.is_file():
            continue
        report = read_json(path)
        if report.get("version") != 1 or not isinstance(report.get("items"), list):
            raise ValueError(f"Invalid published report: {day or 'trial'}")
        yield day, path, report


def stage_month_updates(gallery: Path, day: str, before: dict, after: dict, changes: dict) -> None:
    directory = scoped_child(scoped_child(gallery, "daily"), "months")
    old, new = candidate_groups_by_month(before), candidate_groups_by_month(after)
    for month in sorted(old.keys() | new.keys()):
        path = directory / f"{month}.json"
        if path not in changes:
            previous = read_json(path) if path.is_file() else None
            changes[path] = (previous, group_month_index(previous))
        changes[path][1]["days"][day] = new.get(month, [])


def apply_published_updates(gallery: Path, changes: dict, backup_dir: Path | None) -> None:
    if backup_dir is None:
        return
    pending = {path: (before, updated) for path, (before, updated) in changes.items() if before != updated}
    if not pending:
        return
    backup_dir = backup_dir.resolve()
    if backup_dir.is_relative_to(gallery.resolve()):
        raise ValueError("Keep beverage backups outside the public gallery")
    for path, (before, _) in pending.items():
        if (read_json(path) if path.is_file() else None) != before:
            raise RuntimeError(f"Report changed while preparing the update: {path.name}")
    backup_dir.mkdir(parents=True, exist_ok=False)
    for path, (before, _) in pending.items():
        if before is not None:
            atomic_json(backup_dir / path.relative_to(gallery.resolve()), before)
    for path, (_, updated) in pending.items():
        atomic_json(path, updated)


def regroup_published(gallery: Path, *, backup_dir: Path | None = None) -> dict:
    """Add the same grouping used by the night job to already published reports."""
    changes: dict[Path, tuple[dict | None, dict]] = {}
    results = []
    for day, path, report in published_reports(gallery):
        groups = group_beverage_candidates(report["items"])
        updated = {**report, "groups": groups}
        changes[path] = (report, updated)
        if day is not None:
            stage_month_updates(gallery, day, report, updated, changes)
        results.append({"report": day or "trial", "captures": len(report["items"]), "groups": len(groups)})
    apply_published_updates(gallery, changes, backup_dir)
    return {"applied": backup_dir is not None, "reports": results}


def refilter_published(gallery: Path, *, backup_dir: Path | None = None) -> dict:
    """Reclassify published metadata only; nothing touches the source images or analysis."""
    changes: dict[Path, tuple[dict | None, dict]] = {}
    results = []
    for day, path, report in published_reports(gallery):
        kept, removed = filter_background(report["items"])
        results.append({"report": day or "trial", "before": len(report["items"]), "after": len(kept), "filtered": removed})
        if not removed:
            continue
        updated = {**report, "items": kept, "groups": group_beverage_candidates(kept)}
        changes[path] = (report, updated)
        if day is not None:
            stage_month_updates(gallery, day, report, updated, changes)
    apply_published_updates(gallery, changes, backup_dir)
    return {"applied": backup_dir is not None, "reports": results}


def prune_negative_frames(run: Path, report: dict, manifest: dict) -> int:
    """Remove only analyzed negatives from this daily run, after full publication."""
    if report.get("state") != "completed" or manifest.get("state") != "completed":
        return 0
    if len(report["results"]) != manifest["analyzed"] or manifest["analyzed"] != manifest["captured"]:
        raise ValueError("Cannot clean up a partial beverage report")
    images = scoped_child(run, "images")
    negatives = []
    for row in report["results"]:
        if row.get("status") != "analyzed" or row.get("detections") != []:
            continue
        path = Path(row["path"])
        if (len(path.parts) != 3 or path.parts[:2] != ("images", row.get("camera"))
                or row.get("camera") not in CAMERAS or not re.fullmatch(r"\d{8}-\d{6}\.jpg", path.name)):
            raise ValueError("Unexpected daily beverage sample path")
        negatives.append(scoped_child(scoped_child(images, path.parts[1]), path.name))
    removed = 0
    for file in negatives:
        if file.is_file():
            file.unlink()
            removed += 1
    return removed


def publish_day(run: Path, gallery: Path) -> None:
    destination = scoped_child(gallery, run.name)
    manifest = publish(run, replay.REPORT, destination, include_progress=True,
                       max_evidence_side=PREVIEW_MAX_SIDE, min_free_bytes=MIN_PREVIEW_FREE_BYTES)
    summarize_day(gallery, run.name, manifest)
    publish_history(gallery)
    if manifest["state"] == "completed":
        report = read_json(run / replay.REPORT)
        removed = prune_negative_frames(run, report, manifest)
        atomic_json(run / "published.json", {"analyzed": manifest["analyzed"], "negative_frames_removed": removed})


def run_night(root: Path, gallery: Path, models: Path) -> None:
    # Catch captures created before this release or while the night task was not running.
    try:
        publish_history(gallery)
    except OSError:
        pass  # A temporary failure publishing metadata must not block analysis.
    with requests.Session() as session:
        session.trust_env = False
        for run in day_directories(root):
            now = replay.local_now()
            if not replay.NIGHT_START <= now.time() < replay.NIGHT_END:
                break
            if (run / "STOP").exists():
                continue
            capture = read_json(run / "capture.json")
            if (capture.get("state") not in {"captured", "storage_limit"}
                    or not capture.get("counts", {}).get("captured")
                    or datetime.fromisoformat(capture["until"]) > now):
                continue
            if (run / "published.json").is_file():
                continue
            report_path = run / replay.REPORT
            report = read_json(report_path)
            if report.get("state") == "error":
                if report.get("daily_error_date") == now.date().isoformat():
                    continue
                report.update(state="incomplete")
                atomic_json(report_path, report)
            try:
                replay.run_window(run, models, session, daily=True, publish_result=lambda: publish_day(run, gallery))
            except (OSError, ValueError, RuntimeError) as exc:
                report = read_json(report_path)
                report.update(state="error", daily_error_date=now.date().isoformat(),
                              last_daily_error=type(exc).__name__)
                atomic_json(report_path, report)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("capture", "night", "history", "refilter", "regroup"))
    parser.add_argument("--backup-dir", type=Path, help="For refilter or regroup: apply changes with a local metadata backup. Omit for a dry run.")
    args = parser.parse_args()
    if args.mode in {"refilter", "regroup"}:
        if args.backup_dir and replay.NIGHT_START <= replay.local_now().time() < replay.NIGHT_END:
            parser.error("Apply the update outside the night publishing window")
        update = refilter_published if args.mode == "refilter" else regroup_published
        print(json.dumps(update(GALLERY, backup_dir=args.backup_dir)))
        return
    if args.backup_dir:
        parser.error("--backup-dir is only used with refilter or regroup")
    gallery = scoped_child(GALLERY, "daily")
    if args.mode == "history":
        publish_history(gallery)
        return
    root = scoped_child(DATA, "daily")
    root.mkdir(parents=True, exist_ok=True)
    if args.mode == "capture":
        capture_daily(root, gallery, CONFIG, STATION)
    else:
        run_night(root, gallery, scoped_child(DATA, "models"))


if __name__ == "__main__":
    main()
