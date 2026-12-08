"""Group recurring beverage candidates without changing their evidence or classification."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta
from itertools import groupby


MIN_OVERLAP = .70
MIN_FIRST_OVERLAP = .50
MAX_GAP = timedelta(minutes=2)
Box = tuple[float, float, float, float]


def box_area(box: Box) -> float:
    return (box[2] - box[0]) * (box[3] - box[1])


def box_iou(box: Box, reference: Box) -> float:
    x1, y1, x2, y2 = box
    left, top, right, bottom = reference
    common = max(0, min(x2, right) - max(x1, left)) * max(0, min(y2, bottom) - max(y1, top))
    union = box_area(box) + box_area(reference) - common
    return common / union if union > 0 else 0.0


@dataclass(frozen=True)
class Detection:
    id: str
    at: datetime
    box: Box


@dataclass
class Group:
    first: Detection
    last: Detection
    ids: list[str]


def group_beverage_candidates(items: list[dict]) -> list[list[str]]:
    """Use one-to-one matching per frame and anchor each track to its first box."""
    cameras: dict[str, list[Detection]] = defaultdict(list)
    for item in items:
        x1, y1, x2, y2 = item["box"]
        width, height = item["width"], item["height"]
        box = (x1 / width, y1 / height, x2 / width, y2 / height)
        cameras[item["camera"]].append(Detection(item["id"], datetime.fromisoformat(item["captured_at"]), box))

    groups: list[Group] = []
    for detections in cameras.values():
        detections.sort(key=lambda item: (item.at, item.id))
        active: list[Group] = []
        for at, frame_items in groupby(detections, key=lambda item: item.at):
            frame = list(frame_items)
            active = [group for group in active if at - group.last.at <= MAX_GAP]
            edges: list[tuple[float, int, int]] = []
            for group_index, group in enumerate(active):
                for item_index, item in enumerate(frame):
                    overlap = box_iou(group.last.box, item.box)
                    if overlap >= MIN_OVERLAP and box_iou(group.first.box, item.box) >= MIN_FIRST_OVERLAP:
                        edges.append((overlap, group_index, item_index))

            used_groups, used_items = set(), set()
            for _, group_index, item_index in sorted(edges, key=lambda edge: -edge[0]):
                if group_index in used_groups or item_index in used_items:
                    continue
                item = frame[item_index]
                group = active[group_index]
                group.last = item
                group.ids.append(item.id)
                used_groups.add(group_index)
                used_items.add(item_index)
            for item_index, item in enumerate(frame):
                if item_index not in used_items:
                    group = Group(item, item, [item.id])
                    active.append(group)
                    groups.append(group)

    return [group.ids for group in sorted(groups, key=lambda group: (group.first.at, group.first.id), reverse=True)]
