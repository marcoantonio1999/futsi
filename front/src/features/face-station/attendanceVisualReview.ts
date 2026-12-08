import type { AttendanceBaseResponse, AttendanceBaseRow } from "./types";

type ReadApi = <T>(path: string) => Promise<T>;

interface ManualAttendanceReview {
  version: 1;
  scope: "consolidated";
  month: string;
  reviewed_on: string;
  known_reviewed: number;
  unknown_reviewed: number;
  probable_subject_keys: string[];
  adults?: { known_subject_keys: string[]; unknown_subject_keys: string[] };
}

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const UNKNOWN_PAGE_SIZE = 100;

function fetchUnknownAttendancePage(month: string, get: ReadApi, offset: number, limit: number) {
  return get<AttendanceBaseResponse>(`/api/attendance/base?month=${encodeURIComponent(month)}&months=1&limit=${limit}&offset=${offset}`);
}

function subjectKeys(value: unknown, limit: number): value is string[] {
  return Array.isArray(value) && value.length <= limit && new Set(value).size === value.length
    && value.every((key) => typeof key === "string" && key.trim().length > 0 && key.length <= 180);
}

export function parseManualAttendanceReview(input: unknown, month: string): ManualAttendanceReview {
  const value = input as Partial<ManualAttendanceReview> | null;
  if (!value || value.version !== 1 || value.scope !== "consolidated" || value.month !== month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    || typeof value.reviewed_on !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.reviewed_on)
    || !isCount(value.known_reviewed) || !isCount(value.unknown_reviewed)
    || !subjectKeys(value.probable_subject_keys, value.unknown_reviewed)) {
    throw new Error("Revisión de asistencia no válida.");
  }
  if (value.adults !== undefined) {
    const minors = new Set(value.probable_subject_keys);
    if (!value.adults || !subjectKeys(value.adults.known_subject_keys, value.known_reviewed)
      || !subjectKeys(value.adults.unknown_subject_keys, value.unknown_reviewed - minors.size)
      || value.adults.unknown_subject_keys.some((key) => minors.has(key))) {
      throw new Error("Revisión de adultos no válida.");
    }
  }
  return value as ManualAttendanceReview;
}

export async function loadReviewedUnknownRows(review: ManualAttendanceReview, get: ReadApi, { includeAdults = true } = {}) {
  // The manual review stores subject keys only. Resolve them against the current
  // unregistered directory so linked, merged or excluded records do not appear.
  const remainingMinors = new Set(review.probable_subject_keys);
  const remainingAdults = new Set(includeAdults ? review.adults?.unknown_subject_keys : undefined);
  const minors: AttendanceBaseRow[] = [];
  const adults: AttendanceBaseRow[] | null = includeAdults && review.adults ? [] : null;
  let offset = 0;
  let total: number | null = null;
  while (remainingMinors.size || remainingAdults.size) {
    const page = await fetchUnknownAttendancePage(review.month, get, offset, UNKNOWN_PAGE_SIZE);
    if (total === null && isCount(page.total)) total = page.total;
    for (const row of page.items) {
      if (row.status !== "consolidated") continue;
      if (remainingMinors.delete(row.subject_key)) minors.push(row);
      else if (remainingAdults.delete(row.subject_key)) adults?.push(row);
    }
    offset += page.items.length;
    if (!page.items.length || offset >= page.total) break;
  }
  return { minors, adults, total };
}

export async function loadDashboardUnknownAttendance(month: string, review: ManualAttendanceReview | null, get: ReadApi) {
  const groups = review ? await loadReviewedUnknownRows(review, get, { includeAdults: false }) : null;
  // Reuse the monthly total from the first directory page whenever we reviewed children.
  const total = groups?.total ?? (await fetchUnknownAttendancePage(month, get, 0, 1)).total;
  if (!isCount(total)) throw new Error("No se pudo contar la asistencia sin registrar.");
  return { total, minors: groups?.minors.length ?? null };
}

export async function loadManualAttendanceReview(month: string, signal: AbortSignal) {
  const response = await fetch(`${import.meta.env.BASE_URL}attendance-review/${encodeURIComponent(month)}.json`, { cache: "no-store", signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("No se pudo cargar la revisión de asistencia.");
  return parseManualAttendanceReview(await response.json(), month);
}
