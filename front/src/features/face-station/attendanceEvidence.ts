import { stationApi, toQuery } from "./api";
import type { CropEvidence, DetectionDetail, DetectionTarget } from "./types";

export function detectionDetailPath(target: DetectionTarget, cursor?: string) {
  const attendanceMode = target.scope === "month" && target.onePhotoPerDay;
  const query: Record<string, string | number> = { limit: attendanceMode ? 100 : 36 };
  if (target.scope === "month") {
    query.month = target.month;
    if (target.monthCount === 6) query.months = 6;
    if (target.onePhotoPerDay) query.attendance_only = 1;
  } else query.date = target.date;
  if (target.includeAllCrops && !attendanceMode) query.include_all = 1;
  if (cursor) query.cursor = cursor;
  return `/api/detections/${encodeURIComponent(target.kind)}/${encodeURIComponent(target.subjectKey)}?${toQuery(query)}`;
}

export function cropDate(crop: CropEvidence) {
  return crop.date || crop.seen_at.slice(0, 10);
}

export function attendancePhotosByDate(photos: CropEvidence[]) {
  const groups = new Map<string, CropEvidence[]>();
  for (const photo of photos) {
    const date = cropDate(photo);
    const group = groups.get(date) ?? [];
    group.push(photo);
    groups.set(date, group);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => Number(Boolean(b.quality_pass)) - Number(Boolean(a.quality_pass))
      || Number(b.quality || 0) - Number(a.quality || 0)
      || a.seen_at.localeCompare(b.seen_at)
      || a.id - b.id);
  }
  return groups;
}

export async function readDetectionDetail(target: DetectionTarget, signal: AbortSignal) {
  const detail = await stationApi<DetectionDetail>(detectionDetailPath(target), { signal });
  if (target.scope !== "month" || !target.onePhotoPerDay || detail.evidence_policy?.one_photo_per_day) return detail;

  // Older local services ignore attendance_only. Use their selected evidence
  // and fetch additional pages only for attendance dates still missing crops.
  const days = (detail.days || []).filter((day) => day.sessions > 0);
  const remaining = new Map(days.filter((day) => day.crops > 0).map((day) => [day.date, day.crops]));
  const photos: CropEvidence[] = [];
  const seen = new Set<number>();
  const absorbPage = (page: DetectionDetail) => {
    for (const photo of page.crops || []) {
      const date = cropDate(photo);
      const left = remaining.get(date);
      if (!left || seen.has(photo.id)) continue;
      seen.add(photo.id);
      if (photo.evidence_reason !== "manual_rejected") photos.push({ ...photo, date });
      if (left === 1) remaining.delete(date);
      else remaining.set(date, left - 1);
    }
  };
  absorbPage(detail);
  const cursors = new Set<string>();
  let cursor = detail.next_cursor;
  while (cursor && remaining.size && !cursors.has(cursor)) {
    cursors.add(cursor);
    const page = await stationApi<DetectionDetail>(detectionDetailPath(target, cursor), { signal });
    absorbPage(page);
    cursor = page.next_cursor;
  }
  return { ...detail, days, crops: photos, next_cursor: null };
}
