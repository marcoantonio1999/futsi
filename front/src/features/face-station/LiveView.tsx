import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { HardDrive, Images, LoaderCircle, VideoOff } from "lucide-react";
import { Badge } from "../../components/ui/badge";
import { stationApi, toQuery } from "./api";
import { Button, EmptyState, MetricCard, SectionHeading, panelClass } from "./components";
import { compactNumber, dateLabel, fileSize, stateLabel, todayLocal, yesterdayLocal } from "./format";
import { useInfiniteTrigger } from "./hooks";
import type { CameraKey, CameraStatus, CropQueueResponse, QueuedCrop, StationStatus, ToastMessage } from "./types";

const CROP_BATCH_SIZE = 48;
const CAMERA_VIEWS: ReadonlyArray<{
  key: CameraKey;
  fallbackLabel: string;
}> = [
  { key: "primary", fallbackLabel: "ELP 1" },
  { key: "secondary", fallbackLabel: "Dahua" },
  { key: "tertiary", fallbackLabel: "ELP 2" },
];

export function LiveView({
  status,
  onNotify,
}: {
  status: StationStatus | null;
  onNotify: (text: string, tone?: ToastMessage["tone"]) => void;
}) {
  const queue = status?.crop_queue;
  const recorded = status?.recorded_pipeline;
  const recordedEnabled = Boolean(recorded?.enabled);
  const manual = queue?.manual;
  const automatic = queue?.automatic;
  const manualBusy = Boolean(manual?.requested || manual?.active);
  const automaticBusy = Boolean(automatic?.requested || automatic?.active);
  const batchBusy = manualBusy || automaticBusy;
  const manualCompleted = Number(manual?.processed || 0) + Number(manual?.discarded || 0) + Number(manual?.failed || 0);
  const automaticCompleted = Number(queue?.batch_processed || 0) + Number(queue?.batch_discarded || 0) + Number(queue?.batch_failed || 0);
  const batchCompleted = manualBusy ? manualCompleted : automaticCompleted;
  const batchInitial = manualBusy ? Number(manual?.initial_pending || 0) : Number(automatic?.initial_pending || 0);
  const persistence = status?.persistence;
  const originalFrames = persistence?.original_frames;
  const persistenceDrops = Number(persistence?.dropped || 0);
  const persistenceFailures = Number(persistence?.failed || 0);
  const originalFrameDrops = Number(originalFrames?.dropped || 0);
  const originalFaceDrops = Number(originalFrames?.dropped_faces || 0);
  const originalFrameFailures = Number(originalFrames?.failed || 0);
  const configuredCameras = CAMERA_VIEWS
    .map((definition) => ({ ...definition, camera: status?.cameras?.[definition.key] }));
  const cameraPipelines = configuredCameras
    .filter((entry): entry is typeof entry & { camera: CameraStatus } => Boolean(entry.camera?.capture_pipeline))
    .map(({ camera }) => ({ camera, pipeline: camera.capture_pipeline! }));
  const cameraPipelineErrors = cameraPipelines.reduce((total, { pipeline }) => total
    + Number(pipeline.decode_errors || 0)
    + Number(pipeline.jpeg_errors || 0), 0);
  const cameraWorkerFailures = cameraPipelines.filter(({ camera, pipeline }) => (
    status?.state === "running"
    && camera.connected
    && pipeline.pipeline_mode === "async_mjpeg"
    && (pipeline.receiver_alive === false || pipeline.decoder_alive === false)
  )).length;
  const hasPersistenceLoss = persistenceDrops > 0
    || persistenceFailures > 0
    || originalFrameDrops > 0
    || originalFaceDrops > 0
    || originalFrameFailures > 0
    || cameraPipelineErrors > 0
    || cameraWorkerFailures > 0;
  return (
    <div className="station-live-layout">
        <section className={`${panelClass} station-camera-panel`} aria-label="Cámaras">
          <div className="station-camera-grid">
            {configuredCameras.map(({ key, camera, fallbackLabel }) => (
              <CameraFeed
                key={key}
                kind={key}
                camera={camera}
                fallbackLabel={fallbackLabel}
                paused={batchBusy}
              />
            ))}
          </div>
        </section>

      <div className="station-live-content">
        <section className="station-live-metrics shrink-0" aria-label="Estado de la estación">
          <MetricCard
            label="Actividad"
            value={batchBusy ? "Preparando asistencia" : !status ? "Conectando" : recordedEnabled ? cameraPipelines.some(({ pipeline }) => pipeline.recording) ? "Grabaciones en curso" : "Esperando cámaras" : stateLabel(status.state)}
            detail={batchBusy ? `${compactNumber(batchCompleted)} de ${compactNumber(batchInitial)} fotos revisadas` : null}
            accent={batchBusy ? "amber" : "emerald"}
          />
          <MetricCard label="Cola de recortes" value={`${compactNumber(queue?.pending)} recortes`} detail={fileSize(queue?.active_bytes)} accent="amber" />
        </section>

        {persistence && hasPersistenceLoss ? (
          <section
            aria-live="polite"
            className="mb-3 flex shrink-0 items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/60 px-3 py-2.5 text-xs text-red-900"
            data-testid="persistence-health"
            role="alert"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <HardDrive className="mt-0.5 shrink-0 opacity-70" size={15} />
              <div className="min-w-0">
                <strong className="block text-xs font-medium">
                  Hay fotos que necesitan revisión
                </strong>
                <span className="mt-0.5 block text-[11px] leading-4 opacity-80">
                  Algunas fotos no se pudieron guardar. Las demás siguen disponibles.
                </span>
              </div>
            </div>
          </section>
        ) : null}

        <CropQueue status={status} onNotify={onNotify} />
      </div>
    </div>
  );
}

