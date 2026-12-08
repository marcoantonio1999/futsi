"""Frozen scalar matcher from before vectorization; parity oracle only.

Not imported by the running FaceGuard service. Keep this independent so tests
and read-only benchmarks cannot accidentally compare the new matcher to itself.
"""
from __future__ import annotations

import numpy as np

from face_station.app.unknown_gallery import (
    PreparedUnknownGallery, _empty_match_metadata, _normalized_vector, _validate_threshold,
)


def match_scalar_prepared_unknown_gallery(
    embedding,
    prepared_gallery: PreparedUnknownGallery,
    threshold,
    confirmation_threshold,
    min_margin,
) -> tuple[dict | None, float, dict]:
    """Match one crop with only one dot-product pass and score aggregation."""

    if not isinstance(prepared_gallery, PreparedUnknownGallery):
        raise TypeError("prepared_gallery debe ser PreparedUnknownGallery.")
    query = _normalized_vector(embedding, "embedding")
    threshold = _validate_threshold(threshold, "threshold")
    confirmation_threshold = _validate_threshold(
        confirmation_threshold,
        "confirmation_threshold",
    )
    safe_margin = float(min_margin)
    if not 0.0 <= safe_margin <= 2.0:
        raise ValueError("min_margin debe estar entre 0 y 2.")
    if prepared_gallery.identity_count == 0:
        return None, 0.0, _empty_match_metadata("empty_database")
    if len(query) != prepared_gallery.embedding_dimension:
        raise ValueError(
            "embedding debe tener dimension "
            f"{prepared_gallery.embedding_dimension}, no {len(query)}."
        )

    all_scores = prepared_gallery._score_matrix @ query
    identity_scores = []
    eligible_flags = []
    reasons = []
    gallery_sizes = []
    support_counts = []
    best_reference_scores = []
    second_reference_scores = []

    for identity_index, (gallery_start, gallery_end) in enumerate(
        prepared_gallery._gallery_offsets
    ):
        centroid_score = float(all_scores[identity_index])
        gallery_scores = all_scores[gallery_start:gallery_end]
        gallery_size = len(gallery_scores)
        best_reference_score = (
            float(np.max(gallery_scores)) if gallery_size else centroid_score
        )
        second_reference_score = None
        support_count = 1 if gallery_size <= 1 else 0
        eligible = False
        reason = "below_threshold"

        if gallery_size <= 1:
            identity_score = max(centroid_score, best_reference_score)
            eligible = identity_score >= threshold
        else:
            sorted_reference_scores = sorted(
                (float(value) for value in gallery_scores),
                reverse=True,
            )
            provisional_second = sorted_reference_scores[1]
            identity_score = (
                best_reference_score + provisional_second + centroid_score
            ) / 3.0
            best_pair = None
            for first, second in prepared_gallery._coherent_pairs[identity_index]:
                first_score = float(all_scores[first])
                second_score = float(all_scores[second])
                if (
                    first_score < confirmation_threshold
                    or second_score < confirmation_threshold
                ):
                    continue
                candidate_pair = (
                    (first_score + second_score) / 2.0,
                    max(first_score, second_score),
                    min(first_score, second_score),
                    first,
                    second,
                )
                if best_pair is None or candidate_pair > best_pair:
                    best_pair = candidate_pair

            if best_pair is not None:
                best_reference_score = best_pair[1]
                second_reference_score = best_pair[2]
                support_count = sum(
                    1
                    for score in gallery_scores
                    if float(score) >= confirmation_threshold
                )
                identity_score = (
                    best_reference_score
                    + second_reference_score
                    + centroid_score
                ) / 3.0
                eligible = identity_score >= threshold
            else:
                second_reference_score = provisional_second
                reason = "insufficient_confirmation"

        identity_scores.append(float(identity_score))
        eligible_flags.append(bool(eligible))
        reasons.append(reason)
        gallery_sizes.append(int(gallery_size or 1))
        support_counts.append(int(support_count))
        best_reference_scores.append(float(best_reference_score))
        second_reference_scores.append(
            float(second_reference_score)
            if second_reference_score is not None
            else None
        )

    candidate_indexes = range(prepared_gallery.identity_count)
    eligible_indexes = [
        index for index in candidate_indexes if eligible_flags[index]
    ]
    examined_pool = (
        eligible_indexes
        if eligible_indexes
        else range(prepared_gallery.identity_count)
    )
    examined_index = min(
        examined_pool,
        key=lambda index: (
            -identity_scores[index],
            prepared_gallery._subject_ids[index],
        ),
    )
    runner_scores = [
        identity_scores[index]
        for index in range(prepared_gallery.identity_count)
        if index != examined_index
    ]
    runner_up_score = max(runner_scores) if runner_scores else -1.0
    margin = float(identity_scores[examined_index] - runner_up_score)

    metadata = {
        "matched": False,
        "reason": reasons[examined_index],
        "subject_id": prepared_gallery._subject_ids[examined_index],
        "gallery_size": gallery_sizes[examined_index],
        "support_count": support_counts[examined_index],
        "best_reference_score": best_reference_scores[examined_index],
        "second_reference_score": second_reference_scores[examined_index],
        "centroid_score": float(all_scores[examined_index]),
        "runner_up_score": (
            float(runner_up_score) if runner_scores else None
        ),
        "margin": margin,
        "candidate_count": prepared_gallery.identity_count,
    }
    if not eligible_indexes:
        return None, identity_scores[examined_index], metadata
    if margin < safe_margin:
        metadata["reason"] = "ambiguous_margin"
        return None, identity_scores[examined_index], metadata

    metadata["matched"] = True
    metadata["reason"] = "matched"
    return (
        dict(prepared_gallery._identity_rows[examined_index]),
        identity_scores[examined_index],
        metadata,
    )
