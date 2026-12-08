from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import math
from pathlib import Path
import sqlite3

import pytest

import face_station.app.store as store_module
from face_station.app.store import LocalStore
from face_station.tests.test_evidence_retention import add_crops, add_person


RUN_AT = datetime(2026, 7, 20, 1, tzinfo=timezone.utc)
PURGE_AT = datetime(2026, 7, 22, 1, tzinfo=timezone.utc)


def prepared(tmp_path, redundant=13):
    store = LocalStore(tmp_path)
    add_person(store)
    paths = add_crops(store, person_key="student:1",
                      start=datetime(2026, 7, 10, 9, tzinfo=timezone.utc), count=30 + redundant)
    store.curate_daily_evidence("2026-07-10", limit=30)
    return store, paths


def journal(store):
    with store.read_connection() as db:
        run = dict(db.execute("select * from evidence_retention_runs order by created_at desc limit 1").fetchone())
        rows = [dict(row) for row in db.execute("select * from evidence_retention_items where run_id=? order by face_crop_id", (run["run_id"],))]
    return run, rows


def trace_writes(store, monkeypatch):
    traces = []
    original = store.connection
    @contextmanager
    def traced(*, immediate=False):
        statements = []
        with original(immediate=immediate) as db:
            db.set_trace_callback(statements.append)
            yield db
        traces.append(statements)
    monkeypatch.setattr(store, "connection", traced)
    return traces


def checkpoint_transactions(traces, state):
    return sum(any("update evidence_retention_items set state=" in s.lower()
                   and f"state='{state}'" in s.lower() for s in statements)
               for statements in traces)


def test_moves_and_purge_checkpoint_by_batch_not_by_file(tmp_path, monkeypatch):
    store, paths = prepared(tmp_path)
    monkeypatch.setattr(store_module, "RETENTION_CHECKPOINT_BATCH_SIZE", 3)
    traces = trace_writes(store, monkeypatch)
    report = store.prune_redundant_evidence(run_at=RUN_AT)
    assert report["crops"] == 13
    assert report["movement_checkpoint_transactions"] == math.ceil(13 / 3)
    assert checkpoint_transactions(traces, "moved") == math.ceil(13 / 3)
    assert sum(path.is_file() for path in paths) == 30
    traces.clear()
    purged = store.purge_retention_quarantine(run_at=PURGE_AT)
    assert purged["purged"] == 13
    assert purged["errors"] == []
    assert purged["checkpoint_transactions"] == math.ceil(13 / 3)
    assert checkpoint_transactions(traces, "purged") == math.ceil(13 / 3)
    assert store.purge_retention_quarantine(run_at=PURGE_AT)["purged"] == 0
    assert sum(path.is_file() for path in paths) == 30


class PowerLoss(BaseException):
    pass


def interrupt_moves(store, monkeypatch, count):
    original = LocalStore._move_with_retry
    calls = 0
    def cut_after_move(source, destination):
        nonlocal calls
        original(source, destination)
        calls += 1
        if calls == count:
            raise PowerLoss("corte despues de mover, antes del checkpoint")
    monkeypatch.setattr(LocalStore, "_move_with_retry", staticmethod(cut_after_move))
    with pytest.raises(PowerLoss):
        store.prune_redundant_evidence(run_at=RUN_AT)
    monkeypatch.setattr(LocalStore, "_move_with_retry", staticmethod(original))


def test_restart_recovers_planned_moves_not_yet_checkpointed(tmp_path, monkeypatch):
    store, paths = prepared(tmp_path)
    monkeypatch.setattr(store_module, "RETENTION_CHECKPOINT_BATCH_SIZE", 3)
    interrupt_moves(store, monkeypatch, 5)
    run, items = journal(store)
    assert run["status"] == "moving"
    assert sum(item["state"] == "moved" for item in items) == 3
    assert sum(Path(item["quarantine_path"]).is_file() for item in items) == 5
    assert any(item["state"] == "planned" and Path(item["quarantine_path"]).is_file() for item in items)
    restarted = LocalStore(tmp_path)
    run, items = journal(restarted)
    assert run["status"] == "rolled_back"
    assert {item["state"] for item in items} == {"restored"}
    assert all(path.is_file() for path in paths)
    with restarted.read_connection() as db:
        assert db.execute("select count(*) from face_crops").fetchone()[0] == 43
    restarted._recover_incomplete_retention_runs()
    assert all(path.is_file() for path in paths)


def test_exception_after_successful_rename_restores_the_unrecorded_file(tmp_path, monkeypatch):
    store, paths = prepared(tmp_path, 4)
    original = LocalStore._move_with_retry
    calls = 0
    def fail_after_move(source, destination):
        nonlocal calls
        original(source, destination)
        calls += 1
        if calls == 1:
            raise OSError("renombrado exitoso, caller fallo")
    monkeypatch.setattr(LocalStore, "_move_with_retry", staticmethod(fail_after_move))
    with pytest.raises(OSError, match="caller fallo"):
        store.prune_redundant_evidence(run_at=RUN_AT)
    assert all(path.is_file() for path in paths)
    run, items = journal(store)
    assert run["status"] == "rolled_back"
    assert {item["state"] for item in items} == {"restored"}


def test_checkpoint_failure_restores_both_recorded_and_unrecorded_batches(tmp_path, monkeypatch):
    store, paths = prepared(tmp_path)
    monkeypatch.setattr(store_module, "RETENTION_CHECKPOINT_BATCH_SIZE", 3)
    original = store._checkpoint_retention_items
    calls = 0
    def fail_second(run_id, ids, state):
        nonlocal calls
        if state == "moved":
            calls += 1
            if calls == 2:
                raise sqlite3.OperationalError("checkpoint interrumpido")
        original(run_id, ids, state)
    monkeypatch.setattr(store, "_checkpoint_retention_items", fail_second)
    with pytest.raises(sqlite3.OperationalError, match="checkpoint interrumpido"):
        store.prune_redundant_evidence(run_at=RUN_AT)
    assert all(path.is_file() for path in paths)
    run, items = journal(store)
    assert run["status"] == "rolled_back"
    assert {item["state"] for item in items} == {"restored"}