function CameraFeed({
  kind,
  camera,
  fallbackLabel,
  paused,
}: {
  kind: CameraKey;
  camera?: CameraStatus;
  fallbackLabel: string;
  paused?: boolean;
}) {
  const label = camera?.label || fallbackLabel;
  const pipeline = camera?.capture_pipeline;
  const asyncMjpeg = pipeline?.pipeline_mode === "async_mjpeg";
  const recordedSegments = pipeline?.pipeline_mode === "recorded_segments";
  const [previewVersion, setPreviewVersion] = useState(() => Date.now());
  useEffect(() => {
    if (!recordedSegments) return;
    const interval = window.setInterval(() => setPreviewVersion(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, [recordedSegments]);
  const livePreview = Boolean(pipeline?.live_preview_active);
  const recordingProgress = Math.max(0, Math.min(1, Number(pipeline?.segment_progress || 0)));
  const recordingDrive = pipeline?.current_storage_root?.match(/^([a-z]):[\\/]/i)?.[1]?.toUpperCase();
  const pipelineHealthy = recordedSegments
    ? pipeline?.receiver_alive !== false
    : !asyncMjpeg || (pipeline?.receiver_alive !== false && pipeline?.decoder_alive !== false);
  const cameraLive = Boolean(camera?.connected && pipelineHealthy);
  const previewSource = recordedSegments
    ? `/api/preview.jpg?camera=${kind}&v=${previewVersion}`
    : `/api/stream.mjpg?camera=${kind}`;
  return (
    <article className="station-camera-feed">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-1.5">
        <div className="min-w-0">
          <strong className="block truncate text-xs font-medium">{label}</strong>
        </div>
        <div className="flex shrink-0 items-center gap-2">
        {recordedSegments && recordingDrive ? <span className="whitespace-nowrap text-[10px] text-muted-foreground">Disco <span className="font-medium text-foreground">{recordingDrive}</span> <span className="ml-1 tabular-nums">{Math.round(recordingProgress * 100)}%</span></span> : null}
        <Badge variant={paused || !cameraLive ? "warning" : "success"}>
          <i className={`size-1.5 rounded-full ${paused || !cameraLive ? "bg-amber-500" : "bg-emerald-500"}`} /> {paused ? "En pausa" : !cameraLive ? "Sin señal" : recordedSegments ? pipeline?.recording ? "Grabando" : "En espera" : "En vivo"}
        </Badge>
        </div>
      </div>
      {recordedSegments ? (
        <div className="shrink-0 border-b border-border px-3 pb-1.5 text-muted-foreground" data-testid={`camera-recording-progress-${kind}`}>
          <div className="h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Grabación de ${label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(recordingProgress * 100)}>
            <div className="h-full rounded-full bg-emerald-600 transition-[width]" style={{ width: `${recordingProgress * 100}%` }} />
          </div>
        </div>
      ) : null}
      <div className="station-camera-video">
        <img className={!cameraLive && !paused ? "opacity-0" : ""} src={previewSource} alt={`${recordedSegments && !livePreview ? "Último frame analizado" : "Vista previa en vivo"} de la cámara ${label}`} data-testid={`camera-stream-${kind}`} />
        {!cameraLive && !paused ? <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-100 text-zinc-400"><VideoOff size={22} strokeWidth={1.5} /><span className="text-[11px] text-zinc-500">Esperando conexión</span></div> : null}
      </div>
      {camera?.last_error ? <p className="border-t border-red-900/50 bg-red-950/50 px-3 py-2 text-[9px] leading-4 text-red-200">{camera.last_error}</p> : null}
    </article>
  );
}

type QueueTimeRange = { from: string; to: string };
type QueueFilters = QueueTimeRange & { camera: CameraKey | "" };

function cropQueuePage(date: string, filters: QueueFilters | null, offset: number, limit: number, signal: AbortSignal) {
  return stationApi<CropQueueResponse>(`/api/crop-queue?${toQuery({
    date, status: "active", offset, limit,
    ...(filters?.from ? { time_from: filters.from } : {}),
    ...(filters?.to ? { time_to: filters.to } : {}),
    ...(filters?.camera ? { camera_key: filters.camera } : {}),
  })}`, { signal });
}

function matchingCrops(rows: QueuedCrop[], filters: QueueFilters) {
  return rows.filter((row) => {
    const minute = row.captured_at.slice(11, 16);
    return (!filters.from || minute >= filters.from) && (!filters.to || minute <= filters.to)
      && (!filters.camera || row.camera_key === filters.camera);
  });
}

async function legacyCropQueueRange(date: string, range: QueueTimeRange, total: number, signal: AbortSignal) {
  // Older stations still return the unfiltered queue, ordered by capture time.
  // Locate the time window without downloading all its preceding pages.
  async function boundary(hour: string, inclusive: boolean) {
    let start = 0;
    let end = total;
    while (start < end) {
      const middle = Math.floor((start + end) / 2);
      const page = await cropQueuePage(date, null, middle, 1, signal);
      const minute = page.items[0]?.captured_at.slice(11, 16);
      if (!minute || minute < hour || (inclusive && minute === hour)) {
        end = middle;
      } else {
        start = middle + 1;
      }
    }
    return start;
  }

  const [start, end] = await Promise.all([
    range.to ? boundary(range.to, true) : 0,
    range.from ? boundary(range.from, false) : total,
  ]);
  return { start, total: Math.max(0, end - start) };
}

async function legacyFilteredPage(date: string, filters: QueueFilters, start: number, total: number, offset: number, signal: AbortSignal) {
  let nextOffset = offset;
  while (nextOffset < total) {
    const limit = Math.min(filters.camera ? 100 : CROP_BATCH_SIZE, total - nextOffset);
    const page = await cropQueuePage(date, null, start + nextOffset, limit, signal);
    if (!page.items.length) break;
    nextOffset += page.items.length;
    const items = matchingCrops(page.items, filters);
    if (items.length) return { items, nextOffset };
  }
  return { items: [], nextOffset: total };
}

function CropQueue({ status, onNotify }: { status: StationStatus | null; onNotify: (text: string, tone?: ToastMessage["tone"]) => void }) {
  const [rows, setRows] = useState<QueuedCrop[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [camera, setCamera] = useState<CameraKey | "">("");
  const [filters, setFilters] = useState<QueueFilters | null>(null);
  const [rangeError, setRangeError] = useState("");
  const [total, setTotal] = useState(0);
  const [nextOffset, setNextOffset] = useState(0);
  const [legacyStart, setLegacyStart] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const queue = status?.crop_queue;
  const date = queue ? (Number(queue.today?.captured || 0) > 0 ? queue.date || todayLocal() : yesterdayLocal()) : "";
  const signature = filters ? "" : JSON.stringify([queue?.pending, queue?.processing, queue?.failed, queue?.active_bytes, queue?.oldest_at]);

  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    async function load() {
      try {
        const first = await cropQueuePage(date, filters, 0, CROP_BATCH_SIZE, controller.signal);
        const missingTimeFilter = (filters?.from || filters?.to) && !first.time_filter;
        const missingCameraFilter = filters?.camera && first.camera_key !== filters.camera;
        let legacyStart: number | null = null;
        let total = first.total;
        let page = { items: first.items, nextOffset: first.items.length || total };
        if (filters && (missingTimeFilter || missingCameraFilter)) {
          const rawTotal = first.time_filter || first.camera_key
            ? (await cropQueuePage(date, null, 0, 1, controller.signal)).total
            : first.total;
          const legacy = filters.from || filters.to
            ? await legacyCropQueueRange(date, filters, rawTotal, controller.signal)
            : { start: 0, total: rawTotal };
          legacyStart = legacy.start;
          total = legacy.total;
          page = await legacyFilteredPage(date, filters, legacyStart, total, 0, controller.signal);
        }
        if (controller.signal.aborted) return;
        setRows(page.items);
        setTotal(total);
        setNextOffset(page.nextOffset);
        setLegacyStart(legacyStart);
      } catch (error) {
        if (!controller.signal.aborted) onNotify(error instanceof Error ? error.message : "No se pudo leer la cola de recortes.", "error");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [date, signature, filters, onNotify]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (from && to && from > to) {
      setRangeError("La hora inicial debe ser anterior o igual a la hora final.");
      return;
    }
    setRangeError("");
    setRows([]);
    setTotal(0);
    setNextOffset(0);
    scrollRoot?.scrollTo({ top: 0 });
    const nextFilters = from || to || camera ? { from, to, camera } : null;
    if (nextFilters || filters) setFilters(nextFilters);
  }

  const hasMore = nextOffset < total;
  const loadMore = useCallback(async () => {
    const controller = controllerRef.current;
    if (loading || !hasMore || !controller || controller.signal.aborted) return;
    setLoading(true);
    try {
      let page: { items: QueuedCrop[]; nextOffset: number };
      if (filters && legacyStart !== null) {
        page = await legacyFilteredPage(date, filters, legacyStart, total, nextOffset, controller.signal);
      } else {
        const payload = await cropQueuePage(date, filters, nextOffset, CROP_BATCH_SIZE, controller.signal);
        if (controller.signal.aborted) return;
        page = { items: payload.items, nextOffset: payload.items.length ? nextOffset + payload.items.length : payload.total };
        setTotal(payload.total);
      }
      if (controller.signal.aborted) return;
      setRows((current) => {
        const ids = new Set(current.map((item) => item.id));
        return [...current, ...page.items.filter((item) => !ids.has(item.id))];
      });
      setNextOffset(page.nextOffset);
    } catch (error) {
      if (!controller.signal.aborted) onNotify(error instanceof Error ? error.message : "No se pudieron cargar más recortes.", "error");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [date, filters, hasMore, legacyStart, loading, nextOffset, onNotify, total]);
  const sentinelRef = useInfiniteTrigger(() => void loadMore(), hasMore && !loading, scrollRoot);
  const pagedCameraFilter = !!filters?.camera && legacyStart !== null;
  const resultCount = pagedCameraFilter ? rows.length : total;

  return (
    <section className={`${panelClass} station-crop-queue`} data-testid="crop-queue-panel">
      <SectionHeading
        title="Cola de recortes"
        description={`${dateLabel(date)} · ${compactNumber(resultCount)} fotos${pagedCameraFilter && hasMore ? " cargadas" : ""}`}
        action={(
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:max-w-[310px] sm:justify-end" aria-label="Resumen de la cola de recortes">
            {!pagedCameraFilter && <Badge variant="outline">{compactNumber(rows.length)} de {compactNumber(total)}</Badge>}
          </div>
        )}
      />
      <form className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-2" onSubmit={applyFilters}>
        <div className="grid gap-1 text-xs font-medium">
          <label htmlFor="crop-queue-camera">Cámara</label>
          <select id="crop-queue-camera" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={camera} onChange={(event) => setCamera(event.target.value as CameraKey | "")}>
            <option value="">Todas las cámaras</option>
            {CAMERA_VIEWS.map(({ key, fallbackLabel }) => <option key={key} value={key}>{status?.cameras?.[key]?.label || fallbackLabel}</option>)}
          </select>
        </div>
        <label className="grid gap-1 text-xs font-medium">Desde
          <input type="time" className="h-9 rounded-md border border-input bg-background px-2 text-sm tabular-nums" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label className="grid gap-1 text-xs font-medium">Hasta
          <input type="time" className="h-9 rounded-md border border-input bg-background px-2 text-sm tabular-nums" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <Button type="submit" disabled={!date || (!from && !to && !camera && !filters)}>Filtrar</Button>
        {(filters || from || to || camera) && <Button type="button" onClick={() => {
          setFrom("");
          setTo("");
          setCamera("");
          setRangeError("");
          if (filters) {
            setRows([]);
            setTotal(0);
            setNextOffset(0);
            setFilters(null);
            scrollRoot?.scrollTo({ top: 0 });
          }
        }}>Limpiar filtro</Button>}
        {rangeError && <span role="alert" className="w-full text-xs text-destructive">{rangeError}</span>}
      </form>
      <div ref={setScrollRoot} className="station-scrollbar min-h-0 flex-1 overflow-y-auto bg-muted/25 p-3" data-testid="recent-scroll">
        {!rows.length ? (loading
          ? <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><LoaderCircle size={16} className="text-emerald-600 motion-safe:animate-spin" /> Cargando recortes…</p>
          : <EmptyState title={filters?.camera ? "No hay recortes para esta selección" : filters ? "No hay recortes en ese horario" : "No hay recortes pendientes"} />) : (
          <div className="station-crop-grid">
            {rows.map((row, index) => {
              const captureTime = row.captured_at.slice(11, 19);
              return (
                <article key={row.id} className="group min-w-0 overflow-hidden rounded-md border border-border bg-card transition-colors hover:border-zinc-400" data-testid={`queued-crop-${row.id}`} title={`${row.camera_label || row.camera_key} · ${captureTime} · ${row.crop_width}×${row.crop_height} · ${fileSize(row.file_bytes)} · ${Math.round(Number(row.det_score || 0) * 100)}%`}>
                  <div className="relative aspect-square overflow-hidden bg-zinc-100">
                    <img className="size-full object-cover" src={`/api/crop-queue/${row.id}/image`} alt={`Recorte ${row.id}`} loading={index < 16 ? "eager" : "lazy"} decoding="async" />
                    {row.status === "processing" || row.status === "error" ? <span className={`absolute right-1 top-1 rounded px-1.5 py-0.5 text-[9px] font-medium text-white ${row.status === "error" ? "bg-red-700" : "bg-zinc-800"}`}>{row.status === "processing" ? "Revisando" : "Error"}</span> : null}
                  </div>
                  <div className="px-2 py-1.5">
                    <strong className="block truncate text-[10px] font-medium">{row.camera_label || row.camera_key}</strong>
                    <span className="block truncate text-[10px] tabular-nums text-muted-foreground">{captureTime}</span>
                  </div>
                </article>
              );
            })}
            {hasMore ? (
              <button ref={sentinelRef} className="col-span-full flex min-h-11 items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-300 bg-white text-[10px] font-semibold text-zinc-500 hover:border-emerald-300 hover:text-emerald-700" onClick={() => void loadMore()} type="button">
                <Images size={14} /> {loading ? "Cargando más recortes..." : "Desliza para cargar más recortes"}
              </button>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
