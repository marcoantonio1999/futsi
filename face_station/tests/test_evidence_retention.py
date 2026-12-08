from __future__ import annotations

import gzip
import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Lock
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np
import pytest

import face_station.app.store as store_module
from face_station.app.processor import StationRuntime, WEEKLY_EVIDENCE_CLEANUP_STATE_KEY
from face_station.app.store import LocalStore, embedding_blob


def normalized(seed: int) -> np.ndarray:
    values = np.random.default_rng(seed).normal(size=512).astype(np.float32)
    return values / np.linalg.norm(values)


def coherent_variant(anchor: np.ndarray, seed: int, similarity: float) -> np.ndarray:
    noise = normalized(seed)
    noise = noise - float(noise @ anchor) * anchor
    noise /= np.linalg.norm(noise)
    result = similarity * anchor + np.sqrt(1.0 - similarity**2) * noise
    return (result / np.linalg.norm(result)).astype(np.float32)


def test_night_batch_curates_daily_and_cleans_once_per_local_sunday():
    store = Mock()
    saved_state = {}
    store.runtime_state.side_effect = saved_state.get
    store.set_runtime_state.side_effect = saved_state.__setitem__
    store.curate_pending_daily_evidence.return_value = {}
    store.compact_legacy_attendance_evidence.return_value = {}
    store.prune_redundant_evidence.return_value = {"crops": 1}
    store.purge_retention_quarantine.return_value = {"purged": 1}
    runtime = SimpleNamespace(
        store=store,
        config_manager=SimpleNamespace(config=SimpleNamespace(daily_evidence_limit=30, evidence_safety_days=14)),
        _state_lock=Lock(),
    )

    # Sunday in UTC starts while the station is still on Saturday.
    saturday = datetime(2026, 11, 29, 5, 59, tzinfo=timezone.utc)
    sunday = saturday + timedelta(minutes=1)
    for when in (saturday, sunday, sunday + timedelta(hours=1), sunday + timedelta(days=1)):
        StationRuntime._run_evidence_maintenance(runtime, run_at=when)

    assert store.curate_pending_daily_evidence.call_count == 4
    assert store.compact_legacy_attendance_evidence.call_count == 4
    assert store.prune_redundant_evidence.call_count == 1
    assert store.prune_redundant_evidence.call_args.kwargs["safety_days"] == 14
    assert store.purge_retention_quarantine.call_count == 1
    assert saved_state[WEEKLY_EVIDENCE_CLEANUP_STATE_KEY] == "2026-11-29"


def test_unassigned_retention_keeps_last_calendar_month_and_protected_images(tmp_path):
    store = LocalStore(tmp_path)
    old = datetime(2026, 8, 21, 12, tzinfo=timezone.utc)
    boundary = datetime(2026, 8, 22, 12, tzinfo=timezone.utc)
    spool = store.spool_dir / "2026-08-21"
    spool.mkdir(parents=True)
    paths = {
        "expired": spool / "expired.jpg",
        "protected": spool / "protected.jpg",
        "boundary": store.spool_dir / "boundary.jpg",
        "outside": tmp_path / "outside.jpg",
    }
    for path in paths.values():
        path.write_bytes(b"test-image")
    for name, path in paths.items():
        store.record_unassigned_crop(
            captured_at=boundary if name == "boundary" else old,
            camera="primary",
            crop_path=str(path),
            embedding=normalized(30),
            quality=0.2,
            det_score=0.7,
            reason="calidad_insuficiente",
            similarity=0.0,
            match_metadata={},
            quality_payload={},
            analysis_version="test",
        )
    with store.connection() as db:
        db.execute(
            """insert into daily_presence
               (subject_key,presence_date,subject_kind,first_seen_at,last_seen_at,
                best_crop_path)
               values ('person:1','2026-08-21','known',?,?,?)""",
            (old.isoformat(), old.isoformat(), str(paths["protected"])),
        )

    run_at = datetime(2026, 9, 22, 12, tzinfo=timezone.utc)
    preview = store.prune_expired_unassigned_crops(run_at=run_at, dry_run=True)
    assert preview["cutoff_date"] == "2026-08-22"
    assert preview["eligible"] == 3
    assert all(path.exists() for path in paths.values())

    result = store.prune_expired_unassigned_crops(
        run_at=run_at, batch_size=1, pause_seconds=0,
    )
    assert result["deleted"] == 1
    assert result["files_deleted"] == 1
    assert result["protected_or_unsafe"] == 2
    assert not paths["expired"].exists()
    assert all(paths[name].exists() for name in ("protected", "boundary", "outside"))
    assert store.unassigned_summary()["pending"] == 3
    assert store.prune_expired_unassigned_crops(
        run_at=run_at, pause_seconds=0,
    )["deleted"] == 0


