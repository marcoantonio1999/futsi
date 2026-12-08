from __future__ import annotations

import json
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, HTTPException, Query

from .time_utils import BUSINESS_TIME_ZONE, business_time


BETIS_SMALL_FACE_REASON = "betis_recorte_pequeno"


BETIS_SCHEDULE = (
    ((0, 2), "Lunes y miércoles", (
        ("17:10", "18:30", (
            ("A", "2021/2022 Verde", "Minicancha"),
            ("F", "2018", "1/4 de cancha"),
            ("G", "2017", "1/4 de cancha"),
            ("H", "2016", "1/4 de cancha"),
            ("I", "2015", "1/4 de cancha"),
        )),
        ("18:30", "19:50", (("M", "2011/2010", "1/2 cancha"),)),
    )),
    ((1, 3), "Martes y jueves", (
        ("17:10", "18:30", (
            ("B", "2021/2022 Blanco", "Minicancha"),
            ("C", "2020", "1/4 de cancha"),
            ("D", "2019", "1/4 de cancha"),
            ("E", "2019 Verde", "1/4 de cancha"),
            ("J", "2014", "1/4 de cancha"),
        )),
        ("18:30", "19:50", (
            ("K", "2013", "1/2 cancha"),
            ("L", "2012", "1/2 cancha"),
        )),
    )),
)


def betis_schedule() -> list[dict]:
    return [
        {"weekdays": days, "label": label, "blocks": [
            {"starts_at": start, "ends_at": end, "groups": [
                {"code": code, "category": category, "area": area} for code, category, area in groups
            ]} for start, end, groups in blocks
        ]}
        for days, label, blocks in BETIS_SCHEDULE
    ]


def is_during_betis_training(starts_at: str, ends_at: str) -> bool:
    try:
        starts, ends = (business_time(datetime.fromisoformat(value)) for value in (starts_at, ends_at))
    except (TypeError, ValueError):
        return False
    if starts >= ends or starts.date() != ends.date():
        return False
    for days, _, blocks in BETIS_SCHEDULE:
        if starts.weekday() in days:
            return time.fromisoformat(blocks[0][0]) <= starts.time() and ends.time() <= time.fromisoformat(blocks[-1][1])
    return False


def _sightings(db, slots, *, photos=True):
    values = ",".join("(?,?,?)" for _ in slots)
    # Month totals need a sighting for each identity and slot. The day view also
    # needs the time range and the best crop, which require ordering the evidence.
    if photos:
        selection = """
            select *, min(seen) over subject as first_seen, max(seen) over subject as last_seen,
                   row_number() over (
                       subject order by crop_id is null,evidence_selected desc,quality_pass desc,quality desc,crop_id desc
                   ) as photo_rank
            from eligible
            window subject as (partition by day,start,person_key is null,coalesce(person_key,key))
        """
    else:
        selection = """
            select distinct day,start,coalesce(person_key,key) as key,
                   person_key,person_name,temporary_name,
                   null as first_seen,null as last_seen,null as crop_id,1 as photo_rank
            from eligible
        """
    crop_columns = "c.seen_at,c.id,c.evidence_selected,c.quality_pass,c.quality" if photos else "null,null,0,0,0"
    queue_timestamp = "q.captured_at" if photos else "null"
    combine = "union all" if photos else "union"
    return db.execute(f"""
        with slots(day,start,end) as (values {values}),
        observations(day,start,kind,key,seen,crop_id,evidence_selected,quality_pass,quality) as (
            select s.day,s.start,c.subject_kind,c.subject_key,{crop_columns}
            from slots s cross join face_crops c
            where substr(c.seen_at,1,10)=s.day and substr(c.seen_at,12,5)>=s.start
              and substr(c.seen_at,12,5)<s.end and c.evidence_reason<>'manual_rejected'
            {combine}
            select s.day,s.start,q.result_kind,q.result_key,{queue_timestamp},null,0,0,0
            from slots s cross join crop_processing_queue q
            where q.captured_at>=s.day||'T'||s.start and q.captured_at<s.day||'T'||s.end
              and q.status='processed' and q.result_kind in ('known','unknown')
              and not exists (
                  select 1 from face_crops rejected
                  where rejected.subject_kind=q.result_kind and rejected.subject_key=q.result_key
                    and rejected.seen_at=q.captured_at and rejected.evidence_reason='manual_rejected'
              )
        ), identified as (
            select o.*,u.temporary_name,
                   case when o.kind='known' then o.key
                        when u.status='linked' then nullif(u.linked_person_key,'') end as person_key
            from observations o
            left join unknown_subjects u on o.kind='unknown' and o.key=u.subject_id
                and coalesce(u.merged_into,'')=''
            where o.kind='known' or (u.status='linked' and coalesce(u.linked_person_key,'')<>'')
               or (u.status in ('candidate','consolidated') and coalesce(u.linked_person_key,'')='')
        ), eligible as (
            select i.*,p.name as person_name from identified i
            left join people p on p.person_key=i.person_key and p.person_type='student'
            where p.person_key is not null or (i.person_key is null and i.kind='unknown')
        ), selected as ({selection})
        select r.day,r.start,r.key,r.person_key,r.person_name,r.temporary_name,r.first_seen,r.last_seen,r.crop_id,
               coalesce(age.age_group,'review') as age_group, age.source as age_source
        from selected r left join unknown_age_current age on r.person_key is null and age.subject_id=r.key
        where r.photo_rank=1 order by r.day,r.start,r.first_seen,r.key
        """, tuple(value for slot in slots for value in slot))


