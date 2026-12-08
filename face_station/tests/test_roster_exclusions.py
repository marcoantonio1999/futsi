from datetime import datetime, timezone

import pytest

from face_station.app.store import LocalStore


def student(student_id, name):
    return {"key": f"student:{student_id}", "type": "student", "id": student_id, "name": name}


def roster_state(store):
    with store.read_connection() as db:
        return dict(db.execute("select person_key,active from people"))


def test_exclusion_is_local_reversible_and_survives_roster_download(tmp_path):
    store = LocalStore(tmp_path)
    demo = student(12, "Demo Roma 01")
    other = student(13, "Demo Roma 01")  # Same label, not the verified ID.
    store.replace_bootstrap([demo, other], [])
    selected = {demo["key"]: demo["name"]}

    result = store.exclude_unobserved_students(selected, reason="Verified demo")
    assert result == {"excluded": 1, "deactivated": 1}
    assert roster_state(store) == {demo["key"]: 0, other["key"]: 1}

    store.replace_bootstrap([demo, other], [])
    assert roster_state(store) == {demo["key"]: 0, other["key"]: 1}
    with store.connection() as db:
        db.execute("delete from people where person_key=?", (demo["key"],))
    store.replace_bootstrap([demo, other], [])
    assert roster_state(store) == {demo["key"]: 0, other["key"]: 1}

    # A genuinely different name using the same key is not blocked.
    store.replace_bootstrap([{**demo, "name": "Different registration"}, other], [])
    assert roster_state(store) == {demo["key"]: 1, other["key"]: 1}
    store.replace_bootstrap([demo, other], [])
    assert roster_state(store)[demo["key"]] == 0

    with store.connection() as db:
        db.execute("delete from local_roster_exclusions where person_key=?", (demo["key"],))
    store.replace_bootstrap([demo, other], [])
    assert roster_state(store)[demo["key"]] == 1


@pytest.mark.parametrize("has_attendance", [True, False])
def test_exclusion_refuses_any_observed_or_mismatched_entry_atomically(tmp_path, has_attendance):
    store = LocalStore(tmp_path)
    first, second = student(12, "Demo 01"), student(13, "Demo 02")
    store.replace_bootstrap([first, second], [])
    if has_attendance:
        store.upsert_presence(second["key"], "known", datetime(2026, 11, 18, 15, tzinfo=timezone.utc), 0.9)
    with pytest.raises(ValueError, match="tiene evidencia" if has_attendance else "no coincide"):
        store.exclude_unobserved_students(
            {first["key"]: first["name"], second["key"]: second["name"] if has_attendance else "Otra persona"},
            reason="Verified demos",
        )
    assert roster_state(store) == {first["key"]: 1, second["key"]: 1}
    with store.read_connection() as db:
        assert db.execute("select count(*) from local_roster_exclusions").fetchone()[0] == 0