def add_person(store: LocalStore, person_key: str = "student:1") -> np.ndarray:
    embedding = normalized(1)
    now = datetime(2026, 7, 1, 12, tzinfo=timezone.utc).isoformat()
    with store.connection() as db:
        db.execute(
            """
            insert into people
                (person_key,person_type,remote_id,name,reference_available,
                 embedding,active,updated_at)
            values (?,'student',1,'Persona Uno',1,?,1,?)
            """,
            (person_key, embedding_blob(embedding), now),
        )
    return embedding


def add_crops(
    store: LocalStore,
    *,
    person_key: str,
    start: datetime,
    count: int,
) -> list[Path]:
    paths = []
    anchor = normalized(10)
    for index in range(count):
        path = store.faces_dir / "known" / f"{start.date()}-{index}.jpg"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(f"crop-{index}".encode())
        store.record_crop(
            person_key,
            "known",
            start + timedelta(minutes=index * 11),
            str(path),
            0.82,
            0.30 + (index % 20) / 30,
            "Raspberry" if index % 2 else "Dahua",
            embedding=coherent_variant(anchor, 100 + index, 0.82),
            quality_pass=True,
            quality_payload={"accepted": True, "index": index},
        )
        paths.append(path.resolve())
    return paths


def add_attendance(store, kind, subject_key, seen_at, *, count=6, best_path=""):
    with store.connection() as db:
        db.execute(
            """insert into daily_presence
               (subject_key,presence_date,subject_kind,first_seen_at,last_seen_at,
                detection_count,best_crop_path) values (?,?,?,?,?,?,?)""",
            (subject_key, seen_at.date().isoformat(), kind, seen_at.isoformat(),
             seen_at.isoformat(), count, str(best_path)),
        )


def add_evidence_candidate(store, kind, subject_key, seen_at, name, quality, *, valid=False, exists=True):
    path = store.faces_dir / f"{name}.jpg"
    if exists:
        path.write_bytes(b"test image")
    store.record_crop(
        subject_key, kind, seen_at, str(path), 0.74, quality, "Dahua", quality_pass=valid,
    )
    return path


@pytest.mark.parametrize("kind,subject_key", [("known", "student:1"), ("unknown", "unknown:1")])
def test_attendance_retains_one_same_day_crop_without_changing_reference_quality(tmp_path, kind, subject_key):
    store = LocalStore(tmp_path)
    day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    earlier = add_evidence_candidate(store, kind, subject_key, day - timedelta(days=1), "earlier", .99, valid=True)
    add_attendance(store, kind, subject_key, day, best_path=earlier)
    missing = add_evidence_candidate(store, kind, subject_key, day, "missing", .95, valid=True, exists=False)
    rejected = add_evidence_candidate(store, kind, subject_key, day, "rejected", .92)
    best = add_evidence_candidate(store, kind, subject_key, day, "best", .70)
    add_evidence_candidate(store, kind, subject_key, day, "redundant", .32)
    with store.connection() as db:
        db.execute(
            "update face_crops set evidence_reason='manual_rejected',evidence_selected=0 where crop_path=?",
            (str(rejected),),
        )

    for _ in range(2):
        report = store.curate_daily_evidence("2026-07-10", limit=1)
        assert report["selected"] == report["attendance_fallback"] == 1
    with store.read_connection() as db:
        selected = db.execute(
            """select crop_path,quality_pass,evidence_reason from face_crops
               where seen_at>=? and evidence_selected=1""",
            (day.date().isoformat(),),
        ).fetchall()
        assert [tuple(row) for row in selected] == [(str(best), 0, "attendance_fallback")]
        assert db.execute("select evidence_reason from face_crops where crop_path=?", (str(missing),)).fetchone()[0] == "file_unavailable"
        assert db.execute("select evidence_reason from face_crops where crop_path=?", (str(rejected),)).fetchone()[0] == "manual_rejected"
        assert tuple(db.execute("select detection_count,retained_count from daily_detection_stats").fetchone()) == (6, 1)
        assert db.execute("select count(*) from known_references").fetchone()[0] == 0
        assert db.execute("select count(*) from unknown_references").fetchone()[0] == 0


