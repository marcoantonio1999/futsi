export const beverageCameras = { primary: "ELP 1", secondary: "Dahua", tertiary: "ELP 2" } as const;
export type BeverageCamera = keyof typeof beverageCameras;
export type BeverageVerdict = "confirmed" | "dismissed";
export const beverageReviewStorage = "faceguard.beverages.reviews.v1";

export type BeverageCandidate = {
  id: string;
  camera: BeverageCamera;
  captured_at: string;
  kind: "can" | "bottle" | "container";
  file: string;
  width: number;
  height: number;
  box: [number, number, number, number];
  score?: number;
};

export type BeverageReport = {
  version: 1;
  state: "completed" | "analyzing" | "incomplete" | "error";
  target: number;
  started_at: string;
  ended_at: string;
  analyzed: number;
  captured: number;
  items: BeverageCandidate[];
  groups?: string[][];
};

export type BeverageCapture = {
  date: string;
  state: "collecting" | "captured" | "stopped" | "storage_limit";
  captured: number;
};

export type BeverageDay =
  | { state: "ready"; report: BeverageReport; base: string }
  | { state: "capture"; capture: BeverageCapture }
  | { state: "missing" };

export type BeverageEvidence = { item: BeverageCandidate; base: string };
export type BeverageEvent = { id: string; captures: BeverageEvidence[]; cover: number };

export type BeverageHistory = {
  days: string[];
  daily: Set<string>;
  today: string;
  legacy: BeverageReport | null;
  legacyDay: string | null;
};

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const timestamp = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));
const candidateId = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{24}$/.test(value);
const groupIds = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0 && value.every(candidateId);

function candidate(value: unknown): value is BeverageCandidate {
  if (!record(value) || !candidateId(value.id)
    || typeof value.camera !== "string" || !Object.hasOwn(beverageCameras, value.camera)
    || !timestamp(value.captured_at) || !["can", "bottle", "container"].includes(String(value.kind))
    || typeof value.file !== "string" || !/^[a-f0-9]{24}\.jpg$/.test(value.file)
    || !integer(value.width) || !integer(value.height)
    || (value.score !== undefined && (typeof value.score !== "number" || !(value.score >= 0 && value.score <= 1)))
    || !Array.isArray(value.box) || value.box.length !== 4 || !value.box.every((point) => typeof point === "number" && Number.isFinite(point))) return false;
  const [x1, y1, x2, y2] = value.box;
  return x1 >= 0 && y1 >= 0 && x1 < x2 && y1 < y2 && x2 <= value.width && y2 <= value.height;
}

export function parseBeverageReport(value: unknown): BeverageReport {
  if (!record(value) || value.version !== 1
    || (value.state !== "completed" && value.state !== "analyzing" && value.state !== "incomplete" && value.state !== "error")
    || !integer(value.target) || !integer(value.analyzed) || !integer(value.captured) || value.analyzed > value.target || value.target > value.captured
    || (value.state === "completed" && value.analyzed !== value.target)
    || !timestamp(value.started_at) || !timestamp(value.ended_at) || Date.parse(value.started_at) > Date.parse(value.ended_at)
    || !Array.isArray(value.items) || !value.items.every(candidate) || new Set(value.items.map((item) => item.id)).size !== value.items.length) {
    throw new Error("Informe de bebidas inválido");
  }
  const items = value.items.filter(({ box: [x1, y1, x2, y2], width, height }) => (x2 - x1) * (y2 - y1) < .9 * width * height);
  let groups: string[][] | undefined;
  if (value.groups !== undefined) {
    if (!Array.isArray(value.groups) || !value.groups.every(groupIds)) throw new Error("Agrupamiento de bebidas inválido");
    const groupedIds = value.groups.flat();
    const reportIds = new Set(value.items.map(({ id }) => id));
    if (groupedIds.length !== reportIds.size || new Set(groupedIds).size !== reportIds.size || groupedIds.some((id) => !reportIds.has(id))) {
      throw new Error("Agrupamiento de bebidas inválido");
    }
    const kept = new Set(items.map(({ id }) => id));
    groups = value.groups.map((ids) => ids.filter((id) => kept.has(id))).filter((ids) => ids.length > 0);
  }
  return { version: 1, state: value.state, target: value.target, started_at: value.started_at, ended_at: value.ended_at, analyzed: value.analyzed, captured: value.captured, items, groups };
}

