"""Read-only CPU experiment; never loads a model or changes station state.

Compare the production global matchers with short, per-camera groups using
already computed embeddings. This is NOT an end-to-end pipeline benchmark.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime
import json
import os
from pathlib import Path
import sqlite3
import statistics
import sys
import time
from types import SimpleNamespace

for variable in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[variable] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import numpy as np

from face_station.app.recognition import FaceEngine
from face_station.app.unknown_gallery import (
    match_prepared_unknown_gallery, prepare_unknown_gallery,
)


def vector(blob):
    result = np.frombuffer(blob, dtype=np.float32).copy() if blob else np.empty(0)
    if result.shape != (512,) or not np.isfinite(result).all():
        return None
    norm = float(np.linalg.norm(result))
    return result / norm if norm > 1e-12 else None


def matrix(rows, field):
    valid = []
    vectors = []
    for row in rows:
        embedding = vector(row.pop(field))
        if embedding is not None:
            valid.append(row)
            vectors.append(embedding)
    return valid, np.vstack(vectors).astype(np.float32) if vectors else np.empty((0, 512), dtype=np.float32)


def load_snapshot(db_path, start, end, mixed_limit, single_limit):
    """Bounded, indexed reads; close the read transaction before benchmarking."""
    with sqlite3.connect(f"file:{db_path.as_posix()}?mode=ro", uri=True, timeout=5) as db:
        db.row_factory = sqlite3.Row
        raw = [dict(row) for row in db.execute(
            "select id,captured_at,camera_key,camera_label,result_kind,result_key "
            "from crop_processing_queue where status='processed' "
            "and captured_at>=? and captured_at<? order by captured_at limit 1500",
            (start, end),
        )]
        stored = {}
        assigned = defaultdict(list)
        unassigned_ids = []
        for row in raw:
            kind, key = row["result_kind"], row["result_key"]
            if kind in ("known", "unknown"):
                assigned[(kind, key)].append(row)
            elif kind == "unassigned" and key.startswith("unassigned:"):
                unassigned_ids.append(int(key.split(":", 1)[1]))
        for (kind, key), items in assigned.items():
            first, last = items[0]["captured_at"], items[-1]["captured_at"]
            rows = db.execute(
                "select seen_at,camera,embedding,quality,quality_pass from face_crops "
                "where subject_kind=? and subject_key=? and seen_at>=? and seen_at<=? "
                "and embedding is not null order by seen_at,id limit 2000",
                (kind, key, first, last),
            )
            for row in rows:
                embedding = vector(row["embedding"])
                if embedding is not None:
                    stored[(kind, key, row["seen_at"], row["camera"])] = (
                        embedding, float(row["quality"]), bool(row["quality_pass"]),
                    )
        unassigned = {}
        if unassigned_ids:
            placeholders = ",".join("?" for _ in unassigned_ids)
            for row in db.execute(
                f"select id,embedding,quality from unassigned_crops where id in ({placeholders})",
                unassigned_ids,
            ):
                embedding = vector(row["embedding"])
                if embedding is not None:
                    unassigned[int(row["id"])] = (embedding, float(row["quality"]), False)
        samples = []
        for row in raw:
            kind, key = row["result_kind"], row["result_key"]
            values = (
                unassigned.get(int(key.split(":", 1)[1])) if kind == "unassigned"
                else stored.get((kind, key, row["captured_at"], row["camera_label"]))
            )
            if values is None:
                continue
            embedding, quality, quality_pass = values
            samples.append({
                "queue_id": row["id"], "at": row["captured_at"],
                "epoch": datetime.fromisoformat(row["captured_at"]).timestamp(),
                "camera": row["camera_key"], "vector": embedding,
                "quality": quality, "quality_pass": quality_pass,
                "stored_label": (kind, key) if kind != "unassigned" else None,
            })
        counts = Counter(sample["stored_label"] for sample in samples if sample["stored_label"])
        if not counts:
            raise RuntimeError("No assigned samples with reusable embeddings in this interval")
        most_common = counts.most_common(1)[0][0]
        single = [sample for sample in samples if sample["stored_label"] == most_common][:single_limit]
        mixed = samples[:mixed_limit]
        known_rows, known_matrix = matrix([dict(row) for row in db.execute(
            "select r.*,p.remote_id,p.name,p.person_type,p.group_name,p.team_name,"
            "p.photo_url,p.photo_path,p.reference_version,p.reference_available,p.active "
            "from known_references r join people p on p.person_key=r.person_key "
            "where p.active=1 and p.reference_available=1 and p.embedding is not null "
            "order by r.person_key,r.pinned desc,r.quality desc,r.id",
        )], "embedding")
        identities, centroids = matrix([dict(row) for row in db.execute(
            "select * from unknown_subjects where status in ('consolidated','linked','ignored')",
        )], "centroid")
        references, reference_matrix = matrix([dict(row) for row in db.execute(
            "select s.subject_id,s.temporary_name,s.status,s.linked_person_key,"
            "r.id as reference_id,r.crop_path,r.quality,r.captured_at,r.embedding "
            "from unknown_references r join unknown_subjects s on s.subject_id=r.subject_id "
            "where s.status in ('consolidated','linked','ignored') order by s.subject_id,r.quality desc,r.id",
        )], "embedding")
    return single, mixed, known_rows, known_matrix, identities, centroids, references, reference_matrix


def make_groups(samples, *, window=5.0, threshold=0.8, margin=0.03):
    """No label access: fixed anchors prevent neighbour-to-neighbour drift."""
    groups, active = [], []
    dot_products = 0
    for index, sample in enumerate(samples):
        active = [gid for gid in active if sample["epoch"] - groups[gid]["start"] <= window]
        candidates = []
        for gid in active:
            group = groups[gid]
            if group["camera"] != sample["camera"] or group["last_at"] == sample["at"]:
                continue
            anchor_score = float(samples[group["anchor"]]["vector"] @ sample["vector"])
            refs = [samples[i]["vector"] for i in group["refs"]]
            score = float(np.max(np.vstack(refs) @ sample["vector"]))
            dot_products += 1 + len(refs)
            candidates.append((min(anchor_score, score), gid))
        candidates.sort(reverse=True)
        accepted = candidates and candidates[0][0] >= threshold and (
            len(candidates) == 1 or candidates[0][0] - candidates[1][0] >= margin
        )
        if accepted:
            group = groups[candidates[0][1]]
            group["members"].append(index)
            group["last_at"] = sample["at"]
            group["refs"] = sorted(
                group["refs"] + [index],
                key=lambda i: (samples[i]["quality_pass"], samples[i]["quality"]), reverse=True,
            )[:3]
        else:
            groups.append({"start": sample["epoch"], "camera": sample["camera"],
                           "last_at": sample["at"], "anchor": index, "refs": [index], "members": [index]})
            active.append(len(groups) - 1)
    return groups, dot_products


def grouped_matches(samples, matcher):
    started = time.perf_counter()
    groups, dots = make_groups(samples)
    grouping_seconds = time.perf_counter() - started
    results = [None] * len(samples)
    calls, fallback_crops = 0, 0
    for group in groups:
        representatives = group["refs"]
        labels = [matcher(samples[i]["vector"]) for i in representatives]
        calls += len(representatives)
        # Do not infer a new unknown or propagate contradictory/absent evidence.
        if all(label is not None for label in labels) and len(set(labels)) == 1:
            for i in group["members"]:
                results[i] = labels[0]
        else:
            evaluated = dict(zip(representatives, labels))
            for i in group["members"]:
                if i not in evaluated:
                    evaluated[i] = matcher(samples[i]["vector"])
                    calls += 1
                    fallback_crops += 1
                results[i] = evaluated[i]
    return results, {
        "seconds": time.perf_counter() - started, "grouping_seconds": grouping_seconds,
        "groups": len(groups), "global_searches": calls, "local_dot_products": dots,
        "fallback_crops": fallback_crops,
    }, groups


def self_test():
    def sample(angle, epoch, camera="primary"):
        vec = np.zeros(512, dtype=np.float32)
        vec[:2] = (np.cos(np.deg2rad(angle)), np.sin(np.deg2rad(angle)))
        return {"vector": vec, "epoch": epoch, "at": str(epoch), "camera": camera,
                "quality": 1.0, "quality_pass": True}
    groups, _ = make_groups([sample(0, 0), sample(0, 1), sample(0, 6)])
    assert len(groups) == 2  # Hard five-second boundary.
    assert len(make_groups([sample(0, 0), sample(0, 0)])[0]) == 2  # Same-frame exclusion.
    assert len(make_groups([sample(0, 0), sample(0, 1, "secondary")])[0]) == 2
    groups, _ = make_groups([sample(angle, i) for i, angle in enumerate((0, 20, 40, 60))])
    assert len(groups) == 2  # Similar neighbours cannot drag the initial anchor.
    samples = [sample(0, i) for i in range(5)]
    results, stats, _ = grouped_matches(samples, lambda vec: None)
    assert results == [None] * 5 and stats["global_searches"] == 5
    print("self_tests: passed", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path)
    parser.add_argument("--start", default="2026-10-10T20:55:00")
    parser.add_argument("--end", default="2026-10-10T21:00:00")
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--mixed-limit", type=int, default=160)
    parser.add_argument("--single-limit", type=int, default=96)
    args = parser.parse_args()
    if os.name == "nt":
        import ctypes
        kernel = ctypes.windll.kernel32
        kernel.GetCurrentProcess.restype = ctypes.c_void_p
        kernel.SetPriorityClass.argtypes = (ctypes.c_void_p, ctypes.c_uint32)
        if not kernel.SetPriorityClass(kernel.GetCurrentProcess(), 0x4000):
            raise RuntimeError("Could not lower the experiment's own process priority")
    self_test()
    if args.db is None:
        return
    if args.repeats < 1 or not 1 <= args.mixed_limit <= 500 or not 1 <= args.single_limit <= 500:
        parser.error("Bounded experiment requires 1..500 samples and positive repeats")
    loaded = load_snapshot(args.db, args.start, args.end, args.mixed_limit, args.single_limit)
    single, mixed, known_rows, known_matrix, identities, centroids, references, reference_matrix = loaded
    engine = FaceEngine(SimpleNamespace(known_threshold=0.45, min_margin=0.03))
    engine.set_known_database(known_rows, known_matrix)  # No engine.load(): no GPU/model session.
    gallery = prepare_unknown_gallery(identities, centroids, references, reference_matrix)
    def matcher(embedding):
        known = engine.match_known(embedding)
        if known.matched:
            return ("known", known.person["person_key"])
        unknown, _, _ = match_prepared_unknown_gallery(embedding, gallery, 0.55, 0.50, 0.03)
        if unknown is None:
            return None
        if unknown.get("status") == "ignored":
            return ("ignored", unknown["subject_id"])
        if unknown.get("linked_person_key"):
            return ("known", unknown["linked_person_key"])
        return ("unknown", unknown["subject_id"])
    report = {
        "scope": "CPU comparisons/rules only, immutable gallery and cached embeddings",
        "excluded": ["ArcFace", "image decoding", "quality models", "SQLite writes",
                     "candidate fallback", "reference updates", "cross-camera group fusion"],
        "read_only": True, "gpu_used": False, "blas_threads": 1,
        "unknown_identities": len(identities), "unknown_references": len(references),
        "known_references": len(known_rows), "window_seconds": 5,
        "group_threshold": 0.8, "group_margin": 0.03, "cases": {},
    }
    print("snapshot_loaded: " + json.dumps({"single_samples":len(single), "mixed_samples":len(mixed),
          "unknown_identities":len(identities), "unknown_references":len(references)}), flush=True)
    for name, samples in (("repeated_identity", single), ("mixed_chronological_interval", mixed)):
        if not samples:
            continue
        matcher(samples[0]["vector"])  # Warm up the shared CPU matcher equally.
        trials = []
        for trial in range(args.repeats):
            def direct():
                start = time.perf_counter()
                values = [matcher(sample["vector"]) for sample in samples]
                return values, time.perf_counter() - start
            if trial % 2:
                clustered, stats, groups = grouped_matches(samples, matcher)
                baseline, baseline_seconds = direct()
            else:
                baseline, baseline_seconds = direct()
                clustered, stats, groups = grouped_matches(samples, matcher)
            stats["baseline_seconds"] = baseline_seconds
            stats["baseline_global_searches"] = len(samples)
            stats["different_from_direct"] = sum(a != b for a, b in zip(baseline, clustered))
            trials.append(stats)
            print(f"trial {name} {trial+1}: " + json.dumps(stats), flush=True)
        mixed_groups = sum(len({samples[i]["stored_label"] for i in group["members"]
                               if samples[i]["stored_label"]}) > 1 for group in groups)
        baseline_seconds = statistics.median(item["baseline_seconds"] for item in trials)
        grouped_seconds = statistics.median(item["seconds"] for item in trials)
        report["cases"][name] = {
            "samples": len(samples), "first_at": samples[0]["at"], "last_at": samples[-1]["at"],
            "cameras": dict(Counter(sample["camera"] for sample in samples)),
            "stored_identity_labels": len({sample["stored_label"] for sample in samples if sample["stored_label"]}),
            "groups_with_multiple_stored_labels": mixed_groups,
            "baseline_seconds_median": baseline_seconds, "grouped_seconds_median": grouped_seconds,
            "comparison_speedup": baseline_seconds / max(grouped_seconds, 1e-12), "trials": trials,
            "validation": "Agreement with direct matcher and existing labels, not manual ground truth",
        }
    print("REPORT_JSON=" + json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
