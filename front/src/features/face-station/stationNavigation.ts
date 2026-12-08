import type { DashboardSection } from "./DashboardView";
import type { DashboardMatchGroup } from "./dashboardSummary";
import type { TabId } from "./types";

const fragments = {
  dashboard: "dashboard",
  "attendance-base": "base-asistencia",
  beverages: "bebidas",
  live: "operacion-en-vivo",
  duplicates: "revision-duplicados",
  matches: "partidos",
  nocturno: "nocturno-jornada-1",
  "age-review": "validar-edades",
} satisfies Record<TabId, string>;

const directoryModes = {
  "attendance-base": "unknown",
  "known-students": "students",
  "academy-students": "academy-students",
  "unrecognized-minors": "unrecognized-minors",
  "known-adults": "known-adults",
  "unrecognized-adults": "unrecognized-adults",
  collaborators: "collaborators",
  known: "known",
  children: "children",
  adults: "adults",
} as const;

type AttendanceSection = keyof typeof directoryModes;
export type AttendanceDirectoryMode = (typeof directoryModes)[AttendanceSection];
export const matchSummaryDetailLabels = {
  "en-horario": "Con evidencia",
  "sin-evidencia": "Sin evidencia suficiente",
  pendientes: "Pendientes",
  "fuera-de-horario": "Fuera de horario",
} as const;
export type MatchSummaryDetail = keyof typeof matchSummaryDetailLabels;
export type StationRoute =
  | { tab: "dashboard"; month?: string }
  | { tab: "matches"; month?: string; group?: DashboardMatchGroup; detail?: MatchSummaryDetail; academy?: true; day?: string }
  | { tab: "attendance-base"; section: AttendanceSection; month?: string }
  | { tab: "age-review"; day?: string; pending?: true }
  | { tab: "beverages" | "live" | "duplicates" | "nocturno" };

export function isStationMonth(month: string): boolean {
  return /^(?!0000|9999)\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

export function stationTabRoute(tab: TabId, dashboardMonth?: string): StationRoute {
  if (tab === "dashboard") return { tab, month: dashboardMonth };
  if (tab === "attendance-base") return { tab, section: "attendance-base" };
  return { tab };
}

export function stationDashboardRoute(section: DashboardSection, month: string): StationRoute {
  if (section === "matches") return { tab: section, month };
  if (section === "unregistered-matches" || section === "registered-matches") return { tab: "matches", month, group: section };
  if (section === "beverages") return { tab: section };
  return { tab: "attendance-base", section: section === "known-students" ? "academy-students" : section, month };
}

export function stationAttendanceRoute(mode: AttendanceDirectoryMode, month: string): StationRoute {
  const sections = Object.keys(directoryModes) as AttendanceSection[];
  const section = sections.find((key) => directoryModes[key] === mode) ?? "attendance-base";
  return { tab: "attendance-base", section, month };
}

export function attendanceDirectoryMode(route: StationRoute): AttendanceDirectoryMode {
  return route.tab === "attendance-base" ? directoryModes[route.section] : "unknown";
}

export function readStationRoute(hash: string): StationRoute {
  const [fragment, search] = hash.slice(1).split("?", 2);
  const params = new URLSearchParams(search);
  const requestedMonth = params.get("mes") ?? "";
  const month = isStationMonth(requestedMonth) ? requestedMonth : undefined;
  const dayParam = params.get("dia") ?? "";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(dayParam) && !Number.isNaN(Date.parse(dayParam)) ? dayParam : undefined;
  switch (fragment) {
    case fragments.dashboard: return { tab: "dashboard", month };
    case fragments.beverages: return { tab: "beverages" };
    case fragments.live: return { tab: "live" };
    case fragments.duplicates: return { tab: "duplicates" };
    case fragments.nocturno: return { tab: "nocturno" };
    case fragments["age-review"]: return { tab: "age-review", day, ...(params.get("filtro") === "por-validar" ? { pending: true } : {}) };
    case fragments.matches: {
      if (params.get("vista") === "academia-betis") return { tab: "matches", month, academy: true, ...(day ? { day } : {}) };
      const group = params.get("grupo");
      if (group === "fuera-de-horario") return { tab: "matches", month, group: "unregistered-matches" };
      if (group === "no-registrados") return { tab: "matches", month, group: "unregistered-matches" };
      if (group === "registrados") return { tab: "matches", month, group: "registered-matches" };
      const detail = params.get("detalle");
      if (detail === "ingreso-estimado") return { tab: "dashboard", month };
      if (detail && Object.hasOwn(matchSummaryDetailLabels, detail)) return { tab: "matches", month, detail: detail as MatchSummaryDetail };
      return { tab: "matches", month };
    }
    case fragments["attendance-base"]: {
      const list = params.get("lista");
      const section = list && Object.hasOwn(directoryModes, list) ? list as AttendanceSection : "attendance-base";
      return { tab: "attendance-base", section, month };
    }
    default: return { tab: "dashboard" };
  }
}

export function stationRouteHash(route: StationRoute): string {
  const params = new URLSearchParams();
  if ((route.tab === "age-review" || (route.tab === "matches" && route.academy)) && route.day) params.set("dia", route.day);
  if (route.tab === "age-review" && route.pending) params.set("filtro", "por-validar");
  if (route.tab === "attendance-base" && route.section !== "attendance-base") params.set("lista", route.section);
  if ("month" in route && route.month && isStationMonth(route.month)) params.set("mes", route.month);
  if (route.tab === "matches" && route.academy) params.set("vista", "academia-betis");
  else if (route.tab === "matches" && route.group) params.set("grupo", route.group === "unregistered-matches" ? "fuera-de-horario" : "registrados");
  else if (route.tab === "matches" && route.detail) params.set("detalle", route.detail);
  const query = params.toString();
  return route.tab === "dashboard" && !query ? "" : `#${fragments[route.tab]}${query ? `?${query}` : ""}`;
}