export function parseBeverageVerdicts(raw: string | null): Record<string, BeverageVerdict> {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (!record(value)) return {};
    const verdicts: Record<string, BeverageVerdict> = {};
    for (const [key, verdict] of Object.entries(value)) {
      if (/^[a-f0-9]{24}$/.test(key) && (verdict === "confirmed" || verdict === "dismissed")) verdicts[key] = verdict;
    }
    return verdicts;
  } catch {
    return {};
  }
}

export function readBeverageVerdicts(): Record<string, BeverageVerdict> {
  try { return parseBeverageVerdicts(window.localStorage.getItem(beverageReviewStorage)); }
  catch { return {}; }
}

const dateKey = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function shiftBeverageDay(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

const operationalDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function beverageDateParts(at: Date) {
  const parts = Object.fromEntries(operationalDate.formatToParts(at).map(({ type, value }) => [type, value]));
  return { day: `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`, afterMidnight: parts.hour === "00" && Number(parts.minute) < 30 };
}

export function beverageCalendarDay(at: Date) { return beverageDateParts(at).day; }

export function beverageBusinessDay(at: Date = new Date()) {
  const { day, afterMidnight } = beverageDateParts(at);
  return afterMidnight ? shiftBeverageDay(day, -1) : day;
}

export function beverageReportBase(day?: string) {
  if (day && !dateKey.test(day)) throw new Error("Fecha de bebidas inválida");
  return `${import.meta.env.BASE_URL}beverages/${day ? `daily/${day}/` : ""}`;
}

async function readPublished(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(path, { cache: "no-store", signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("No se pudo abrir el informe");
  return response.json();
}

export async function loadBeverageReport(signal: AbortSignal, day?: string): Promise<BeverageReport | null> {
  const data = await readPublished(`${beverageReportBase(day)}index.json`, signal);
  return data === null ? null : parseBeverageReport(data);
}

export async function loadBeverageDay(day: string, signal: AbortSignal): Promise<BeverageDay> {
  const base = beverageReportBase(day);
  const report = await loadBeverageReport(signal, day);
  if (report) return { state: "ready", report, base };
  const capture = await readPublished(`${base}capture.json`, signal);
  if (capture !== null) {
    if (!record(capture) || capture.version !== 1 || capture.date !== day
      || typeof capture.captured !== "number" || !Number.isSafeInteger(capture.captured) || capture.captured < 0
      || (capture.state !== "collecting" && capture.state !== "captured" && capture.state !== "stopped" && capture.state !== "storage_limit")) {
      throw new Error("Captura de bebidas inválida");
    }
    return { state: "capture", capture: { date: day, state: capture.state, captured: capture.captured } };
  }
  return { state: "missing" };
}

export function buildBeverageHistory(index: unknown, legacy: BeverageReport | null, today: string): BeverageHistory {
  if (index !== null && (!record(index) || index.version !== 1 || !Array.isArray(index.days)
    || !index.days.every((day) => typeof day === "string" && dateKey.test(day)))) throw new Error("Historial de bebidas inválido");
  const daily = new Set<string>(index === null ? [] : index.days as string[]);
  daily.add(today); // Capture may already be active before the nightly index is refreshed.
  daily.add(shiftBeverageDay(today, -1)); // Keep yesterday available across the 00:30 handover.
  const legacyDay = legacy ? beverageBusinessDay(new Date(legacy.started_at)) : null;
  const days = new Set(daily);
  if (legacyDay) days.add(legacyDay);
  return { days: Array.from(days).sort((a, b) => b.localeCompare(a)), daily, today, legacy, legacyDay };
}

export async function loadBeverageHistory(signal: AbortSignal, cachedLegacy?: BeverageReport | null): Promise<BeverageHistory> {
  const [index, legacy] = await Promise.all([
    readPublished(`${beverageReportBase()}daily/history.json`, signal),
    cachedLegacy !== undefined ? cachedLegacy : loadBeverageReport(signal),
  ]);
  return buildBeverageHistory(index, legacy, beverageBusinessDay());
}

export function collectBeverageEvidence(...sources: { report: BeverageReport; base: string }[]): BeverageEvidence[] {
  const unique = new Map<string, BeverageEvidence>();
  for (const { report, base } of sources) {
    for (const item of report.items) if (!unique.has(item.id)) unique.set(item.id, { item, base });
  }
  return Array.from(unique.values()).sort((a, b) => Date.parse(b.item.captured_at) - Date.parse(a.item.captured_at));
}

function reportGroups(report: BeverageReport) {
  return report.groups ?? report.items.map(({ id }) => [id]);
}

function mergeGroupIds(groups: string[][]) {
  const owner = new Map<string, Set<string>>();
  for (const ids of groups) {
    const combined = new Set(ids);
    for (const id of ids) {
      const previous = owner.get(id);
      if (previous) for (const member of previous) combined.add(member);
    }
    for (const member of combined) owner.set(member, combined);
  }
  return [...new Set(owner.values())].map((ids) => [...ids]);
}

export function collectBeverageEvents(...sources: { report: BeverageReport; base: string }[]): BeverageEvent[] {
  const evidence = new Map(collectBeverageEvidence(...sources).map((capture) => [capture.item.id, capture]));
  return mergeGroupIds(sources.flatMap(({ report }) => reportGroups(report))).flatMap((ids) => {
    const captures = ids.flatMap((id) => { const capture = evidence.get(id); return capture ? [capture] : []; })
      .sort((a, b) => Date.parse(a.item.captured_at) - Date.parse(b.item.captured_at) || a.item.id.localeCompare(b.item.id));
    if (!captures.length) return [];
    const middle = Math.floor(captures.length / 2);
    let cover = middle;
    for (const [index, { item }] of captures.entries()) {
      const current = captures[cover].item.score ?? -1;
      const score = item.score ?? -1;
      if (score > current || (score === current && Math.abs(index - middle) < Math.abs(cover - middle))) cover = index;
    }
    return [{ id: captures[0].item.id, captures, cover }];
  }).sort((a, b) => Date.parse(b.captures[0].item.captured_at) - Date.parse(a.captures[0].item.captured_at) || a.id.localeCompare(b.id));
}

export function beverageGroupVerdict(ids: string[], verdicts: Record<string, BeverageVerdict>): BeverageVerdict | undefined {
  let groupVerdict: BeverageVerdict | undefined;
  for (const id of ids) {
    const verdict = verdicts[id];
    if (!verdict) continue;
    if (groupVerdict && groupVerdict !== verdict) return undefined;
    groupVerdict = verdict;
  }
  return groupVerdict;
}

export function parseDailyBeverageGroups(value: unknown): string[][] {
  if (!record(value) || (value.version !== 1 && value.version !== 2) || !record(value.days)) throw new Error("Resumen de bebidas inválido");
  const groups: string[][] = [];
  for (const [day, entries] of Object.entries(value.days)) {
    if (!dateKey.test(day) || !Array.isArray(entries)) throw new Error("Resumen de bebidas inválido");
    if (value.version === 1 && entries.every(candidateId)) groups.push(...entries.map((id) => [id]));
    else if (value.version === 2 && entries.every(groupIds)) groups.push(...entries);
    else throw new Error("Resumen de bebidas inválido");
  }
  return mergeGroupIds(groups);
}

export async function loadDailyBeverageGroups(month: string, signal: AbortSignal): Promise<string[][] | null> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Mes de bebidas inválido");
  const data = await readPublished(`${beverageReportBase()}daily/months/${month}.json`, signal);
  return data === null ? null : parseDailyBeverageGroups(data);
}

const reportMonth = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Mexico_City", year: "numeric", month: "2-digit",
});

