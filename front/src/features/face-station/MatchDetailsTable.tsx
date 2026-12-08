import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { stationApi } from "./api";
import { compactNumber, currency, dateLabel } from "./format";
import { isOutsideMatch } from "./matchExpectedHours";
import { matchFeeForWindow } from "./matchRevenue";
import type { MatchParticipant, MatchWindow } from "./types";

const PREVIEW_LIMIT = 5;
const PHOTO_CHECK_BATCH = 4;
const PHOTO_CACHE_MS = 5 * 60_000;
const photoCache = new Map<number, { expires: number; preview: PhotoPreview }>();

type PhotoPreview = { count: number; cropIds: number[] };
type ParticipantPhoto = Pick<MatchParticipant, "best_crop_id" | "best_quality">;
type DayRow = { date: string; windows: MatchWindow[] };

const photoUrl = (cropId: number) => `/api/match-analysis/evidence/${cropId}`;

async function photoAvailable(cropId: number, signal: AbortSignal) {
  // The match record can outlive its crop. Check the actual evidence without downloading the image.
  const response = await fetch(photoUrl(cropId), { headers: { Range: "bytes=0-0" }, cache: "no-store", signal });
  if (response.status === 206 || response.status === 404 || response.status === 410) await response.arrayBuffer();
  else await response.body?.cancel();
  if (response.status === 404 || response.status === 410) return false;
  if (!response.ok) throw new Error("No se pudo consultar la foto");
  return response.headers.get("Content-Type")?.startsWith("image/") === true;
}

async function loadPhotoPreview(windowId: number, signal: AbortSignal): Promise<PhotoPreview> {
  const cached = photoCache.get(windowId);
  if (cached && cached.expires > Date.now()) return cached.preview;
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
  const { items } = await stationApi<{ items: ParticipantPhoto[] }>(`/api/match-analysis/windows/${windowId}/participants`, { signal: requestSignal });
  const ranked = [...(items || [])].sort((a, b) => (b.best_quality ?? 0) - (a.best_quality ?? 0));
  const ids = [...new Set(ranked.map((participant) => participant.best_crop_id).filter((id) => Number.isInteger(id) && id > 0))];
  const preview: PhotoPreview = { count: 0, cropIds: [] };
  for (let start = 0; start < ids.length; start += PHOTO_CHECK_BATCH) {
    const batch = ids.slice(start, start + PHOTO_CHECK_BATCH);
    const available = await Promise.all(batch.map((id) => photoAvailable(id, requestSignal)));
    for (const [index, exists] of available.entries()) {
      if (!exists) continue;
      preview.count += 1;
      if (preview.cropIds.length < PREVIEW_LIMIT) preview.cropIds.push(batch[index]);
    }
  }
  if (!signal.aborted) {
    photoCache.set(windowId, { expires: Date.now() + PHOTO_CACHE_MS, preview });
    if (photoCache.size > 256) {
      const oldest = photoCache.keys().next().value;
      if (oldest !== undefined) photoCache.delete(oldest);
    }
  }
  return preview;
}

function useVisibleMatchPhotos(windowKey: string) {
  const body = useRef<HTMLTableSectionElement>(null);
  const [previews, setPreviews] = useState<Record<number, PhotoPreview>>({});
  useEffect(() => {
    const targets = Array.from(body.current?.querySelectorAll("[data-match-photo-window]") || []);
    if (!targets.length) return;
    const controller = new AbortController();
    const windowId = (el: Element) => Number(el.getAttribute("data-match-photo-window"));
    const visible = new Set<number>();
    const requested = new Set<number>();
    let active = false;
    function loadNext() {
      if (active || controller.signal.aborted) return;
      const id = [...visible].find((candidate) => !requested.has(candidate));
      if (id === undefined) return;
      active = true;
      requested.add(id);
      void loadPhotoPreview(id, controller.signal).then((preview) => {
        if (!controller.signal.aborted) setPreviews((current) => ({ ...current, [id]: preview }));
      }).catch(() => { /* Leave the count unknown when the evidence cannot be checked. */ }).finally(() => {
        active = false;
        loadNext();
      });
    }
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = windowId(entry.target);
        if (entry.isIntersecting) visible.add(id);
        else visible.delete(id);
      }
      loadNext();
    }, { rootMargin: "96px 0px" });
    if (observer) targets.forEach((target) => observer.observe(target));
    else {
      targets.forEach((target) => visible.add(windowId(target)));
      loadNext();
    }
    return () => { observer?.disconnect(); controller.abort(); };
  }, [windowKey]);
  return { body, previews };
}

const canCheckPhotos = (window: MatchWindow) => window.id > 0 && window.participant_count > 0;

