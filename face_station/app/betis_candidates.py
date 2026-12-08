"""Register reviewed groups of unassigned crops as Betis attendance."""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Annotated
from uuid import NAMESPACE_URL, uuid5

import numpy as np
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, ValidationError

from .betis_academy import betis_report, is_during_betis_training
from .store import utc_now
from .time_utils import business_time


REVIEW_VERSION = "betis_review_v1"


class ReviewCandidate(BaseModel):
    id: str = Field(pattern=r"^\d{2}-G\d+$")
    crop_ids: list[Annotated[int, Field(gt=0)]] = Field(min_length=1, max_length=6)
    target: str | None = None
    suggestion: str | None = None
    review_only: bool = False


class ConfirmCandidate(BaseModel):
    use_reference: bool = False


def _candidates(store, day: date):
    path = store.data_dir / "betis-academy" / "review-candidates.json"
    try:
        rows = json.loads(path.read_text(encoding="utf-8")).get(day.isoformat(), [])
    except FileNotFoundError:
        return []
    except (AttributeError, OSError, ValueError) as exc:
        raise HTTPException(503, "No se pudo cargar la revisión de candidatos.") from exc
    try:
        candidates = [ReviewCandidate.model_validate(row) for row in rows]
        crop_ids = [crop_id for candidate in candidates for crop_id in candidate.crop_ids]
        if len(crop_ids) != len(set(crop_ids)) or len(candidates) != len({candidate.id for candidate in candidates}):
            raise ValueError("Los recortes de la revisión están repetidos")
        return candidates
    except (TypeError, ValueError, ValidationError) as exc:
        raise HTTPException(503, "La revisión de candidatos contiene datos inválidos.") from exc


def _crop_date(row, day: date, *, review_only: bool = False):
    seen = business_time(datetime.fromisoformat(row["captured_at"]))
    return seen.date() == day and (
        review_only or is_during_betis_training(
            seen.isoformat(), (seen + timedelta(microseconds=1)).isoformat()
        )
    )


def _existing_profile(db, key: str):
    person = db.execute("select name from people where person_key=? and person_type='student'", (key,)).fetchone()
    if person:
        return {"key": key, "name": person["name"], "kind": "person"}
    unknown = db.execute("""
        select u.temporary_name,u.status,u.linked_person_key,a.age_group,a.source
        from unknown_subjects u left join unknown_age_current a using(subject_id)
        where subject_id=? and coalesce(merged_into,'')=''
    """, (key,)).fetchone()
    if unknown and unknown["status"] == "linked" and unknown["linked_person_key"]:
        person_key = unknown["linked_person_key"]
        person = db.execute("select name from people where person_key=? and person_type='student'", (person_key,)).fetchone()
        if person:
            return {"key": person_key, "name": person["name"], "kind": "person"}
    if unknown and unknown["status"] in {"candidate", "consolidated"} and (unknown["age_group"], unknown["source"]) != ("adult", "manual"):
        return {"key": key, "name": unknown["temporary_name"], "kind": "unknown"}
    return None


def _crop_rows(db, ids, *, columns="*"):
    placeholders = ",".join("?" for _ in ids)
    rows = db.execute(f"select {columns} from unassigned_crops where id in ({placeholders})", ids)
    return {row["id"]: row for row in rows}


def _listed_candidates(store, days):
    groups = [(day, item) for day in days for item in _candidates(store, day)]
    if not groups:
        return []
    ids = list({crop_id for _, item in groups for crop_id in item.crop_ids})
    with store.read_connection() as db:
        rows = _crop_rows(db, ids, columns="id,status,captured_at,crop_path")
        result = []
        for day, item in groups:
            samples = [rows.get(crop_id) for crop_id in item.crop_ids]
            if not all(
                sample and sample["status"] == "pending"
                and _crop_date(sample, day, review_only=item.review_only)
                and Path(sample["crop_path"]).is_file()
                for sample in samples
            ):
                continue
            ref = _existing_profile(db, item.target or item.suggestion) if item.target or item.suggestion else None
            if item.target and not ref:
                continue
            result.append({
                "id": item.id, "day": day.isoformat(), "crop_id": samples[0]["id"],
                "alternate_crop_ids": [sample["id"] for sample in samples[1:]],
                "seen_at": samples[0]["captured_at"], "reference": ref,
                "reference_confirmed": bool(item.target), "review_only": item.review_only,
            })
    return sorted(result, key=lambda item: (item["day"], item["seen_at"], item["id"]))


