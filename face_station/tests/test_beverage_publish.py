from hashlib import sha256
import json

import pytest

from face_station.experiments.publish_beverage_report import filter_background, publish


def make_report(tmp_path, state="completed", matched=True):
    run = tmp_path / "trial"
    images = run / "images" / "primary"
    images.mkdir(parents=True)
    frame = images / "a.jpg"
    frame.write_bytes(b"camera original a")
    (images / "b.jpg").write_bytes(b"camera original b")
    start = "2026-11-09T18:55:00-06:00"
    end = "2026-11-10T00:30:00-06:00"
    (run / "capture.json").write_text(json.dumps({"started_at": start, "until": end, "counts": {"captured": 988}}))
    row = {"status": "analyzed", "camera": "primary", "path": "images/primary/a.jpg", "minute": start, "width": 1280, "height": 720,
           "sha256": sha256(frame.read_bytes()).hexdigest(),
           "detections": [{"box": [-1, 22, 70, 55], "prompt_label": "a beer bottle"}] if matched else []}
    report = {"state": state, "limit": 100, "results": [row, {**row, "path": "images/primary/b.jpg", "detections": []}], "performance": {"analyzed": 2}}
    (run / "analysis-cpu.json").write_text(json.dumps(report))
    return run, report


def test_publishes_only_matching_original_frames_and_a_generic_label(tmp_path):
    run, _ = make_report(tmp_path)
    gallery = tmp_path / "gallery"
    result = publish(run, "analysis-cpu.json", gallery)
    assert (result["state"], result["analyzed"], result["target"], result["captured"]) == ("completed", 2, 2, 988)
    item, = result["items"]
    assert item["kind"] == "bottle" and item["box"] == [0, 22, 70, 55]
    assert (gallery / "frames" / item["file"]).read_bytes() == b"camera original a"
    assert len(list((gallery / "frames").iterdir())) == 1
    assert json.loads((gallery / "index.json").read_text()) == result


def test_no_matches_is_not_the_same_as_no_analyzed_images(tmp_path):
    run, report = make_report(tmp_path, matched=False)
    gallery = tmp_path / "gallery"
    assert publish(run, "analysis-cpu.json", gallery)["items"] == []
    report.update(results=[], performance={"analyzed": 0})
    (run / "analysis-cpu.json").write_text(json.dumps(report))
    with pytest.raises(ValueError, match="inconsistent"):
        publish(run, "analysis-cpu.json", gallery)


def test_progress_is_explicit_and_uses_actual_sample_target(tmp_path):
    run, _ = make_report(tmp_path, state="analyzing")
    gallery = tmp_path / "gallery"
    with pytest.raises(ValueError, match="inconsistent"):
        publish(run, "analysis-cpu.json", gallery)
    result = publish(run, "analysis-cpu.json", gallery, include_progress=True)
    assert (result["state"], result["target"], result["analyzed"]) == ("analyzing", 100, 2)


def test_gpu_replay_cannot_publish_partial_as_completed(tmp_path):
    run, report = make_report(tmp_path)
    report["target"] = 988
    path = run / "analysis-gpu.json"
    path.write_text(json.dumps(report))
    with pytest.raises(ValueError, match="complete capture"):
        publish(run, path.name, tmp_path / "gallery", include_progress=True)
    report["state"] = "incomplete"
    path.write_text(json.dumps(report))
    manifest = publish(run, path.name, tmp_path / "gallery", include_progress=True)
    assert manifest["analyzed"] == 2 and manifest["target"] == 988


def test_rejects_outside_or_changed_evidence(tmp_path):
    run, report = make_report(tmp_path)
    gallery = tmp_path / "gallery"
    (tmp_path / "private.jpg").write_bytes(b"not camera evidence")
    report["results"][0]["path"] = "../private.jpg"
    (run / "analysis-cpu.json").write_text(json.dumps(report))
    with pytest.raises(ValueError, match="path"):
        publish(run, "analysis-cpu.json", gallery)
    report["results"][0]["path"] = "images/primary/a.jpg"
    (run / "analysis-cpu.json").write_text(json.dumps(report))
    (run / "images/primary/a.jpg").write_bytes(b"changed")
    with pytest.raises(ValueError, match="differ"):
        publish(run, "analysis-cpu.json", gallery)
    assert not (gallery / "index.json").exists()


def make_court_line_report(tmp_path):
    run, report = make_report(tmp_path)
    template = report["results"][0]
    rows = []
    line = (0.087, 0.394, 0.49, 0.994)

    def add(camera, source, size, candidates):
        number = len(rows)
        path = run / "images" / camera / f"shot-{number}.jpg"
        path.parent.mkdir(exist_ok=True)
        data = f"test capture {number}".encode()
        path.write_bytes(data)
        w, h = size
        rows.append({**template, "camera": camera, "source": source, "width": w, "height": h,
                     "path": path.relative_to(run).as_posix(), "sha256": sha256(data).hexdigest(),
                     "minute": f"2026-11-09T22:{number:02d}:00-06:00",
                     "detections": [
                         {"box": [value * (w if i % 2 == 0 else h) for i, value in enumerate(box)],
                          "prompt_label": label}
                         for box, label in candidates
                     ]})

    for size in [(2688, 1520), (1920, 1080), (1280, 720)]:
        add("secondary", "dahua_snapshot", size, [
            (line, "bottle"),
            ((0.285, 0.70, 0.325, 0.80), "bottle"),
        ])
    add("secondary", "dahua_snapshot", (2688, 1520), [((0.56, 0.36, 0.96, 0.95), "bottle")])
    add("secondary", "relay_snapshot", (2688, 1520), [(line, "bottle")])
    add("primary", "dahua_snapshot", (2688, 1520), [(line, "bottle")])
    add("secondary", "dahua_snapshot", (2688, 1520), [((.206, .401, .706, .991), "beverage container")])

    report.update(results=rows, performance={"analyzed": len(rows)})
    (run / "analysis-cpu.json").write_text(json.dumps(report))
    return run, rows


