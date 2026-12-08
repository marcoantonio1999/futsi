"""Bounded, auditable cleanup of unreferenced original recording files."""

from __future__ import annotations

import json
import os
import re
import stat
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

ORPHAN_GRACE_DAYS = 7
RAW_VIDEO_NAME = re.compile(r"\d{8}-\d{6}-[0-9a-f]{8}\.(avi|mkv)$", re.I)


def _is_link(info: os.stat_result) -> bool:
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, "st_file_attributes", 0) & 0x400)


def _creation_time(info: os.stat_result) -> float:
    # Unix ctime is metadata-change time, not creation time.
    return getattr(info, "st_birthtime", info.st_ctime) if os.name == "nt" else info.st_mtime


def contained_recording_path(value: str | Path, roots: tuple[Path, ...]) -> Path | None:
    if not str(value):
        return None
    candidate = Path(value)
    if not candidate.is_absolute():
        return None
    try:
        resolved = candidate.resolve()
        for root in roots:
            canonical_root = root.resolve()
            if not resolved.is_relative_to(canonical_root) or resolved == canonical_root:
                continue
            current = candidate
            while current != root and current != current.parent:
                try:
                    if _is_link(current.lstat()):
                        return None
                except FileNotFoundError:
                    pass
                current = current.parent
            return resolved
    except (OSError, RuntimeError):
        pass
    return None


def orphan_recording_plan(
    roots: tuple[Path, ...],
    jobs: list[tuple[Path, dict]],
    *,
    protected_paths: list[str] | tuple[str, ...] = (),
    run_at: datetime | None = None,
) -> list[dict]:
    now = run_at or datetime.now(timezone.utc)
    cutoff = now.timestamp() - timedelta(days=ORPHAN_GRACE_DAYS).total_seconds()
    protected = {
        os.path.normcase(str(Path(value).resolve()))
        for value in [*protected_paths, *[str(payload.get(key) or "") for _, payload in jobs for key in ("path", "evidence_video_path")]]
        if value
    }
    job_names = {os.path.normcase(job.name.removesuffix(".job.json")) for job, _ in jobs}
    result = []
    visited: set[Path] = set()
    for root in roots:
        root = root.resolve()
        if root in visited or not root.is_dir():
            continue
        visited.add(root)
        for camera in root.iterdir():
            if camera.name.startswith("_") or _is_link(camera.lstat()) or not camera.is_dir():
                continue
            for folder in camera.iterdir():
                if _is_link(folder.lstat()) or not folder.is_dir():
                    continue
                try:
                    recorded_date = date.fromisoformat(folder.name)
                except ValueError:
                    continue
                if recorded_date >= now.date() - timedelta(days=ORPHAN_GRACE_DAYS):
                    continue
                for path in folder.iterdir():
                    # No partials, proxies, indexes, arbitrary files or nested folders.
                    if not RAW_VIDEO_NAME.fullmatch(path.name):
                        continue
                    try:
                        info = path.lstat()
                    except FileNotFoundError:
                        continue
                    if _is_link(info) or not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                        continue
                    if max(info.st_mtime, _creation_time(info)) >= cutoff:
                        continue
                    if os.path.normcase(path.name) in job_names or path.with_suffix(path.suffix + ".job.json").exists():
                        continue
                    resolved = contained_recording_path(path, roots)
                    if resolved is None or os.path.normcase(str(resolved)) in protected:
                        continue
                    result.append({"path": str(resolved), "file_bytes": info.st_size, "mtime_ns": info.st_mtime_ns})
    return result


def purge_orphan_recordings(plan: list[dict], roots: tuple[Path, ...], audit_dir: Path) -> dict:
    """Persist the exact plan before deleting; revalidate every individual file."""
    result = {"deleted": 0, "bytes": 0, "skipped": 0, "errors": []}
    if not plan:
        return result
    audit_dir.mkdir(parents=True, exist_ok=True)
    audit_path = audit_dir / f"orphan-videos-{datetime.now(timezone.utc):%Y%m%d-%H%M%S}-{uuid4().hex[:8]}.json"
    report = {"policy": "unreferenced-originals-older-than-7-days", "items": plan, "result": result}
    audit_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    for item in plan:
        try:
            path = contained_recording_path(item["path"], roots)
            if path is None or path.with_suffix(path.suffix + ".job.json").exists():
                result["skipped"] += 1
                continue
            info = path.lstat()
            if _is_link(info) or info.st_nlink != 1 or info.st_size != item["file_bytes"] or info.st_mtime_ns != item["mtime_ns"]:
                result["skipped"] += 1
                continue
            path.unlink()
            result["deleted"] += 1
            result["bytes"] += info.st_size
        except FileNotFoundError:
            result["skipped"] += 1
        except OSError as exc:
            result["errors"].append(f"{item['path']}: {exc}")
    report["completed_at"] = datetime.now(timezone.utc).isoformat()
    temporary = audit_path.with_suffix(".tmp")
    temporary.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(audit_path)
    result["audit_path"] = str(audit_path)
    return result