def test_curation_does_not_select_a_missing_or_explicitly_rejected_photo(tmp_path):
    store = LocalStore(tmp_path)
    day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    add_attendance(store, "known", "student:1", day)
    add_evidence_candidate(store, "known", "student:1", day, "missing", .95, valid=True, exists=False)
    rejected = add_evidence_candidate(store, "known", "student:1", day, "rejected", .92)
    with store.connection() as db:
        db.execute(
            "update face_crops set evidence_reason='manual_rejected',evidence_selected=0 where crop_path=?",
            (str(rejected),),
        )

    report = store.curate_daily_evidence("2026-07-10")
    assert report["selected"] == report["attendance_fallback"] == 0
    with store.read_connection() as db:
        assert tuple(db.execute("select detection_count,retained_count from daily_detection_stats").fetchone()) == (6, 0)


def test_retention_preserves_last_same_day_photo_from_legacy_curation(tmp_path):
    store = LocalStore(tmp_path)
    day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    earlier = add_evidence_candidate(store, "known", "student:1", day - timedelta(days=1), "earlier", .99, valid=True)
    add_attendance(store, "known", "student:1", day, best_path=earlier)
    best = add_evidence_candidate(store, "known", "student:1", day, "best", .70)
    extra = add_evidence_candidate(store, "known", "student:1", day, "extra", .30)
    add_evidence_candidate(store, "known", "student:1", day, "missing", .95, valid=True, exists=False)
    with store.connection() as db:
        db.execute(
            """update face_crops set evidence_selected=0,evidence_reason='quality_rejected',
                   evidence_curated_at=? where crop_path in (?,?)""",
            (day.isoformat(), str(best), str(extra)),
        )

    reference = datetime(2026, 7, 21, 12, tzinfo=timezone.utc)
    assert store.retention_preview(run_at=reference)["crops"] == 1
    report = store.prune_redundant_evidence(run_at=reference)
    assert report["crops"] == 1
    assert best.is_file() and not extra.exists()
    assert store.curate_daily_evidence("2026-07-10")["attendance_fallback"] == 1


@pytest.mark.parametrize("kind", ["known", "unknown"])
def test_one_attendance_photo_and_gallery_survive_weekly_retention(tmp_path, kind):
    store = LocalStore(tmp_path)
    day = datetime(2026, 7, 10, 10, tzinfo=timezone.utc)
    key = "student:1" if kind == "known" else "test-unknown"
    reference = add_evidence_candidate(store, kind, key, day, "gallery-reference", 0.63, valid=True)
    if kind == "known":
        add_person(store)
        store.save_known_observation_reference(key, str(reference), normalized(40), 0.63, day, {"accepted": True})
        add_attendance(store, kind, key, day, count=24)
        gallery_table = "known_references"
    else:
        store.create_unknown(
            normalized(40), day, str(reference), 0.63,
            subject_id=key, temporary_name="Desconocido de prueba", quality_pass=True,
            quality_payload={"accepted": True},
        )
        store.upsert_presence(key, kind, day, 0.63, detection_increment=23)
        gallery_table = "unknown_references"
    best = add_evidence_candidate(store, kind, key, day + timedelta(minutes=3), "best", 0.87, valid=True)
    extra = add_evidence_candidate(store, kind, key, day + timedelta(minutes=8), "extra", 0.76, valid=True)
    add_evidence_candidate(store, kind, key, day, "not-frontal", 0.99)

    report = store.curate_daily_evidence(day.date().isoformat())
    assert report["selected"] == 1 and report["attendance_fallback"] == 0
    run_at = day + timedelta(days=10)
    assert store.prune_redundant_evidence(run_at=run_at)["crops"] == 2
    store.purge_retention_quarantine(run_at=run_at + timedelta(days=2))
    assert reference.is_file() and best.is_file() and not extra.is_file()
    detail = store.detection_detail(kind, key, selected_month="2026-07", attendance_only=True)
    assert detail["summary"]["detections"] == 24
    assert detail["total_crops"] == 1
    assert store.crop_image_path(detail["crops"][0]["id"]) == best.resolve()
    with store.read_connection() as db:
        assert db.execute(f"select count(*) from {gallery_table}").fetchone()[0] == 1
        assert db.execute("select evidence_reason from face_crops where evidence_selected=1").fetchone()[0] == "attendance_best"
        assert db.execute("select retained_count from daily_detection_stats").fetchone()[0] == 1