def test_dahua_publication_hides_the_court_line_but_not_a_small_bottle_in_it(tmp_path):
    run, rows = make_court_line_report(tmp_path)
    report_path = run / "analysis-cpu.json"
    before = report_path.read_bytes()
    manifest = publish(run, report_path.name, tmp_path / "gallery")
    assert manifest["analyzed"] == 7
    assert len(manifest["items"]) == 6
    for row in rows[:3]:
        item, = [item for item in manifest["items"] if item["captured_at"] == row["minute"]]
        assert item["box"] == [round(value, 2) for value in row["detections"][1]["box"]]
    for row in rows[3:6]:
        assert any(item["captured_at"] == row["minute"] for item in manifest["items"])
    assert all(item["captured_at"] != rows[6]["minute"] for item in manifest["items"])
    assert report_path.read_bytes() == before
    assert all((run / row["path"]).is_file() for row in rows)


def candidate(identifier, camera, relative_box, *, minute=1, kind="bottle", width=1280, height=720):
    return {"id": identifier, "file": f"{camera}-{minute}.jpg", "camera": camera, "kind": kind,
            "captured_at": f"2026-11-14T15:{minute:02d}:00-06:00", "width": width, "height": height,
            "box": [value * (height if i % 2 else width) for i, value in enumerate(relative_box)]}


@pytest.mark.parametrize("width,height", [(1280, 720), (1920, 1080), (3840, 2160)])
def test_elp2_gate_from_the_photo_is_rejected_by_proportion_not_pixel_count(width, height):
    shape = (.039, .009, .880, .989)
    gate = candidate("gate", "tertiary", shape, kind="container", width=width, height=height)
    other_view = candidate("control", "primary", shape, kind="container", width=width, height=height)
    small = candidate("small", "tertiary", (.126, .42, .155, .51), kind="can", width=width, height=height)
    assert filter_background([gate, other_view, small]) == ([other_view, small], {"elp2_oversized": 1})


def test_elp2_repeated_posts_and_open_mesh_do_not_remove_small_evidence_in_the_same_photo():
    shapes = [(.044, .005, .212, .990), (.708, .008, .888, .992), (.404, .005, .891, .990)]
    fixed = [candidate(f"fixed-{minute}", "tertiary", shape, minute=minute) for minute, shape in enumerate(shapes, 1)]
    small = candidate("small-over-post", "tertiary", (.075, .54, .118, .64), kind="bottle")
    other = candidate("same-shape-other-camera", "primary", shapes[0])
    assert filter_background([*fixed, small, other]) == ([small, other], {"elp2_gate": 3})
    duplicate = {**fixed[0], "id": "another-box-in-the-same-photo"}
    assert filter_background([fixed[0], duplicate, fixed[1], small])[1] == {}


def test_dahua_line_includes_the_wider_november_16_box_and_preserves_nearby_candidates():
    shape = (.008, .242, .486, .994)
    line = [candidate(f"line-{minute}", "secondary", shape, minute=minute) for minute in range(1, 4)]
    small = candidate("small-over-line", "secondary", (.30, .59, .337, .67), kind="bottle")
    outside = candidate("large-off-the-line", "secondary", (.55, .22, .996, .994))
    assert filter_background([*line, small, outside]) == ([small, outside], {"dahua_line": 3})
    assert filter_background(line, sources={item["id"]: "relay_snapshot" for item in line}) == (line, {})


@pytest.mark.parametrize("kind", ["bottle", "can", "container"])
@pytest.mark.parametrize("shape", [(.087, .394, .490, .994), (.206, .401, .706, .991)])
def test_dahua_line_is_filtered_even_in_a_single_photo_regardless_of_label(kind, shape):
    paint = candidate("paint", "secondary", shape, kind=kind)
    small = candidate("small-on-the-line", "secondary", (.285, .70, .325, .80), kind=kind)
    incidental = candidate("intersects-only-the-tip", "secondary", (.379, .31, .72, .991), kind=kind)
    assert filter_background([paint, small, incidental]) == ([small, incidental], {"dahua_line": 1})


def test_elp2_full_gate_is_not_copied_by_the_publisher(tmp_path):
    run, report = make_report(tmp_path)
    row = report["results"][0]
    row.update(camera="tertiary", source="relay_snapshot", detections=[{
        "box": [49.92, 6.48, 1126.4, 712.08], "prompt_label": "a beverage container",
    }])
    (run / "analysis-cpu.json").write_text(json.dumps(report))
    gallery = tmp_path / "gallery"
    assert publish(run, "analysis-cpu.json", gallery)["items"] == []
    assert not any((gallery / "frames").iterdir())
    assert (run / row["path"]).exists()