def _block_sightings(db, bounds):
    known, unknown = {}, []
    for row in _sightings(db, [bounds]):
        person_key = row["person_key"]
        entry = {"key": person_key or row["key"], "first": row["first_seen"],
                 "last": row["last_seen"], "crop_id": row["crop_id"]}
        if person_key:
            known[person_key] = {**entry, "name": row["person_name"]}
        else:
            unknown.append({**entry, "name": row["temporary_name"],
                            "age_group": row["age_group"], "age_source": row["age_source"]})
    return known, unknown


def _betis_groups(store):
    path = store.data_dir / "betis-academy" / "groups.json"
    try:
        return json.loads(path.read_text(encoding="utf-8"))["groups"]
    except FileNotFoundError as exc:
        raise HTTPException(503, "El padrón de Betis aún no está instalado.") from exc


def _betis_students(db, keys):
    placeholders = ",".join("?" for _ in keys)
    return dict(db.execute(
        f"select person_key,name from people where person_type='student' and person_key in ({placeholders})", sorted(keys)
    )) if keys else {}


def _block_coverage(db, bounds, now, has_sightings):
    day, start, end = bounds
    if datetime.fromisoformat(f"{day}T{start}").replace(tzinfo=BUSINESS_TIME_ZONE) > now:
        return "future"
    pending = db.execute("""
        select 1 from crop_processing_queue
        where status in ('pending','processing') and captured_at>=? and captured_at<? limit 1
    """, (f"{day}T{start}", f"{day}T{end}")).fetchone()
    if pending:
        return "pending"
    if has_sightings or db.execute("""
        select 1 from crop_processing_queue
        where substr(captured_at,1,10)=? and substr(captured_at,12,5)>=? and substr(captured_at,12,5)<? limit 1
    """, bounds).fetchone() or db.execute("""
        select 1 from face_crops
        where substr(seen_at,1,10)=? and substr(seen_at,12,5)>=? and substr(seen_at,12,5)<? limit 1
    """, bounds).fetchone():
        return "captured"
    return "missing"


def betis_report(store, day: date) -> dict:
    schedule = betis_schedule()
    date_key = day.isoformat()
    selected = next((row for row in schedule if day.weekday() in row["weekdays"]), None)
    result = {
        "day": date_key, "schedule": schedule, "blocks": [],
        "out_of_schedule": [], "attending_unique": 0,
    }
    if selected is None:
        return result
    by_group = _betis_groups(store)
    keys = {key for block in selected["blocks"] for group in block["groups"]
            for key in by_group.get(group["code"], [])}
    unique_attendees = set()
    known_sightings = {}
    now = datetime.now(BUSINESS_TIME_ZONE)
    with store.read_connection() as db:
        db.execute("begin")
        people = _betis_students(db, keys)
        for block in selected["blocks"]:
            start, end = block["starts_at"], block["ends_at"]
            bounds = (date_key, start, end)
            sightings, unknowns = _block_sightings(db, bounds)
            for key, entry in sightings.items():
                previous = known_sightings.get(key)
                if previous is None:
                    known_sightings[key] = dict(entry)
                else:
                    previous["last"] = entry["last"]
                    if previous["crop_id"] is None:
                        previous["crop_id"] = entry["crop_id"]
            coverage = _block_coverage(db, bounds, now, bool(sightings or unknowns))
            groups = []
            for group in block["groups"]:
                enrolled = {k for k in by_group.get(group["code"], []) if k in people}
                attending = enrolled & sightings.keys()
                unique_attendees.update(attending)
                groups.append({
                    **group, "enrolled": len(enrolled),
                    "attendees": [
                        sightings[k]
                        for k in sorted(attending, key=lambda k: (people[k].casefold(), k))
                    ],
                })
            result["blocks"].append({
                **block, "groups": groups,
                "coverage": coverage, "unknowns": unknowns,
            })
    result["out_of_schedule"] = sorted(
        (entry for key, entry in known_sightings.items() if key not in unique_attendees),
        key=lambda entry: (entry["name"].casefold(), entry["key"]),
    )
    result["attending_unique"] = len(known_sightings)
    return result


