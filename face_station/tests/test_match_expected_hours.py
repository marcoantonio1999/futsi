from datetime import datetime, timedelta

import pytest

from face_station.app.match_expected_hours import MatchExpectedHours
from face_station.app.store import LocalStore


@pytest.mark.parametrize(("timestamp", "expected"), [
    ("2026-11-10T12:59:59Z", False),
    ("2026-11-10T13:00:00Z", True),
    ("2026-11-10T18:59:59-06:00", True),
    ("2026-11-11T01:00:00Z", False),
    ("2026-11-10T07:00:00", True),
    ("not a time", False),
])
def test_default_follows_mexico_city_start_and_end(timestamp, expected):
    assert MatchExpectedHours().includes(timestamp) is expected


def test_expected_hours_can_cross_midnight():
    hours = MatchExpectedHours("18:00", "02:00")
    assert hours.includes("2026-11-10T19:00:00-06:00")
    assert hours.includes("2026-11-11T01:30:00-06:00")
    assert not hours.includes("2026-11-11T02:00:00-06:00")
    assert not hours.includes("2026-11-10T12:00:00-06:00")


def make_day(store, date, hours):
    with store.connection() as db:
        db.execute(
            """insert into match_analysis_days
               (analysis_date,status,match_detected,window_count,scheduled_count,scheduled_confirmed_count,unscheduled_count)
               values (?,'complete',1,?,?,?,?)""",
            (date,len(hours),sum(scheduled for _,scheduled in hours),sum(scheduled for _,scheduled in hours),
             sum(not scheduled for _,scheduled in hours)),
        )
        for index, (hour, scheduled) in enumerate(hours):
            start = datetime.fromisoformat(f"{date}T{hour}:00-06:00")
            db.execute(
                """insert into match_analysis_windows
                   (analysis_date,window_index,starts_at,ends_at,window_type,window_status,
                    participant_count,max_unique_people,created_at)
                   values (?,?,?,?,?,?,11,11,?)""",
                (date,index,start.isoformat(),(start + timedelta(minutes=50)).isoformat(),
                 "scheduled" if scheduled else "unscheduled",
                 "scheduled_with_evidence" if scheduled else "outside_schedule",start.isoformat()),
            )


def test_current_policy_reclassifies_history_without_rewriting_windows(tmp_path):
    store = LocalStore(tmp_path)
    make_day(store,"2026-11-10",[("11:30",False),("19:30",False),("22:00",True)])
    make_day(store,"2026-11-11",[("07:00",False)])
    make_day(store,"2026-11-12",[("06:30",False)])

    history = store.match_history()
    assert history["expected_hours"]["starts_at"] == "07:00"
    assert history["summary"]["unscheduled_matches"] == 4
    assert history["summary"]["outside_matches"] == 2
    assert history["summary"]["expected_by_hours_matches"] == 2
    outside = store.match_history(status="outside",limit=1,offset=1)
    assert outside["total"] == 2
    assert outside["items"][0]["analysis_date"] == "2026-11-10"
    windows = history["items"][-1]["windows"]
    assert [(w["window_type"], w["window_status"]) for w in windows] == [
        ("unscheduled","expected_by_hours"),("unscheduled","outside_schedule"),("scheduled","scheduled_with_evidence"),
    ]

    assert store.set_match_expected_hours("06:00","21:00")["ends_at"] == "21:00"
    same_store = LocalStore.for_existing_maintenance(tmp_path)
    with same_store.read_connection() as db:
        assert same_store._match_expected_hours(db).starts_at == "06:00"
    assert store.match_history(status="outside")["total"] == 0
    updated = store.match_history()["items"][-1]["windows"]
    assert [w["id"] for w in updated] == [w["id"] for w in windows]
    assert [w["window_status"] for w in updated] == ["expected_by_hours","expected_by_hours","scheduled_with_evidence"]
    with store.read_connection() as db:
        assert db.execute("select count(*) from match_analysis_windows where window_status='outside_schedule'").fetchone()[0] == 4


@pytest.mark.parametrize(("starts_at","ends_at"), [("7:00","19:00"),("07:00","24:00"),("07:00","07:00"),(None,"19:00")])
def test_invalid_hours_leave_previous_policy_intact(tmp_path, starts_at, ends_at):
    store = LocalStore(tmp_path)
    original = store.set_match_expected_hours("09:00","17:00")
    with pytest.raises(ValueError):
        store.set_match_expected_hours(starts_at,ends_at)
    assert store.match_history()["expected_hours"] == original
