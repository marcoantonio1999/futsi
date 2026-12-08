"""JPEG sampler. No GPU imports, station writes, or video connections."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import shutil
import time
from typing import Callable
from urllib.parse import parse_qs, unquote, urlencode, urlsplit, urlunsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import requests
from requests.auth import HTTPDigestAuth
from PIL import Image

try:
    LOCAL = ZoneInfo("America/Mexico_City")
except ZoneInfoNotFoundError:
    # Mexico City has stayed on UTC-6 since 2022; portable Windows collector.
    LOCAL = timezone(timedelta(hours=-6))
CAMERAS = ("primary", "secondary", "tertiary")
MAX_JPEG = 25 * 1024**2


def atomic_json(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(path)


def read_json(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return {} if default is None else default


def snapshot_source(config: dict, camera: str, using_fallback: bool = False) -> tuple[str, HTTPDigestAuth | None, str]:
    prefix = {"primary": "", "secondary": "secondary_", "tertiary": "tertiary_"}[camera]
    source = str(config.get(prefix + "camera_url") or "")
    if using_fallback:
        source = str(config.get(prefix + "camera_fallback_url") or source)
    parsed = urlsplit(source)
    host = parsed.hostname or ""
    if not host:
        raise ValueError("Missing camera host")
    if ":" in host:
        host = f"[{host}]"
    username = unquote(parsed.username or str(config.get(prefix + "camera_username") or ""))
    password = unquote(parsed.password or str(config.get(prefix + "camera_password") or ""))
    auth = HTTPDigestAuth(username, password) if username else None
    if parsed.scheme == "rtsp":
        channel = parse_qs(parsed.query).get("channel", ["1"])[0]
        return urlunsplit(("http", host, "/cgi-bin/snapshot.cgi", urlencode({"channel": channel}), "")), auth, "dahua_snapshot"
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("Unsupported snapshot source")
    if parsed.port:
        host += f":{parsed.port}"
    return urlunsplit((parsed.scheme, host, "/snapshot", "", "")), auth, "relay_snapshot"


def jpeg_metadata(payload: bytes) -> dict:
    if len(payload) > MAX_JPEG or not payload.startswith(b"\xff\xd8") or not payload.endswith(b"\xff\xd9"):
        raise ValueError("Invalid JPEG")
    with Image.open(BytesIO(payload)) as image:
        width, height = image.size
        if width < 640 or height < 360:
            raise ValueError("Snapshot resolution is too low")
        image.verify()
    return {"width": width, "height": height, "bytes": len(payload), "sha256": sha256(payload).hexdigest()}


def snapshot_online(state: dict) -> bool:
    # ELP 1 uses our relay; ELP 2 uses uStreamer. Both expose /state.
    if "online" in state:
        return state["online"] is True
    return state.get("result", {}).get("source", {}).get("online") is True


def sample_slot(at: datetime, interval_seconds: int) -> datetime:
    if interval_seconds not in (30, 60):
        raise ValueError("Unsupported sample interval")
    return at.replace(second=at.second // interval_seconds * interval_seconds, microsecond=0)


def capture_inventory(run_dir: Path) -> tuple[int, int]:
    """Recover committed samples after a collector/PC interruption."""
    count = size = 0
    images = (run_dir / "images").resolve()
    if not images.is_relative_to(run_dir.resolve()):
        raise ValueError("Capture inventory is outside its run")
    for camera in CAMERAS:
        directory = (images / camera).resolve()
        if directory.parent != images:
            raise ValueError("Capture camera is outside its inventory")
        for path in directory.glob("*.json"):
            row = read_json(path)
            image = path.with_suffix(".jpg")
            if (row.get("status") == "captured" and row.get("camera") == camera
                    and row.get("sha256") and image.is_file()
                    and (run_dir / str(row.get("path", ""))).resolve() == image.resolve()
                    and image.resolve().parent == directory):
                count += 1
                size += image.stat().st_size
    return count, size


def capture_one(config: dict, camera: str, camera_status: dict, run_dir: Path, minute: datetime,
                interval_seconds: int = 60) -> dict:
    item = {"camera": camera, "label": camera_status.get("label", camera), "minute": minute.isoformat()}
    if not camera_status.get("connected") or not camera_status.get("capture_pipeline", {}).get("recording"):
        return {**item, "status": "skipped", "reason": "not_recording"}
    stamp = minute.strftime("%Y%m%d-%H%M%S" if interval_seconds == 30 else "%Y%m%d-%H%M")
    target = run_dir / "images" / camera / f"{stamp}.jpg"
    if target.is_file() and (interval_seconds == 60 or target.with_suffix(".json").is_file()):
        return {**item, "status": "existing"}
    started = time.perf_counter()
    try:
        url, auth, source_kind = snapshot_source(config, camera, bool(camera_status.get("using_fallback")))
        with requests.Session() as session:
            session.trust_env = False
            if source_kind == "relay_snapshot":
                # Do not accept the relay's cached last frame if its source is offline.
                state_url = url.rsplit("/", 1)[0] + "/state"
                response = session.get(state_url, timeout=(2, 4), auth=auth)
                response.raise_for_status()
                if not snapshot_online(response.json()):
                    return {**item, "status": "skipped", "reason": "stale_source"}
            with session.get(url, timeout=(2, 8), auth=auth, stream=True, headers={"Accept": "image/jpeg"}) as response:
                response.raise_for_status()
                chunks = []
                length = 0
                for chunk in response.iter_content(65536):
                    length += len(chunk)
                    if length > MAX_JPEG:
                        raise ValueError("JPEG size limit")
                    chunks.append(chunk)
                payload = b"".join(chunks)
        details = jpeg_metadata(payload)
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary = target.with_suffix(".jpg.tmp")
        temporary.write_bytes(payload)
        temporary.replace(target)
        item.update(details)
        item.update(status="captured", path=str(target.relative_to(run_dir)), source=source_kind,
                    captured_at=datetime.now(timezone.utc).isoformat(), seconds=round(time.perf_counter() - started, 3))
        atomic_json(target.with_suffix(".json"), item)
    except Exception as exc:
        # Never serialize URLs, credentials, or raw HTTP exception messages.
        item.update(status="error", reason=type(exc).__name__)
    return item


def collect(run_dir: Path, config_path: Path, until: datetime, station_url: str, once: bool = False,
            *, interval_seconds: int = 60, on_update: Callable[[dict], None] | None = None) -> dict:
    now = datetime.now(LOCAL)
    if until.tzinfo is None or not now < until <= now + timedelta(hours=26):
        raise ValueError("Capture end must be timezone-aware, in the next 26 hours")
    run_dir.mkdir(parents=True, exist_ok=True)
    state_path = run_dir / "capture.json"
    state = read_json(state_path)
    if state.get("until") and state["until"] != until.isoformat():
        raise ValueError("Run folder already belongs to another capture window")
    if state.get("interval_seconds", interval_seconds) != interval_seconds:
        raise ValueError("Run folder already belongs to another sample interval")
    state.update(started_at=state.get("started_at", now.isoformat()), until=until.isoformat(),
                 state="collecting", interval_seconds=interval_seconds, pid=os.getpid(), gpu_used=False)
    state.setdefault("counts", {"captured": 0, "error": 0, "skipped": 0, "existing": 0})
    state.setdefault("bytes", 0)
    if interval_seconds == 30:
        state["counts"]["captured"], state["bytes"] = capture_inventory(run_dir)

    def save_state() -> None:
        atomic_json(state_path, state)
        if on_update is not None:
            on_update(state)

    save_state()
    last_minute = state.get("last_minute", "")
    with ThreadPoolExecutor(max_workers=3) as executor, requests.Session() as session:
        session.trust_env = False
        while datetime.now(LOCAL) < until and not (run_dir / "STOP").exists():
            now = datetime.now(LOCAL)
            minute = sample_slot(now, interval_seconds)
            if minute.isoformat() == last_minute:
                time.sleep(min(2, max(0, (until - now).total_seconds())))
                continue
            if shutil.disk_usage(run_dir).free < 20 * 1024**3 or state["bytes"] >= 12 * 1024**3:
                state.update(state="storage_limit", finished_at=now.isoformat())
                break
            try:
                response = session.get(station_url.rstrip("/") + "/api/status", timeout=(3, 20))
                response.raise_for_status()
                live = response.json()
                config = json.loads(config_path.read_text(encoding="utf-8"))
                futures = [executor.submit(capture_one, config, camera, live.get("cameras", {}).get(camera, {}), run_dir, minute, interval_seconds)
                           for camera in CAMERAS]
                records = [future.result() for future in futures]
            except Exception as exc:
                records = [{"minute": minute.isoformat(), "status": "error", "reason": type(exc).__name__}]
            with (run_dir / "capture.jsonl").open("a", encoding="utf-8") as log:
                for record in records:
                    log.write(json.dumps(record, ensure_ascii=False) + "\n")
                    state["counts"][record["status"]] += 1
                    state["bytes"] += record.get("bytes", 0)
            last_minute = minute.isoformat()
            state.update(last_minute=last_minute, updated_at=datetime.now(LOCAL).isoformat(), last_samples=records)
            save_state()
            if once:
                return state
    if state["state"] == "collecting":
        state["state"] = "stopped" if (run_dir / "STOP").exists() else "captured"
    state["finished_at"] = datetime.now(LOCAL).isoformat()
    save_state()
    return state


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-dir", required=True, type=Path)
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--until", required=True, type=datetime.fromisoformat)
    parser.add_argument("--station-url", default="http://127.0.0.1:8765")
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    result = collect(args.run_dir.resolve(), args.config, args.until, args.station_url, args.once)
    print(json.dumps({key: result[key] for key in ("state", "counts", "bytes")}), flush=True)


if __name__ == "__main__":
    main()
