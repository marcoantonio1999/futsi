from __future__ import annotations

from math import cos, radians, sin

import numpy as np
import pytest

from face_station.app.duplicate_review import build_duplicate_review_clusters


def direction(degrees: float) -> np.ndarray:
    return np.asarray(
        [cos(radians(degrees)), sin(radians(degrees))],
        dtype=np.float32,
    )


def test_duplicate_review_keeps_direct_evidence_inside_transitive_cluster():
    identities = [
        {
            "subject_id": subject_id,
            "temporary_name": f"Desconocido {subject_id.upper()}",
            "status": "consolidated",
            "detection_count": index + 1,
            "best_quality": 0.7,
            "first_seen_at": "2026-08-01T10:00:00-06:00",
            "last_seen_at": "2026-08-01T11:00:00-06:00",
        }
        for index, subject_id in enumerate(("a", "b", "c", "d"))
    ]
    references = [
        {
            "reference_id": index + 10,
            "subject_id": subject_id,
            "quality": 0.8,
            "captured_at": "2026-08-01T10:00:00-06:00",
        }
        for index, subject_id in enumerate(("a", "b", "c", "d"))
    ]
    matrix = np.vstack(
        [direction(0), direction(50), direction(100), direction(180)]
    )

    result = build_duplicate_review_clusters(
        identities,
        references,
        matrix,
        threshold=0.60,
    )

    assert result["edge_count"] == 2
    assert result["cluster_count"] == 1
    assert result["identities_in_clusters"] == 3
    cluster = result["clusters"][0]
    assert {item["subject_id"] for item in cluster["members"]} == {
        "a",
        "b",
        "c",
    }
    assert {
        (edge["left_subject_id"], edge["right_subject_id"])
        for edge in cluster["evidence"]
    } == {("a", "b"), ("b", "c")}
    assert all(
        edge["similarity"] == pytest.approx(cos(radians(50)), abs=1e-6)
        for edge in cluster["evidence"]
    )


def test_duplicate_review_retains_only_strongest_reference_pair():
    identities = [
        {"subject_id": "a", "temporary_name": "A"},
        {"subject_id": "b", "temporary_name": "B"},
    ]
    references = [
        {"reference_id": 1, "subject_id": "a", "quality": 0.7},
        {"reference_id": 2, "subject_id": "a", "quality": 0.8},
        {"reference_id": 3, "subject_id": "b", "quality": 0.7},
        {"reference_id": 4, "subject_id": "b", "quality": 0.8},
    ]
    matrix = np.vstack(
        [direction(0), direction(10), direction(30), direction(10)]
    )

    result = build_duplicate_review_clusters(
        identities,
        references,
        matrix,
        threshold=0.60,
    )

    evidence = result["clusters"][0]["evidence"]
    assert len(evidence) == 1
    assert evidence[0]["similarity"] == pytest.approx(1.0)
    assert evidence[0]["left_reference_id"] == 2
    assert evidence[0]["right_reference_id"] == 4


def test_duplicate_review_rejects_invalid_threshold():
    with pytest.raises(ValueError, match="umbral"):
        build_duplicate_review_clusters([], [], np.empty((0, 2)), threshold=1.1)
