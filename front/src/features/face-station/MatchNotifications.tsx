import { memo, useEffect, useRef, useState } from "react";
import { Bell, ChevronRight } from "lucide-react";
import { stationApi, toQuery } from "./api";
import { dateLabel } from "./format";
import { useEscape } from "./hooks";
import { collectMatchNotifications, MATCH_NOTIFICATION_DAYS, matchNotificationTime } from "./matchNotificationFeed";
import type { MatchNotification } from "./matchNotificationFeed";
import type { MatchAnalysisResponse } from "./types";

const READ_STORAGE_KEY = "faceguard.match-notifications.read.v1";
const MAX_READ_KEYS = 100;

function readStoredKeys(): string[] {
  try {
    const keys: unknown = JSON.parse(window.localStorage.getItem(READ_STORAGE_KEY) || "[]");
    return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === "string").slice(-MAX_READ_KEYS) : [];
  } catch { return []; }
}

export const MatchNotifications = memo(function MatchNotifications({ completionKey, onOpenAlert }: {
  completionKey: string | null;
  onOpenAlert: (alert: MatchNotification) => void;
}) {
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<MatchNotification[]>([]);
  const [readKeys, setReadKeys] = useState(readStoredKeys);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const loadedAt = useRef(0);

  useEffect(() => {
    if (completionKey === null && !refresh) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let waitingForVisibility = false;
    let retries = 2;
    const load = async () => {
      if (controller.signal.aborted) return;
      if (document.hidden) { waitingForVisibility = true; return; }
      waitingForVisibility = false;
      setLoading(true);
      try {
        const payload = await stationApi<MatchAnalysisResponse>(`/api/match-analysis?${toQuery({ status: "outside", limit: MATCH_NOTIFICATION_DAYS })}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        loadedAt.current = Date.now();
        setAlerts(collectMatchNotifications(payload));
        setError(false);
        if (payload.analysis?.running && retries-- > 0) timer = window.setTimeout(load, 10_000);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    const resume = () => { if (!document.hidden && waitingForVisibility) void load(); };
    document.addEventListener("visibilitychange", resume);
    // Give the analysis a moment to start after FaceGuard completes the attendance batch.
    timer = window.setTimeout(load, 1_500);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [completionKey, refresh]);

  useEscape(() => { setOpen(false); button.current?.focus(); }, open);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  const seen = new Set(readKeys);
  const unread = alerts.filter((alert) => !seen.has(alert.key)).length;

  function markRead(keys: string[]) {
    const next = [...new Set([...readKeys, ...keys])].slice(-MAX_READ_KEYS);
    setReadKeys(next);
    try { window.localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(next)); } catch { /* Keep the session state. */ }
  }

  function toggle() {
    if (!open && !loading && (error || Date.now() - loadedAt.current > 30_000)) setRefresh((value) => value + 1);
    setOpen(!open);
  }

  return (
    <div ref={container} className="relative shrink-0">
      <button ref={button} type="button" data-testid="match-notifications-button" onClick={toggle} aria-expanded={open} aria-controls="match-notifications" aria-label={unread ? `Notificaciones: ${unread} sin leer` : "Notificaciones"} className={`relative flex h-9 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium ${open ? "border-border bg-muted text-foreground" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
        <Bell size={17} aria-hidden="true" /><span className="hidden sm:inline">Notificaciones</span>
        {unread ? <span className="absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white sm:static" aria-hidden="true">{unread}</span> : null}
      </button>
      {open ? (
        <section id="match-notifications" className="absolute right-0 top-full z-50 mt-2 w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-lg" aria-label="Notificaciones de partidos">
          <div className="flex items-start justify-between gap-2 border-b border-border px-3 py-3">
            <div><h2 className="text-sm font-semibold">Notificaciones</h2><p className="mt-0.5 text-xs text-muted-foreground">Después del cierre · últimos {MATCH_NOTIFICATION_DAYS} días</p></div>
            {unread ? <button type="button" className="shrink-0 rounded px-1 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50" onClick={() => markRead(alerts.map((alert) => alert.key))}>Marcar leídas</button> : null}
          </div>
          {error ? <div className="flex items-center justify-between gap-2 px-3 py-3 text-xs text-muted-foreground">No se pudieron actualizar las alertas.<button type="button" className="font-semibold text-emerald-700" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Reintentar</button></div> : null}
          {alerts.length ? (
            <ul className="station-scrollbar max-h-[min(50vh,22rem)] divide-y divide-border overflow-y-auto">
              {alerts.map((alert) => (
                <li key={alert.key}>
                  <button type="button" className={`flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted ${seen.has(alert.key) ? "" : "bg-red-50/60"}`} onClick={() => { markRead([alert.key]); setOpen(false); onOpenAlert(alert); }}>
                    <span className={`size-2 shrink-0 rounded-full ${seen.has(alert.key) ? "bg-zinc-300" : "bg-red-600"}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1"><strong className="block text-xs font-semibold">Posible partido fuera de horario</strong><span className="mt-0.5 block text-[11px] text-muted-foreground">{dateLabel(alert.day.analysis_date)} · {matchNotificationTime(alert.startTime)} · {alert.window.participant_count} personas</span></span>
                    <ChevronRight size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : !error ? <p className="px-3 py-5 text-xs text-muted-foreground" role="status">{loading || !loadedAt.current ? "Buscando alertas…" : "No hay alertas recientes."}</p> : null}
        </section>
      ) : null}
    </div>
  );
});