def _register(store, day, candidate, use_reference):
    requested = candidate.target or (candidate.suggestion if use_reference else None)
    if use_reference and not requested:
        raise HTTPException(409, "Este candidato no tiene una ficha para vincular.")
    copied = []
    try:
        with store.connection(immediate=True) as db:
            profile = _existing_profile(db, requested) if requested else None
            if requested and not profile:
                raise HTTPException(409, "La ficha de referencia ya no está disponible.")
            subject = profile["key"] if profile else str(uuid5(NAMESPACE_URL, f"futsi:betis:{day}:{candidate.id}"))
            kind = "known" if profile and profile["kind"] == "person" else "unknown"
            rows_by_id = _crop_rows(db, candidate.crop_ids)
            rows = [rows_by_id.get(crop_id) for crop_id in candidate.crop_ids]
            if not all(row and _crop_date(row, day) for row in rows):
                raise HTTPException(409, "El grupo ya no tiene todos sus recortes disponibles.")
            if all((row["status"], row["resolved_kind"], row["resolved_key"]) == ("resolved", kind, subject) for row in rows):
                return subject
            if any(row["status"] != "pending" for row in rows):
                raise HTTPException(409, "Un recorte ya está asignado. Actualiza la revisión.")

            folder = store.faces_dir / day.isoformat() / kind
            folder.mkdir(parents=True, exist_ok=True)
            samples = []
            for row in rows:
                source = Path(row["crop_path"])
                if not source.is_file() or not row["embedding"] or len(row["embedding"]) != 2048:
                    raise HTTPException(409, "El recorte original ya no está disponible.")
                embedding = np.frombuffer(row["embedding"], dtype=np.float32).copy()
                if not np.isfinite(embedding).all() or not np.linalg.norm(embedding):
                    raise HTTPException(409, "El recorte no tiene un vector válido.")
                contents = source.read_bytes()
                final = (folder / f"betis_{candidate.id}_{row['id']}.jpg").resolve()
                if not contents.startswith(b"\xff\xd8"):
                    raise HTTPException(409, "El recorte original no se pudo leer.")
                if db.execute("select 1 from face_crops where crop_path=?", (str(final),)).fetchone():
                    raise HTTPException(409, "La evidencia ya quedó registrada.")
                if final.is_file():
                    if final.read_bytes() != contents:
                        raise HTTPException(409, "La copia local del recorte es distinta.")
                else:
                    with final.open("xb") as image:
                        copied.append(final)
                        image.write(contents)
                seen = business_time(datetime.fromisoformat(row["captured_at"]))
                metadata = json.loads(row["quality_json"] or "{}") | {"recovery": REVIEW_VERSION, "betis_group": candidate.id, "unassigned_crop_id": row["id"]}
                samples.append((row, seen, str(final), embedding, metadata))

            best, first_photo_time, best_path, embedding, metadata = samples[0]
            if not profile:
                if db.execute("select 1 from unknown_subjects where subject_id=?", (subject,)).fetchone():
                    raise HTTPException(409, "El grupo ya tiene una ficha registrada.")
                _, name = store._next_unknown_name(db, subject_id=subject)
                store._create_unknown_identity(db, subject, name, embedding, first_photo_time, best_path, best["quality"],
                                               quality_pass=True, quality_payload=metadata, analysis_version=REVIEW_VERSION)

            sessions = {}
            for row, seen, path, vector, info in samples:
                if not store._record_crop(db, subject, kind, seen, path, 0.0, row["quality"], row["camera"], embedding=vector,
                                          analysis_version=REVIEW_VERSION, quality_pass=row["id"] == best["id"], quality_payload=info):
                    raise HTTPException(409, "No se pudo asignar la foto a esa ficha.")
                db.execute("update unassigned_crops set status='resolved',resolved_kind=?,resolved_key=?,resolved_at=?,updated_at=? where id=?",
                           (kind, subject, utc_now(), utc_now(), row["id"]))
                session = store._find_session(db, subject, seen) if kind == "known" else None
                sessions.setdefault(session if session is not None else -1, []).append((seen, path))
            for session, captures in sessions.items():
                first, last = min(at for at, _ in captures), max(at for at, _ in captures)
                previous = db.execute("select last_seen_at from daily_presence where subject_key=? and presence_date=? and session_id=?",
                                      (subject, day.isoformat(), session)).fetchone()
                store._upsert_presence(db, subject, kind, last, 0.0, captures[0][1], len(captures), first)
                if previous:
                    prior_last = previous["last_seen_at"] or last.isoformat()
                    db.execute("update daily_presence set first_seen_at=min(first_seen_at,?),last_seen_at=max(last_seen_at,?) where subject_key=? and presence_date=? and session_id=?",
                               (first.isoformat(), prior_last, subject, day.isoformat(), session))
            if kind == "unknown":
                first, last = min(sample[1] for sample in samples), max(sample[1] for sample in samples)
                db.execute("""
                    update unknown_subjects set status='consolidated',first_seen_at=min(first_seen_at,?),last_seen_at=max(last_seen_at,?),
                       detection_count=detection_count+?,updated_at=? where subject_id=?
                """, (first.isoformat(), last.isoformat(), len(samples) - int(profile is None), utc_now(), subject))
                db.execute("""
                    insert into unknown_age_reviews(subject_id,age_group,source,evidence_version,updated_at)
                    values (?,'minor','manual',?,?) on conflict(subject_id) do update set
                        age_group='minor',source='manual',evidence_version=excluded.evidence_version,updated_at=excluded.updated_at
                """, (subject, REVIEW_VERSION, utc_now()))
            return subject
    except Exception:
        for path in copied:
            path.unlink(missing_ok=True)
        raise


