from __future__ import annotations

from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from .betis_academy import betis_report
from .store import utc_now


AgeGroup = Literal["minor", "adult", "review"]


class AgeReviewPatch(BaseModel):
    age_group: AgeGroup


def save_unknown_age(store, subject_id: str, age_group: AgeGroup, *,
                     source: Literal["manual", "mivolo"], evidence_version: str = "") -> bool:
    with store.connection(immediate=True) as db:
        updated = db.execute("""
            insert into unknown_age_reviews(subject_id,age_group,source,evidence_version,updated_at)
            select subject_id,?,?,?,? from unknown_subjects
            where subject_id=? and status in ('candidate','consolidated')
              and coalesce(merged_into,'')='' and coalesce(linked_person_key,'')=''
            on conflict(subject_id) do update set age_group=excluded.age_group,
                source=excluded.source, evidence_version=excluded.evidence_version,
                updated_at=excluded.updated_at
            where excluded.source='manual' or unknown_age_reviews.source<>'manual'
        """, (age_group, source, evidence_version, utc_now(), subject_id))
        return updated.rowcount == 1


def unknown_age_review_router(store) -> APIRouter:
    router = APIRouter(prefix="/api/unknown-age-review")

    @router.get("/revision")
    def review_revision():
        with store.read_connection() as db:
            revision = db.execute("select coalesce(max(updated_at),'') from unknown_age_reviews").fetchone()[0]
        return {"revision": revision}

    @router.get("")
    def list_reviews(day: date | None = None, age_group: Literal["all", "minor", "adult", "review", "pending"] = "review",
                     offset: int = Query(0, ge=0), limit: int = Query(40, ge=1, le=100)):
        if day:
            by_key = {}
            for block in betis_report(store, day)["blocks"]:
                for item in block["unknowns"]:
                    if age_group == "pending":
                        if item["age_group"] == "minor" or (item["age_group"] == "adult" and item["age_source"] == "manual"):
                            continue
                    elif age_group != "all" and item["age_group"] != age_group:
                        continue
                    previous = by_key.get(item["key"])
                    if previous is None or (not previous["crop_id"] and item["crop_id"]):
                        by_key[item["key"]] = item
            rows = list(by_key.values())
            return {"items": rows[offset:offset + limit], "total": len(rows)}

        where = """from unknown_subjects u left join unknown_age_current a on a.subject_id=u.subject_id
                   where u.status in ('candidate','consolidated') and coalesce(u.merged_into,'')=''
                     and coalesce(u.linked_person_key,'')=''
                     and (coalesce(u.best_crop_path,'')<>'' or exists (
                        select 1 from face_crops c where c.subject_kind='unknown' and c.subject_key=u.subject_id
                     ))"""
        args = ()
        if age_group == "pending":
            where += " and (coalesce(a.age_group,'review')='review' or (a.age_group='adult' and a.source<>'manual'))"
        elif age_group != "all":
            where += " and coalesce(a.age_group,'review')=?"
            args = (age_group,)
        with store.read_connection() as db:
            db.execute("begin")
            total = db.execute(f"select count(*) {where}", args).fetchone()[0]
            rows = db.execute(f"""
                select u.subject_id as key,u.temporary_name as name,u.last_seen_at as last,
                       coalesce(a.age_group,'review') as age_group,a.source as age_source,null as crop_id
                {where} order by u.last_seen_at desc,u.subject_id limit ? offset ?
            """, (*args, limit, offset))
            return {"items": [dict(row) for row in rows], "total": total}

    @router.put("/{subject_id}")
    def update_review(subject_id: str, patch: AgeReviewPatch):
        if not save_unknown_age(store, subject_id, patch.age_group, source="manual"):
            raise HTTPException(404, "El desconocido ya no está disponible para validar.")
        return {"key": subject_id, "age_group": patch.age_group, "age_source": "manual"}

    return router
