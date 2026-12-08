"""Bounded, read-only CPU profile of the actual nightly gallery matcher.

No models, image reads, queue claims, attendance writes, service restart or
full database copy. All SQLite readers close before the timed CPU work.
"""
from __future__ import annotations

import argparse
from contextlib import contextmanager
import cProfile
import io
import json
import os
from pathlib import Path
import pstats
import statistics
import sys
import time

for variable in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[variable] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import numpy as np

from face_station.app.store import LocalStore
from face_station.app.unknown_gallery import (
    match_prepared_unknown_gallery,
    prepare_unknown_gallery,
)
from face_station.experiments.benchmark_temporal_clusters import load_snapshot
from face_station.experiments.scalar_unknown_matcher import (
    match_scalar_prepared_unknown_gallery,
)


def lower_priority() -> None:
    if os.name == "nt":
        import ctypes
        kernel = ctypes.windll.kernel32
        kernel.GetCurrentProcess.restype = ctypes.c_void_p
        kernel.SetPriorityClass.argtypes = (ctypes.c_void_p, ctypes.c_uint32)
        if not kernel.SetPriorityClass(kernel.GetCurrentProcess(), 0x4000):
            raise RuntimeError("Could not lower this experiment's process priority")


def median_trials(callback, repeats: int) -> dict:
    times = []
    result = None
    for _ in range(repeats):
        started = time.perf_counter()
        result = callback()
        times.append(time.perf_counter() - started)
    return {"seconds": times, "median_seconds": statistics.median(times), "result": result}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--start", required=True)
    parser.add_argument("--end", required=True)
    parser.add_argument("--samples", type=int, default=128)
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--threshold", type=float, default=0.55)
    parser.add_argument("--confirmation-threshold", type=float, default=0.50)
    parser.add_argument("--margin", type=float, default=0.03)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if not 1 <= args.samples <= 256 or not 1 <= args.repeats <= 4:
        parser.error("Use 1..256 samples and 1..4 trials")
    lower_priority()

    started = time.perf_counter()
    loaded = load_snapshot(args.data_dir / "station.sqlite3", args.start,
                           args.end, args.samples, args.samples)
    single, mixed, _, _, identities, centroids, references, reference_matrix = loaded
    snapshot_seconds = time.perf_counter() - started
    samples = mixed or single
    if not samples:
        raise RuntimeError("No reusable embeddings in the requested interval")
    print(json.dumps({"samples": len(samples), "identities": len(identities),
                      "references": len(references), "snapshot_seconds": snapshot_seconds}), flush=True)

    preparation = median_trials(
        lambda: prepare_unknown_gallery(identities, centroids, references, reference_matrix),
        args.repeats,
    )
    gallery = preparation.pop("result")
    print("gallery_preparation=" + json.dumps(preparation), flush=True)

    # Exercise the same production load methods, but force EVERY connection
    # to mode=ro/query_only. Do not construct LocalStore or run migrations.
    store = LocalStore.for_existing_maintenance(args.data_dir)
    @contextmanager
    def read_only_connection(*, immediate=False):
        with store.read_connection() as db:
            yield db
    store.connection = read_only_connection
    loads = median_trials(lambda: (store.unknown_database(), store.unknown_reference_database()),
                          args.repeats)
    loads.pop("result")
    print("gallery_sql_reads=" + json.dumps(loads), flush=True)

    def match_all():
        return [match_scalar_prepared_unknown_gallery(
            sample["vector"], gallery, args.threshold,
            args.confirmation_threshold, args.margin,
        ) for sample in samples]
    def production_matches():
        return [match_prepared_unknown_gallery(
            sample["vector"], gallery, args.threshold,
            args.confirmation_threshold, args.margin,
        ) for sample in samples]
    match_all()  # Warm both equally; neither route loads a model session.
    production_matches()
    baseline_times, vectorized_times = [], []
    differences = 0
    results = []
    for trial in range(args.repeats):
        calls = (("baseline", match_all), ("vectorized", production_matches))
        if trial % 2:
            calls = tuple(reversed(calls))
        outputs = {}
        for name, callback in calls:
            started = time.perf_counter()
            outputs[name] = callback()
            seconds = time.perf_counter() - started
            (baseline_times if name == "baseline" else vectorized_times).append(seconds)
        results = outputs["baseline"]
        differences += sum(a != b for a, b in zip(results, outputs["vectorized"]))
        print(json.dumps({"trial": trial, "baseline_seconds": baseline_times[-1],
                          "vectorized_seconds": vectorized_times[-1], "exact_differences": differences}), flush=True)
    matching = {"seconds": baseline_times, "median_seconds": statistics.median(baseline_times)}
    matching["milliseconds_per_crop"] = 1000 * matching["median_seconds"] / len(samples)
    vectorized = {"seconds": vectorized_times, "median_seconds": statistics.median(vectorized_times)}
    vectorized["milliseconds_per_crop"] = 1000 * vectorized["median_seconds"] / len(samples)
    vectorized["exact_result_differences"] = differences
    if differences:
        raise AssertionError(f"Production matcher changed {differences} decisions/metadata")

    # Matrix-only is measured separately and never used as the decision maker.
    matrix_only = median_trials(
        lambda: [gallery._score_matrix @ sample["vector"] for sample in samples],
        args.repeats,
    )
    matrix_only.pop("result")
    matrix_only["milliseconds_per_crop"] = 1000 * matrix_only["median_seconds"] / len(samples)

    profiler = cProfile.Profile()
    profiler.runcall(match_all)
    profile_text = io.StringIO()
    pstats.Stats(profiler, stream=profile_text).strip_dirs().sort_stats("tottime").print_stats(18)
    report = {
        "scope": "Read-only CPU sample, static current gallery; not an end-to-end night",
        "read_only": True, "gpu_used": False, "blas_threads": 1,
        "sample_count": len(samples), "sample_start": samples[0]["at"],
        "sample_end": samples[-1]["at"], "identities": len(identities),
        "references": len(references), "snapshot_seconds": snapshot_seconds,
        "gallery_preparation": preparation, "gallery_sql_reads": loads,
        "complete_matcher": matching, "matrix_product_only": matrix_only,
        "vectorized_production_source": vectorized,
        "isolated_matcher_speedup": matching["median_seconds"] / vectorized["median_seconds"],
        "matched": sum(row is not None for row, _, _ in results),
        "cpu_profile": profile_text.getvalue(),
        "note": "Rules, runner-up margin and per-identity evidence remain enabled in complete_matcher.",
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({"complete_matcher": matching, "matrix_product_only": matrix_only,
                      "vectorized_production_source": vectorized}), flush=True)
    print(profile_text.getvalue(), flush=True)


if __name__ == "__main__":
    main()
