from __future__ import annotations

from collections.abc import Mapping, Sequence
from hashlib import sha256

import numpy as np


DUPLICATE_REVIEW_THRESHOLD = 0.60
DUPLICATE_REVIEW_BLOCK_SIZE = 512


def _normalized_matrix(values, name: str) -> np.ndarray:
    matrix = np.asarray(values, dtype=np.float32)
    if matrix.ndim != 2:
        raise ValueError(f"{name} debe ser una matriz bidimensional.")
    if not len(matrix):
        return matrix
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    valid = norms[:, 0] > 0
    normalized = np.zeros_like(matrix, dtype=np.float32)
    normalized[valid] = matrix[valid] / norms[valid]
    return normalized


def _cluster_id(subject_ids: Sequence[str]) -> str:
    digest = sha256("\n".join(sorted(subject_ids)).encode("utf-8")).hexdigest()
    return f"duplicate-cluster-{digest[:16]}"


def build_duplicate_review_clusters(
    identity_rows: Sequence[Mapping],
    reference_rows: Sequence[Mapping],
    reference_matrix,
    *,
    threshold: float = DUPLICATE_REVIEW_THRESHOLD,
    block_size: int = DUPLICATE_REVIEW_BLOCK_SIZE,
) -> dict:
    """Return connected review groups backed by direct reference matches.

    This function is deliberately read-only. A connected component is useful
    for navigation, but only the returned edges are direct facial evidence;
    callers must never treat transitive A-B-C membership as proof that A=C.
    """

    safe_threshold = float(threshold)
    if not 0.0 <= safe_threshold <= 1.0:
        raise ValueError("El umbral de duplicados debe estar entre 0 y 1.")
    safe_block_size = max(32, int(block_size))

    identities = {
        str(row.get("subject_id") or "").strip(): dict(row)
        for row in identity_rows
        if str(row.get("subject_id") or "").strip()
    }
    references = [dict(row) for row in reference_rows]
    matrix = _normalized_matrix(reference_matrix, "reference_matrix")
    if len(references) != len(matrix):
        raise ValueError(
            "reference_rows y reference_matrix deben tener la misma longitud."
        )

    valid_indexes = [
        index
        for index, row in enumerate(references)
        if str(row.get("subject_id") or "").strip() in identities
        and bool(np.linalg.norm(matrix[index]))
    ]
    if len(valid_indexes) != len(references):
        references = [references[index] for index in valid_indexes]
        matrix = matrix[valid_indexes]

    if not len(references):
        return {
            "threshold": safe_threshold,
            "identity_count": len(identities),
            "eligible_identity_count": 0,
            "reference_count": 0,
            "edge_count": 0,
            "cluster_count": 0,
            "identities_in_clusters": 0,
            "clusters": [],
        }

    owners = np.asarray(
        [str(row["subject_id"]) for row in references],
        dtype=object,
    )
    owner_reference_counts: dict[str, int] = {}
    for owner in owners:
        owner_reference_counts[str(owner)] = (
            owner_reference_counts.get(str(owner), 0) + 1
        )

    # Keep only the strongest direct reference pair for every identity pair.
    edges_by_pair: dict[tuple[str, str], dict] = {}
    for start in range(0, len(matrix), safe_block_size):
        stop = min(start + safe_block_size, len(matrix))
        scores = matrix[start:stop] @ matrix.T
        local_indexes, right_indexes = np.where(scores >= safe_threshold)
        for local_index, right_index in zip(local_indexes, right_indexes):
            left_index = start + int(local_index)
            right_index = int(right_index)
            if left_index >= right_index:
                continue
            left_owner = str(owners[left_index])
            right_owner = str(owners[right_index])
            if left_owner == right_owner:
                continue
            if left_owner < right_owner:
                pair = (left_owner, right_owner)
                first_index, second_index = left_index, right_index
            else:
                pair = (right_owner, left_owner)
                first_index, second_index = right_index, left_index
            similarity = float(scores[int(local_index), right_index])
            previous = edges_by_pair.get(pair)
            if previous and float(previous["similarity"]) >= similarity:
                continue
            first_reference = references[first_index]
            second_reference = references[second_index]
            edges_by_pair[pair] = {
                "left_subject_id": pair[0],
                "right_subject_id": pair[1],
                "similarity": round(similarity, 6),
                "left_reference_id": int(first_reference["reference_id"]),
                "right_reference_id": int(second_reference["reference_id"]),
                "left_quality": float(first_reference.get("quality") or 0.0),
                "right_quality": float(second_reference.get("quality") or 0.0),
                "left_captured_at": str(
                    first_reference.get("captured_at") or ""
                ),
                "right_captured_at": str(
                    second_reference.get("captured_at") or ""
                ),
            }

    if not edges_by_pair:
        return {
            "threshold": safe_threshold,
            "identity_count": len(identities),
            "eligible_identity_count": len(owner_reference_counts),
            "reference_count": len(references),
            "edge_count": 0,
            "cluster_count": 0,
            "identities_in_clusters": 0,
            "clusters": [],
        }

    parent = {subject_id: subject_id for subject_id in owner_reference_counts}

    def find(subject_id: str) -> str:
        while parent[subject_id] != subject_id:
            parent[subject_id] = parent[parent[subject_id]]
            subject_id = parent[subject_id]
        return subject_id

    def union(left: str, right: str) -> None:
        left_root = find(left)
        right_root = find(right)
        if left_root != right_root:
            parent[right_root] = left_root

    for left_subject_id, right_subject_id in edges_by_pair:
        union(left_subject_id, right_subject_id)

    members_by_root: dict[str, set[str]] = {}
    for left_subject_id, right_subject_id in edges_by_pair:
        root = find(left_subject_id)
        members_by_root.setdefault(root, set()).update(
            (left_subject_id, right_subject_id)
        )

    clusters = []
    for member_ids in members_by_root.values():
        member_edges = [
            edge
            for pair, edge in edges_by_pair.items()
            if pair[0] in member_ids and pair[1] in member_ids
        ]
        member_edges.sort(
            key=lambda edge: (
                float(edge["similarity"]),
                edge["left_subject_id"],
                edge["right_subject_id"],
            ),
            reverse=True,
        )
        strongest_by_subject = {subject_id: 0.0 for subject_id in member_ids}
        for edge in member_edges:
            similarity = float(edge["similarity"])
            for subject_id in (
                edge["left_subject_id"],
                edge["right_subject_id"],
            ):
                strongest_by_subject[subject_id] = max(
                    strongest_by_subject[subject_id],
                    similarity,
                )

        members = []
        for subject_id in member_ids:
            source = identities[subject_id]
            members.append(
                {
                    "subject_id": subject_id,
                    "temporary_name": str(
                        source.get("temporary_name") or subject_id
                    ),
                    "status": str(source.get("status") or ""),
                    "detection_count": int(
                        source.get("detection_count") or 0
                    ),
                    "reference_count": int(
                        owner_reference_counts.get(subject_id, 0)
                    ),
                    "best_quality": float(
                        source.get("best_quality") or 0.0
                    ),
                    "first_seen_at": str(
                        source.get("first_seen_at") or ""
                    ),
                    "last_seen_at": str(
                        source.get("last_seen_at") or ""
                    ),
                    "strongest_similarity": round(
                        strongest_by_subject[subject_id], 6
                    ),
                }
            )
        members.sort(
            key=lambda member: (
                float(member["strongest_similarity"]),
                int(member["reference_count"]),
                int(member["detection_count"]),
            ),
            reverse=True,
        )

        clusters.append(
            {
                "cluster_id": _cluster_id(sorted(member_ids)),
                "member_count": len(member_ids),
                "edge_count": len(member_edges),
                "strongest_similarity": float(
                    member_edges[0]["similarity"]
                ),
                "members": members,
                "evidence": member_edges,
            }
        )

    clusters.sort(
        key=lambda cluster: (
            float(cluster["strongest_similarity"]),
            int(cluster["member_count"]),
            int(cluster["edge_count"]),
        ),
        reverse=True,
    )
    return {
        "threshold": safe_threshold,
        "identity_count": len(identities),
        "eligible_identity_count": len(owner_reference_counts),
        "reference_count": len(references),
        "edge_count": len(edges_by_pair),
        "cluster_count": len(clusters),
        "identities_in_clusters": len(
            {
                member["subject_id"]
                for cluster in clusters
                for member in cluster["members"]
            }
        ),
        "clusters": clusters,
    }
