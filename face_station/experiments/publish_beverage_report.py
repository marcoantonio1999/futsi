"""Publish a completed local beverage sample without restarting FaceGuard."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import shutil
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from face_station.experiments.beverage_capture import CAMERAS, atomic_json, read_json
from face_station.experiments.beverage_groups import box_area, box_iou, group_beverage_candidates

GALLERY = Path(__file__).resolve().parents[1] / "app" / "static-react" / "beverages"
REPORT_FILES = ("analysis.json", "analysis-cpu.json", "analysis-gpu.json")
# Normalized to the original frame, not to the zoomed preview or camera pixels.
FULL_FRAME_AREA = .90
ELP2_MAX_AREA = .65
STRUCTURE_MIN_FRAMES = 3
# Measured on the trial and the 12–16 November captures at this station.
DAHUA_LINE_SHAPES = (
    (.087, .394, .490, .994),
    (.041, .309, .494, .994),
    (.005, .216, .489, .994),
)
# Midline of the paint in this camera's view (the lens curves it near the edge).
DAHUA_LINE_TRACE = (
    (.025, .280), (.075, .375), (.125, .469), (.175, .558), (.225, .644),
    (.275, .731), (.325, .810), (.375, .882), (.425, .946), (.455, .984),
)
ELP2_GATE_SHAPES = (
    (.039, .009, .880, .989),  # closed gate
    (.404, .005, .891, .990),  # partly open mesh
    (.592, .005, .888, .991),  # open mesh and frame
    (.534, .012, .821, .989),  # angled door
    (.049, .003, .146, .993),  # narrow left post
    (.044, .005, .212, .990),  # wider left post and edge
    (.274, .076, .362, .993),  # moving upright when the gate is partly open
    (.720, .018, .890, .980),  # right post
)
# Old published reports store the camera slot, not the snapshot provider.
STATION_CAMERA_SOURCES = {"secondary": "dahua_snapshot", "tertiary": "relay_snapshot"}


def dated(value: str) -> str:
    if datetime.fromisoformat(value).tzinfo is None:
        raise ValueError("Expected a timezone-aware capture timestamp")
    return value


def object_kind(label: str) -> str:
    can = bool(re.search(r"\bcans?\b", label, re.I))
    bottle = bool(re.search(r"\bbottles?\b", label, re.I))
    return "can" if can and not bottle else "bottle" if bottle and not can else "container"


def clamp_box(raw: list, width: int, height: int) -> list[float]:
    if not isinstance(raw, list) or len(raw) != 4 or not all(isinstance(v, (int, float)) and math.isfinite(v) for v in raw):
        raise ValueError("Invalid detection box")
    x1, y1, x2, y2 = [round(max(0, min(v, width if i % 2 == 0 else height)), 2) for i, v in enumerate(raw)]
    if x2 <= x1 or y2 <= y1:
        raise ValueError("Empty detection box")
    return [x1, y1, x2, y2]


def covers_dahua_line(box: tuple[float, ...]) -> bool:
    left, top, right, bottom = box
    if bottom < .94:
        return False
    if any(box_iou(box, shape) >= .72 for shape in DAHUA_LINE_SHAPES):
        return True

    # A loose box can include lit turf as well as paint. Require a long stretch
    # of the diagonal to account for much of the box in both directions.
    width, height = right - left, bottom - top
    if top < .15 or right > .77 or width < .25 or height < .40:
        return False
    trace = [(x, y) for x, y in DAHUA_LINE_TRACE
             if left - .006 <= x <= right + .006 and top - .014 <= y <= bottom + .014]
    if len(trace) < 2:
        return False
    return (trace[-1][0] - trace[0][0] >= max(.175, .37 * width)
            and trace[-1][1] - trace[0][1] >= max(.25, .42 * height))


def background_rule(item: dict, source: str | None) -> tuple[str, int] | None:
    width, height = item["width"], item["height"]
    box = tuple(value / (height if index % 2 else width) for index, value in enumerate(item["box"]))
    area = box_area(box)
    if area >= FULL_FRAME_AREA:
        return "whole_frame", 1
    if item["camera"] == "tertiary":
        if area >= ELP2_MAX_AREA:
            return "elp2_oversized", 1
        if source == "relay_snapshot" and box[3] - box[1] >= .80 and any(
            box_iou(box, shape) >= .65 for shape in ELP2_GATE_SHAPES
        ):
            return "elp2_gate", STRUCTURE_MIN_FRAMES
    if item["camera"] == "secondary" and source == "dahua_snapshot" and covers_dahua_line(box):
        return "dahua_line", 1
    return None


def filter_background(items: list[dict], *, sources: dict[str, str] | None = None) -> tuple[list[dict], dict[str, int]]:
    """Keep smaller candidates around the structures; recurrence counts distinct frames, not boxes."""
    matched: dict[str, tuple[str, int]] = {}
    frames = defaultdict(set)
    for item in items:
        source = STATION_CAMERA_SOURCES.get(item["camera"]) if sources is None else sources.get(item["id"])
        rule = background_rule(item, source)
        if rule:
            reason, _ = rule
            matched[item["id"]] = rule
            frames[reason].add((item["camera"], item["captured_at"], item["file"]))
    kept = []
    removed = Counter()
    for item in items:
        rule = matched.get(item["id"])
        if rule and len(frames[rule[0]]) >= rule[1]:
            removed[rule[0]] += 1
        else:
            kept.append(item)
    return kept, dict(removed)


def publish(run_dir: Path, report_file: str, gallery: Path, *, include_progress: bool = False,
            max_evidence_side: int | None = None, min_free_bytes: int = 0) -> dict:
    run_dir = run_dir.resolve()
    if report_file not in REPORT_FILES:
        raise ValueError("Invalid experiment report filename")
    capture = read_json(run_dir / "capture.json")
    report = read_json(run_dir / report_file)
    rows = report.get("results", [])
    analyzed = int(report.get("performance", {}).get("analyzed", 0))
    captured = int(capture.get("counts", {}).get("captured", 0))
    state = report.get("state")
    target = (analyzed if state == "completed" and report_file != "analysis-gpu.json"
              else int(report.get("target", min(captured, report.get("limit", 0)))))
    allowed = {"completed", "analyzing", "incomplete", "error"} if include_progress else {"completed"}
    if state not in allowed or not 0 < analyzed == len(rows) <= target <= captured:
        raise ValueError("Cannot publish a missing or inconsistent sample")
    if report_file == "analysis-gpu.json" and (target != captured or (state == "completed" and analyzed != target)):
        raise ValueError("The GPU replay must cover the complete capture")
    if len({row.get("path") for row in rows}) != analyzed or any(row.get("status") != "analyzed" for row in rows):
        raise ValueError("Duplicate or unfinished rows in sample")

    shots: dict[str, tuple[Path, tuple[int, int], tuple[int, int]]] = {}
    items: list[dict] = []
    sources: dict[str, str] = {}
    image_root = (run_dir / "images").resolve()
    if not image_root.is_relative_to(run_dir):
        raise ValueError("The capture images must stay inside this run")
    for row in rows:
        if not row["detections"]:
            continue  # Unmatched camera photos stay in the trial folder, not the app.
        source = (run_dir / row["path"]).resolve()
        if not source.is_relative_to(image_root) or source.suffix.lower() != ".jpg" or not source.is_file():
            raise ValueError("Invalid evidence image path")
        if row["camera"] not in CAMERAS:
            raise ValueError("Invalid evidence camera")
        width, height = row["width"], row["height"]
        if not isinstance(width, int) or not isinstance(height, int) or min(width, height) <= 0:
            raise ValueError("Invalid evidence image dimensions")
        scale = min(1, max_evidence_side / max(width, height)) if max_evidence_side else 1
        shown_width, shown_height = max(1, round(width * scale)), max(1, round(height * scale))
        at = dated(row.get("captured_at") or row["minute"])
        with source.open("rb") as evidence:
            digest = sha256(evidence.read()).hexdigest()
        if row.get("sha256") and row["sha256"] != digest:
            raise ValueError("Evidence bytes differ from the analyzed capture")
        filename = f"{digest[:24]}.jpg"
        for detection in row["detections"]:
            box = clamp_box(detection["box"], width, height)
            shots[filename] = (source, (width, height), (shown_width, shown_height))
            kind = object_kind(detection["prompt_label"])
            key = json.dumps([row["camera"], at, filename, kind, box])
            item_id = sha256(key.encode()).hexdigest()[:24]
            sources[item_id] = row.get("source") or ""
            shown_box = [value * (shown_width / width if i % 2 == 0 else shown_height / height)
                         for i, value in enumerate(box)]
            item = {"id": item_id, "camera": row["camera"],
                    "captured_at": at, "kind": kind, "file": filename,
                    "width": shown_width, "height": shown_height, "box": shown_box}
            score = detection.get("score")
            if isinstance(score, (int, float)) and 0 <= score <= 1:
                item["score"] = score
            items.append(item)
    if len({item["id"] for item in items}) != len(items):
        raise ValueError("Duplicate candidates in report")
    items, _ = filter_background(items, sources=sources)
    manifest = {"version": 1, "state": state, "target": target, "started_at": dated(capture["started_at"]),
                "ended_at": dated(capture["until"]), "analyzed": analyzed,
                "captured": captured, "items": sorted(items, key=lambda row: row["captured_at"], reverse=True),
                "groups": group_beverage_candidates(items)}

    frames = gallery / "frames"
    if not frames.resolve().is_relative_to(gallery.resolve()):
        raise ValueError("Evidence directory must stay inside the gallery")
    frames.mkdir(parents=True, exist_ok=True)
    for filename in dict.fromkeys(item["file"] for item in items):
        source, original_size, shown_size = shots[filename]
        destination = frames / filename
        if not destination.exists():
            if min_free_bytes and shutil.disk_usage(frames).free - source.stat().st_size < min_free_bytes:
                raise OSError("Insufficient space for evidence preview")
            temporary = destination.with_suffix(".jpg.tmp")
            if shown_size == original_size:
                shutil.copyfile(source, temporary)
            else:
                from PIL import Image

                with Image.open(source) as image:
                    image.convert("RGB").resize(shown_size, Image.Resampling.LANCZOS).save(temporary, format="JPEG", quality=84)
            temporary.replace(destination)
    atomic_json(gallery / "index.json", manifest)
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-dir", required=True, type=Path)
    parser.add_argument("--analysis", choices=REPORT_FILES, default="analysis-cpu.json")
    parser.add_argument("--progress", action="store_true")
    args = parser.parse_args()
    manifest = publish(args.run_dir, args.analysis, GALLERY, include_progress=args.progress)
    print(json.dumps({"analyzed": manifest["analyzed"], "candidates": len(manifest["items"]), "manifest": str(GALLERY / "index.json")}))


if __name__ == "__main__":
    main()