def test_legacy_compaction_is_incremental_and_does_not_change_attendance(tmp_path):
    store = LocalStore(tmp_path)
    day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    for offset in (0, 1):
        seen_at = day + timedelta(days=offset)
        add_crops(store, person_key="student:1", start=seen_at, count=4)
        assert store.curate_daily_evidence(seen_at.date().isoformat())["selected"] == 4
        add_attendance(store, "known", "student:1", seen_at, count=24)
    with store.connection() as db:
        db.execute("insert into crop_processing_stats(capture_date,status,item_count,file_bytes) values ('2026-07-10','pending',1,1)")
    assert store.compact_legacy_attendance_evidence(max_groups=1) == {"groups": 1, "selected": 1}
    with store.read_connection() as db:
        assert [tuple(row) for row in db.execute(
            "select evidence_date,retained_count from daily_detection_stats order by evidence_date"
        )] == [("2026-07-10", 4), ("2026-07-11", 1)]
        assert db.execute("select sum(detection_count) from daily_presence").fetchone()[0] == 48
        assert db.execute("select count(*) from face_crops").fetchone()[0] == 8
    assert store.compact_legacy_attendance_evidence()["groups"] == 0


def test_attendance_history_lists_every_attended_day_including_missing_evidence(tmp_path):
    store = LocalStore(tmp_path)
    add_person(store)
    day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    add_attendance(store, "known", "student:1", day)
    add_attendance(store, "known", "student:1", day - timedelta(days=30))
    # Already stored, but not necessarily curated yet: return the best actual photo, not the latest.
    candidates = {
        "best": add_evidence_candidate(store, "known", "student:1", day, "best", 0.87, valid=True),
        "latest": add_evidence_candidate(store, "known", "student:1", day + timedelta(minutes=5), "latest", 0.76, valid=True),
        "rejected": add_evidence_candidate(store, "known", "student:1", day, "rejected", 0.98, valid=True),
    }
    add_evidence_candidate(store, "known", "student:1", day, "missing", 0.99, valid=True, exists=False)
    add_evidence_candidate(store, "known", "student:1", day + timedelta(days=1), "no-attendance", 0.99, valid=True)
    with store.connection() as db:
        db.execute("update face_crops set evidence_reason='manual_rejected',evidence_selected=0 where crop_path=?", (str(candidates["rejected"].resolve()),))

    result = store.detection_detail("known", "student:1", selected_month="2026-07", selected_months=6, attendance_only=True)
    assert result["evidence_policy"]["one_photo_per_day"] is True
    assert result["next_cursor"] is None
    assert result["summary"]["attendance_days"] == 2
    assert [(row["date"], row["crops"]) for row in result["days"]] == [("2026-07-10", 1), ("2026-06-10", 0)]
    assert len(result["crops"]) == 1
    assert store.crop_image_path(result["crops"][0]["id"]) == candidates["best"].resolve()


def test_daily_curation_keeps_thirty_and_preserves_detection_total(tmp_path):
    store = LocalStore(tmp_path)
    add_person(store)
    day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    add_crops(store, person_key="student:1", start=day, count=45)

    report = store.curate_daily_evidence("2026-07-10", limit=30)
    detail = store.detection_detail("known", "student:1", "2026-07-10")
    recent = store.recent_detections("2026-07-10")

    assert report["candidates"] == 45
    assert report["selected"] == 30
    assert report["redundant"] == 15
    assert detail["total_crops"] == 30
    assert detail["summary"]["crops"] == 30
    assert detail["summary"]["detections"] == 45
    assert recent[0]["detection_count"] == 45


