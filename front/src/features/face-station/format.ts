export const todayLocal = () => new Date().toLocaleDateString("en-CA");
export const yesterdayLocal = () => {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return date.toLocaleDateString("en-CA");
};
export const currentMonth = () => todayLocal().slice(0, 7);

export function localTime(value?: string) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "—"
    : parsed.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function summaryDateFormats(timeZone: string) {
  const parts = { timeZone, weekday: "long", day: "numeric", month: "long" } as const;
  return {
    withYear: new Intl.DateTimeFormat("es-MX", { ...parts, year: "numeric" }),
    withoutYear: new Intl.DateTimeFormat("es-MX", parts),
  };
}

const calendarDateFormats = summaryDateFormats("UTC");
const stationDateFormats = summaryDateFormats("America/Mexico_City");

function formatSummaryDate(date: Date, formats: ReturnType<typeof summaryDateFormats>, includeYear: boolean) {
  const formatter = includeYear ? formats.withYear : formats.withoutYear;
  return formatter.format(date).replace(/,\s*/, " ");
}

export function dateLabel(value?: string, { includeYear = true } = {}) {
  if (!value) return "—";
  // A calendar date already identifies the local day; it should not shift with the browser's timezone.
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? value
    : formatSummaryDate(parsed, calendarDateFormats, includeYear);
}

export function monthLabel(value: string) {
  const parsed = new Date(`${value}-01T12:00:00`);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString("es-MX", { month: "long", year: "numeric" });
}

export function compactNumber(value: number | undefined) {
  return Number(value || 0).toLocaleString("es-MX");
}

export function currency(value: number | undefined) {
  return Number(value || 0).toLocaleString("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
  });
}

export function dateTimeDateLabel(value?: string, { includeYear = true } = {}) {
  if (!value) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return dateLabel(value, { includeYear });
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "—"
    : formatSummaryDate(parsed, stationDateFormats, includeYear);
}

export function fileSize(value: number | undefined) {
  const bytes = Math.max(0, Number(value || 0));
  if (bytes < 1024) return `${bytes.toFixed(0)} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export function identityTypeLabel(value?: string) {
  const labels: Record<string, string> = {
    player: "Jugador",
    student: "Alumno",
    coach: "Entrenador",
    staff: "Personal",
  };
  return labels[value || ""] || "Registro";
}

export function initials(name?: string) {
  return String(name || "?")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "?";
}

export function normalizeSearch(value?: string) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-MX")
    .trim();
}

export function stateLabel(value?: string) {
  const labels: Record<string, string> = {
    stopped: "Detenido",
    starting: "Iniciando",
    loading_model: "Cargando modelo",
    benchmarking: "Midiendo equipo",
    running: "Activo",
    error: "Error",
  };
  return labels[value || ""] || value || "Desconocido";
}
