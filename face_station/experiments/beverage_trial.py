"""Isolated, bounded beverage trial. Downloads weights or observes the night.

No FaceGuard imports that instantiate its runtime, no production writes, no
engine controls. The readiness check is advisory across processes, not a GPU
mutex: measurements must not be described as a proof of zero contention.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
from contextlib import nullcontext
from datetime import datetime, timedelta, timezone
from functools import wraps
import html
import json
import os
from pathlib import Path
import statistics
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from face_station.experiments.beverage_capture import LOCAL, atomic_json, read_json

import requests

MODEL_IDS = {"dino": "IDEA-Research/grounding-dino-tiny", "slimsam": "nielsr/slimsam-77-uniform"}
PROMPT = "a beverage can. a beer bottle. a soda bottle."


def prepare(models_dir: Path) -> dict:
    from huggingface_hub import HfApi, snapshot_download
    from huggingface_hub.utils import disable_progress_bars
    disable_progress_bars()
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    manifest = {"prepared_at": datetime.now(timezone.utc).isoformat(), "models": {}}
    for key, model_id in MODEL_IDS.items():
        revision = HfApi().model_info(model_id).sha
        path = snapshot_download(model_id, revision=revision, cache_dir=str(models_dir / "cache"),
                                 local_dir=str(models_dir / key),
                                 allow_patterns=["*.json", "*.safetensors", "vocab.txt"], max_workers=2)
        manifest["models"][key] = {"repo": model_id, "revision": revision, "path": path}
        print(f"Prepared {key} at revision {revision}", flush=True)
    atomic_json(models_dir / "manifest.json", manifest)
    return manifest


def readiness_reason(status: dict, night_date: str) -> str:
    if not status.get("running") or status.get("state") != "running":
        return "station_not_ready"
    crop = status.get("crop_queue", {})
    automatic = crop.get("automatic", {})
    if automatic.get("completed_date") != night_date or automatic.get("active") or automatic.get("requested"):
        return "waiting_nightly_attendance"
    if crop.get("manual", {}).get("active") or crop.get("pending", 1) or crop.get("processing", 1):
        return "waiting_face_crops"
    if crop.get("embedding_precompute", {}).get("state") == "preparing":
        return "waiting_vectors"
    if crop.get("evidence_maintenance", {}).get("status") in {"running", "curating", "retaining", "purging"}:
        return "waiting_maintenance"
    video = status.get("recorded_pipeline", {}).get("queue", {})
    if any(video.get(key, 0) for key in ("pending", "processing", "indexing")):
        return "waiting_videos"
    if "pending" not in video:
        return "missing_queue_status"
    return ""


def select_samples(run_dir: Path, limit: int) -> list[dict]:
    groups = defaultdict(list)
    for camera in ("primary", "secondary", "tertiary"):
        for path in sorted((run_dir / "images" / camera).glob("*.json")):
            record = read_json(path)
            image = (run_dir / str(record.get("path", ""))).resolve()
            if (record.get("status") == "captured" and image.is_relative_to(run_dir.resolve())
                    and image.suffix == ".jpg" and image.is_file()):
                groups[camera].append(record)
    selected = []
    keys = [key for key in sorted(groups) if groups[key]]
    quotas = {key: 0 for key in keys}
    for _ in range(min(limit, sum(map(len, groups.values())))):
        available = [key for key in keys if quotas[key] < len(groups[key])]
        key = min(available, key=lambda k: quotas[k])
        quotas[key] += 1
    for key in keys:
        rows, count = groups[key], quotas[key]
        positions = [round(i * (len(rows) - 1) / (count - 1)) for i in range(count)] if count > 1 else [len(rows) // 2] if count else []
        selected.extend(rows[position] for position in positions)
    return sorted(selected, key=lambda row: (row["minute"], row["camera"]))


def overlap(a: list, b: list) -> float:
    common = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
    area_a = max(0, a[2] - a[0]) * max(0, a[3] - a[1])
    area_b = max(0, b[2] - b[0]) * max(0, b[3] - b[1])
    return common / max(area_a + area_b - common, 1e-9)


def suppress_duplicates(detections: list[dict]) -> list[dict]:
    result = []
    for detection in sorted(detections, key=lambda row: row["score"], reverse=True):
        if all(overlap(detection["box"], previous["box"]) < .5 for previous in result):
            result.append(detection)
    return result[:20]


def performance_summary(records: list[dict], captured: int) -> dict:
    times = [row["total_seconds"] for row in records if row.get("status") == "analyzed"]
    steady = times[1:]  # first image includes cold kernels; report it separately
    mean = statistics.mean(steady or times) if times else None
    return {"analyzed": len(times), "captured": captured, "sample_is_not_full_day_scan": len(times) < captured,
            "first_image_seconds": times[0] if times else None,
            "mean_seconds_per_image": round(mean, 4) if mean is not None else None,
            "p95_seconds_per_image": sorted(times)[int((len(times) - 1) * .95)] if times else None,
            "estimated_all_image_seconds": round(mean * captured, 2) if mean is not None else None,
            "estimate_excludes_model_loading_and_waiting": True,
            "images_with_detections": sum(bool(row.get("detections")) for row in records)}


def write_viewer(run_dir: Path, report: dict, filename: str = "report.html") -> None:
    cards, samples = [], []
    for row in report.get("results", []):
        source = html.escape(str(row["path"]).replace("\\", "/"), quote=True)
        title = html.escape(f"{row.get('label', row['camera'])} · {row['minute']}")
        samples.append(f'<li><a href="{source}" target="_blank">{title}</a> · {len(row.get("detections", []))} coincidencias</li>')
        if row.get("detections"):
            annotated = html.escape(row["annotated_path"], quote=True)
            cards.append(f'<article><a href="{annotated}" target="_blank"><img loading="lazy" src="{annotated}" alt="{title}"></a><p>{title}</p><a href="{source}" target="_blank">Ver original</a></article>')
    content = '<!doctype html><meta charset="utf-8"><title>Prueba de bebidas</title><style>body{font:14px system-ui;margin:24px;background:#fafafa;color:#18181b}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}article{background:white;padding:12px;border:1px solid #ddd;border-radius:10px}img{width:100%;height:auto}a{color:#047857}li{margin:6px 0}</style>'
    content += '<h1>Prueba de bebidas</h1><p>Posibles latas o botellas. Requieren revisión; no confirman alcohol ni consumo.</p>'
    content += f'<p>{report.get("performance", {}).get("analyzed", 0)} imágenes revisadas.</p><main>{"".join(cards)}</main>'
    content += f'<details><summary>Ver todas las muestras, incluidas las que no tuvieron coincidencias</summary><ul>{"".join(samples)}</ul></details>'
    (run_dir / filename).write_text(content, encoding="utf-8")


def chunk_attention_queries(forward, concatenate, chunk_size: int = 1024):
    """The deformable attention kernel evaluates each query independently."""
    @wraps(forward)
    def run(value, shapes, shape_list, start_indices, locations, weights, step):
        count = locations.shape[1]
        if count <= chunk_size:
            return forward(value, shapes, shape_list, start_indices, locations, weights, step)
        return concatenate([
            forward(value, shapes, shape_list, start_indices, locations[:, start:start + chunk_size],
                    weights[:, start:start + chunk_size], step)
            for start in range(0, count, chunk_size)
        ], dim=1)
    return run


class TrialDetector:
    def __init__(self, models_dir: Path, use_slimsam: bool, *, device: str = "cuda",
                 cuda_memory_mib: int | None = None, half: bool = False):
        import torch
        from transformers import AutoConfig, AutoModelForZeroShotObjectDetection, AutoProcessor
        self.torch = torch
        torch.set_num_threads(2)
        if device not in {"cpu", "cuda"}:
            raise ValueError("Unsupported detector device")
        if device == "cuda" and not torch.cuda.is_available():
            raise RuntimeError("CUDA is unavailable; CPU fallback is not a GPU benchmark")
        if half and device != "cuda":
            raise ValueError("Half precision is only supported for the CUDA trial")
        self.device = device
        self.half = half
        if self.device == "cuda":
            if cuda_memory_mib is not None:
                total = torch.cuda.get_device_properties(0).total_memory
                torch.cuda.set_per_process_memory_fraction(min(1.0, cuda_memory_mib * 1024**2 / total), 0)
            torch.cuda.reset_peak_memory_stats()
        manifest = read_json(models_dir / "manifest.json")["models"]
        path = manifest["dino"]["path"]
        config = AutoConfig.from_pretrained(path, local_files_only=True)
        config.disable_custom_kernels = True  # PyTorch path: no custom CUDA compilation on Windows
        self.processor = AutoProcessor.from_pretrained(path, local_files_only=True)
        precision = {"dtype": torch.float16} if half else {}
        self.model = AutoModelForZeroShotObjectDetection.from_pretrained(path, config=config, local_files_only=True,
                                                                        use_safetensors=True, **precision).eval().to(self.device)
        if self.half:
            from transformers.models.grounding_dino.modeling_grounding_dino import MultiScaleDeformableAttention

            for layer in self.model.modules():
                if isinstance(layer, MultiScaleDeformableAttention):
                    layer.forward = chunk_attention_queries(layer.forward, torch.cat)
        self.sam_path = manifest["slimsam"]["path"] if use_slimsam else None
        self.sam = self.sam_processor = None
        self.revisions = {key: item["revision"] for key, item in manifest.items()}
        self.synchronize()

    def synchronize(self) -> None:
        if self.device == "cuda":
            self.torch.cuda.synchronize()

    def analyze(self, run_dir: Path, sample: dict, *, annotate: bool = True) -> dict:
        from PIL import Image, ImageDraw
        started = time.perf_counter()
        torch = self.torch
        with Image.open(run_dir / sample["path"]) as original:
            image = original.convert("RGB")
        inputs = self.processor(images=image, text=PROMPT, return_tensors="pt")
        if self.half:
            inputs["pixel_values"] = inputs["pixel_values"].to(torch.float16)
        inputs = inputs.to(self.device)
        self.synchronize()
        forward_at = time.perf_counter()
        # Autocast keeps ops that require FP32 compatible with the half-weight model.
        precision = torch.autocast("cuda", dtype=torch.float16) if self.half else nullcontext()
        with torch.inference_mode(), precision:
            outputs = self.model(**inputs)
        self.synchronize()
        forward_seconds = time.perf_counter() - forward_at
        if self.half:
            outputs.logits = outputs.logits.float()
            outputs.pred_boxes = outputs.pred_boxes.float()
            # Masked text tokens intentionally have -inf logits.
            if torch.isnan(outputs.logits).any() or not torch.isfinite(outputs.pred_boxes).all():
                raise RuntimeError("CUDA detector produced invalid scores or boxes in mixed precision")
        result = self.processor.post_process_grounded_object_detection(outputs, inputs.input_ids, threshold=.35,
                                    text_threshold=.25, target_sizes=[image.size[::-1]])[0]
        labels = result["text_labels"] if "text_labels" in result else result.get("labels", [])
        detections = suppress_duplicates([
            {"box": [round(float(v), 2) for v in box], "score": round(float(score), 4), "prompt_label": str(label)}
            for box, score, label in zip(result["boxes"].tolist(), result["scores"].tolist(), labels)
        ])
        row = {**sample, "status": "analyzed", "detections": detections,
               "model_input_hw": list(inputs["pixel_values"].shape[-2:]), "forward_seconds": round(forward_seconds, 4)}
        if detections and (annotate or self.sam_path):
            annotated = image.copy()
            draw = ImageDraw.Draw(annotated)
            for detection in detections:
                box = detection["box"]
                box = [max(0, min(v, image.width if i % 2 == 0 else image.height)) for i, v in enumerate(box)]
                if box[2] > box[0] and box[3] > box[1]:
                    draw.rectangle(box, outline="#ef4444", width=max(2, image.width // 700))
                    label = "Lata" if "can" in detection["prompt_label"].lower() else "Botella"
                    draw.text((box[0], max(0, box[1] - 15)), label, fill="#ef4444")
            target = run_dir / "detections" / sample["camera"] / Path(sample["path"]).name
            target.parent.mkdir(parents=True, exist_ok=True)
            annotated.save(target, quality=90)
            row["annotated_path"] = str(target.relative_to(run_dir)).replace("\\", "/")
            if self.sam_path:
                row["slimsam_seconds"] = self.segment(image, detections[:5], target)
        self.synchronize()
        row["total_seconds"] = round(time.perf_counter() - started, 4)
        if self.device == "cuda":
            row.update(peak_gpu_allocated_mib=round(torch.cuda.max_memory_allocated() / 1024**2, 1),
                       peak_gpu_reserved_mib=round(torch.cuda.max_memory_reserved() / 1024**2, 1))
        del outputs, inputs
        return row

    def segment(self, image, detections: list[dict], target: Path) -> float:
        from PIL import Image
        from transformers import SamModel, SamProcessor
        started = time.perf_counter()
        torch = self.torch
        if self.sam is None:
            self.sam_processor = SamProcessor.from_pretrained(self.sam_path, local_files_only=True)
            self.sam = SamModel.from_pretrained(self.sam_path, local_files_only=True, use_safetensors=True).eval().to(self.device)
        inputs = self.sam_processor(images=image, input_boxes=[[item["box"] for item in detections]], return_tensors="pt").to(self.device)
        with torch.inference_mode():
            outputs = self.sam(**inputs)
        masks = self.sam_processor.image_processor.post_process_masks(outputs.pred_masks.cpu(), inputs["original_sizes"].cpu(),
                                                                     inputs["reshaped_input_sizes"].cpu())[0]
        for index, scores in enumerate(outputs.iou_scores[0]):
            mask = masks[index, int(scores.argmax())].numpy().astype("uint8") * 255
            Image.fromarray(mask).save(target.with_name(f"{target.stem}-mask-{index + 1}.png"))
        self.synchronize()
        return round(time.perf_counter() - started, 4)


def run_trial(run_dir: Path, models_dir: Path, night_date: str, station_url: str, limit: int, slimsam: bool) -> dict:
    capture = read_json(run_dir / "capture.json")
    until = datetime.fromisoformat(capture["until"])
    deadline = until + timedelta(hours=8)  # experiment limit only; never changes the camera schedule
    report_path = run_dir / "analysis.json"
    report = read_json(report_path)
    report.setdefault("results", [])
    report.update(state="waiting_capture", night_date=night_date, slimsam=slimsam, limit=limit,
                  worker_pid=os.getpid(), deadline=deadline.isoformat(), capture_until=until.isoformat(),
                  gpu_gate_is_advisory=True, prompt=PROMPT, box_threshold=.35, text_threshold=.25)
    atomic_json(report_path, report)
    completed = {row["path"] for row in report["results"]}
    detector = None
    with requests.Session() as session:
        session.trust_env = False
        while datetime.now(LOCAL) < deadline and not (run_dir / "STOP").exists():
            capture = read_json(run_dir / "capture.json")
            if datetime.now(LOCAL) < until or capture.get("state") == "collecting":
                report.update(state="waiting_capture", updated_at=datetime.now(LOCAL).isoformat())
                atomic_json(report_path, report)
                time.sleep(20)
                continue
            samples = select_samples(run_dir, limit)
            pending = [sample for sample in samples if sample["path"] not in completed]
            report["performance"] = performance_summary(report["results"], capture.get("counts", {}).get("captured", 0))
            if not pending:
                report.update(state="completed" if samples else "no_samples", finished_at=datetime.now(LOCAL).isoformat())
                break
            try:
                check_at = time.perf_counter()
                response = session.get(station_url.rstrip("/") + "/api/status", timeout=(3, 20))
                response.raise_for_status()
                reason = readiness_reason(response.json(), night_date)
                report["readiness_check_seconds"] = round(report.get("readiness_check_seconds", 0) + time.perf_counter() - check_at, 3)
            except requests.RequestException:
                reason = "station_unavailable"
            if reason:
                report.update(state="waiting", waiting_for=reason, updated_at=datetime.now(LOCAL).isoformat())
                atomic_json(report_path, report)
                time.sleep(30)
                continue
            if detector is None:
                load_at = time.perf_counter()
                detector = TrialDetector(models_dir, slimsam)
                report.update(model_load_seconds=round(time.perf_counter() - load_at, 3), model_revisions=detector.revisions)
                # Recheck production after loading, before the first inference.
                continue
            report.update(state="analyzing", waiting_for="", updated_at=datetime.now(LOCAL).isoformat())
            report.setdefault("first_inference_at", datetime.now(LOCAL).isoformat())
            work_at = time.perf_counter()
            for sample in pending[:3]:
                if datetime.now(LOCAL) >= deadline or (run_dir / "STOP").exists():
                    break
                row = detector.analyze(run_dir, sample)
                report["results"].append(row)
                completed.add(sample["path"])
                report["performance"] = performance_summary(report["results"], capture.get("counts", {}).get("captured", 0))
                atomic_json(report_path, report)
                if time.perf_counter() - work_at > 3:
                    break
            write_viewer(run_dir, report)
        else:
            report.update(state="incomplete", finished_at=datetime.now(LOCAL).isoformat(),
                          reason="deadline_or_stop_not_an_attendance_failure")
    atomic_json(report_path, report)
    write_viewer(run_dir, report)
    return report


def replay_on_cpu(run_dir: Path, models_dir: Path, limit: int, *, publish_progress: bool = False) -> dict:
    """Resume a bounded sample from finished captures without touching CUDA or FaceGuard."""
    import psutil

    if os.name == "nt":
        psutil.Process().nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
    capture = read_json(run_dir / "capture.json")
    if capture.get("state") not in {"captured", "stopped", "storage_limit"}:
        raise ValueError("The capture must be finished before replay")
    samples = select_samples(run_dir, limit)
    if not samples:
        raise ValueError("No stored capture samples are available")
    captured = int(capture["counts"]["captured"])
    report_path = run_dir / "analysis-cpu.json"
    report = read_json(report_path)
    selected_paths = {sample["path"] for sample in samples}
    report["results"] = [row for row in report.get("results", [])
                         if row.get("status") == "analyzed" and row.get("path") in selected_paths]
    completed = {row["path"] for row in report["results"]}
    pending = [sample for sample in samples if sample["path"] not in completed]
    report.update(device="cpu", slimsam=False, state="analyzing", limit=limit, target=len(samples),
                  worker_pid=os.getpid(), prompt=PROMPT, box_threshold=.35, text_threshold=.25,
                  capture_until=capture["until"], updated_at=datetime.now(LOCAL).isoformat())
    report.pop("error", None)
    report.pop("error_type", None)
    report.pop("finished_at", None)

    def checkpoint(*, publish_now: bool = False) -> None:
        report["performance"] = performance_summary(report["results"], captured)
        atomic_json(report_path, report)
        if publish_progress and publish_now and report["results"]:
            from face_station.experiments.publish_beverage_report import GALLERY, publish
            publish(run_dir, report_path.name, GALLERY, include_progress=True)

    checkpoint(publish_now=True)
    if pending:
        if psutil.virtual_memory().available < 3 * 1024**3:
            raise RuntimeError("Not enough free memory to load the isolated CPU model")
        load_at = time.perf_counter()
        detector = TrialDetector(models_dir, False, device="cpu")
        report.update(model_load_seconds=round(time.perf_counter() - load_at, 3), model_revisions=detector.revisions)
        for sample in pending:
            if (run_dir / "STOP").exists() or psutil.virtual_memory().available < 1536 * 1024**2:
                report["state"] = "incomplete"
                break
            report.setdefault("first_inference_at", datetime.now(LOCAL).isoformat())
            report["results"].append(detector.analyze(run_dir, sample))
            report["updated_at"] = datetime.now(LOCAL).isoformat()
            checkpoint(publish_now=len(report["results"]) % 5 == 0)
            if len(report["results"]) == 1 or len(report["results"]) % 10 == 0:
                print(json.dumps(report["performance"]), flush=True)
    if len(report["results"]) == len(samples):
        report["state"] = "completed"
    report["finished_at"] = datetime.now(LOCAL).isoformat()
    checkpoint(publish_now=True)
    write_viewer(run_dir, report, "report-cpu.html")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["prepare", "run", "check", "replay-cpu"])
    parser.add_argument("--models-dir", required=True, type=Path)
    parser.add_argument("--run-dir", type=Path)
    parser.add_argument("--night-date")
    parser.add_argument("--station-url", default="http://127.0.0.1:8765")
    parser.add_argument("--limit", type=int, default=100)
    parser.add_argument("--slimsam", action="store_true")
    parser.add_argument("--publish-progress", action="store_true")
    args = parser.parse_args()
    if args.command == "prepare":
        prepare(args.models_dir)
    elif args.command == "check":
        from transformers import AutoConfig, AutoProcessor, SamConfig, SamProcessor
        manifest = read_json(args.models_dir / "manifest.json")["models"]
        AutoConfig.from_pretrained(manifest["dino"]["path"], local_files_only=True)
        AutoProcessor.from_pretrained(manifest["dino"]["path"], local_files_only=True)
        SamConfig.from_pretrained(manifest["slimsam"]["path"], local_files_only=True)
        SamProcessor.from_pretrained(manifest["slimsam"]["path"], local_files_only=True)
        print("Both models downloaded and preprocessors verified; no GPU inference performed.", flush=True)
    elif args.command == "replay-cpu":
        if not args.run_dir or not 1 <= args.limit <= 500 or args.slimsam:
            parser.error("replay-cpu requires run-dir, 1–500 images, and DINO only")
        try:
            result = replay_on_cpu(args.run_dir.resolve(), args.models_dir.resolve(), args.limit, publish_progress=args.publish_progress)
        except Exception as exc:
            path = args.run_dir / "analysis-cpu.json"
            result = read_json(path)
            result.update(state="error", error_type=type(exc).__name__, error=str(exc)[:500])
            atomic_json(path, result)
            if args.publish_progress and result.get("results"):
                from face_station.experiments.publish_beverage_report import GALLERY, publish
                try:
                    publish(args.run_dir, path.name, GALLERY, include_progress=True)
                except Exception:
                    pass  # Preserve the original analysis error and the last good public report.
            raise
        print(json.dumps({key: result.get(key) for key in ("state", "performance")}), flush=True)
    else:
        if not args.run_dir or not args.night_date or not 1 <= args.limit <= 500:
            parser.error("run requires run-dir, night-date, and limit between 1 and 500")
        try:
            result = run_trial(args.run_dir.resolve(), args.models_dir.resolve(), args.night_date, args.station_url, args.limit, args.slimsam)
        except Exception as exc:
            result = read_json(args.run_dir / "analysis.json")
            result.update(state="error", error_type=type(exc).__name__, error=str(exc)[:500])
            atomic_json(args.run_dir / "analysis.json", result)
            raise
        print(json.dumps({key: result.get(key) for key in ("state", "performance")}), flush=True)


if __name__ == "__main__":
    main()
