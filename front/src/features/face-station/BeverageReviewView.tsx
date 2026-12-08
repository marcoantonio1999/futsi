import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Check, ChevronLeft, ChevronRight, RefreshCw, X } from "lucide-react";
import { Button, EmptyState, LoadingState, panelClass } from "./components";
import { beverageCalendarDay, beverageCameras, beverageEvidenceView, beverageGroupVerdict, beverageReportBase, beverageReviewStorage, collectBeverageEvents, loadBeverageDay, loadBeverageHistory, readBeverageVerdicts } from "./beverageReview";
import type { BeverageCamera, BeverageCandidate, BeverageDay, BeverageEvent, BeverageEvidence, BeverageHistory, BeverageReport, BeverageVerdict } from "./beverageReview";
import { dateLabel, dateTimeDateLabel } from "./format";
import { useInfiniteTrigger } from "./hooks";

const dayBatchSize = 4;
const imageBatchSize = 12;
const labelFor = { can: "Posible lata", bottle: "Posible botella", container: "Posible recipiente" };
const timeZone = "America/Mexico_City";
const clock = new Intl.DateTimeFormat("es-MX", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const number = new Intl.NumberFormat("es-MX");
const selectClass = "h-9 rounded-md border border-input bg-card px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

function captureDateTime(value: string) {
  return `${dateTimeDateLabel(value, { includeYear: false })} · ${clock.format(new Date(value))}`;
}

function EvidenceImage({ item, zoom, base, lazy = false }: { item: BeverageCandidate; zoom: boolean; base: string; lazy?: boolean }) {
  const [visible, setVisible] = useState(() => !lazy || !("IntersectionObserver" in window));
  const observe = useInfiniteTrigger(() => setVisible(true), !visible);
  const [x1, y1, x2, y2] = item.box;
  return (
    <div ref={lazy ? observe : undefined} className="h-full w-full">
      <svg className="block h-full w-full" viewBox={beverageEvidenceView(item, zoom).join(" ")} role="img" aria-label={`${labelFor[item.kind]} — ${beverageCameras[item.camera]}`}>
        {visible && <>
          <image href={`${base}frames/${item.file}`} width={item.width} height={item.height} preserveAspectRatio="none" />
          <rect x={x1} y={y1} width={x2 - x1} height={y2 - y1} fill="none" stroke="#fbbf24" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        </>}
      </svg>
    </div>
  );
}

function EvidenceDialog({ event, verdict, onClose, onReview }: { event: BeverageEvent; verdict?: BeverageVerdict; onClose: () => void; onReview: (verdict?: BeverageVerdict) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [captureIndex, setCaptureIndex] = useState(event.cover);
  const { item, base } = event.captures[captureIndex];
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  const finishReview = (value?: BeverageVerdict) => { ref.current?.close(); onReview(value); };
  return (
    <dialog ref={ref} aria-labelledby="beverage-evidence-title" onClose={onClose} className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-5xl overflow-y-auto rounded-xl border border-border bg-card text-foreground shadow-xl backdrop:bg-black/65">
      <header className="flex items-start justify-between gap-4 border-b border-border p-4 sm:px-6">
        <div>
          <h2 id="beverage-evidence-title" className="text-base font-semibold">{labelFor[item.kind]}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{beverageCameras[item.camera]} · {captureDateTime(item.captured_at)}</p>
        </div>
        <Button type="button" aria-label="Cerrar evidencia" onClick={() => ref.current?.close()}><X size={16} /></Button>
      </header>
      {event.captures.length > 1 && (
        <div className="flex items-center justify-center gap-2 border-b border-border px-4 py-2">
          <Button type="button" aria-label="Captura anterior" disabled={captureIndex === 0} onClick={() => setCaptureIndex(captureIndex - 1)}><ChevronLeft size={16} /></Button>
          <select aria-label="Captura de evidencia" className={`${selectClass} min-w-0`} value={captureIndex} onChange={(change) => setCaptureIndex(Number(change.target.value))}>
            {event.captures.map(({ item: shot }, index) => <option key={shot.id} value={index}>{index + 1} de {event.captures.length} · {captureDateTime(shot.captured_at)}</option>)}
          </select>
          <Button type="button" aria-label="Captura siguiente" disabled={captureIndex === event.captures.length - 1} onClick={() => setCaptureIndex(captureIndex + 1)}><ChevronRight size={16} /></Button>
        </div>
      )}
      <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] sm:p-6">
        <figure>
          <figcaption className="mb-2 text-xs font-medium">Foto completa</figcaption>
          <div className="aspect-video overflow-hidden rounded-lg bg-zinc-950"><EvidenceImage item={item} base={base} zoom={false} /></div>
        </figure>
        <figure>
          <figcaption className="mb-2 text-xs font-medium">Acercamiento</figcaption>
          <div className="aspect-square overflow-hidden rounded-lg bg-zinc-950"><EvidenceImage item={item} base={base} zoom /></div>
        </figure>
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-border p-4 sm:px-6">
        {verdict && <Button type="button" onClick={() => finishReview(undefined)}>Volver a revisión</Button>}
        <Button type="button" onClick={() => finishReview("dismissed")}><X size={14} /> Descartar</Button>
        <Button type="button" tone="primary" onClick={() => finishReview("confirmed")}><Check size={14} /> Confirmar recipiente</Button>
      </footer>
    </dialog>
  );
}

type DayResult = BeverageDay | { state: "error" };
type HistoryResult = { history: BeverageHistory; days: Array<{ day: string; result: DayResult }> };
type DayGroup = { day: string; evidence: BeverageEvent[]; note?: string };

const eventVerdict = (event: BeverageEvent, verdicts: Record<string, BeverageVerdict>) => beverageGroupVerdict(event.captures.map(({ item }) => item.id), verdicts);

function groupHistory({ history, days }: HistoryResult) {
  const groups = new Map<string, DayGroup>();
  const sources: Array<{ report: BeverageReport; base: string }> = [];
  const group = (day: string) => {
    if (!groups.has(day)) groups.set(day, { day, evidence: [] });
    return groups.get(day)!;
  };
  for (const { day, result } of days) {
    if (result.state === "ready") {
      sources.push(result);
      const { state, analyzed, captured } = result.report;
      if (state !== "completed") group(day).note = `${state === "analyzing" ? "En análisis" : "Análisis incompleto"} · ${number.format(analyzed)} de ${number.format(captured)} fotos`;
      else if (!result.report.items.length) group(day);
    } else if (result.state === "capture") {
      const { state, captured } = result.capture;
      group(day).note = state === "collecting" ? `Captura en curso · ${number.format(captured)} fotos`
        : captured ? `Pendiente de análisis · ${number.format(captured)} fotos` : "No se guardaron fotos";
    } else if (result.state === "error") group(day).note = "No se pudieron abrir las evidencias";
    if (day === history.legacyDay && history.legacy) {
      sources.push({ report: history.legacy, base: beverageReportBase() });
      if (!history.legacy.items.length) group(day);
    }
  }
  for (const evidence of collectBeverageEvents(...sources)) {
    group(beverageCalendarDay(new Date(evidence.captures[0].item.captured_at))).evidence.push(evidence);
  }
  return Array.from(groups.values()).sort((a, b) => b.day.localeCompare(a.day));
}

export function BeverageReviewView({ focused, onOpenEvidence, onCloseEvidence }: {
  focused: BeverageEvent | BeverageEvidence | null;
  onOpenEvidence: (evidence: BeverageEvent) => void;
  onCloseEvidence: () => void;
}) {
  const [loaded, setLoaded] = useState<HistoryResult>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [dayLimit, setDayLimit] = useState(dayBatchSize);
  const [evidenceLimit, setEvidenceLimit] = useState(imageBatchSize);
  const [camera, setCamera] = useState<BeverageCamera | "all">("all");
  const [filter, setFilter] = useState<BeverageVerdict | "pending" | "all">("all");
  const [verdicts, setVerdicts] = useState(readBeverageVerdicts);
  const [saveError, setSaveError] = useState(false);
  const cache = useRef<{ legacy?: BeverageReport | null; completed: Map<string, DayResult> }>({ completed: new Map() });

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    const { signal } = controller;
    const saved = cache.current;
    setLoading(true);
    const load = async () => {
      try {
        const history = await loadBeverageHistory(signal, saved.legacy);
        const days = await Promise.all(history.days.slice(0, dayLimit).map(async (day) => {
          const cached = saved.completed.get(day);
          if (cached) return { day, result: cached };
          if (!history.daily.has(day)) return { day, result: { state: "missing" } as const };
          try { return { day, result: await loadBeverageDay(day, signal) }; }
          catch { return { day, result: { state: "error" } as const }; }
        }));
        if (signal.aborted) return;
        saved.legacy = history.legacy;
        for (const { day, result } of days) {
          if (result.state === "ready" && result.report.state === "completed") saved.completed.set(day, result);
        }
        setLoaded({ history, days });
        setError(false);
      } catch {
        if (!signal.aborted) setError(true);
      } finally {
        if (!signal.aborted) {
          setLoading(false);
          timer = window.setTimeout(() => void load(), 30_000);
        }
      }
    };
    void load();
    return () => { controller.abort(); if (timer !== undefined) window.clearTimeout(timer); };
  }, [dayLimit, refresh]);

  function reload() {
    cache.current = { completed: new Map() };
    setRefresh((value) => value + 1);
  }

  const groups = useMemo(() => loaded ? groupHistory(loaded) : [], [loaded]);
  const filtered = camera !== "all" || filter !== "all";
  const matchingGroups = useMemo(() => filtered ? groups.map((group) => ({
    ...group,
    evidence: group.evidence.filter((event) => (camera === "all" || camera === event.captures[0].item.camera)
      && (filter === "all" || (eventVerdict(event, verdicts) ?? "pending") === filter)),
  })).filter((group) => group.evidence.length || group.note) : groups, [camera, filter, filtered, groups, verdicts]);
  const displayed: DayGroup[] = [];
  let remaining = evidenceLimit;
  for (const group of matchingGroups) {
    if (!remaining && group.evidence.length) break;
    if (group.evidence.length > remaining) {
      displayed.push({ ...group, evidence: group.evidence.slice(0, remaining) });
      break;
    }
    displayed.push(group);
    remaining -= group.evidence.length;
  }
  const hasMoreEvidence = matchingGroups.reduce((total, group) => total + group.evidence.length, 0) > evidenceLimit;
  const hasMoreDays = !!loaded && loaded.days.length < loaded.history.days.length;
  const requestingDays = !!loaded && loaded.days.length < Math.min(dayLimit, loaded.history.days.length);
  const sentinel = useInfiniteTrigger(() => {
    if (hasMoreEvidence) setEvidenceLimit(evidenceLimit + imageBatchSize);
    else if (hasMoreDays) setDayLimit(dayLimit + dayBatchSize);
  }, !loading && !requestingDays && !error && !focused && (hasMoreEvidence || hasMoreDays));
  const selected = focused && ("captures" in focused ? focused : { id: focused.item.id, captures: [focused], cover: 0 });
  const saveReview = (event: BeverageEvent, verdict?: BeverageVerdict) => {
    const next = { ...verdicts };
    for (const { item } of event.captures) {
      if (verdict) next[item.id] = verdict;
      else delete next[item.id];
    }
    try { window.localStorage.setItem(beverageReviewStorage, JSON.stringify(next)); setSaveError(false); }
    catch { setSaveError(true); }
    setVerdicts(next);
  };

  return (
    <section aria-labelledby="beverage-title" data-testid="beverage-review">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 id="beverage-title" className="text-xl font-semibold tracking-tight">Verificación de bebidas</h1>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Cámara" value={camera} onChange={(event) => { setCamera(event.target.value as typeof camera); setEvidenceLimit(imageBatchSize); }} className={selectClass}>
            <option value="all">Todas las cámaras</option>
            {Object.entries(beverageCameras).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
          </select>
          <select aria-label="Estado de revisión" value={filter} onChange={(event) => { setFilter(event.target.value as typeof filter); setEvidenceLimit(imageBatchSize); }} className={selectClass}>
            <option value="all">Todos los estados</option><option value="pending">Por revisar</option>
            <option value="confirmed">Confirmados</option><option value="dismissed">Descartados</option>
          </select>
          <Button type="button" disabled={loading} onClick={reload}><RefreshCw size={14} /> Actualizar</Button>
        </div>
      </header>
      {saveError && <p role="status" className="mb-3 text-xs text-amber-700">La revisión no se pudo guardar en este navegador.</p>}
      {!loaded && !error && <div className={panelClass}><LoadingState label="Cargando evidencias…" /></div>}
      {error && <div className={`${panelClass} mb-4`}><EmptyState title="No se pudo actualizar el historial" error action={<Button type="button" onClick={reload}>Reintentar</Button>} /></div>}
      {loaded && <div className="space-y-5" data-testid="beverage-candidates">
        {!displayed.length && !hasMoreDays && !loading && !error && <div className={panelClass}><EmptyState title={filtered ? "No hay coincidencias con estos filtros" : "Aún no hay evidencias de bebidas"} /></div>}
        {displayed.map(({ day, evidence, note }) => {
          return <section key={day} data-beverage-day={day} aria-labelledby={`beverage-day-${day}`}>
            <header className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border pb-2">
              <h2 id={`beverage-day-${day}`} className="text-sm font-semibold"><time dateTime={day}>{dateLabel(day)}</time></h2>
              {note && <p className="text-xs text-muted-foreground">{note}</p>}
              {!note && !evidence.length && <p className="text-xs text-muted-foreground">Sin coincidencias</p>}
            </header>
            {evidence.length > 0 && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {evidence.map((event) => {
                const { item, base } = event.captures[event.cover];
                const verdict = eventVerdict(event, verdicts);
                const first = new Date(event.captures[0].item.captured_at);
                const lastCaptureAt = event.captures[event.captures.length - 1].item.captured_at;
                const last = new Date(lastCaptureAt);
                const lastLabel = beverageCalendarDay(first) === beverageCalendarDay(last) ? clock.format(last) : captureDateTime(lastCaptureAt);
                const time = event.captures.length > 1 ? `${clock.format(first)}–${lastLabel}` : clock.format(first);
                return (
                  <article key={event.id} className={panelClass}>
                    <button className="block aspect-[16/9] w-full overflow-hidden bg-zinc-950 focus-visible:outline-2 focus-visible:outline-emerald-600" aria-label={`Ver evidencia: ${labelFor[item.kind]}, ${beverageCameras[item.camera]}`} type="button" onClick={() => onOpenEvidence(event)}><EvidenceImage item={item} base={base} zoom lazy /></button>
                    <div className="flex flex-wrap items-start justify-between gap-2 p-3">
                      <div>
                        <h3 className="text-sm font-semibold">{labelFor[item.kind]}</h3>
                        <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground"><Camera size={12} aria-hidden="true" /> {beverageCameras[item.camera]} · {time}{event.captures.length > 1 ? ` · ${number.format(event.captures.length)} capturas` : ""}</p>
                      </div>
                      <span className={`rounded-full px-2 py-1 text-[10px] font-medium ${verdict === "confirmed" ? "bg-emerald-50 text-emerald-800" : verdict === "dismissed" ? "bg-muted text-muted-foreground" : "bg-amber-50 text-amber-800"}`}>{verdict === "confirmed" ? "Confirmado" : verdict === "dismissed" ? "Descartado" : "Por revisar"}</span>
                    </div>
                  </article>
                );
              })}
            </div>}
          </section>;
        })}
        {(hasMoreEvidence || hasMoreDays) && (
          // Re-observe after each batch even if the next boundary is still in the viewport.
          <div key={`${evidenceLimit}:${dayLimit}`} ref={sentinel} className="h-px" data-testid="beverage-scroll-end" aria-hidden="true" />
        )}
        {(loading || requestingDays) && !error && <p className="py-2 text-center text-xs text-muted-foreground" role="status">Cargando evidencias…</p>}
      </div>}
      {selected && <EvidenceDialog key={selected.id} event={selected} verdict={eventVerdict(selected, verdicts)} onClose={onCloseEvidence} onReview={(value) => saveReview(selected, value)} />}
    </section>
  );
}
