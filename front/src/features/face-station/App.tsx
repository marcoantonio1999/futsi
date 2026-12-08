import { useCallback, useEffect, useRef, useState } from "react";
import { ClipboardCheck, CupSoda, GitMerge, LayoutDashboard, List, Moon, Radio, Trophy, WifiOff } from "lucide-react";
import logoUrl from "../../../../face_station/app/static/logo-futsi.png";
import { stationApi } from "./api";
import { AttendanceBaseView } from "./AttendanceBaseView";
import { AgeReviewView } from "./AgeReviewView";
import { BetisAcademyView } from "./BetisAcademyView";
import { attendanceCurrentMonth } from "./attendanceBase";
import { BeverageReviewView } from "./BeverageReviewView";
import type { BeverageEvent, BeverageEvidence } from "./beverageReview";
import { DashboardView } from "./DashboardView";
import type { DashboardSection } from "./DashboardView";
import { DetectionModal } from "./DetectionModal";
import { DuplicateReviewView } from "./DuplicateReviewView";
import { LiveView } from "./LiveView";
import { MatchAnalysisView, MatchDayTimelineDialog } from "./MatchAnalysisView";
import { MatchNotifications } from "./MatchNotifications";
import { NocturnoReviewView } from "./NocturnoReviewView";
import type { MatchNotification } from "./matchNotificationFeed";
import { attendanceDirectoryMode, isStationMonth, readStationRoute, stationAttendanceRoute, stationDashboardRoute, stationRouteHash, stationTabRoute } from "./stationNavigation";
import type { AttendanceDirectoryMode, StationRoute } from "./stationNavigation";
import type { DetectionTarget, StationStatus, TabId, ToastMessage } from "./types";

const tabs: Array<{ id: TabId; label: string; icon: typeof Radio; dev?: boolean }> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "attendance-base", label: "Base asistencia", icon: List },
  { id: "beverages", label: "Bebidas", icon: CupSoda },
  { id: "live", label: "Operación en vivo", icon: Radio, dev: true },
  { id: "duplicates", label: "Revisión duplicados", icon: GitMerge, dev: true },
  { id: "matches", label: "Partidos", icon: Trophy },
  { id: "nocturno", label: "Nocturno · Prueba", icon: Moon, dev: true },
  { id: "age-review", label: "Validar edades", icon: ClipboardCheck, dev: true },
];

const isDevTab = (tab: TabId) => tabs.some((item) => item.id === tab && item.dev);

type EvidenceOverlay = { kind: "beverage"; evidence: BeverageEvent | BeverageEvidence } | { kind: "detection"; target: DetectionTarget };

function browserOverlay(tab: TabId): EvidenceOverlay | null {
  // Evidence is kept in the history entry, not in shareable URLs.
  const overlay = window.history.state?.faceGuardEvidence as EvidenceOverlay | undefined;
  if (tab === "beverages" && overlay?.kind === "beverage") return overlay;
  if ((tab === "attendance-base" || tab === "duplicates") && overlay?.kind === "detection") return overlay;
  return null;
}