function beverageMonth(timestamp: string) {
  const parts = reportMonth.formatToParts(new Date(timestamp));
  return `${parts.find((part) => part.type === "year")!.value.padStart(4, "0")}-${parts.find((part) => part.type === "month")!.value}`;
}

export function summarizeBeverageReview(report: BeverageReport | null, month: string, verdicts: Record<string, BeverageVerdict>, dailyGroups: string[][] | null = null) {
  const covered = report && month >= beverageMonth(report.started_at) && month <= beverageMonth(report.ended_at);
  if (!covered && dailyGroups === null) return null;
  const summary = { pending: 0, confirmed: 0, dismissed: 0 };
  const groups = [...(dailyGroups ?? [])];
  if (covered) {
    const byId = new Map(report.items.map((item) => [item.id, item]));
    for (const ids of reportGroups(report)) {
      const first = byId.get(ids[0]);
      if (first && beverageMonth(first.captured_at) === month) groups.push(ids);
    }
  }
  for (const ids of mergeGroupIds(groups)) summary[beverageGroupVerdict(ids, verdicts) ?? "pending"]++;
  return summary;
}

export function beverageEvidenceView(item: BeverageCandidate, zoom: boolean): [number, number, number, number] {
  if (!zoom) return [0, 0, item.width, item.height];
  const [x1, y1, x2, y2] = item.box;
  const pad = Math.max(10, (x2 - x1) * .55, (y2 - y1) * .28);
  const left = Math.max(0, x1 - pad);
  const top = Math.max(0, y1 - pad);
  return [left, top, Math.min(item.width, x2 + pad) - left, Math.min(item.height, y2 + pad) - top];
}