def _confirm_evidence_only(store, day: date, candidate: ReviewCandidate):
    key = f"{day.isoformat()}:{candidate.id}"
    with store.connection(immediate=True) as db:
        rows = _crop_rows(db, candidate.crop_ids)
        if len(rows) != len(candidate.crop_ids) or not all(
            _crop_date(row, day, review_only=True) for row in rows.values()
        ):
            raise HTTPException(409, "El grupo ya no tiene todos sus recortes disponibles.")
        if all(
            (row["status"], row["resolved_kind"], row["resolved_key"])
            == ("resolved", "betis_review_minor", key)
            for row in rows.values()
        ):
            return key
        if not all(
            row["status"] == "pending" and Path(row["crop_path"]).is_file()
            for row in rows.values()
        ):
            raise HTTPException(409, "Los recortes ya fueron revisados o no están disponibles.")
        now = utc_now()
        db.executemany(
            """
            update unassigned_crops
            set status='resolved',resolved_kind='betis_review_minor',resolved_key=?,
                resolved_at=?,updated_at=?
            where id=?
            """,
            [(key, now, now, crop_id) for crop_id in candidate.crop_ids],
        )
    return key


def betis_candidate_router(store) -> APIRouter:
    router = APIRouter(prefix="/api/academy/betis/candidates")

    @router.get("")
    def list_candidates(day: list[date] = Query(min_length=1, max_length=5)):
        return {"items": _listed_candidates(store, dict.fromkeys(day))}

    @router.post("/{day}/{candidate_id}/confirm")
    def confirm(day: date, candidate_id: str, patch: ConfirmCandidate):
        candidate = next((item for item in _candidates(store, day) if item.id == candidate_id), None)
        if not candidate:
            raise HTTPException(404, "El grupo de recortes ya no está disponible.")
        if candidate.review_only and patch.use_reference:
            raise HTTPException(409, "Esta revisión solo valida evidencia.")
        subject = (
            _confirm_evidence_only(store, day, candidate)
            if candidate.review_only
            else _register(store, day, candidate, patch.use_reference)
        )
        return {"key": subject, "report": betis_report(store, day)}

    return router