def test_reference_path_is_protected_even_when_its_quality_is_low(tmp_path):
    store = LocalStore(tmp_path)
    add_person(store)
    day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    paths = add_crops(store, person_key="student:1", start=day, count=45)
    protected = paths[0]
    store.save_known_observation_reference(
        "student:1",
        str(protected),
        normalized(300),
        0.01,
        day,
        {"accepted": True, "protected_test": True},
    )

    report = store.curate_daily_evidence("2026-07-10", limit=30)
    with store.connection() as db:
        row = db.execute(
            """
            select evidence_selected,evidence_reason
            from face_crops where crop_path=?
            """,
            (str(protected),),
        ).fetchone()

    assert report["protected"] >= 1
    assert row["evidence_selected"] == 1
    assert row["evidence_reason"] == "protected_reference"


def test_daily_curation_never_reintroduces_rejected_profile_as_diversity(tmp_path):
    store = LocalStore(tmp_path)
    add_person(store)
    day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    valid_path = store.faces_dir / "known" / "valid-frontal.jpg"
    profile_path = store.faces_dir / "known" / "rejected-profile.jpg"
    valid_path.parent.mkdir(parents=True, exist_ok=True)
    valid_path.write_bytes(b"valid")
    profile_path.write_bytes(b"profile")
    store.record_crop(
        "student:1",
        "known",
        day,
        str(valid_path),
        0.82,
        0.78,
        "Raspberry",
        embedding=normalized(701),
        quality_pass=True,
        quality_payload={"accepted": True, "yaw": 2.0, "reasons": []},
    )
    store.record_crop(
        "student:1",
        "known",
        day + timedelta(minutes=5),
        str(profile_path),
        0.72,
        0.34,
        "Raspberry",
        embedding=normalized(702),
        quality_pass=False,
        quality_payload={
            "accepted": False,
            "yaw": 48.0,
            "reasons": ["rostro_de_lado"],
        },
    )
    store.save_known_observation_reference(
        "student:1",
        str(profile_path),
        normalized(702),
        0.34,
        day + timedelta(minutes=5),
        {"accepted": False, "yaw": 48.0},
    )

    report = store.curate_daily_evidence("2026-07-10", limit=30)

    with store.connection() as db:
        profile = db.execute(
            """
            select quality_pass,evidence_selected,evidence_reason
            from face_crops where crop_path=?
            """,
            (str(profile_path.resolve()),),
        ).fetchone()
        valid = db.execute(
            """
            select evidence_selected,evidence_reason
            from face_crops where crop_path=?
            """,
            (str(valid_path.resolve()),),
        ).fetchone()
    assert report["quality_rejected"] == 1
    assert profile["quality_pass"] == 0
    assert profile["evidence_selected"] == 0
    assert profile["evidence_reason"] == "quality_rejected"
    assert valid["evidence_selected"] == 1


def test_strict_historical_policy_quarantines_profile_only_unknown_without_deleting_file(
    tmp_path,
):
    store = LocalStore(tmp_path)
    day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    crop_path = store.faces_dir / "unknown" / "borderline-profile.jpg"
    crop_path.parent.mkdir(parents=True, exist_ok=True)
    crop_path.write_bytes(b"profile")
    embedding = normalized(710)
    subject = store.create_unknown(
        embedding,
        day,
        str(crop_path),
        0.62,
        subject_id="profile-only",
        temporary_name="Desconocido Perfil",
        quality_pass=True,
        quality_payload={
            "accepted": True,
            "yaw": 19.2,
            "reasons": [],
            "complete_face": True,
        },
    )
    store.record_crop(
        subject["subject_id"],
        "unknown",
        day,
        str(crop_path),
        0.71,
        0.62,
        "Raspberry",
        embedding=embedding,
        quality_pass=True,
        quality_payload={
            "accepted": True,
            "yaw": 19.2,
            "reasons": [],
            "complete_face": True,
        },
    )

    report = store.enforce_strict_face_evidence_policy(
        max_yaw=15.0,
        recurate=False,
    )

    with store.connection() as db:
        crop = db.execute(
            "select * from face_crops where subject_key='profile-only'"
        ).fetchone()
        reference_count = db.execute(
            "select count(*) from unknown_references where subject_id='profile-only'"
        ).fetchone()[0]
        presence_count = db.execute(
            "select count(*) from daily_presence where subject_key='profile-only'"
        ).fetchone()[0]
    assert report["tightened_pose"] == 1
    assert report["unknown_references_removed"] == 1
    assert report["identities_quarantined"] == 1
    assert crop["quality_pass"] == 0
    assert crop["evidence_selected"] == 0
    assert crop["evidence_reason"] == "quality_rejected"
    assert reference_count == 0
    assert presence_count == 0
    assert store.get_unknown("profile-only")["status"] == "quarantined"
    assert crop_path.is_file()


