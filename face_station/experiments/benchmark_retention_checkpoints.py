"""Paired retention/purge benchmark using ONLY disposable synthetic data.

On Windows the SQLite databases live in a temporary C: directory and photos
and quarantine in a temporary experiment directory on F:, matching production
storage tiers. Does not open the production station database or run a model.
"""
from __future__ import annotations

import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import statistics
import subprocess
import sys
import tempfile
import time

for variable in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[variable] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from face_station.app.store import LocalStore, RETENTION_CHECKPOINT_BATCH_SIZE


def link_directory(path: Path, target: Path):
    target.mkdir(parents=True, exist_ok=True)
    if path.is_dir():
        path.rmdir()  # only the newly-created, empty synthetic directory
    if os.name == "nt":
        subprocess.run(["cmd", "/c", "mklink", "/J", str(path), str(target)],
                       check=True, capture_output=True, creationflags=0x08000000)
    else:
        path.symlink_to(target, target_is_directory=True)


def seed(store_type, database_root: Path, file_root: Path, count: int):
    store = store_type(database_root)
    link_directory(store.faces_dir, file_root / "faces")
    link_directory(store.data_dir / "retention-trash", file_root / "trash")
    day = "2026-07-10T12:00:00+00:00"
    kept = (store.faces_dir / "keep.jpg").resolve()
    payload = b"synthetic-retention-benchmark-not-a-real-photo" * 96
    kept.write_bytes(payload)
    rows = []
    for index in range(count):
        path = (store.faces_dir / f"redundant-{index:06}.jpg").resolve()
        path.write_bytes(payload)
        rows.append(("student:synthetic", "known", day, str(path), 0.8, 0.5,
                     0, "redundant", day, day))
    with store.connection() as db:
        db.execute("insert into people(person_key,person_type,remote_id,name,active,updated_at) "
                   "values ('student:synthetic','student',1,'Synthetic benchmark',1,?)", (day,))
        db.executemany("insert into face_crops(subject_key,subject_kind,seen_at,crop_path,similarity,quality,"
                       "evidence_selected,evidence_reason,evidence_curated_at,created_at) "
                       "values (?,?,?,?,?,?,?,?,?,?)", rows)
        db.execute("insert into face_crops(subject_key,subject_kind,seen_at,crop_path,evidence_selected,evidence_curated_at,created_at) "
                   "values ('student:synthetic','known',?,?,1,?,?)", (day, str(kept), day, day))
        db.execute("insert into daily_presence(subject_key,presence_date,subject_kind,first_seen_at,last_seen_at,best_crop_path,detection_count) "
                   "values ('student:synthetic','2026-07-10','known',?,?,?,?)", (day, day, str(kept), count + 1))
    return store, kept, payload


def measure(store, kept: Path, payload: bytes, count: int):
    writes = 0
    original = store.connection
    @contextmanager
    def counted(*, immediate=False):
        nonlocal writes
        writes += 1
        with original(immediate=immediate) as db:
            yield db
    store.connection = counted
    started = time.perf_counter()
    retired = store.prune_redundant_evidence(run_at=datetime(2026, 7, 20, 1, tzinfo=timezone.utc))
    retire_seconds, retire_writes = time.perf_counter() - started, writes
    started, writes = time.perf_counter(), 0
    purged = store.purge_retention_quarantine(run_at=datetime(2026, 7, 22, 1, tzinfo=timezone.utc))
    purge_seconds, purge_writes = time.perf_counter() - started, writes
    with store.read_connection() as db:
        remaining = db.execute("select count(*) from face_crops").fetchone()[0]
        states = {str(row[0]): int(row[1]) for row in db.execute(
            "select state,count(*) from evidence_retention_items group by state")}
        detections = db.execute("select detection_count from daily_presence").fetchone()[0]
        foreign_keys = list(db.execute("pragma foreign_key_check"))
    verified = (retired["crops"] == count and purged["purged"] == count
                and not purged["errors"] and remaining == 1 and detections == count + 1
                and states == {"purged": count} and not foreign_keys and kept.read_bytes() == payload)
    if not verified:
        raise AssertionError("The isolated retention changed a protection or count invariant.")
    return {"retention_seconds": retire_seconds, "purge_seconds": purge_seconds,
            "total_seconds": retire_seconds + purge_seconds,
            "retention_write_connections": retire_writes, "purge_write_connections": purge_writes,
            "retired_files": retired["crops"], "purged_files": purged["purged"],
            "protection_and_counts_verified": True,
            "movement_seconds": retired.get("movement_seconds"),
            "validation_seconds": retired.get("validation_seconds")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline-source", type=Path, required=True)
    parser.add_argument("--file-workspace", type=Path, required=True)
    parser.add_argument("--files", type=int, default=512)
    parser.add_argument("--trials", type=int, default=2)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if not 16 <= args.files <= 4096 or not 1 <= args.trials <= 4:
        raise ValueError("Use a bounded test: 16..4096 files and 1..4 trials.")
    spec = importlib.util.spec_from_file_location("face_station.app._retention_baseline", args.baseline_source)
    baseline = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = baseline
    spec.loader.exec_module(baseline)
    args.file_workspace.mkdir(parents=True, exist_ok=True)
    report = {"scope": "Synthetic file/SQLite retention and purge only; not the entire night or full production DB.",
              "database_tier": "system temporary directory", "file_tier": str(args.file_workspace.resolve()),
              "sqlite_version": sqlite3.sqlite_version, "files_per_case": args.files,
              "checkpoint_batch_size": RETENTION_CHECKPOINT_BATCH_SIZE, "trials": []}
    with tempfile.TemporaryDirectory(prefix="retention-benchmark-db-") as db_tmp, tempfile.TemporaryDirectory(
        prefix="retention-benchmark-files-", dir=args.file_workspace,
    ) as file_tmp:
        db_root, file_root = Path(db_tmp).resolve(), Path(file_tmp).resolve()
        # Resolve the exact disposable targets before the contexts remove them.
        file_root.relative_to(args.file_workspace.resolve())
        if not db_root.name.startswith("retention-benchmark-db-"):
            raise RuntimeError("Unexpected temporary database target.")
        for trial in range(args.trials):
            result = {"trial": trial}
            order = ("baseline", "batched") if trial % 2 == 0 else ("batched", "baseline")
            for kind in order:
                cls = baseline.LocalStore if kind == "baseline" else LocalStore
                name = f"{trial}-{kind}"
                store, kept, payload = seed(cls, db_root / name, file_root / name, args.files)
                result[kind] = measure(store, kept, payload, args.files)
            report["trials"].append(result)
            print(json.dumps(result), flush=True)
    old = statistics.median(row["baseline"]["total_seconds"] for row in report["trials"])
    new = statistics.median(row["batched"]["total_seconds"] for row in report["trials"])
    report["median_baseline_seconds"] = old
    report["median_batched_seconds"] = new
    report["isolated_speedup"] = old / new
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({"baseline_seconds": old, "batched_seconds": new, "isolated_speedup": old / new}), flush=True)


if __name__ == "__main__":
    main()
