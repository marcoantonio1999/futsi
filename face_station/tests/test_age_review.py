import json
from datetime import date

from fastapi import FastAPI
from fastapi.testclient import TestClient

from face_station.app.age_review import save_unknown_age, unknown_age_review_router
from face_station.app.age_runner import classify, pending_evidence
from face_station.app.betis_academy import betis_academy_router, betis_report
from face_station.app.betis_registration import registration_coverage
from face_station.app.store import LocalStore


def test_manual_review_controls_the_betis_day_and_survives_a_merge(tmp_path):
    store = LocalStore(tmp_path)
    directory = tmp_path / "betis-academy"
    directory.mkdir()
    (directory / "groups.json").write_text(json.dumps({"groups": {}}), encoding="utf-8")
    when = "2026-11-23T17:33:00-06:00"
    with store.connection() as db:
        db.executemany("""
            insert into unknown_subjects(subject_id,temporary_name,status,centroid,first_seen_at,last_seen_at,updated_at)
            values (?,?,'consolidated',x'00',?,?,?)
        """, [(key, name, when, when, when) for key, name in [("a", "Desconocido 1"), ("b", "Desconocido 2")]])
        db.execute("""
            insert into face_crops(subject_key,subject_kind,seen_at,crop_path,quality,quality_pass,created_at)
            values ('a','unknown',?,'crop.jpg',.9,1,?)
        """, (when, when))

    monday = date(2026, 11, 23)
    app = FastAPI()
    app.include_router(unknown_age_review_router(store))
    app.include_router(betis_academy_router(store))
    client = TestClient(app)
    assert [r[0] for r in pending_evidence(store, monday)] == ["a"]
    assert betis_report(store, monday)["blocks"][0]["unknowns"][0]["age_group"] == "review"
    assert client.get("/api/unknown-age-review/revision").json() == {"revision": ""}
    assert save_unknown_age(store, "a", "adult", source="mivolo")
    revision = client.get("/api/unknown-age-review/revision").json()["revision"]
    assert revision
    for params in ({"age_group": "pending"}, {"age_group": "pending", "day": monday.isoformat()}):
        pending = client.get("/api/unknown-age-review", params=params).json()
        assert pending["total"] == 1 and pending["items"][0]["age_source"] == "mivolo"
    assert client.put("/api/unknown-age-review/a", json={"age_group": "adult"}).status_code == 200
    assert client.get("/api/unknown-age-review", params={"age_group": "pending"}).json()["total"] == 0
    assert client.get("/api/unknown-age-review", params={"age_group": "pending", "day": monday.isoformat()}).json()["total"] == 0
    assert client.get("/api/unknown-age-review/revision").json()["revision"] != revision
    monthly = "/api/academy/betis/monthly?month=2026-11"
    assert client.get(monthly).json()["confirmed_minors"] == []
    assert client.put("/api/unknown-age-review/a", json={"age_group": "minor"}).status_code == 200
    assert client.get("/api/unknown-age-review/revision").json()["revision"]
    assert not save_unknown_age(store, "a", "adult", source="mivolo")
    assert pending_evidence(store, monday) == []

    day = client.get("/api/unknown-age-review", params={"day": monday.isoformat(), "age_group": "minor"}).json()
    assert day["total"] == 1 and day["items"][0]["age_source"] == "manual"
    assert betis_report(store, monday)["blocks"][0]["unknowns"][0]["age_group"] == "minor"
    with store.connection() as db:
        for seen in ("2026-11-23T18:45:00-06:00", "2026-11-24T17:30:00-06:00", "2026-11-25T21:04:00-06:00"):
            db.execute("""
                insert into face_crops(subject_key,subject_kind,seen_at,crop_path,quality,quality_pass,created_at)
                values ('a','unknown',?,?,.9,1,?)
            """, (seen, f'{seen[8:10]}-{seen[11:13]}.jpg', seen))
    assert client.get(monthly).json()["confirmed_minors"] == [{
        "subject_key": "a", "name": "Desconocido 1", "status": "consolidated", "attendance_days": 2,
        "first_date": "2026-11-23", "last_date": "2026-11-24",
    }]
    weekly = "/api/academy/betis/weekly?start=2026-11-23"
    summary = client.get(weekly).json()["days"]
    assert [(day["has_data"], day["unknown"]) for day in summary] == [
        (True, 1), (True, 1), (False, 0), (False, 0), (False, 0),
    ]
    assert client.put("/api/unknown-age-review/a", json={"age_group": "adult"}).status_code == 200
    assert client.get(monthly).json()["confirmed_minors"] == []
    assert [day["adults"] for day in client.get(weekly).json()["days"]] == [1, 1, 0, 0, 0]
    assert client.put("/api/unknown-age-review/a", json={"age_group": "minor"}).status_code == 200
    with store.connection() as db:
        db.execute("update unknown_subjects set status='archived',merged_into='b' where subject_id='a'")
        assert tuple(db.execute("select age_group,source from unknown_age_current where subject_id='b'").fetchone()) == ("minor", "manual")


