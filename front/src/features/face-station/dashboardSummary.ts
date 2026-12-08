import type { AttendanceBaseRow, DailyDashboard, MatchAnalysisResponse, MatchWindow, MonthlyAttendanceRow, MonthlyResponse } from "./types";
import { classifyMatchDays, isOutsideMatch } from "./matchExpectedHours";
import { countableMatchWindows, feeCents, isCountableMatchWindow, isFeeAmount, readMatchFee } from "./matchRevenue";

export const dashboardMatchLabels = {
  "unregistered-matches": "Detecciones fuera de horario",
  "registered-matches": "Partidos registrados con evidencia",
} as const;
export type DashboardMatchGroup = keyof typeof dashboardMatchLabels;

export interface StationDashboardSummary {
  month: string;
  knownStudents: number;
  confirmedMinors: number;
  collaborators: number;
  unregisteredMatches: number;
  registeredMatches: number;
  monthlyFee: number | null;
  matchFee: number | null;
}

type IncomeLine = { count: number | null; amount: number | null };

type ReadApi = <T>(path: string) => Promise<T>;
type AcademyMonthlyReport = { month: string; known: AttendanceBaseRow[]; confirmed_minors: AttendanceBaseRow[] };

export function loadAcademyAttendance(month: string, get: ReadApi) {
  return get<AcademyMonthlyReport>(`/api/academy/betis/monthly?month=${encodeURIComponent(month)}`);
}

type KnownAttendanceRole = "student" | "collaborator";
const PAGE_SIZE = 100;

function validateMonth(month: string) {
  if (!/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month) || Number(month.slice(0, 4)) > 9998) throw new Error("Selecciona un mes válido.");
}

function estimatedIncome(count: number | null, rate: number | null): IncomeLine {
  return { count, amount: count !== null && rate !== null ? feeCents(rate) * count / 100 : null };
}

export function calculateMonthlyExpectedIncome(summary: StationDashboardSummary | null) {
  const known = estimatedIncome(summary?.knownStudents ?? null, summary?.monthlyFee ?? null);
  const unknown = estimatedIncome(summary?.confirmedMinors ?? null, summary?.monthlyFee ?? null);
  const registered = estimatedIncome(summary?.registeredMatches ?? null, summary?.matchFee ?? null);
  return {
    known, unknown, registered,
    tuitionTotal: known.amount === null || unknown.amount === null ? null : (feeCents(known.amount) + feeCents(unknown.amount)) / 100,
  };
}

function knownRowsByRole(rows: MonthlyAttendanceRow[], role?: KnownAttendanceRole) {
  const people = new Map<string, MonthlyAttendanceRow>();
  for (const row of rows) {
    if (row.subject_kind === "known" && (role === undefined || row.person_type === role) && !people.has(row.subject_key)) {
      people.set(row.subject_key, row);
    }
  }
  return Array.from(people.values());
}

async function loadKnownAttendanceData(month: string, get: ReadApi) {
  const rows = new Map<string, MonthlyAttendanceRow>();
  let monthlyFee: number | null = null;
  let offset = 0;
  while (true) {
    const payload = await get<MonthlyResponse>(`/api/attendance/monthly?month=${encodeURIComponent(month)}&kind=known&limit=${PAGE_SIZE}&offset=${offset}`);
    const rate = payload.revenue_policy?.monthly_fee_amount;
    if (monthlyFee === null && isFeeAmount(rate)) monthlyFee = rate;
    for (const row of payload.items) {
      if (row.subject_kind === "known" && !rows.has(row.subject_key)) rows.set(row.subject_key, row);
    }
    offset += payload.items.length;
    if (!payload.items.length || offset >= payload.total) break;
  }
  return { rows: Array.from(rows.values()), monthlyFee };
}

export async function loadKnownAttendance(month: string, get: ReadApi) {
  return (await loadKnownAttendanceData(month, get)).rows;
}

export function knownAttendanceDirectoryRow(row: MonthlyAttendanceRow): AttendanceBaseRow {
  const { subject_key, name, attendance_days, first_date, last_date, detection_count } = row;
  return { subject_key, name, status: "known", attendance_days, first_date, last_date, detection_count };
}