def test_recurating_new_day_does_not_change_previous_day(tmp_path):
    store = LocalStore(tmp_path)
    add_person(store)
    first = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    second = datetime(2026, 7, 11, 9, tzinfo=timezone.utc)
    add_crops(store, person_key="student:1", start=first, count=40)
    store.curate_daily_evidence("2026-07-10", limit=30)
    with store.connection() as db:
        first_ids = {
            int(row["id"])
            for row in db.execute(
                """
                select id from face_crops
                where substr(seen_at,1,10)='2026-07-10'
                  and evidence_selected=1
                """
            )
        }

    add_crops(store, person_key="student:1", start=second, count=41)
    store.curate_daily_evidence("2026-07-11", limit=30)
    with store.connection() as db:
        first_ids_after = {
            int(row["id"])
            for row in db.execute(
                """
                select id from face_crops
                where substr(seen_at,1,10)='2026-07-10'
                  and evidence_selected=1
                """
            )
        }

    assert first_ids_after == first_ids
    assert len(first_ids_after) == 30


def test_pruning_quarantines_only_old_redundant_evidence(tmp_path):
    store = LocalStore(tmp_path)
    add_person(store)
    old_day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    boundary_day = datetime(2026, 7, 13, 9, tzinfo=timezone.utc)
    old_paths = add_crops(
        store,
        person_key="student:1",
        start=old_day,
        count=45,
    )
    boundary_paths = add_crops(
        store,
        person_key="student:1",
        start=boundary_day,
        count=35,
    )
    store.curate_daily_evidence("2026-07-10", limit=30)
    store.curate_daily_evidence("2026-07-13", limit=30)
    run_at = datetime(2026, 7, 20, 1, tzinfo=timezone.utc)

    preview = store.prune_redundant_evidence(
        safety_days=7,
        run_at=run_at,
        dry_run=True,
    )
    assert preview["crops"] == 15
    assert all(path.is_file() for path in old_paths + boundary_paths)

    result = store.prune_redundant_evidence(
        safety_days=7,
        run_at=run_at,
    )
    detail = store.detection_detail("known", "student:1", "2026-07-10")
    with store.connection() as db:
        remaining_old = db.execute(
            """
            select count(*) from face_crops
            where substr(seen_at,1,10)='2026-07-10'
            """
        ).fetchone()[0]
        remaining_boundary = db.execute(
            """
            select count(*) from face_crops
            where substr(seen_at,1,10)='2026-07-13'
            """
        ).fetchone()[0]

    assert result["status"] == "committed"
    assert result["crops"] == 15
    assert remaining_old == 30
    assert remaining_boundary == 35
    assert detail["summary"]["detections"] == 45
    assert detail["summary"]["crops"] == 30
    assert all(path.is_file() for path in boundary_paths)
    assert result["backup_path"] == ""
    assert not list((tmp_path / "backups").glob("retention-*.sqlite3"))
    assert Path(result["manifest_path"]).is_file()
    assert Path(result["manifest_path"]).name.endswith(".json.gz")
    with gzip.open(result["manifest_path"], "rt", encoding="utf-8") as handle:
        manifest = json.load(handle)
    assert len(manifest["items"]) == 15
    assert set(manifest["items"][0]["face_crop_row"]) >= {
        "id",
        "subject_key",
        "crop_path",
        "embedding",
    }
    assert len(list(Path(result["quarantine_path"]).rglob("*.jpg"))) == 15


