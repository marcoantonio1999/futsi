from datetime import datetime, timedelta, timezone

from face_station.experiments.beverage_groups import group_beverage_candidates


def item(key, seconds, *, camera="primary", x=0, scale=1):
    at = datetime(2026, 11, 18, tzinfo=timezone.utc) + timedelta(seconds=seconds)
    return {"id": key, "camera": camera, "captured_at": at.isoformat(), "width": 100 * scale,
            "height": 100 * scale, "box": [x * scale, 20 * scale, (x + 20) * scale, 40 * scale]}


def test_normalized_overlap_and_second_cutoff():
    assert group_beverage_candidates([item("b", 30, x=3, scale=2), item("a", 0)]) == [["a", "b"]]
    assert group_beverage_candidates([item("a", 0), item("b", 30, x=4)]) == [["b"], ["a"]]
    assert group_beverage_candidates([item("a", 0), item("b", 120)]) == [["a", "b"]]
    assert group_beverage_candidates([item("a", 0), item("b", 121)]) == [["b"], ["a"]]


def test_separate_cameras_and_two_objects_in_the_same_frame():
    detections = [item("a", 0), item("b", 0, x=1), item("c", 30), item("d", 30, x=1),
                  item("e", 30, camera="tertiary")]
    assert set(map(tuple, group_beverage_candidates(detections))) == {("a", "c"), ("b", "d"), ("e",)}


def test_looking_back_at_the_first_box_prevents_a_drifting_chain():
    detections = [item(str(index), index * 30, x=index * 3) for index in range(4)]
    assert group_beverage_candidates(detections) == [["3"], ["0", "1", "2"]]
