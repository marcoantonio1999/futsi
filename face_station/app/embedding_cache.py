"""Disposable, versioned ArcFace cache, separate from attendance and identity data.

Only numeric vectors are cached. A hit requires the same model, source file and
five-point alignment; it never implies that a crop has been assigned or attended.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock

import numpy as np


ALIGNMENT_VERSION = "scrfd-five-points-arcface-norm-crop-v1"


def model_cache_key(model_name: str, model_path: Path, database_path: Path) -> str:
    """Hash actual weights once per loaded engine, not once per face."""
    digest = hashlib.sha256()
    digest.update(f"{ALIGNMENT_VERSION}\0{model_name}\0{database_path.resolve()}\0".encode())
    with model_path.open("rb") as source:
        for block in iter(lambda: source.read(4 * 1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def crop_source_key(item: dict) -> str | None:
    """Invalidate when a source is replaced, moved or aligned differently."""
    try:
        path = Path(item["crop_path"])
        info = path.stat()
        payload = {
            "path": str(path.resolve()),
            "bytes": info.st_size,
            "mtime_ns": info.st_mtime_ns,
            "captured_at": item["captured_at"],
            "camera": item["camera_key"],
            "width": item["crop_width"],
            "height": item["crop_height"],
            "landmarks": item.get("landmarks", []),
        }
        encoded = json.dumps(payload, sort_keys=True, separators=(",", ":"), allow_nan=False)
    except (OSError, KeyError, TypeError, ValueError):
        return None
    return hashlib.sha256(encoded.encode()).hexdigest()


def valid_vector(value) -> np.ndarray | None:
    try:
        vector = np.asarray(value, dtype=np.float32)
    except (TypeError, ValueError):
        return None
    if vector.shape != (512,) or not np.isfinite(vector).all():
        return None
    # Preserve original float32 values exactly; normalizing again could change
    # a borderline comparison. Malformed vectors are simply cache misses.
    if abs(float(np.linalg.norm(vector)) - 1.0) > 0.005:
        return None
    return vector


class CropEmbeddingCache:
    def __init__(self, directory: Path):
        directory.mkdir(parents=True, exist_ok=True)
        self.path = directory / "crop-embeddings.sqlite3"
        self._lock = RLock()
        with self._connection() as db:
            db.execute("pragma journal_mode=WAL")
            db.executescript("""
                create table if not exists embeddings (
                    model_key text not null,
                    queue_id integer not null,
                    source_key text not null,
                    vector blob not null,
                    cached_at text not null,
                    primary key(model_key, queue_id)
                ) without rowid;
                create table if not exists cursors (
                    model_key text primary key,
                    captured_at text not null,
                    queue_id integer not null
                ) without rowid;
            """)

    @contextmanager
    def _connection(self):
        with self._lock:
            db = sqlite3.connect(self.path, timeout=0.25)
            db.row_factory = sqlite3.Row
            db.execute("pragma busy_timeout=250")
            db.execute("pragma synchronous=NORMAL")
            try:
                yield db
                db.commit()
            except Exception:
                db.rollback()
                raise
            finally:
                db.close()

    def get_many(self, model_key: str, items: list[dict]) -> dict[int, np.ndarray]:
        if not items:
            return {}
        identifiers = [int(item["id"]) for item in items]
        marks = ",".join("?" for _ in identifiers)
        with self._connection() as db:
            rows = db.execute(
                f"select queue_id,source_key,vector from embeddings "
                f"where model_key=? and queue_id in ({marks})",
                [model_key, *identifiers],
            ).fetchall()
        indexed = {int(row["queue_id"]): row for row in rows}
        result = {}
        for item in items:
            identifier = int(item["id"])
            row = indexed.get(identifier)
            if row is None or row["source_key"] != crop_source_key(item):
                continue
            try:
                vector = valid_vector(np.frombuffer(row["vector"], dtype="<f4"))
            except (ValueError, TypeError):
                vector = None
            if vector is not None:
                result[identifier] = vector.copy()
        return result

    def cursor(self, model_key: str) -> tuple[str, int]:
        with self._connection() as db:
            row = db.execute("select captured_at,queue_id from cursors where model_key=?", (model_key,)).fetchone()
        return (str(row["captured_at"]), int(row["queue_id"])) if row else ("", 0)

    def save_batch(
        self,
        model_key: str,
        entries: list[tuple[dict, np.ndarray, str]],
        *,
        cursor: tuple[str, int] | None = None,
    ) -> int:
        # Validate the complete result before writing, and re-check each file
        # so a replacement during inference cannot poison the cache.
        rows = []
        for item, embedding, expected_source_key in entries:
            vector = valid_vector(embedding)
            if vector is None:
                raise ValueError("El vector preparado no es un ArcFace normalizado de 512 valores.")
            if not expected_source_key or crop_source_key(item) != expected_source_key:
                continue
            rows.append((model_key, int(item["id"]), expected_source_key,
                         vector.astype("<f4", copy=False).tobytes(),
                         datetime.now(timezone.utc).isoformat()))
        with self._connection() as db:
            db.executemany(
                "insert into embeddings(model_key,queue_id,source_key,vector,cached_at) values (?,?,?,?,?) "
                "on conflict(model_key,queue_id) do update set source_key=excluded.source_key,"
                "vector=excluded.vector,cached_at=excluded.cached_at", rows,
            )
            if cursor is not None:
                db.execute(
                    "insert into cursors(model_key,captured_at,queue_id) values (?,?,?) "
                    "on conflict(model_key) do update set captured_at=excluded.captured_at,queue_id=excluded.queue_id",
                    (model_key, str(cursor[0]), int(cursor[1])),
                )
        return len(rows)

    def delete_many(self, model_key: str, identifiers: list[int]) -> None:
        if not identifiers:
            return
        with self._connection() as db:
            db.executemany("delete from embeddings where model_key=? and queue_id=?",
                           [(model_key, int(identifier)) for identifier in identifiers])