def test_age_thresholds_leave_doubtful_matches_for_review():
    assert classify([8, 14]) == "minor"
    assert classify([23, 27]) == "adult"
    assert classify([10]) == classify([14, 23]) == classify([25, 39]) == "review"


def test_registration_coverage_counts_distinct_days_and_qualifies_within_each_month(tmp_path):
    store = LocalStore(tmp_path)
    when = "2026-11-02T17:20:00-06:00"
    november = (2, 3, 4, 5)
    december = (7, 8, 9, 10)
    with store.connection() as db:
        db.executemany("""
            insert into people(person_key,person_type,remote_id,name,updated_at)
            values (?,'student',?,?,?)
        """, [(key, i, key, when) for i, key in enumerate(("returning", "new", "nov-only", "trial"), 1)])
        db.executemany("""
            insert into unknown_subjects(subject_id,temporary_name,status,linked_person_key,centroid,
                                         first_seen_at,last_seen_at,updated_at)
            values (?,?,?,?,x'00',?,?,?)
        """, [(key, key, "linked" if person else "consolidated", person, when, when, when)
              for key, person in (("linked", "returning"), ("minor", None), ("adult", None), ("review", None))])

        sightings = [
            ("known", "returning", 11, november), ("known", "returning", 12, december),
            ("known", "nov-only", 11, november), ("known", "new", 12, december),
            ("known", "trial", 11, (2, 3)),
            ("known", "trial", 12, (7, 8)), ("unknown", "minor", 11, november),
            ("unknown", "minor", 12, december), ("unknown", "adult", 11, november),
            ("unknown", "review", 11, november), ("unknown", "linked", 11, november),
        ]
        db.executemany("""
            insert into face_crops(subject_key,subject_kind,seen_at,crop_path,created_at)
            values (?,?,?,?,?)
        """, [(key, kind, seen, f"{key}-{seen}.jpg", seen)
              for kind, key, month, days in sightings for day in days
              for hour in ("17:20", "18:45", "20:00")
              for seen in [f"2026-{month:02d}-{day:02d}T{hour}:00-06:00"]])
    assert save_unknown_age(store, "minor", "minor", source="mivolo")
    assert save_unknown_age(store, "adult", "adult", source="manual")

    assert registration_coverage(store, date(2026, 11, 1), date(2026, 12, 10))["months"] == {
        "2026-11": {
            "regular": {"registered": 2, "total": 3},
            "trial": 1,
            "cumulative": {"registered": 2, "total": 3},
        },
        "2026-12": {
            "regular": {"registered": 2, "total": 3},
            "trial": 1,
            "cumulative": {"registered": 3, "total": 4},
        },
    }


def test_betis_lists_known_students_outside_their_scheduled_group_once(tmp_path):
    store = LocalStore(tmp_path)
    roster = tmp_path / "betis-academy" / "groups.json"
    roster.parent.mkdir()
    roster.write_text(json.dumps({"groups": {"C": ["other_day"], "M": ["late_group"]}}), encoding="utf-8")
    early = "2026-11-23T17:33:00-06:00"
    late = "2026-11-23T18:45:00-06:00"
    with store.connection() as db:
        db.executemany("""
            insert into people(person_key,person_type,remote_id,name,updated_at) values (?,?,?,?,?)
        """, [(key, kind, i, key, early) for i, (key, kind) in enumerate([
            ("other_day", "student"), ("no_group", "student"),
            ("late_group", "student"), ("coach", "collaborator"),
        ], 1)])
        db.executemany("""
            insert into face_crops(subject_key,subject_kind,seen_at,crop_path,created_at)
            values (?,'known',?,?,?)
        """, [(key, seen, f"{key}-{seen[11:13]}.jpg", seen) for key, seen in [
            ("other_day", early), ("other_day", late), ("no_group", early),
            ("late_group", early), ("late_group", late), ("coach", early),
        ]])

    report = betis_report(store, date(2026, 11, 23))
    assert report["attending_unique"] == 3
    assert [person["key"] for person in report["out_of_schedule"]] == ["no_group", "other_day"]
    assert report["out_of_schedule"][1]["first"] == early
    assert report["out_of_schedule"][1]["last"] == late
    assert [person["key"] for person in report["blocks"][1]["groups"][0]["attendees"]] == ["late_group"]
    assert report["blocks"][0]["unknowns"] == []
    app = FastAPI()
    app.include_router(betis_academy_router(store))
    payload = TestClient(app).get("/api/academy/betis/monthly?month=2026-11").json()
    assert {row["subject_key"]: row["attendance_days"] for row in payload["known"]} == {
        "other_day": 1, "no_group": 1, "late_group": 1,
    }
    monday = TestClient(app).get("/api/academy/betis/weekly?start=2026-11-23").json()["days"][0]
    assert monday["known"] == 3 and monday["out_of_schedule"] == 2
