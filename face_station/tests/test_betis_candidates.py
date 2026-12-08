import json

import numpy as np
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from face_station.app.betis_academy import betis_academy_router
from face_station.app.betis_candidates import betis_candidate_router
from face_station.app.store import LocalStore


def test_confirming_recovery_moves_to_attendance_once(tmp_path):
    store = LocalStore(tmp_path)
    data = tmp_path / "betis-academy"
    data.mkdir()
    (data / "groups.json").write_text('{"groups": {}}', encoding="utf-8")
    day = "2026-11-19"
    at = f"{day}T17:42:00-06:00"
    picks = {day: [{"id": "19-G1", "crop_ids": [1, 2]}, {"id": "19-G2", "crop_ids": [3]}]}
    (data / "review-candidates.json").write_text(json.dumps(picks), encoding="utf-8")
    vector = np.ones(512, dtype=np.float32) / np.sqrt(512)
    originals = []
    with store.connection() as db:
        for crop_id in (1, 2, 3, 4):
            path = tmp_path / f"crop-{crop_id}.jpg"
            Image.new("RGB", (20, 20), (20 * crop_id, 60, 30)).save(path)
            originals.append(path)
            db.execute("""
                insert into unassigned_crops(id,captured_at,crop_path,embedding,reason,camera,created_at,updated_at)
                values (?,?,?,?,'calidad_insuficiente','ELP 1',?,?)
            """, (crop_id, f"{day}T19:55:00-06:00" if crop_id == 3 else at, str(path), vector.astype(np.float32).tobytes(), at, at))

    app = FastAPI()
    app.include_router(betis_academy_router(store))
    app.include_router(betis_candidate_router(store))
    client = TestClient(app)
    route = "/api/academy/betis/candidates"
    assert [row["id"] for row in client.get(route, params={"day": day}).json()["items"]] == ["19-G1"]
    assert client.post(f"{route}/{day}/19-G2/confirm", json={}).status_code == 409

    response = client.post(f"{route}/{day}/19-G1/confirm", json={})
    assert response.status_code == 200
    result = response.json()
    key = result["key"]
    values = result["report"]["blocks"][0]["unknowns"]
    assert [(row["key"], row["age_group"], row["age_source"]) for row in values] == [(key, "minor", "manual")]
    assert client.get(route, params={"day": day}).json()["items"] == []
    assert client.post(f"{route}/{day}/19-G1/confirm", json={}).json()["key"] == key
    picks[day].append({"id": "19-G3", "crop_ids": [4], "suggestion": key})
    (data / "review-candidates.json").write_text(json.dumps(picks), encoding="utf-8")
    reference = client.get(route, params={"day": day}).json()["items"][0]["reference"]
    assert reference["key"] == key
    assert client.post(f"{route}/{day}/19-G3/confirm", json={"use_reference": True}).json()["key"] == key
    assert client.get(route, params={"day": day}).json()["items"] == []
    weekly = client.get("/api/academy/betis/weekly?start=2026-11-16").json()["days"]
    assert weekly[3]["unknown"] == 1
    with store.read_connection() as db:
        assert db.execute("select detection_count from daily_presence where subject_key=?", (key,)).fetchone()[0] == 3
        assert db.execute("select count(*) from face_crops where subject_key=?", (key,)).fetchone()[0] == 3
    assert all(original.is_file() for original in originals)


def test_candidate_outside_training_can_be_reviewed_without_marking_attendance(tmp_path):
    store = LocalStore(tmp_path)
    data = tmp_path / "betis-academy"
    data.mkdir()
    day = "2026-11-27"
    seen = f"{day}T17:03:46-06:00"
    evidence = tmp_path / "recovered.jpg"
    Image.new("RGB", (32, 32), (75, 90, 110)).save(evidence)
    (data / "review-candidates.json").write_text(json.dumps({
        day: [{"id": "27-G1", "crop_ids": [1], "review_only": True}],
    }), encoding="utf-8")
    with store.connection() as db:
        db.execute("""
            insert into unassigned_crops(id,captured_at,crop_path,embedding,reason,camera,created_at,updated_at)
            values (1,?,?,?,'betis_recorte_pequeno','ELP 1',?,?)
        """, (seen, str(evidence), np.ones(512, dtype=np.float32).tobytes(), seen, seen))

    app = FastAPI()
    app.include_router(betis_candidate_router(store))
    client = TestClient(app)
    route = "/api/academy/betis/candidates"
    candidates = client.get(route, params={"day": day}).json()["items"]
    assert [item["id"] for item in candidates] == ["27-G1"]
    assert candidates[0]["review_only"] is True
    url = f"{route}/{day}/27-G1/confirm"
    assert client.post(url, json={"use_reference": True}).status_code == 409
    for _ in range(2):
        result = client.post(url, json={})
        assert result.status_code == 200
        assert result.json()["report"]["blocks"] == []
    assert client.get(route, params={"day": day}).json()["items"] == []
    with store.read_connection() as db:
        assert db.execute("select count(*) from daily_presence").fetchone()[0] == 0
        assert db.execute("select count(*) from unknown_subjects").fetchone()[0] == 0
        assert db.execute("select resolved_kind from unassigned_crops where id=1").fetchone()[0] == "betis_review_minor"
