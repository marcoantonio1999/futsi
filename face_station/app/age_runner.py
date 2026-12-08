"""Local CUDA age suggestions for the station's overnight job."""
from __future__ import annotations

import argparse
import math
import sys
from datetime import date, datetime
from pathlib import Path

from .config import default_data_dir


def evidence_version(entries) -> str:
    import hashlib
    return hashlib.sha256(repr(entries).encode()).hexdigest()


def pending_evidence(store, day: date | None = None):
    from .betis_academy import betis_report

    selected = None if day is None else {
        row["key"] for block in betis_report(store, day)["blocks"] for row in block["unknowns"]
    }
    with store.read_connection() as db:
        rows = db.execute("""
            select u.subject_id,a.evidence_version from unknown_subjects u
            left join unknown_age_current a on a.subject_id=u.subject_id
            where u.status in ('consolidated','candidate') and coalesce(u.merged_into,'')=''
              and coalesce(u.linked_person_key,'')='' and coalesce(a.source,'')<>'manual'
              and coalesce(a.age_group,'review')='review'
              and (coalesce(u.best_crop_path,'')<>'' or exists (
                  select 1 from face_crops c where c.subject_kind='unknown' and c.subject_key=u.subject_id
                    and c.quality_pass=1 and c.evidence_reason<>'manual_rejected'
              ))
            order by u.last_seen_at desc,u.subject_id
        """).fetchall()
        jobs = []
        for row in rows:
            subject_id = row["subject_id"]
            if selected is not None and subject_id not in selected:
                continue
            evidence = [tuple(entry) for entry in db.execute("""
                with choices as (
                    select crop_path,captured_at,quality from unknown_references where subject_id=?
                    union all
                    select crop_path,seen_at,quality from face_crops
                    where subject_kind='unknown' and subject_key=? and quality_pass=1 and evidence_reason<>'manual_rejected'
                ), by_moment as (
                    select *, row_number() over (partition by substr(captured_at,1,15)
                        order by quality desc,captured_at,crop_path) as sample_rank
                    from choices
                )
                select crop_path,captured_at,quality from by_moment where sample_rank<=2
                order by quality desc,captured_at,crop_path limit 24
            """, (subject_id, subject_id))]
            if not evidence:
                continue
            version = evidence_version(evidence)
            if version != row["evidence_version"]:
                jobs.append((subject_id, version, evidence))
        return jobs


def classify(ages):
    if len(ages) < 2 or max(ages) - min(ages) > 12:
        return "review"
    if max(ages) <= 14:
        return "minor"
    if min(ages) >= 23:
        return "adult"
    return "review"


def load_classifier(model_dir: Path, detector_path: Path):
    import json

    sys.path[:0] = [str(model_dir / "vendor"), str(model_dir / "deps")]
    import cv2
    import numpy as np
    import torch
    import onnxruntime as ort
    from insightface.model_zoo.scrfd import SCRFD
    from mivolo.data.misc import prepare_classification_images
    from mivolo.model.create_timm_model import create_model
    from safetensors.torch import load_file

    from .recognition import _preload_gpu_dependencies

    if not torch.cuda.is_available():
        raise RuntimeError("El clasificador de edades requiere una GPU NVIDIA disponible.")
    torch.set_num_threads(2)
    cv2.setNumThreads(1)
    torch.cuda.set_per_process_memory_fraction(0.22)
    _preload_gpu_dependencies(ort)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    opts.log_severity_level = 3
    cuda = "CUDAExecutionProvider"
    session = ort.InferenceSession(str(detector_path), sess_options=opts, providers=[(cuda, {
        "gpu_mem_limit": str(256 * 1024 * 1024), "arena_extend_strategy": "kSameAsRequested",
        "cudnn_conv_algo_search": "HEURISTIC", "cudnn_conv_use_max_workspace": "0",
    })])
    session.disable_fallback()
    if session.get_providers()[0] != cuda:
        raise RuntimeError("El detector de recortes no inició en CUDA.")
    detector = SCRFD(str(detector_path), session)
    detector.prepare(0, det_thresh=0.60, input_size=(192, 192))

    config = json.loads((model_dir / "config.json").read_text(encoding="utf-8"))
    model = create_model(model_name=config["model_name"], num_classes=config["num_classes"],
                         in_chans=config["in_chans"], pretrained=False)
    weights = load_file(str(model_dir / "model.safetensors"), device="cpu")
    model.load_state_dict({key.removeprefix("mivolo.model."): tensor for key, tensor in weights.items()}, strict=True)
    model = model.eval().to(device="cuda", dtype=torch.float16)
    size = int(config["input_size"])

    def predict(entries):
        crops, times, visited = [], [], set()
        for path, seen_at, _ in entries:
            if path in visited:
                continue
            visited.add(path)
            try:
                moment = datetime.fromisoformat(seen_at).timestamp()
                if any(abs(moment - previous) < 300 for previous in times):
                    continue
                encoded = Path(path).read_bytes()
                frame = cv2.imdecode(np.frombuffer(encoded, dtype=np.uint8), cv2.IMREAD_COLOR) if encoded else None
            except (OSError, TypeError, ValueError, cv2.error):
                continue
            if frame is None or min(frame.shape[:2]) < 60:
                continue
            boxes, _ = detector.detect(frame)
            if len(boxes) != 1:
                continue
            x1, y1, x2, y2 = boxes[0, :4]
            crop = frame[max(0, math.floor(y1)):math.ceil(y2), max(0, math.floor(x1)):math.ceil(x2)].copy()
            if min(crop.shape[:2]) < 55:
                continue
            crops.append(crop)
            times.append(moment)
            if len(crops) == 3:
                break
        if len(crops) < 2:
            return "review"
        faces = prepare_classification_images(crops, size)
        blank_bodies = prepare_classification_images([None] * len(crops), size)
        inputs = torch.cat((faces, blank_bodies), dim=1).to(device="cuda", dtype=torch.float16)
        with torch.inference_mode():
            result = model(inputs)[:, config["num_classes_gender"]].float()
            ages = (result * (config["max_age"] - config["min_age"]) + config["avg_age"]).cpu().tolist()
        return classify([age for age in ages if math.isfinite(age) and 0 <= age <= 122])

    return predict


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, default=default_data_dir())
    parser.add_argument("--detector", type=Path)
    parser.add_argument("--station-libraries", type=Path)
    parser.add_argument("--day", type=date.fromisoformat)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if args.station_libraries:
        sys.path.append(str(args.station_libraries))
    from .age_review import save_unknown_age
    from .store import LocalStore

    store = LocalStore.for_existing_maintenance(args.data_dir)
    jobs = pending_evidence(store, args.day)
    if not jobs:
        print("Edades: sin nuevos recortes para clasificar.")
        return
    detector = args.detector or args.data_dir / "models" / "models" / "buffalo_l" / "det_10g.onnx"
    predict = load_classifier(args.data_dir / "models" / "mivolo-v2", detector)
    totals = {"minor": 0, "adult": 0, "review": 0}
    for subject, version, evidence in jobs:
        group = predict(evidence)
        if args.dry_run or save_unknown_age(store, subject, group, source="mivolo", evidence_version=version):
            totals[group] += 1
    print(f"Edades (CUDA): {totals}")


if __name__ == "__main__":
    main()