export function mergeKnownAttendance(monthsNewestFirst: MonthlyAttendanceRow[][], role?: KnownAttendanceRole): AttendanceBaseRow[] {
  const people = new Map<string, AttendanceBaseRow>();
  for (const month of monthsNewestFirst) {
    for (const row of knownRowsByRole(month, role)) {
      const current = people.get(row.subject_key);
      if (current) {
        current.attendance_days += row.attendance_days;
        current.detection_count = (current.detection_count ?? 0) + row.detection_count;
        if (row.first_date < current.first_date) current.first_date = row.first_date;
        if (row.last_date > current.last_date) current.last_date = row.last_date;
      } else {
        people.set(row.subject_key, knownAttendanceDirectoryRow(row));
      }
    }
  }
  return Array.from(people.values());
}

export async function loadKnownDirectory(monthsNewestFirst: string[], get: ReadApi, role?: KnownAttendanceRole): Promise<AttendanceBaseRow[]> {
  const month = monthsNewestFirst[0];
  if (!month) return [];
  validateMonth(month);
  // The daily dashboard already exposes the complete active roster, including
  // registrations without a photo or attendance. Keep attendance-only loaders
  // separate because dashboard income depends on actual attendance.
  const roster = await get<DailyDashboard>(`/api/dashboard?date=${encodeURIComponent(month)}-01`);
  const monthly: MonthlyAttendanceRow[][] = [];
  for (const selected of monthsNewestFirst) monthly.push(await loadKnownAttendance(selected, get));
  const attendance = new Map(mergeKnownAttendance(monthly, role).map((row) => [row.subject_key, row]));
  const people = new Map<string, AttendanceBaseRow>();
  for (const person of roster.people) {
    if (role && person.person_type !== role) continue;
    const recorded = attendance.get(person.person_key);
    people.set(person.person_key, {
      subject_key: person.person_key, name: person.name, status: "known",
      attendance_days: recorded?.attendance_days ?? 0,
      detection_count: recorded?.detection_count ?? 0,
      first_date: recorded?.first_date ?? "",
      last_date: recorded?.last_date ?? "",
    });
  }
  return Array.from(people.values());
}

export function matchesDashboardGroup(window: MatchWindow, group: DashboardMatchGroup, minimumPeople: number) {
  if (!isCountableMatchWindow(window, minimumPeople)) return false;
  if (group === "unregistered-matches") return isOutsideMatch(window);
  return window.window_type === "scheduled";
}

async function loadDashboardMatchCounts(month: string, get: ReadApi) {
  const days = new Map<string, MatchAnalysisResponse["items"][number]>();
  let matchFee: number | null = null;
  let offset = 0;
  let minimumPeople = 10;
  while (true) {
    const payload = await get<MatchAnalysisResponse>(`/api/match-analysis?status=detected&limit=31&offset=${offset}`);
    matchFee ??= readMatchFee(payload.revenue_policy);
    minimumPeople = payload.analysis.minimum_unique_people;
    const monthDays = payload.items.filter((day) => day.analysis_date.startsWith(`${month}-`));
    // Older stations supply raw windows. Use the same display policy as Partidos
    // until the server starts returning windows classified with the saved hours.
    for (const day of payload.expected_hours ? monthDays : classifyMatchDays(monthDays)) days.set(day.analysis_date, day);
    offset += payload.items.length;
    const lastDate = payload.items.at(-1)?.analysis_date;
    // Days are newest first. Do not download older months once the selected one is covered.
    if (!payload.items.length || offset >= payload.total || (lastDate && lastDate < `${month}-01`)) break;
  }
  let unregisteredMatches = 0;
  let registeredMatches = 0;
  for (const day of days.values()) {
    if (day.status !== "complete") continue;
    for (const window of countableMatchWindows(day.windows, minimumPeople)) {
      if (matchesDashboardGroup(window, "unregistered-matches", minimumPeople)) unregisteredMatches++;
      if (matchesDashboardGroup(window, "registered-matches", minimumPeople)) registeredMatches++;
    }
  }
  return { unregisteredMatches, registeredMatches, matchFee };
}

export async function loadStationDashboard(month: string, get: ReadApi): Promise<StationDashboardSummary> {
  validateMonth(month);
  const [known, matches, academy] = await Promise.all([
    loadKnownAttendanceData(month, get),
    loadDashboardMatchCounts(month, get),
    loadAcademyAttendance(month, get),
  ]);
  return { month, monthlyFee: known.monthlyFee, knownStudents: academy.known.length,
    confirmedMinors: academy.confirmed_minors.length,
    collaborators: knownRowsByRole(known.rows, "collaborator").length, ...matches };
}
