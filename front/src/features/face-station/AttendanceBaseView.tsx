import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, List, RefreshCw, Search, UserRound } from "lucide-react";
import { stationApi, toQuery } from "./api";
import { attendanceMonths, attendancePeriodLabel, pageAttendanceRows } from "./attendanceBase";
import type { AttendanceDirectoryOrder } from "./attendanceBase";
import { attendancePhotosByDate, readDetectionDetail } from "./attendanceEvidence";
import { Button, LoadingState, panelClass } from "./components";
import { knownAttendanceDirectoryRow, loadKnownAttendance, loadKnownDirectory, loadAcademyAttendance } from "./dashboardSummary";
import { loadManualAttendanceReview, loadReviewedUnknownRows } from "./attendanceVisualReview";
import { compactNumber, dateLabel } from "./format";
import { useDebouncedValue } from "./hooks";
import type { AttendanceDirectoryMode } from "./stationNavigation";
import type { AttendanceBaseResponse, AttendanceBaseRow, DetectionTarget } from "./types";

const PAGE_SIZE = 50;
const DIRECTORY_COLUMN_COUNT = 5;
const CACHE_TTL_MS = 60_000;
const pageCache = new Map<string, { loadedAt: number; data: AttendanceBaseResponse }>();
const directoryLabels = {
  unknown: "Desconocidos",
  known: "Conocidos",
  children: "Niños",
  students: "Niños conocidos",
  "academy-students": "Niños con asistencia en Betis",
  "unrecognized-minors": "Niños desconocidos",
  adults: "Adultos",
  "known-adults": "Adultos conocidos",
  "unrecognized-adults": "Adultos desconocidos",
  collaborators: "Colaboradores",
} satisfies Record<AttendanceDirectoryMode, string>;

function VisitDate({ date, reportMonth }: { date: string; reportMonth: string }) {
  return <td className="station-attendance-visit tabular-nums">{date
    ? <time dateTime={date}>{dateLabel(date, { includeYear: date.slice(0, 4) !== reportMonth.slice(0, 4) })}</time>
    : "—"}</td>;
}

