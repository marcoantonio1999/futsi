from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest

from face_station.app.unknown_gallery import match_prepared_unknown_gallery, prepare_unknown_gallery
from face_station.experiments.scalar_unknown_matcher import (
    match_scalar_prepared_unknown_gallery,
)


def compare(query, gallery, threshold=0.55, confirmation=0.50, margin=0.03):
    baseline = match_scalar_prepared_unknown_gallery(query, gallery, threshold, confirmation, margin)
    actual = match_prepared_unknown_gallery(query, gallery, threshold, confirmation, margin)
    # Exact score, identity, rejection reason, support and runner-up margin.
    assert actual == baseline


def test_empty_gallery_and_missing_references():
    empty = prepare_unknown_gallery([], np.empty((0, 8)), [], np.empty((0, 8)))
    compare(np.ones(8, dtype=np.float32), empty)
    gallery = prepare_unknown_gallery(
        [{"subject_id": "z"}, {"subject_id": "a"}], np.eye(2, 8, dtype=np.float32), [], [],
    )
    compare(np.ones(8, dtype=np.float32), gallery, 0.5, 0.5, 0)


@pytest.mark.parametrize("threshold,confirmation,margin", [
    (0.55, 0.50, 0.03), (0.8, 0.7, 0.05), (0.0, -1.0, 0.0),
    (-1.0, -1.0, 2.0), (1.0, 1.0, 0.0), (0.4, 0.8, 0.0),
])
@pytest.mark.parametrize("dimensions", [32, 512])
def test_randomized_exact_decisions_and_metadata(threshold, confirmation, margin, dimensions):
    rng = np.random.default_rng(884)
    centroids = rng.normal(size=(64, dimensions)).astype(np.float32)
    centroids /= np.linalg.norm(centroids, axis=1)[:, None]
    identities = [{"subject_id": f"subject-{63-i:02d}"} for i in range(64)]
    reference_rows, refs = [], []
    for i, identity in enumerate(identities):
        for _ in range(i % 13):
            refs.append(centroids[i] + rng.normal(0, 0.07, size=dimensions).astype(np.float32))
            reference_rows.append({"subject_id": identity["subject_id"], "quality": float(rng.uniform(0.1, 1))})
    gallery = prepare_unknown_gallery(identities, centroids, reference_rows, refs)
    for query in [*centroids, *rng.normal(size=(24, dimensions)).astype(np.float32)]:
        compare(query, gallery, threshold, confirmation, margin)


def test_exact_thresholds_ties_and_ineligible_runner_up():
    # Deliberately unsorted IDs, duplicate centroids and multi-reference peers.
    identities = [{"subject_id": "z"}, {"subject_id": "a"}, {"subject_id": "runner"}]
    centroids = np.asarray([[1, 0, 0], [1, 0, 0], [0.8, 0.6, 0]], dtype=np.float32)
    rows = [{"subject_id": name, "quality": 1} for name in ("runner", "runner")]
    refs = np.asarray([[0.5, np.sqrt(0.75), 0], [0.6, 0.8, 0]], dtype=np.float32)
    gallery = prepare_unknown_gallery(identities, centroids, rows, refs)
    query = np.array([1, 0, 0], dtype=np.float32)
    all_scores = gallery._score_matrix @ query
    for value in all_scores:
        exact = float(value)
        for boundary in (exact, np.nextafter(exact, -np.inf), np.nextafter(exact, np.inf)):
            if -1 <= boundary <= 1:
                compare(query, gallery, boundary, 0.5, 0)
                compare(query, gallery, 0.4, boundary, 0.03)


def test_compiled_gathers_are_immutable_and_safe_for_concurrent_queries():
    rng = np.random.default_rng(912)
    centroids = rng.normal(size=(16, 512)).astype(np.float32)
    rows = [{"subject_id": str(i)} for i in range(len(centroids))]
    gallery = prepare_unknown_gallery(rows, centroids, [], [])
    for values in (gallery._reference_indexes, gallery._reference_mask,
                   gallery._gallery_sizes, gallery._identity_order):
        assert not values.flags.writeable
        with pytest.raises(ValueError):
            values.setflags(write=True)
    baseline = [match_scalar_prepared_unknown_gallery(q, gallery, 0.55, 0.5, 0.03)
                for q in centroids]
    def match(query):
        return match_prepared_unknown_gallery(query, gallery, 0.55, 0.5, 0.03)
    with ThreadPoolExecutor(max_workers=4) as executor:
        assert list(executor.map(match, centroids)) == baseline
    assert [match(q) for q in centroids] == baseline


@pytest.mark.parametrize("query", [np.zeros(8), np.full(8, np.nan),
                                  np.full(8, np.inf), np.ones(9), np.ones((2, 8))])
def test_invalid_query_validation_remains_unchanged(query):
    gallery = prepare_unknown_gallery([{"subject_id": "one"}], np.ones((1, 8)), [], [])
    with pytest.raises(ValueError):
        match_scalar_prepared_unknown_gallery(query, gallery, 0.55, 0.5, 0.03)
    with pytest.raises(ValueError):
        match_prepared_unknown_gallery(query, gallery, 0.55, 0.5, 0.03)


def test_highest_two_scores_without_a_coherent_pair_use_the_same_valid_pair():
    # The two most similar references do not cohere with each other, but each
    # coheres with an anchor. Do not replace pair rules with plain top-two.
    identities = [{"subject_id": "target"}, {"subject_id": "competitor"}]
    anchor = np.array([0.7, 0.0, np.sqrt(1 - 0.7**2)], dtype=np.float32)
    references = np.array([
        anchor,
        [np.sqrt(0.6), np.sqrt(0.4), 0.0],
        [np.sqrt(0.6), -np.sqrt(0.4), 0.0],
    ], dtype=np.float32)
    gallery = prepare_unknown_gallery(
        identities, np.vstack([anchor, [0.72, np.sqrt(1 - 0.72**2), 0.0]]),
        [{"subject_id": "target", "quality": 1} for _ in references], references,
    )
    query = np.array([1, 0, 0], dtype=np.float32)
    for confirmation in (0.5, 0.7, 0.71, 0.8):
        for margin in (0.0, 0.01, 0.03):
            compare(query, gallery, 0.55, confirmation, margin)


def test_runtime_status_reports_the_actually_imported_matcher_version(tmp_path):
    from face_station.app.config import ConfigManager
    from face_station.app.processor import StationRuntime
    from face_station.app.unknown_gallery import UNKNOWN_MATCHER_VERSION
    runtime = StationRuntime(ConfigManager(tmp_path))
    assert runtime.status()["reference_admission"]["unknown_matcher"] == UNKNOWN_MATCHER_VERSION
    assert UNKNOWN_MATCHER_VERSION == "vectorized-gallery-v1"