@pytest.mark.parametrize("problem", [
    "both_copies", "neither_copy", "outside_quarantine",
    "source_directory", "quarantine_directory",
])
def test_recovery_does_not_overwrite_or_claim_missing_or_unsafe_files(tmp_path, monkeypatch, problem):
    store, paths = prepared(tmp_path, 4)
    interrupt_moves(store, monkeypatch, 1)
    run, items = journal(store)
    item = next(item for item in items if Path(item["quarantine_path"]).is_file())
    source, quarantine = Path(item["source_path"]), Path(item["quarantine_path"])
    if problem == "both_copies":
        source.write_bytes(b"nueva foto que no se debe sobrescribir")
    elif problem == "neither_copy":
        quarantine.unlink()
    elif problem == "source_directory":
        source.mkdir()
    elif problem == "quarantine_directory":
        source.write_bytes(quarantine.read_bytes())
        quarantine.unlink()
        quarantine.mkdir()
    else:
        outside = tmp_path / "outside-protected.jpg"
        outside.write_bytes(b"no tocar")
        with store.connection() as db:
            db.execute("update evidence_retention_items set quarantine_path=? where run_id=? and face_crop_id=?",
                       (str(outside), run["run_id"], item["face_crop_id"]))
    restarted = LocalStore(tmp_path)
    failed_run, failed_items = journal(restarted)
    assert failed_run["status"] == "recovery_failed"
    assert failed_run["error"]
    assert any(row["state"] != "restored" for row in failed_items)
    if problem == "both_copies":
        assert source.read_bytes() == b"nueva foto que no se debe sobrescribir"
        assert quarantine.is_file()
        source.unlink()  # resolve the synthetic conflict, then retry recovery
        restarted._recover_incomplete_retention_runs()
        assert journal(restarted)[0]["status"] == "rolled_back"
        assert all(path.is_file() for path in paths)
    if problem == "outside_quarantine":
        assert outside.read_bytes() == b"no tocar"
    if problem == "source_directory":
        assert source.is_dir()
        assert quarantine.is_file()
    if problem == "quarantine_directory":
        assert source.is_file()
        assert quarantine.is_dir()


def test_checkpoint_state_conflict_rolls_back_the_entire_batch(tmp_path):
    store, _ = prepared(tmp_path, 4)
    store.prune_redundant_evidence(run_at=RUN_AT)
    run, items = journal(store)
    ids = [int(item["face_crop_id"]) for item in items]
    with store.connection() as db:
        db.execute("update evidence_retention_items set state='restored' "
                   "where run_id=? and face_crop_id=?", (run["run_id"], ids[-1]))
    with pytest.raises(RuntimeError, match="diario de retencion cambio"):
        store._checkpoint_retention_items(run["run_id"], ids, "purged")
    assert [item["state"] for item in journal(store)[1]] == [
        "committed", "committed", "committed", "restored",
    ]


def test_purge_retries_unlink_before_failed_checkpoint_idempotently(tmp_path, monkeypatch):
    store, paths = prepared(tmp_path, 4)
    report = store.prune_redundant_evidence(run_at=RUN_AT)
    original = store._checkpoint_retention_items
    def fail_purge(run_id, ids, state):
        if state == "purged":
            raise sqlite3.OperationalError("no se pudo registrar purge")
        original(run_id, ids, state)
    monkeypatch.setattr(store, "_checkpoint_retention_items", fail_purge)
    with pytest.raises(sqlite3.OperationalError, match="registrar purge"):
        store.purge_retention_quarantine(run_at=PURGE_AT)
    assert not list(Path(report["quarantine_path"]).rglob("*.jpg"))
    assert {item["state"] for item in journal(store)[1]} == {"committed"}
    monkeypatch.setattr(store, "_checkpoint_retention_items", original)
    assert store.purge_retention_quarantine(run_at=PURGE_AT)["purged"] == 4
    assert {item["state"] for item in journal(store)[1]} == {"purged"}
    assert all(path.is_file() for path in paths if path.exists())


def test_purge_does_not_load_file_entries_of_unexpired_runs(tmp_path, monkeypatch):
    store, paths = prepared(tmp_path, 4)
    report = store.prune_redundant_evidence(run_at=RUN_AT)
    future_path = store.data_dir / "retention-trash" / "future" / "keep.jpg"
    future_path.parent.mkdir(parents=True)
    future_path.write_bytes(b"future")
    with store.connection() as db:
        db.execute("insert into evidence_retention_runs(run_id,cutoff_date,status,purge_after,created_at) "
                   "values ('future','2026-07-15','committed','2026-07-23T01:00:00+00:00','2026-07-20')")
        db.execute("insert into evidence_retention_items(run_id,face_crop_id,source_path,quarantine_path,file_bytes,state,updated_at) "
                   "values ('future',99999,?,?,6,'committed','2026-07-20')",
                   (str(store.faces_dir / "future.jpg"), str(future_path)))
    original = store._retention_item_batches
    loaded = []
    def track(run_id, states):
        loaded.append(run_id)
        yield from original(run_id, states)
    monkeypatch.setattr(store, "_retention_item_batches", track)
    assert store.purge_retention_quarantine(run_at=PURGE_AT)["purged"] == 4
    assert loaded == [report["run_id"]]
    assert future_path.read_bytes() == b"future"