export const AttendanceBaseView = memo(function AttendanceBaseView({ month, onMonthChange, mode = "unknown", onModeChange, onOpenDetail, evidenceRevision }: {
  month: string;
  onMonthChange: (month: string) => void;
  mode?: AttendanceDirectoryMode;
  onModeChange: (mode: AttendanceDirectoryMode, month: string) => void;
  onOpenDetail: (target: DetectionTarget) => void;
  evidenceRevision: number;
}) {
  const studentsOnly = mode === "students";
  const collaboratorsOnly = mode === "collaborators";
  const directoryRole = studentsOnly ? "student" : collaboratorsOnly ? "collaborator" : null;
  const unrecognizedMinorsOnly = mode === "unrecognized-minors";
  const knownAdultsOnly = mode === "known-adults";
  const mixedChildren = mode === "children";
  const academyStudents = mode === "academy-students";
  const academyDirectory = academyStudents || mixedChildren || unrecognizedMinorsOnly;
  const mixedAdults = mode === "adults";
  const adultsOnly = knownAdultsOnly || mixedAdults || mode === "unrecognized-adults";
  const singleMonthOnly = adultsOnly || academyDirectory;
  const localDirectory = mode !== "unknown";
  const [months, setMonths] = useState<1 | 6>(1);
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim());
  const [order, setOrder] = useState<AttendanceDirectoryOrder>("attendance");
  const filterKey = useMemo(() => JSON.stringify([month, months, query, order]), [month, months, query, order]);
  const [page, setPage] = useState({ filterKey: "", offset: 0 });
  const offset = page.filterKey === filterKey ? page.offset : 0;
  const [unknownPage, setUnknownPage] = useState<AttendanceBaseResponse | null>(null);
  const [localRows, setLocalRows] = useState<AttendanceBaseRow[] | null>(null);
  const [missingReview, setMissingReview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const listViewport = useRef<HTMLDivElement>(null);
  const validPeriod = attendanceMonths(month, months).length > 0;
  const data = useMemo(() => localDirectory
    ? localRows && pageAttendanceRows(localRows, query, order, offset, PAGE_SIZE)
    : unknownPage, [localDirectory, localRows, query, order, offset, unknownPage]);

  useEffect(() => {
    if (localDirectory) return;
    setError("");
    setUnknownPage(null);
    if (!validPeriod) { setLoading(false); return; }
    const key = JSON.stringify([filterKey, offset, evidenceRevision, refresh]);
    const cached = pageCache.get(key);
    if (cached && Date.now() - cached.loadedAt < CACHE_TTL_MS) {
      setUnknownPage(cached.data);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    stationApi<AttendanceBaseResponse>(`/api/attendance/base?${toQuery({ month, months, q: query, order, offset, limit: PAGE_SIZE })}`, { signal: controller.signal })
      .then((payload) => {
        if (controller.signal.aborted) return;
        pageCache.set(key, { loadedAt: Date.now(), data: payload });
        while (pageCache.size > 12) pageCache.delete(pageCache.keys().next().value!);
        setUnknownPage(payload);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "No se pudo cargar la asistencia.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [evidenceRevision, filterKey, month, months, offset, order, query, refresh, localDirectory, validPeriod]);

  useEffect(() => {
    if (!localDirectory) return;
    setError("");
    setLocalRows(null);
    setMissingReview(false);
    const period = attendanceMonths(month, months).reverse();
    if (!period.length) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    const read = <T,>(path: string) => stationApi<T>(path, { signal: controller.signal });
    const load = async (): Promise<{ rows: AttendanceBaseRow[]; missingReview?: boolean }> => {
      if (directoryRole || mode === "known") {
        return { rows: await loadKnownDirectory(period, read, directoryRole ?? undefined) };
      }
      if (academyDirectory) {
        const report = await loadAcademyAttendance(month, read);
        if (academyStudents) return { rows: report.known };
        if (unrecognizedMinorsOnly) return { rows: report.confirmed_minors };
        return { rows: [...report.known, ...report.confirmed_minors] };
      }
      const review = await loadManualAttendanceReview(month, controller.signal);
      if (!review || (adultsOnly && !review.adults)) return { rows: [], missingReview: true };
      const keys = knownAdultsOnly || mixedAdults ? new Set(review.adults?.known_subject_keys) : null;
      const [known, groups] = await Promise.all([
        keys?.size ? loadKnownAttendance(month, read) : [],
        knownAdultsOnly ? null : loadReviewedUnknownRows(review, read),
      ]);
      const registered = keys ? known.filter((row) => keys.has(row.subject_key)).map(knownAttendanceDirectoryRow) : [];
      return { rows: [...registered, ...(groups?.adults ?? [])] };
    };
    void load()
      .then((result) => {
        if (controller.signal.aborted) return;
        setLocalRows(result.rows);
        setMissingReview(result.missingReview ?? false);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "No se pudo cargar la asistencia.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [academyDirectory, academyStudents, adultsOnly, directoryRole, evidenceRevision, knownAdultsOnly, localDirectory, mixedAdults, mode, month, months, refresh, unrecognizedMinorsOnly]);

  useEffect(() => {
    const root = listViewport.current;
    if (!root || loading || error || !data?.items.length) return;

    // Keep the browser's usual lazy-loading lookahead from fetching an entire page of faces.
    const images = root.querySelectorAll<HTMLImageElement>("img[data-thumbnail]:not([src])");
    const controller = new AbortController();
    const load = async (image: HTMLImageElement) => {
      const { thumbnailSrc, thumbnailSubject } = image.dataset;
      if (thumbnailSrc) {
        image.src = thumbnailSrc;
      } else if (thumbnailSubject) {
        try {
          const detail = await readDetectionDetail({
            scope: "month", kind: "unknown", subjectKey: thumbnailSubject, month, monthCount: months, onePhotoPerDay: true,
          }, controller.signal);
          const byDate = attendancePhotosByDate(detail.crops);
          for (const day of detail.days ?? []) {
            const photo = byDate.get(day.date)?.[0];
            if (photo && !controller.signal.aborted && root.contains(image)) {
              image.src = `/api/crops/${photo.id}/image`;
              break;
            }
          }
        } catch {
          // Leave the placeholder when the period has no available evidence.
        }
      }
    };
    if (typeof IntersectionObserver === "undefined") {
      images.forEach((image) => void load(image));
      return () => controller.abort();
    }
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting || !root.contains(target)) continue;
        observer.unobserve(target);
        void load(target as HTMLImageElement);
      }
    }, { root, rootMargin: "32px 0px" });
    images.forEach((image) => observer.observe(image));
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [data, error, loading, month, months, evidenceRevision, refresh]);

  function reload() {
    if (!localDirectory) pageCache.clear();
    setRefresh((value) => value + 1);
  }

  const title = mode === "unknown" ? "Base asistencia" : unrecognizedMinorsOnly ? "Niños no reconocidos"
    : mode === "unrecognized-adults" ? "Adultos no reconocidos" : directoryLabels[mode];
  const description = collaboratorsOnly ? "Colaboradores registrados" : studentsOnly ? "Alumnos registrados" : mixedChildren ? "Asistencia por cámara en Academia Betis"
    : unrecognizedMinorsOnly ? "Menores validados en Academia Betis" : academyStudents ? "Alumnos detectados en Academia Betis" : adultsOnly ? "Adultos probables · revisión visual"
    : mode === "known" ? "Personas registradas" : "Personas no registradas";
  const empty = !validPeriod ? "Selecciona un mes válido."
    : missingReview ? "No hay revisión visual de este mes."
    : unrecognizedMinorsOnly ? "No hay menores validados con estos filtros."
    : adultsOnly ? "No hay adultos probables con estos filtros."
    : studentsOnly ? "No hay alumnos registrados con asistencia en este periodo."
    : mixedChildren ? "No hay niños con estos filtros."
    : collaboratorsOnly ? "No hay colaboradores con asistencia en este periodo que coincidan con la búsqueda."
    : mode === "known" ? "No hay personas registradas con estos filtros."
    : "No hay personas sin registrar con asistencia en este periodo.";

  return (
    <div data-testid="attendance-base-view">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-xs text-muted-foreground">{description} · {attendancePeriodLabel(month, months)}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-medium text-muted-foreground">Grupo
            <select aria-label="Grupo" className="mt-1 block h-9 rounded-md border border-input bg-card px-2.5 text-xs text-foreground" value={mode} onChange={(event) => onModeChange(event.target.value as AttendanceDirectoryMode, month)}>
              {Object.entries(directoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {!singleMonthOnly && <label className="text-xs font-medium text-muted-foreground">Periodo
            <select aria-label="Periodo" className="mt-1 block h-9 rounded-md border border-input bg-card px-2.5 text-xs text-foreground" value={months} onChange={(event) => setMonths(Number(event.target.value) as 1 | 6)}>
              <option value={1}>Un mes</option><option value={6}>Seis meses</option>
            </select>
          </label>}
          <label className="text-xs font-medium text-muted-foreground">{months === 6 ? "Hasta el mes" : "Mes"}
            <input className="mt-1 block h-9 rounded-md border border-input bg-card px-2.5 text-xs text-foreground" type="month" min="0001-06" max="9998-12" value={month} onChange={(event) => onMonthChange(event.target.value)} />
          </label>
          <Button disabled={loading || !validPeriod} onClick={reload} type="button" aria-label="Actualizar base de asistencia"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /><span className="hidden sm:inline">Actualizar</span></Button>
        </div>
      </header>

      <section className={`${panelClass} flex min-h-80 flex-col`} aria-label={description}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-3 py-2.5">
          <label className="relative block w-full sm:max-w-sm">
            <span className="sr-only">Buscar persona</span>
            <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-muted-foreground" />
            <input type="search" className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-xs" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder={collaboratorsOnly ? "Nombre del colaborador" : studentsOnly ? "Nombre del alumno" : (knownAdultsOnly || mode === "known") ? "Nombre" : "Nombre o número de desconocido"} />
          </label>
          <div className="flex items-center gap-3">
            <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground" aria-live="polite">{data ? `${compactNumber(data.total)} personas` : loading ? "Cargando…" : ""}</span>
            <label className="text-xs text-muted-foreground"><span className="sr-only">Ordenar por</span>
              <select aria-label="Ordenar por" className="h-9 rounded-md border border-input bg-card px-2 text-xs text-foreground" value={order} onChange={(event) => setOrder(event.target.value as AttendanceDirectoryOrder)}>
                <option value="attendance">Más asistencias</option><option value="recent">Más recientes</option><option value="name">Nombre</option>
              </select>
            </label>
          </div>
        </div>
        <div ref={listViewport} className="station-scrollbar max-h-[calc(100dvh-355px)] min-h-60 flex-1 overflow-auto">
          <table className="station-table station-attendance-list station-attendance-directory w-full min-w-[36rem] table-fixed border-collapse sm:min-w-[41rem]" aria-label="Base de asistencia" aria-busy={loading}>
            <colgroup>
              <col className="w-44 sm:w-64 lg:w-72" />
              <col className="w-[5.5rem]" />
              <col className="w-28" span={2} />
              <col />
            </colgroup>
            <thead className="sticky top-0 z-10">
              <tr>
                <th scope="col"><span className="flex items-center gap-1.5"><List size={13} aria-hidden="true" />Persona</span></th>
                <th scope="col" className="!text-center">Días asistidos</th>
                <th scope="col">Primera visita</th>
                <th scope="col">Última visita</th>
                <th scope="col">Comentarios</th>
              </tr>
            </thead>
            <tbody>
              {loading ? <tr><td colSpan={DIRECTORY_COLUMN_COUNT}><LoadingState label="Cargando asistencia…" /></td></tr> : error ? (
                <tr><td colSpan={DIRECTORY_COLUMN_COUNT} className="!py-8 text-center"><p role="alert" className="mb-3 text-xs text-red-700">{error}</p><Button type="button" onClick={reload}>Reintentar</Button></td></tr>
              ) : !data?.items.length ? <tr><td colSpan={DIRECTORY_COLUMN_COUNT} className="!py-12 text-center !text-muted-foreground">{empty}</td></tr> : data.items.map((row) => {
                const known = row.status === "known";
                const kind = known ? "known" : "unknown";
                return <tr key={`${kind}:${row.subject_key}`} className="cursor-pointer" onClick={() => onOpenDetail({ scope: "month", kind, subjectKey: row.subject_key, month, monthCount: months, onePhotoPerDay: true })}>
                  <td>
                    <button type="button" className="flex min-h-[30px] w-full items-center gap-1.5 text-left text-xs font-medium outline-none focus-visible:text-primary" aria-label={`Ver evidencia de ${row.name}`}>
                      <span className="relative grid size-7 shrink-0 place-items-center overflow-hidden rounded border border-border bg-muted text-muted-foreground" aria-hidden="true">
                        <UserRound size={12} />
                        <img
                          key={`${month}:${months}:${evidenceRevision}:${refresh}`}
                          className="absolute inset-0 size-full object-cover opacity-0"
                          data-thumbnail
                          data-thumbnail-src={known ? `/api/images/person/${encodeURIComponent(row.subject_key)}` : undefined}
                          data-thumbnail-subject={known ? undefined : row.subject_key}
                          alt="" width={28} height={28}
                          loading="lazy" decoding="async" fetchPriority="low"
                          onLoad={(event) => event.currentTarget.classList.remove("opacity-0")}
                          onError={known ? (event) => {
                            const image = event.currentTarget;
                            const fallback = `/api/images/presence/${encodeURIComponent(row.subject_key)}`;
                            if (image.getAttribute("src") !== fallback) image.src = fallback;
                          } : undefined}
                        />
                      </span>
                      <span className="min-w-0 truncate" title={row.name}>{row.name}</span>
                      {(mixedChildren || mixedAdults) && <small className="shrink-0 text-[10px] text-muted-foreground">{known ? "Conocido" : "Desconocido"}</small>}
                      <ChevronRight size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                    </button>
                  </td>
                  <td className="!text-center font-semibold tabular-nums">{compactNumber(row.attendance_days)}</td>
                  <VisitDate date={row.first_date} reportMonth={month} />
                  <VisitDate date={row.last_date} reportMonth={month} />
                  <td />
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
          <span className="tabular-nums">{data?.total ? `${compactNumber(offset + 1)}–${compactNumber(Math.min(offset + PAGE_SIZE, data.total))} de ${compactNumber(data.total)}` : "0 personas"}</span>
          <div className="flex gap-1.5">
            <Button type="button" disabled={loading || !data || offset === 0} onClick={() => setPage({ filterKey, offset: Math.max(0, offset - PAGE_SIZE) })} aria-label="Página anterior"><ChevronLeft size={14} />Anterior</Button>
            <Button type="button" disabled={loading || !data || offset + PAGE_SIZE >= data.total} onClick={() => setPage({ filterKey, offset: offset + PAGE_SIZE })} aria-label="Página siguiente">Siguiente<ChevronRight size={14} /></Button>
          </div>
        </footer>
      </section>
    </div>
  );
});