export default function FaceStationApp() {
  const [route, setRoute] = useState(() => readStationRoute(window.location.hash));
  const activeTab = route.tab;
  const [devMode, setDevMode] = useState(() => activeTab !== "duplicates" && isDevTab(activeTab));
  const lastDashboardMonth = useRef(activeTab === "dashboard" ? route.month : undefined);
  const [overlay, setOverlay] = useState(() => browserOverlay(activeTab));
  const closingOverlay = useRef(false);
  const [status, setStatus] = useState<StationStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [matchAlert, setMatchAlert] = useState<MatchNotification | null>(null);
  const [matchHoursRevision, setMatchHoursRevision] = useState(0);
  const [evidenceRevision, setEvidenceRevision] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const statusRequestActive = useRef(false);
  const matchCompletionKey = status ? `${status.crop_queue?.automatic?.completed_date ?? ""}:${status.crop_queue?.manual?.finished_at ?? ""}:${matchHoursRevision}` : null;
  const closeMatchAlert = useCallback(() => setMatchAlert(null), []);

  const showRoute = useCallback((next: StationRoute) => {
    if (next.tab === "dashboard") lastDashboardMonth.current = next.month;
    if (next.tab !== "duplicates" && isDevTab(next.tab)) setDevMode(true);
    setRoute((previous) => stationRouteHash(previous) === stationRouteHash(next) ? previous : next);
  }, []);
  useEffect(() => {
    function restoreRoute() {
      const next = readStationRoute(window.location.hash);
      showRoute(next);
      closingOverlay.current = false;
      setOverlay(browserOverlay(next.tab));
      setMatchAlert(null);
    }
    window.addEventListener("popstate", restoreRoute);
    window.addEventListener("hashchange", restoreRoute);
    return () => {
      window.removeEventListener("popstate", restoreRoute);
      window.removeEventListener("hashchange", restoreRoute);
    };
  }, [showRoute]);

  const navigate = useCallback((next: StationRoute) => {
    const hash = stationRouteHash(next);
    if (hash === stationRouteHash(readStationRoute(window.location.hash))) return;
    window.history.pushState(null, "", window.location.pathname + window.location.search + hash);
    showRoute(next);
    setOverlay(null);
    window.scrollTo(0, 0);
  }, [showRoute]);
  useEffect(() => {
    if (activeTab !== "duplicates" || devMode) return;
    const next = stationTabRoute("dashboard", lastDashboardMonth.current);
    window.history.replaceState(null, "", window.location.pathname + window.location.search + stationRouteHash(next));
    showRoute(next);
    setOverlay(null);
  }, [activeTab, devMode, showRoute]);
  const openTab = useCallback((tab: TabId) => {
    const current = readStationRoute(window.location.hash);
    if (tab === "matches" && current.tab === "matches" && (current.group || current.detail || current.academy)) {
      navigate({ tab, month: current.month });
      return;
    }
    if (current.tab === tab && (current.tab !== "attendance-base" || current.section === "attendance-base")) return;
    navigate(stationTabRoute(tab, lastDashboardMonth.current));
  }, [navigate]);
  const openDashboardSection = useCallback((section: DashboardSection, month: string) => {
    navigate(stationDashboardRoute(section, month));
  }, [navigate]);
  const changeAttendanceList = useCallback((mode: AttendanceDirectoryMode, month: string) => {
    navigate(stationAttendanceRoute(mode, month));
  }, [navigate]);
  const rememberMonth = useCallback((month: string) => {
    if (!isStationMonth(month)) return;
    const current = readStationRoute(window.location.hash);
    if (!(current.tab === "dashboard" || current.tab === "matches" || current.tab === "attendance-base") || current.month === month) return;
    const next = { ...current, month };
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + stationRouteHash(next));
    showRoute(next);
  }, [showRoute]);
  const directoryMode = attendanceDirectoryMode(route);

  const openEvidence = useCallback((entry: EvidenceOverlay) => {
    closingOverlay.current = false;
    window.history.pushState({ faceGuardEvidence: entry }, "");
    setOverlay(entry);
  }, []);
  const openDetection = useCallback((target: DetectionTarget) => openEvidence({ kind: "detection", target }), [openEvidence]);
  const openBeverage = useCallback((evidence: BeverageEvent) => openEvidence({ kind: "beverage", evidence }), [openEvidence]);
  const closeEvidence = useCallback(() => {
    if (closingOverlay.current || !window.history.state?.faceGuardEvidence) return;
    closingOverlay.current = true;
    window.history.back();
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage["tone"] = "success") => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  const loadStatus = useCallback(async () => {
    if (statusRequestActive.current) return;
    statusRequestActive.current = true;
    try {
      const nextStatus = await stationApi<StationStatus>("/api/status");
      setStatus(nextStatus);
      setStatusError("");
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : "No se pudo leer la estación.");
    } finally {
      statusRequestActive.current = false;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      await loadStatus();
      if (!cancelled) timer = window.setTimeout(() => void poll(), 1500);
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [loadStatus]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <div className={`station-shell text-foreground ${activeTab === "live" ? "station-shell-live" : activeTab === "dashboard" ? "station-shell-dashboard" : ""}`}>
      <header className="shrink-0 border-b border-border bg-card">
        <div className="mx-auto flex min-h-16 max-w-[1680px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 shrink-0 items-center border-r border-border pr-4">
              <img className="h-8 w-16 object-contain" src={logoUrl} alt="Futsi" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight">Futsi Asistencia</p>
              <p className="truncate text-[11px] text-muted-foreground">{status?.site_name || "Estación local"}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium">
              <input type="checkbox" checked={devMode} className="accent-emerald-700" onChange={(event) => setDevMode(event.target.checked)} />
              Dev
            </label>
            <MatchNotifications completionKey={matchCompletionKey} onOpenAlert={setMatchAlert} />
          </div>
        </div>
      </header>

      <nav className="sticky top-0 z-30 shrink-0 border-b border-border bg-card" aria-label="Secciones">
        <div className="station-nav-links station-scrollbar mx-auto flex max-w-[1680px] gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
          {tabs.filter((tab) => !tab.dev || devMode).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`inline-flex min-h-8 shrink-0 items-center gap-2 rounded-md px-3 text-xs font-medium transition-colors ${activeTab === id ? "bg-emerald-50 text-emerald-800" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
              aria-label={label}
              title={label}
              aria-current={activeTab === id ? "page" : undefined}
              data-testid={`tab-${id}`}
              onClick={() => openTab(id)}
              type="button"
            >
              <Icon size={15} strokeWidth={1.8} aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {!status?.online && status?.running ? (
        <div className="mx-auto mt-3 flex w-full max-w-[1680px] shrink-0 items-center gap-2 px-4 text-xs text-amber-800 sm:px-6">
          <div className="flex w-full items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
            <WifiOff size={15} /> Sin internet. Las detecciones siguen guardándose en esta PC y se sincronizarán automáticamente.
          </div>
        </div>
      ) : null}

      <main className={`mx-auto w-full max-w-[1680px] px-4 py-4 sm:px-6 ${activeTab === "live" ? "station-main-live" : activeTab === "dashboard" ? "station-main-dashboard" : "lg:py-6"}`}>
        <div key={activeTab} className={`station-page-enter ${activeTab === "live" ? "station-page-live" : ""}`}>
          {route.tab === "dashboard" ? <DashboardView month={route.month ?? attendanceCurrentMonth()} onMonthChange={rememberMonth} onNavigate={openDashboardSection} completionKey={matchCompletionKey} evidenceRevision={evidenceRevision} /> : null}
          {activeTab === "live" ? <LiveView status={status} onNotify={notify} /> : null}
          {activeTab === "duplicates" && devMode ? <DuplicateReviewView evidenceRevision={evidenceRevision} onOpenDetail={openDetection} onNotify={notify} /> : null}
          {route.tab === "matches" ? <>
            <nav className="mb-3 flex flex-wrap gap-2" aria-label="Vistas de partidos">
              <button type="button" aria-pressed={!route.academy} onClick={() => navigate({ tab: "matches", month: route.month })}
                className={`rounded-md border px-3 py-2 text-xs font-medium ${!route.academy ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-border bg-card"}`}>Partidos</button>
              <button type="button" aria-pressed={!!route.academy} onClick={() => navigate({ tab: "matches", month: route.month, academy: true })}
                className={`rounded-md border px-3 py-2 text-xs font-medium ${route.academy ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-border bg-card"}`}>Academia Betis</button>
            </nav>
            {route.academy ? <BetisAcademyView key={route.day ?? "current"} initialDay={route.day} devMode={devMode} onValidate={(day, pending) => navigate({ tab: "age-review", day, pending })} />
              : <MatchAnalysisView month={route.month} dashboardGroup={route.group} summaryDetail={route.detail} onShowAll={() => openTab("matches")} onMonthChange={rememberMonth} onExpectedHoursChange={() => setMatchHoursRevision((value) => value + 1)} onNotify={notify} />}
          </> : null}
          {route.tab === "nocturno" ? <NocturnoReviewView /> : null}
          {route.tab === "age-review" ? <AgeReviewView key={`${route.day ?? "all"}:${route.pending ?? ""}`} day={route.day} pending={route.pending} onAll={() => navigate({ tab: "age-review" })} onBack={() => navigate({ tab: "matches", academy: true, day: route.day })} /> : null}
          {activeTab === "beverages" ? <BeverageReviewView focused={overlay?.kind === "beverage" ? overlay.evidence : null} onOpenEvidence={openBeverage} onCloseEvidence={closeEvidence} /> : null}
          {route.tab === "attendance-base" ? <AttendanceBaseView key={directoryMode} mode={directoryMode} month={route.month ?? attendanceCurrentMonth()} onMonthChange={rememberMonth} onModeChange={changeAttendanceList} evidenceRevision={evidenceRevision} onOpenDetail={openDetection} /> : null}
        </div>
      </main>

      {overlay?.kind === "detection" && (activeTab !== "duplicates" || devMode) ? (
        <DetectionModal
          target={overlay.target}
          onClose={closeEvidence}
          onNotify={notify}
          onEvidenceChanged={() => setEvidenceRevision((current) => current + 1)}
        />
      ) : null}
      {matchAlert ? (
        <MatchDayTimelineDialog
          date={matchAlert.day.analysis_date}
          day={matchAlert.day}
          initialWindowId={matchAlert.window.id}
          onClose={closeMatchAlert}
        />
      ) : null}
      {toast ? (
        <div
          className={`station-toast-enter fixed bottom-5 right-5 z-[70] max-w-sm rounded-lg border bg-card px-4 py-3 text-xs font-medium shadow-lg ${toast.tone === "error" ? "border-red-200 text-red-800" : "border-emerald-200 text-emerald-800"}`}
          role="status"
        >
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}