def test_move_failure_restores_files_and_database_rows(tmp_path, monkeypatch):
    store = LocalStore(tmp_path)
    add_person(store)
    old_day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    paths = add_crops(store, person_key="student:1", start=old_day, count=34)
    store.curate_daily_evidence("2026-07-10", limit=30)
    original_move = LocalStore._move_with_retry
    calls = 0

    def fail_second_move(source: Path, destination: Path) -> None:
        nonlocal calls
        calls += 1
        if calls == 2:
            raise PermissionError("fallo inyectado")
        original_move(source, destination)

    monkeypatch.setattr(
        LocalStore,
        "_move_with_retry",
        staticmethod(fail_second_move),
    )

    with pytest.raises(PermissionError, match="fallo inyectado"):
        store.prune_redundant_evidence(
            safety_days=7,
            run_at=datetime(2026, 7, 20, 1, tzinfo=timezone.utc),
        )

    with store.connection() as db:
        crop_count = db.execute("select count(*) from face_crops").fetchone()[0]
        run = db.execute(
            """
            select status from evidence_retention_runs
            order by created_at desc limit 1
            """
        ).fetchone()
    assert crop_count == 34
    assert run["status"] == "rolled_back"
    assert all(path.is_file() for path in paths)


def test_chunked_retention_delete_exceeds_sqlite_variable_limit():
    db = sqlite3.connect(":memory:")
    db.execute("create table face_crops (id integer primary key)")
    crop_ids = list(range(1, 33_018))
    db.executemany(
        "insert into face_crops(id) values (?)",
        ((crop_id,) for crop_id in crop_ids),
    )
    db.commit()
    db.execute("begin immediate")
    try:
        deleted = LocalStore._delete_face_crops_by_ids(db, crop_ids)
        db.commit()
    except Exception:
        db.rollback()
        raise

    assert deleted == len(crop_ids)
    assert db.execute("select count(*) from face_crops").fetchone()[0] == 0
    db.close()


def test_chunked_delete_failure_rolls_back_database_and_restores_files(
    tmp_path,
    monkeypatch,
):
    store = LocalStore(tmp_path)
    add_person(store)
    old_day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    paths = add_crops(store, person_key="student:1", start=old_day, count=34)
    store.curate_daily_evidence("2026-07-10", limit=30)
    with store.connection() as db:
        candidates = store._retention_candidates(
            db,
            cutoff_date="2026-07-13",
        )
        assert len(candidates) == 4
        fail_id = int(candidates[2]["id"])
        db.execute(
            f"""
            create trigger fail_retention_delete
            before delete on face_crops
            when old.id={fail_id}
            begin
                select raise(abort,'fallo de delete inyectado');
            end
            """
        )
    monkeypatch.setattr(store_module, "RETENTION_DELETE_BATCH_SIZE", 2)

    with pytest.raises(sqlite3.IntegrityError, match="fallo de delete inyectado"):
        store.prune_redundant_evidence(
            safety_days=7,
            run_at=datetime(2026, 7, 20, 1, tzinfo=timezone.utc),
        )

    with store.connection() as db:
        crop_count = db.execute("select count(*) from face_crops").fetchone()[0]
        run = db.execute(
            """
            select run_id,status from evidence_retention_runs
            order by created_at desc limit 1
            """
        ).fetchone()
        states = {
            str(row["state"]): int(row["items"])
            for row in db.execute(
                """
                select state,count(*) as items
                from evidence_retention_items where run_id=? group by state
                """,
                (run["run_id"],),
            )
        }
    assert crop_count == 34
    assert run["status"] == "rolled_back"
    assert states == {"restored": 4}
    assert all(path.is_file() for path in paths)


def test_known_gallery_is_capped_and_authoritative_embedding_stays_stable(tmp_path):
    store = LocalStore(tmp_path)
    original = add_person(store)
    portrait = store.references_dir / "student-1.jpg"
    portrait.write_bytes(b"portrait")
    store.save_person_embedding("student:1", portrait, original)
    day = datetime(2026, 7, 10, 9, tzinfo=timezone.utc)
    for index in range(20):
        store.save_known_observation_reference(
            "student:1",
            str(store.faces_dir / "known" / f"reference-{index}.jpg"),
            coherent_variant(original, 500 + index, 0.84),
            0.70 + index / 100,
            day + timedelta(hours=index),
            {"accepted": True, "index": index},
        )

    rows, matrix = store.known_reference_database("student:1")
    with store.connection() as db:
        authoritative = db.execute(
            "select embedding from people where person_key='student:1'"
        ).fetchone()[0]

    assert len(rows) == 12
    assert matrix.shape == (12, 512)
    assert any(row["pinned"] and row["crop_path"] == str(portrait) for row in rows)
    assert np.allclose(np.frombuffer(authoritative, dtype=np.float32), original)