def betis_weekly_report(store, start: date) -> dict:
    return betis_days_report(store, [start + timedelta(days=offset) for offset in range(5)])


def betis_days_report(store, dates: list[date]) -> dict:
    schedule_by_weekday = {
        weekday: blocks for weekdays, _, blocks in BETIS_SCHEDULE for weekday in weekdays
    }
    slots = {
        (day.isoformat(), starts_at): (ends_at, groups)
        for day in dates for starts_at, ends_at, groups in schedule_by_weekday.get(day.weekday(), ())
    }
    by_group = _betis_groups(store) if slots else {}
    scheduled = {
        slot: {key for code, _, _ in groups for key in by_group.get(code, ())}
        for slot, (_, groups) in slots.items()
    }
    known = {day.isoformat(): set() for day in dates}
    in_schedule = {key: set() for key in known}
    ages = {key: {} for key in known}
    captured = set()
    now = datetime.now(BUSINESS_TIME_ZONE)
    if slots:
        with store.read_connection() as db:
            db.execute("begin")
            bounds = [(day, starts_at, end) for (day, starts_at), (end, _) in slots.items()]
            for row in _sightings(db, bounds, photos=False):
                day, starts_at, key = row["day"], row["start"], row["key"]
                if row["person_key"]:
                    known[day].add(key)
                    if key in scheduled[day, starts_at]:
                        in_schedule[day].add(key)
                else:
                    ages[day][key] = (row["age_group"], row["age_source"])
            for day, starts_at, end in bounds:
                if day in captured or known[day] or ages[day]:
                    continue
                if _block_coverage(db, (day, starts_at, end), now, False) == "captured":
                    captured.add(day)
    return {"days": [{
        "day": day,
        "has_data": bool(known[day] or ages[day] or day in captured),
        "known": len(known[day]),
        "out_of_schedule": len(known[day] - in_schedule[day]),
        "unknown": sum(group == "minor" and source == "manual" for group, source in ages[day].values()),
        "possible": sum(group == "minor" and source != "manual" for group, source in ages[day].values()),
        "all_unknown": len(ages[day]),
        "adults": sum(group == "adult" and source == "manual" for group, source in ages[day].values()),
        "possible_adults": sum(group == "adult" and source != "manual" for group, source in ages[day].values()),
    } for day in known]}


def betis_monthly_report(store, start: date) -> dict:
    """Roll up the same camera sightings shown in the academy's day view."""
    today = datetime.now(BUSINESS_TIME_ZONE).date()
    schedule = betis_schedule()
    slots = []
    for offset in range(31):
        day = start + timedelta(days=offset)
        if day.month != start.month or day > today:
            break
        for row in schedule:
            if day.weekday() in row["weekdays"]:
                slots.extend((day.isoformat(), block) for block in row["blocks"])

    result = {"month": start.strftime("%Y-%m"), "known": [], "confirmed_minors": []}
    if not slots:
        return result
    bounds = [(day, block["starts_at"], block["ends_at"]) for day, block in slots]
    known, confirmed = {}, {}
    with store.read_connection() as db:
        db.execute("begin")
        for row in _sightings(db, bounds, photos=False):
            key, day, person_key = row["key"], row["day"], row["person_key"]
            if person_key:
                totals, name, status = known, row["person_name"], "known"
            elif not person_key and row["age_group"] == "minor" and row["age_source"] == "manual":
                totals, name, status = confirmed, row["temporary_name"], "consolidated"
            else:
                continue
            record = totals.setdefault(key, {
                "subject_key": key, "name": name, "status": status,
                "attendance_days": 0, "first_date": day, "last_date": "",
            })
            if record["last_date"] != day:
                record["attendance_days"] += 1
                record["last_date"] = day
    return {**result, "known": list(known.values()), "confirmed_minors": list(confirmed.values())}


def betis_academy_router(store) -> APIRouter:
    router = APIRouter()

    @router.get("/api/academy/betis")
    def academy(day: date | None = None):
        selected = day or datetime.now(BUSINESS_TIME_ZONE).date()
        return betis_report(store, selected)

    @router.get("/api/academy/betis/weekly")
    def academy_weekly(start: date):
        if start.weekday() != 0 or start > date.max - timedelta(days=4):
            raise HTTPException(422, "Selecciona el lunes de la semana.")
        return betis_weekly_report(store, start)

    @router.get("/api/academy/betis/monthly")
    def academy_monthly(month: str = Query(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")):
        try:
            start = date.fromisoformat(f"{month}-01")
        except ValueError as exc:
            raise HTTPException(422, "Mes no válido.") from exc
        if start.year == date.max.year:
            raise HTTPException(422, "Mes no válido.")
        return betis_monthly_report(store, start)

    return router
