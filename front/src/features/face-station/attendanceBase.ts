import type { AttendanceBaseRow } from "./types";

export type AttendanceDirectoryOrder = "attendance" | "recent" | "name";

export function attendanceCurrentMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City", year: "numeric", month: "2-digit",
  }).formatToParts(now);
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}`;
}

export function attendanceMonths(month: string, count: 1 | 6): string[] {
  if (!/^\d{4}-\d{2}$/.test(month) || ![1, 6].includes(count)) return [];
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5));
  if (year < 1 || year > 9998 || monthNumber < 1 || monthNumber > 12) return [];
  const end = year * 12 + monthNumber - 1;
  if (end - count + 1 < 12) return [];
  return Array.from({ length: count }, (_, index) => {
    const value = end - count + 1 + index;
    return `${String(Math.floor(value / 12)).padStart(4, "0")}-${String(value % 12 + 1).padStart(2, "0")}`;
  });
}

export function attendancePeriodLabel(month: string, count: 1 | 6 = 1) {
  const months = attendanceMonths(month, count);
  if (!months.length) return "Selecciona un mes";
  const format = (value: string) => new Intl.DateTimeFormat("es-MX", {
    timeZone: "UTC", month: "long", year: "numeric",
  }).format(new Date(`${value}-01T12:00:00Z`));
  return count === 1 ? format(month) : `${format(months[0])} — ${format(month)}`;
}

const normalizeName = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const names = new Intl.Collator("es-MX", { sensitivity: "base" });

export function pageAttendanceRows(rows: AttendanceBaseRow[], query: string, order: AttendanceDirectoryOrder, offset: number, limit: number) {
  const needle = normalizeName(query);
  const matches = rows.filter((row) => !needle || normalizeName(row.name).includes(needle));
  matches.sort((a, b) => {
    const byName = () => names.compare(a.name, b.name) || a.subject_key.localeCompare(b.subject_key);
    if (order === "name") return byName();
    const byDays = b.attendance_days - a.attendance_days;
    const byDate = b.last_date.localeCompare(a.last_date);
    return (order === "recent" ? byDate || byDays : byDays || byDate) || byName();
  });
  return { items: matches.slice(offset, offset + limit), total: matches.length };
}