export function MatchDetailsTable({ title, rows, matchFee, showIncome, formatTime, scheduledStatus, onOpenWindow }: {
  title: string;
  rows: DayRow[];
  matchFee: number;
  showIncome: boolean;
  formatTime: (value: string) => string;
  scheduledStatus: (window: MatchWindow) => { label: string; className: string };
  onOpenWindow: (date: string, windowId?: number | null) => void;
}) {
  const windowKey = rows.flatMap(({ windows }) => windows.filter(canCheckPhotos).map(({ id }) => id)).join(",");
  const { body, previews } = useVisibleMatchPhotos(windowKey);
  const cell = "px-3 py-2 align-middle";
  return (
    <div className="station-scrollbar overflow-x-auto">
      <table aria-label={title} className="w-full min-w-[650px] text-left text-xs">
        <thead className="border-b border-zinc-200 bg-zinc-50 text-[10px] font-semibold text-zinc-600">
          <tr>
            <th scope="col" className={cell}>Día</th>
            <th scope="col" className={cell}>Hora</th>
            <th scope="col" className={cell}>Partido</th>
            <th scope="col" className={cell}>Jugadores</th>
            <th scope="col" className={cell}>Fotos</th>
            {showIncome && <th scope="col" className={cell}>Estimado</th>}
            <th scope="col" className={`${cell} text-right`}>Evidencia</th>
          </tr>
        </thead>
        <tbody ref={body} className="divide-y divide-zinc-100">
          {rows.flatMap(({ date, windows }) => windows.map((window) => {
            const outside = isOutsideMatch(window);
            const status = outside ? { label: "Fuera de horario", className: "border-red-200 bg-red-50 text-red-800" } : scheduledStatus(window);
            const day = dateLabel(date);
            const start = formatTime(window.scheduled_starts_at || window.starts_at);
            const end = formatTime(window.scheduled_ends_at || window.ends_at);
            const teams = [window.home_team, window.away_team].filter(Boolean).join(" vs ");
            const fee = showIncome ? matchFeeForWindow(window, matchFee) : null;
            const hasPhotoRecords = canCheckPhotos(window);
            const preview = hasPhotoRecords ? previews[window.id] : undefined;
            return (
              <tr key={`${date}:${window.id}`} data-match-photo-window={hasPhotoRecords ? window.id : undefined}
                className="cursor-pointer transition hover:bg-zinc-50 focus-within:bg-emerald-50/50" onClick={() => onOpenWindow(date, window.id)}>
                <td className={`${cell} w-px whitespace-nowrap`}>
                  <button type="button" title={`Abrir detalle de ${start}: ${outside ? "fuera de horario" : status.label}`} aria-label={`Ver detalle de ${day}, ${start}`}
                    className="rounded font-semibold text-zinc-900 hover:underline focus-visible:outline-2 focus-visible:outline-emerald-600"><time dateTime={date}>{dateLabel(date, { includeYear: false })}</time></button>
                </td>
                <td className={`${cell} w-px whitespace-nowrap tabular-nums`}>
                  <span className="block font-semibold text-zinc-800">{start}</span><span className="text-[10px] text-zinc-500">a {end}</span>
                  {window.window_type === "scheduled" && window.evidence_starts_at && window.evidence_ends_at && (
                    <span className="block text-[10px] text-zinc-500">
                      Cámara {formatTime(window.evidence_starts_at)}–{formatTime(window.evidence_ends_at)}
                    </span>
                  )}
                </td>
                <td className={cell}>
                  {(teams || window.tournament) && <span className="mb-1 block font-semibold text-zinc-800">{[teams, window.tournament].filter(Boolean).join(" · ")}</span>}
                  <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium ${status.className}`}>{status.label}</span>
                </td>
                <td className={`${cell} w-px whitespace-nowrap tabular-nums`}>
                  <strong className="block text-zinc-900">{compactNumber(window.participant_count)}</strong>
                  {window.participant_count > 0 && <span className="text-[10px] text-zinc-500">{compactNumber(window.known_count)} conocidos · {compactNumber(window.unknown_count)} desconocidos</span>}
                </td>
                <td className={`${cell} w-px text-center font-medium tabular-nums text-zinc-800`}>{hasPhotoRecords ? preview ? compactNumber(preview.count) : "—" : "0"}</td>
                {showIncome && <td className={`${cell} w-px whitespace-nowrap tabular-nums text-zinc-800`}>{fee === null ? "—" : currency(fee)}</td>}
                <td className={`${cell} w-px`}>
                  <div className="flex w-[172px] items-center justify-end gap-1">
                    {preview?.cropIds.map((id) => <img key={id} src={photoUrl(id)} alt="" loading="lazy" decoding="async"
                      className="size-7 shrink-0 rounded border border-zinc-200 bg-zinc-100 object-cover" onError={(event) => { event.currentTarget.hidden = true; }} />)}
                    {!preview?.cropIds.length && <span className="text-zinc-400">—</span>}
                    <ChevronRight className="ml-1 shrink-0 text-zinc-400" size={14} aria-hidden="true" />
                  </div>
                </td>
              </tr>
            );
          }))}
        </tbody>
      </table>
    </div>
  );
}
