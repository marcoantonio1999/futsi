import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock3, LayoutDashboard, Pencil, Plus, RefreshCw, Save, ShieldCheck, Trash2, UserRound, UsersRound, Video, X } from "lucide-react";
import { stationApi, toQuery } from "./api";
import { BetisPaperBadge, BetisPaperReviewCard, useBetisPaperReviews } from "./BetisPaperReview";
import type { BetisPaperReview } from "./BetisPaperReview";
import { Button, EmptyState, LoadingState, panelClass } from "./components";
import { dashboardMatchLabels, matchesDashboardGroup } from "./dashboardSummary";
import type { DashboardMatchGroup } from "./dashboardSummary";
import { compactNumber, currency, dateLabel, identityTypeLabel } from "./format";
import { MatchDetailsTable } from "./MatchDetailsTable";
import { classifyMatchDays, defaultMatchExpectedHours, ignoredMatchAppearance, ignoredMatchGroupLabel, ignoredMatchLabel, isExpectedByHours, isOutsideMatch } from "./matchExpectedHours";
import { MatchExpectedHoursForm } from "./MatchExpectedHoursForm";
import { billableMatchWindows, countableMatchWindows, feeCents, isAcademyMatchWindow as isAcademyWindow, matchBillingMinute as billingMinute, matchBillingTimeZone as MATCH_BILLING_TIME_ZONE, readMatchFee } from "./matchRevenue";
import { matchSummaryDetailLabels, stationRouteHash } from "./stationNavigation";
import type { MatchSummaryDetail } from "./stationNavigation";
import type { MatchAnalysisDay, MatchAnalysisResponse, MatchAnalysisStatus, MatchAnalysisSummary, MatchExpectedHours, MatchParticipant, MatchScheduleItem, MatchScheduleResponse, MatchScheduleTemplateItem, MatchScheduleTemplateResponse, MatchVideoEvidence, MatchWindow, ToastMessage } from "./types";

const MATCH_PAGE_SIZE = 100;
const WEEK_DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const FULL_WEEK_DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const WEEK_CALENDAR_START_MINUTE = 8 * 60;
const WEEK_CALENDAR_END_MINUTE = 24 * 60;
const matchReportDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: MATCH_BILLING_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});
type MatchViewMode = "summary" | "calendar";
type MatchCalendarPeriod = "week" | "month";

interface ScheduleRange {
  start: string;
  end: string;
  key: string;
}

const emptySummary: MatchAnalysisSummary = {
  total_days: 0,
  detected_days: 0,
  clear_days: 0,
  processing_days: 0,
  total_windows: 0,
  scheduled_matches: 0,
  scheduled_confirmed: 0,
  scheduled_unconfirmed: 0,
  unscheduled_matches: 0,
  first_date: "",
  last_date: "",
};

const emptyAnalysis: MatchAnalysisStatus = {
  running: false,
  force: false,
  processed_days: 0,
  total_days: 0,
  window_minutes: 50,
  minimum_unique_people: 10,
  schedule_tolerance_minutes: 15,
};

export function MatchAnalysisView({
  month,
  dashboardGroup,
  summaryDetail,
  onShowAll,
  onMonthChange,
  onExpectedHoursChange,
  onNotify,
}: {
  month?: string;
  dashboardGroup?: DashboardMatchGroup;
  summaryDetail?: MatchSummaryDetail;
  onShowAll: () => void;
  onMonthChange: (month: string) => void;
  onExpectedHoursChange?: () => void;
  onNotify: (text: string, tone?: ToastMessage["tone"]) => void;
}) {
  const [days, setDays] = useState<MatchAnalysisDay[]>([]);
  const [summary, setSummary] = useState<MatchAnalysisSummary>(emptySummary);
  const [analysis, setAnalysis] = useState<MatchAnalysisStatus>(emptyAnalysis);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedViewMode, setViewMode] = useState<MatchViewMode>("summary");
  const viewMode = summaryDetail || dashboardGroup ? "summary" : selectedViewMode;
  const [calendarPeriod, setCalendarPeriod] = useState<MatchCalendarPeriod>("week");
  const [defaultMonth, setDefaultMonth] = useState("");
  const currentMonth = month ?? defaultMonth;
  const paperReviews = useBetisPaperReviews();
  const monthReviews = Object.values(paperReviews).filter((review) => review.day.slice(0, 7) === currentMonth);
  const [currentWeekStart, setCurrentWeekStart] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedWindowId, setSelectedWindowId] = useState<number | null>(null);
  const [timelineFromSummary, setTimelineFromSummary] = useState(false);
  const [matchFee, setMatchFee] = useState(0);
  const [scheduleItems, setScheduleItems] = useState<MatchScheduleItem[]>([]);
  const [scheduleRangeKey, setScheduleRangeKey] = useState("");
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const [templateOpen, setTemplateOpen] = useState(false);
  const [expectedHours, setExpectedHours] = useState<MatchExpectedHours | null>(null);
  const requestId = useRef(0);
  const scheduleRequestId = useRef(0);
  const feeLoaded = useRef(false);
  const tabListRef = useRef<HTMLDivElement>(null);
  const pendingFullHistoryRefresh = useRef(false);

  useEffect(() => {
    if (summaryDetail || dashboardGroup) setViewMode("summary");
    setSelectedDate("");
    setSelectedWindowId(null);
  }, [summaryDetail, dashboardGroup]);

  const loadCalendar = useCallback(async (fullHistory = true) => {
    const id = ++requestId.current;
    if (fullHistory) setLoading(true);
    setError("");
    try {
      let offset = 0;
      let total = 0;
      let firstPayload: MatchAnalysisResponse | null = null;
      const collected: MatchAnalysisDay[] = [];
      do {
        const payload = await stationApi<MatchAnalysisResponse>(`/api/match-analysis?${toQuery({
          status: "all",
          offset,
          limit: MATCH_PAGE_SIZE,
        })}`);
        if (id !== requestId.current) return;
        if (!firstPayload) firstPayload = payload;
        const pageItems = payload.items || [];
        collected.push(...pageItems);
        total = Number(payload.total || 0);
        offset += pageItems.length;
        if (!pageItems.length) break;
      } while (fullHistory && offset < total);
      if (id !== requestId.current) return;
      collected.sort((left, right) => left.analysis_date.localeCompare(right.analysis_date));
      const displayDays = firstPayload?.expected_hours ? collected : classifyMatchDays(collected);
      setExpectedHours(firstPayload?.expected_hours || null);
      setDays((current) => {
        if (fullHistory) return displayDays;
        const merged = new Map(current.map((day) => [day.analysis_date, day]));
        for (const day of displayDays) merged.set(day.analysis_date, day);
        return Array.from(merged.values()).sort((left, right) => left.analysis_date.localeCompare(right.analysis_date));
      });
      setSummary(firstPayload?.summary || emptySummary);
      setAnalysis(firstPayload?.analysis || emptyAnalysis);
      const configuredFee = readMatchFee(firstPayload?.revenue_policy);
      if (!feeLoaded.current && configuredFee !== null) {
        feeLoaded.current = true;
        setMatchFee(configuredFee);
      }
    } catch (reason) {
      if (id === requestId.current) {
        setError(reason instanceof Error ? reason.message : "No se pudo cargar el análisis de partidos.");
      }
    } finally {
      if (id === requestId.current && fullHistory) setLoading(false);
    }
  }, []);

  const loadSchedule = useCallback(async (range: ScheduleRange) => {
    const id = ++scheduleRequestId.current;
    setScheduleLoading(true);
    setScheduleError("");
    try {
      const payload = await stationApi<MatchScheduleResponse>(`/api/match-schedule?${toQuery({
        start_date: range.start,
        end_date: range.end,
      })}`);
      if (id !== scheduleRequestId.current) return;
      setScheduleItems(payload.items || []);
      setScheduleRangeKey(range.key);
    } catch (reason) {
      if (id === scheduleRequestId.current) {
        setScheduleItems([]);
        setScheduleRangeKey("");
        setScheduleError(reason instanceof Error ? reason.message : "No se pudo cargar el calendario autorizado.");
      }
    } finally {
      if (id === scheduleRequestId.current) setScheduleLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  useEffect(() => {
    if (!analysis.running) return;
    const timer = window.setTimeout(() => void loadCalendar(false), 2000);
    return () => window.clearTimeout(timer);
  }, [analysis.running, analysis.processed_days, loadCalendar]);

  useEffect(() => {
    if (analysis.running) {
      pendingFullHistoryRefresh.current = true;
      return;
    }
    if (!pendingFullHistoryRefresh.current) return;
    pendingFullHistoryRefresh.current = false;
    setScheduleRangeKey("");
    void loadCalendar(true);
  }, [analysis.running, loadCalendar]);

  const desiredScheduleRange = useMemo<ScheduleRange | null>(() => {
    if (!currentMonth) return null;
    if (viewMode === "calendar" && calendarPeriod === "week" && currentWeekStart) {
      const dates = weekDates(currentWeekStart);
      return {
        start: dates[0],
        end: dates[dates.length - 1],
        key: `week:${dates[0]}`,
      };
    }
    const cells = monthCells(currentMonth);
    return {
      start: cells[0],
      end: cells[cells.length - 1],
      key: `month:${currentMonth}`,
    };
  }, [calendarPeriod, currentMonth, currentWeekStart, viewMode]);

  useEffect(() => {
    if (!desiredScheduleRange || scheduleRangeKey === desiredScheduleRange.key) return;
    void loadSchedule(desiredScheduleRange);
  }, [desiredScheduleRange, loadSchedule, scheduleRangeKey]);

  useEffect(() => {
    if (currentMonth) return;
    if (days.length) {
      setDefaultMonth((summary.last_date || days[days.length - 1].analysis_date).slice(0, 7));
    } else if (!loading) {
      setDefaultMonth(isoLocalDate(new Date()).slice(0, 7));
    }
  }, [currentMonth, days, loading, summary.last_date]);

  useEffect(() => {
    if (currentWeekStart) return;
    setCurrentWeekStart(startOfWeek(isoLocalDate(new Date())));
  }, [currentWeekStart]);

  async function rerunHistory() {
    try {
      const result = await stationApi<{ started: boolean } & MatchAnalysisStatus>("/api/match-analysis/run?force=true", {
        method: "POST",
      });
      setAnalysis(result);
      onNotify(result.started ? "Reanálisis histórico iniciado." : "El análisis histórico ya está en ejecución.");
      window.setTimeout(() => void loadCalendar(false), 500);
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : "No se pudo iniciar el análisis.", "error");
    }
  }

  const analysisProgress = analysis.total_days
    ? `${compactNumber(analysis.processed_days)} de ${compactNumber(analysis.total_days)} días`
    : "Preparando historial";
  const daysByDate = useMemo(() => new Map(days.map((day) => [day.analysis_date, day])), [days]);
  const scheduleByDate = useMemo(() => {
    const grouped = new Map<string, MatchScheduleItem[]>();
    for (const item of scheduleItems) {
      const current = grouped.get(item.match_date) || [];
      current.push(item);
      grouped.set(item.match_date, current);
    }
    for (const items of grouped.values()) items.sort((left, right) => left.starts_at.localeCompare(right.starts_at));
    return grouped;
  }, [scheduleItems]);
  const selectedDay = selectedDate
    ? mergeAnalysisDayWithSchedule(selectedDate, daysByDate.get(selectedDate), scheduleByDate.get(selectedDate) || [])
    : undefined;
  const scheduleLoaded = Boolean(
    desiredScheduleRange && scheduleRangeKey === desiredScheduleRange.key,
  );
  const firstMonth = (summary.first_date || days[0]?.analysis_date || currentMonth).slice(0, 7);
  const lastMonth = (summary.last_date || days[days.length - 1]?.analysis_date || currentMonth).slice(0, 7);

  function changeMonth(delta: number) {
    if (!currentMonth) return;
    const next = localDate(`${currentMonth}-01`);
    next.setMonth(next.getMonth() + delta);
    onMonthChange(isoLocalDate(next).slice(0, 7));
  }

  function changeWeek(delta: number) {
    if (!currentWeekStart) return;
    const next = localDate(currentWeekStart);
    next.setDate(next.getDate() + delta * 7);
    const nextStart = isoLocalDate(next);
    setCurrentWeekStart(nextStart);
    onMonthChange(nextStart.slice(0, 7));
  }

  function goToCurrentWeek() {
    const today = isoLocalDate(new Date());
    setCurrentWeekStart(startOfWeek(today));
    onMonthChange(today.slice(0, 7));
  }

  function openDate(date: string, windowId: number | null = null, openedFromSummary = false) {
    onMonthChange(date.slice(0, 7));
    setCurrentWeekStart(startOfWeek(date));
    setSelectedDate(date);
    setSelectedWindowId(windowId);
    setTimelineFromSummary(openedFromSummary);
  }

  function closeDate() {
    setSelectedDate("");
    setSelectedWindowId(null);
  }

  function selectView(next: MatchViewMode) {
    if (summaryDetail || dashboardGroup) onShowAll();
    setViewMode(next);
    closeDate();
  }

  function refreshScheduleAfterTemplateSave(payload: MatchScheduleTemplateResponse) {
    setScheduleRangeKey("");
    setTemplateOpen(false);
    onNotify(
      payload.sync_pending
        ? "Plantilla guardada en Futsi Asistencia. La sincronización con FUTSI quedó pendiente y se reintentará automáticamente."
        : `Plantilla semanal de ${payload.site_name || "esta sede"} actualizada también en FUTSI.`,
    );
  }

  function saveExpectedHours(hours: MatchExpectedHours) {
    // A refresh started before the save must not overwrite the new policy.
    requestId.current += 1;
    setLoading(false);
    setExpectedHours(hours);
    setDays((current) => classifyMatchDays(current, hours));
    onExpectedHoursChange?.();
    onNotify("Horario a ignorar actualizado.");
  }

  const displayedHours = expectedHours || defaultMatchExpectedHours;

  return (
    <div>
      <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Control de partidos</h1>
        <div className="flex flex-wrap gap-2">
          <span className={`inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium ${ignoredMatchAppearance}`}>
            <Clock3 size={14} aria-hidden="true" /> Horario a ignorar · {displayedHours.starts_at}–{displayedHours.ends_at}
          </span>
          <Button type="button" aria-haspopup="dialog" onClick={() => setTemplateOpen(true)}>
            <Pencil size={14} aria-hidden="true" /> Editar plantilla
          </Button>
          <Button type="button" disabled={analysis.running} onClick={() => void rerunHistory()}>
            <RefreshCw size={14} className={analysis.running ? "animate-spin" : ""} />
            {analysis.running ? analysisProgress : "Recalcular historial"}
          </Button>
        </div>
      </header>

      <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div
          ref={tabListRef}
          className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1"
          role="tablist"
          aria-label="Vistas de partidos"
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              const next = viewMode === "summary" ? "calendar" : "summary";
              selectView(next);
              window.requestAnimationFrame(() => tabListRef.current?.querySelector<HTMLButtonElement>(`[data-view="${next}"]`)?.focus());
            }
          }}
        >
          <MatchViewTab mode="summary" active={viewMode === "summary"} icon={<LayoutDashboard size={14} />} onClick={() => selectView("summary")}>Resumen</MatchViewTab>
          <MatchViewTab mode="calendar" active={viewMode === "calendar"} icon={<CalendarDays size={14} />} onClick={() => selectView("calendar")}>Calendario</MatchViewTab>
        </div>
        <p className="px-2 text-[9px] font-semibold text-zinc-500">
          Historial: {summary.first_date ? `${dateLabel(summary.first_date)} — ${dateLabel(summary.last_date)}` : "pendiente de análisis"}
        </p>
      </div>

      {viewMode === "summary" && monthReviews.length > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {monthReviews.map((review) => (
            <Button key={review.day} type="button" tone="secondary" onClick={() => openDate(review.day)}>
              Cruce con lista de Óscar · {dateLabel(review.day)}
            </Button>
          ))}
        </div>
      ) : null}

      {analysis.running ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-4 py-2.5 text-[10px] font-semibold text-blue-800">
          <RefreshCw size={13} className="animate-spin" /> Analizando {analysisProgress}{analysis.current_date ? ` · ${dateLabel(analysis.current_date)}` : ""}. La detección de rostros continúa activa.
        </div>
      ) : analysis.last_error ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-100 bg-red-50 px-4 py-2.5 text-[10px] font-semibold text-red-800">
          <AlertTriangle size={13} /> {analysis.last_error}
        </div>
      ) : null}

      {error && days.length ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-100 bg-red-50 px-4 py-2.5 text-[10px] font-semibold text-red-800">
          <AlertTriangle size={13} /> {error}
        </div>
      ) : null}

      {loading && !days.length ? (
        <section className={panelClass}><LoadingState label="Consultando historial de partidos..." /></section>
      ) : error && !days.length ? (
        <section className={panelClass}><EmptyState error title="No se pudo abrir el historial" detail={error} /></section>
      ) : currentMonth && viewMode === "summary" && dashboardGroup ? (
        <section id="match-view-panel-summary" className="space-y-2" role="tabpanel" aria-labelledby="match-view-tab-summary">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{monthTitle(currentMonth)}</h2>
            <Button type="button" onClick={onShowAll}>Ver todos los partidos</Button>
          </div>
          <MatchSummaryGroup
            title={dashboardMatchLabels[dashboardGroup]}
            detail=""
            rows={selectSummaryDayRows(
              days.filter((day) => day.status === "complete" && day.analysis_date.startsWith(`${currentMonth}-`)),
              (windows) => countableMatchWindows(windows, analysis.minimum_unique_people)
                .filter((window) => matchesDashboardGroup(window, dashboardGroup, analysis.minimum_unique_people)),
            )}
            matchFee={matchFee}
            tone={dashboardGroup === "registered-matches" ? "scheduled" : "outside"}
            onOpenWindow={openDate}
            emptyTitle="No hay partidos de este tipo"
            table
          />
        </section>
      ) : !days.length && !currentMonth && viewMode === "summary" ? (
        <section className={panelClass}><EmptyState title="Todavía no hay resultados" detail={analysis.running ? "El primer análisis histórico está en curso." : "Ejecuta el análisis para revisar los recortes procesados."} /></section>
      ) : currentMonth && viewMode === "summary" ? (
        <MatchSummaryPanel
          month={currentMonth}
          summaryDetail={summaryDetail}
          days={days}
          firstMonth={firstMonth}
          lastMonth={lastMonth}
          minimumUniquePeople={analysis.minimum_unique_people}
          schedule={scheduleItems}
          scheduleLoaded={scheduleLoaded}
          scheduleLoading={scheduleLoading}
          scheduleError={scheduleError}
          onPrevious={() => changeMonth(-1)}
          onNext={() => changeMonth(1)}
          onLatest={() => onMonthChange(lastMonth)}
          onOpenWindow={(date, windowId) => openDate(date, windowId, true)}
          onShowAll={onShowAll}
        />
      ) : currentMonth ? (
        <section id="match-view-panel-calendar" className={panelClass} role="tabpanel" aria-labelledby="match-view-tab-calendar">
          <div className="flex flex-col gap-3 border-b border-zinc-200 bg-white px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-sm font-bold text-zinc-900">Calendario {calendarPeriod === "week" ? "semanal" : "mensual"}</h2>
              <p className="mt-0.5 text-[9px] text-zinc-500">Selecciona cualquier bloque para revisar personas y evidencia.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CalendarPeriodSwitch period={calendarPeriod} onChange={setCalendarPeriod} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 text-[8px] font-bold text-zinc-600" aria-label="Leyenda del calendario">
            <CalendarLegend tone="bg-emerald-500" label="Academia" />
            <CalendarLegend tone="bg-blue-600" label="Partido registrado" />
            <CalendarLegend tone={`border ${ignoredMatchAppearance}`} label={ignoredMatchGroupLabel} />
            <CalendarLegend tone="bg-red-600" label="Fuera de horario" />
            <span className="ml-auto text-zinc-400">El número indica personas registradas por Futsi Asistencia</span>
          </div>
          {scheduleLoading ? <div className="flex items-center gap-2 border-b border-blue-100 bg-blue-50 px-4 py-2.5 text-[9px] font-semibold text-blue-800"><RefreshCw size={12} className="animate-spin" /> Cargando horarios de la {calendarPeriod === "week" ? "semana" : "vista mensual"}...</div> : null}
          {scheduleError ? <div className="flex items-center gap-2 border-b border-red-100 bg-red-50 px-4 py-2.5 text-[9px] font-semibold text-red-800"><AlertTriangle size={12} /> {scheduleError}</div> : null}
          <div className="bg-zinc-50/70 p-3 sm:p-4">
            {calendarPeriod === "week" && currentWeekStart ? (
              <MatchWeekCalendar
                weekStart={currentWeekStart}
                daysByDate={daysByDate}
                scheduleByDate={scheduleByDate}
                paperReviews={paperReviews}
                scheduleLoaded={scheduleLoaded}
                onPrevious={() => changeWeek(-1)}
                onNext={() => changeWeek(1)}
                onCurrent={goToCurrentWeek}
                onOpenWindow={openDate}
              />
            ) : (
              <MatchMonthCalendar
                month={currentMonth}
                daysByDate={daysByDate}
                scheduleByDate={scheduleByDate}
                paperReviews={paperReviews}
                scheduleLoaded={scheduleLoaded}
                firstMonth={firstMonth}
                lastMonth={lastMonth}
                onPrevious={() => changeMonth(-1)}
                onNext={() => changeMonth(1)}
                onLatest={() => onMonthChange(lastMonth)}
                onOpenDate={openDate}
              />
            )}
          </div>
        </section>
      ) : null}

      {selectedDate ? (
        <MatchDayTimelineDialog
          date={selectedDate}
          day={selectedDay}
          paperReview={paperReviews[selectedDate]}
          initialWindowId={selectedWindowId}
          openedFromSummary={timelineFromSummary}
          onClose={closeDate}
          onSelectDate={(date) => openDate(date, null, timelineFromSummary)}
        />
      ) : null}
      {templateOpen ? (
        <MatchScheduleTemplateDialog
          expectedHours={expectedHours}
          onClose={() => setTemplateOpen(false)}
          onSaved={refreshScheduleAfterTemplateSave}
          onExpectedHoursSaved={saveExpectedHours}
          onNotify={onNotify}
        />
      ) : null}
    </div>
  );
}

function MatchViewTab({ mode, active, icon, onClick, children }: { mode: MatchViewMode; active: boolean; icon: React.ReactNode; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      id={`match-view-tab-${mode}`}
      data-view={mode}
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls={`match-view-panel-${mode}`}
      tabIndex={active ? 0 : -1}
      onClick={onClick}
      className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-4 text-[10px] font-extrabold transition ${active ? "bg-white text-amber-900 shadow-sm ring-1 ring-zinc-200" : "text-zinc-500 hover:text-zinc-800"}`}
    >
      {icon}{children}
    </button>
  );
}

function scheduleWindow(item: MatchScheduleItem, date: string, index: number): MatchWindow {
  return {
    id: item.analysis_window_id ? Number(item.analysis_window_id) : -(10_000_000_000 + Math.abs(Number(item.id))),
    analysis_date: date,
    window_index: index,
    starts_at: item.starts_at,
    ends_at: item.ends_at,
    duration_minutes: Number(item.expected_duration_minutes || 50),
    max_unique_people: Number(item.participant_count || 0),
    participant_count: Number(item.participant_count || 0),
    known_count: Number(item.known_count || 0),
    unknown_count: Number(item.unknown_count || 0),
    participants: [],
    window_type: "scheduled",
    window_status: !item.analysis_status || item.analysis_status === "pending_analysis" ? "scheduled" : item.analysis_status,
    schedule_id: item.id,
    category: item.category || "registered",
    tournament: item.tournament || "",
    home_team: item.home_team || "",
    away_team: item.away_team || "",
    scheduled_starts_at: item.starts_at,
    scheduled_ends_at: item.ends_at,
    evidence_starts_at: item.evidence_starts_at || "",
    evidence_ends_at: item.evidence_ends_at || "",
    tolerance_minutes: Number(item.tolerance_minutes || 0),
  };
}

function mergeAnalysisDayWithSchedule(date: string, day: MatchAnalysisDay | undefined, schedule: MatchScheduleItem[]): MatchAnalysisDay | undefined {
  if (!schedule.length) return day;
  const existingWindows = day?.windows || [];
  const existingWindowIds = new Set(existingWindows.map((window) => window.id));
  const existingScheduleIds = new Set(existingWindows.map((window) => window.schedule_id).filter((id) => id != null));
  const syntheticWindows = schedule
    .filter((item) => !existingScheduleIds.has(item.id) && !(item.analysis_window_id && existingWindowIds.has(item.analysis_window_id)))
    .map((item, index) => scheduleWindow(item, date, existingWindows.length + index));
  const windows = [...existingWindows, ...syntheticWindows].sort((left, right) => left.starts_at.localeCompare(right.starts_at));
  const confirmed = schedule.filter((item) => item.analysis_status === "scheduled_with_evidence").length;
  if (day) return { ...day, scheduled_count: schedule.length, scheduled_confirmed_count: confirmed, windows };
  return {
    analysis_date: date,
    status: "complete",
    match_detected: confirmed > 0,
    window_count: confirmed,
    scheduled_count: schedule.length,
    scheduled_confirmed_count: confirmed,
    unscheduled_count: 0,
    max_unique_people: Math.max(0, ...schedule.map((item) => Number(item.participant_count || 0))),
    source_crop_count: 0,
    source_queue_count: 0,
    unresolved_queue_count: 0,
    windows,
  };
}

interface SummaryDayRow {
  date: string;
  windows: MatchWindow[];
}

function MatchSummaryPanel({
  month,
  summaryDetail,
  days,
  firstMonth,
  lastMonth,
  minimumUniquePeople,
  schedule,
  scheduleLoaded,
  scheduleLoading,
  scheduleError,
  onPrevious,
  onNext,
  onLatest,
  onOpenWindow,
  onShowAll,
}: {
  month: string;
  summaryDetail?: MatchSummaryDetail;
  days: MatchAnalysisDay[];
  firstMonth: string;
  lastMonth: string;
  minimumUniquePeople: number;
  schedule: MatchScheduleItem[];
  scheduleLoaded: boolean;
  scheduleLoading: boolean;
  scheduleError: string;
  onPrevious: () => void;
  onNext: () => void;
  onLatest: () => void;
  onOpenWindow: (date: string, windowId?: number | null) => void;
  onShowAll: () => void;
}) {
  const throughDate = matchReportDate.format(new Date());
  const inMonth = (day: string) => day.startsWith(`${month}-`) && day <= throughDate;
  const monthDays = days.filter((day) => inMonth(day.analysis_date));
  const scheduledRows = scheduleLoaded
    ? scheduledSummaryRows(schedule.filter((item) => inMonth(item.match_date)))
    : selectSummaryDayRows(monthDays, (windows) => windows.filter((window) => window.window_type === "scheduled" && !isAcademyWindow(window)));
  const outsideRows = selectSummaryDayRows(monthDays.filter((day) => day.status === "complete"),
    (windows) => countableMatchWindows(windows, minimumUniquePeople).filter(isOutsideMatch),
  );
  const metrics: Array<{ id: MatchSummaryDetail; tone: SummaryMetricTone; icon: React.ReactNode; rows: SummaryDayRow[] }> = [
    { id: "en-horario", tone: "emerald", icon: <CheckCircle2 size={17} />, rows: filterSummaryRows(scheduledRows, "en-horario") },
    { id: "sin-evidencia", tone: "amber", icon: <AlertTriangle size={17} />, rows: filterSummaryRows(scheduledRows, "sin-evidencia") },
    { id: "pendientes", tone: "blue", icon: <Clock3 size={17} />, rows: filterSummaryRows(scheduledRows, "pendientes") },
    { id: "fuera-de-horario", tone: "red", icon: <AlertTriangle size={17} />, rows: outsideRows },
  ];
  const activeMetric = metrics.find((metric) => metric.id === summaryDetail);
  const outsideActive = activeMetric?.id === "fuera-de-horario";

  return (
    <section id="match-view-panel-summary" className={panelClass} role="tabpanel" aria-labelledby="match-view-tab-summary">
      <div className="flex flex-col gap-4 border-b border-zinc-200 bg-white px-4 py-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Mes anterior" disabled={month <= firstMonth} onClick={onPrevious} className="grid size-9 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-amber-300 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-30"><ChevronLeft size={16} /></button>
          <div className="min-w-44 text-center">
            <p className="text-[8px] font-extrabold uppercase tracking-widest text-amber-700">Resumen del mes</p>
            <h2 className="text-lg font-extrabold text-zinc-900">{monthTitle(month)}</h2>
          </div>
          <button type="button" aria-label="Mes siguiente" disabled={month >= lastMonth} onClick={onNext} className="grid size-9 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-amber-300 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-30"><ChevronRight size={16} /></button>
          {month !== lastMonth ? <button type="button" onClick={onLatest} className="ml-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[8px] font-extrabold text-amber-800">Último mes</button> : null}
        </div>
      </div>

      {scheduleLoading ? <div role="status" className="flex items-center gap-2 border-b border-blue-100 bg-blue-50 px-4 py-2.5 text-[9px] font-semibold text-blue-800"><RefreshCw size={12} className="animate-spin" /> Cargando partidos programados…</div> : null}
      {scheduleError ? <div role="alert" className="flex items-center gap-2 border-b border-red-100 bg-red-50 px-4 py-2.5 text-[9px] font-semibold text-red-800"><AlertTriangle size={12} /> Conteo parcial. {scheduleError}</div> : null}

      <div className="bg-zinc-50/70 p-3 sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumen de partidos">
          {metrics.map(({ id, tone, icon, rows }) => (
            <SummaryMetric key={id} label={matchSummaryDetailLabels[id]} value={scheduleLoading && id !== "fuera-de-horario" ? "—" : compactNumber(countSummaryWindows(rows))}
              tone={tone} icon={icon} href={stationRouteHash({ tab: "matches", month, detail: id })} active={id === summaryDetail} />
          ))}
        </div>

        {(!scheduleLoading || outsideActive) && <div className="mt-4 space-y-2">
          {activeMetric && <Button type="button" onClick={onShowAll}><ChevronLeft size={14} /> Volver al resumen</Button>}
          <MatchSummaryGroup
            title={activeMetric ? matchSummaryDetailLabels[activeMetric.id] : "Partidos programados"}
            detail={activeMetric?.id === "sin-evidencia" ? `Menos de ${compactNumber(minimumUniquePeople)} personas detectadas.` : ""}
            detailMode={activeMetric?.id}
            rows={activeMetric?.rows ?? scheduledRows}
            tone={outsideActive ? "outside" : "scheduled"}
            onOpenWindow={onOpenWindow}
            emptyTitle={activeMetric ? "No hay partidos de este tipo" : "No hay partidos programados"}
          />
        </div>}
      </div>
    </section>
  );
}

function selectSummaryDayRows(days: MatchAnalysisDay[], selectWindows: (windows: MatchWindow[]) => MatchWindow[]): SummaryDayRow[] {
  return days
    .map((day) => ({
      date: day.analysis_date,
      windows: selectWindows(day.windows || []).sort((left, right) => left.starts_at.localeCompare(right.starts_at)),
    }))
    .filter((row) => row.windows.length > 0)
    .sort((left, right) => right.date.localeCompare(left.date));
}

function summaryStatus(window: MatchWindow): MatchSummaryDetail {
  if (window.window_status === "scheduled_with_evidence") return "en-horario";
  if (window.window_status === "scheduled_insufficient_evidence" || window.window_status === "scheduled_no_evidence") return "sin-evidencia";
  return "pendientes";
}

function filterSummaryRows(rows: SummaryDayRow[], status: MatchSummaryDetail): SummaryDayRow[] {
  return rows.map(({ date, windows }) => ({ date, windows: windows.filter((window) => summaryStatus(window) === status) }))
    .filter(({ windows }) => windows.length > 0);
}

function scheduledSummaryRows(schedule: MatchScheduleItem[]): SummaryDayRow[] {
  const byDate = new Map<string, MatchWindow[]>();
  for (const item of schedule) {
    if (isAcademySchedule(item)) continue;
    const date = item.match_date;
    const windows = byDate.get(date) ?? [];
    windows.push(scheduleWindow(item, date, windows.length));
    byDate.set(date, windows);
  }
  return [...byDate.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([date, windows]) => ({ date, windows: windows.sort((left, right) => left.starts_at.localeCompare(right.starts_at)) }));
}

function countSummaryWindows(rows: SummaryDayRow[]) {
  return rows.reduce((total, row) => total + row.windows.length, 0);
}

function sumSummaryFees(rows: SummaryDayRow[], fee: number) {
  const count = rows.reduce((total, row) => total + billableMatchWindows(row.windows, 0).length, 0);
  return count * feeCents(fee) / 100;
}

type SummaryMetricTone = "emerald" | "amber" | "blue" | "red";

function SummaryMetric({ label, value, tone, icon, href, active }: { label: string; value: string; tone: SummaryMetricTone; icon: React.ReactNode; href: string; active: boolean }) {
  const styles = {
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
    amber: "border-amber-200 bg-amber-50 text-amber-700",
    blue: "border-blue-200 bg-blue-50 text-blue-700",
    red: "border-red-200 bg-red-50 text-red-700",
  };
  return (
    <a href={href} aria-current={active ? "page" : undefined} className={`block rounded-xl border bg-white p-3.5 shadow-sm transition hover:border-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${active ? "border-emerald-600 ring-1 ring-emerald-600" : "border-zinc-200"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-[8px] font-extrabold uppercase tracking-wider text-zinc-500">{label}</p><strong className="mt-1 block truncate text-xl font-extrabold tabular-nums text-zinc-900">{value}</strong></div>
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl border ${styles[tone]}`}>{icon}</span>
      </div>
    </a>
  );
}

const dailyEvidenceGroups = [
  { status: "scheduled_with_evidence", label: "Con evidencia", tone: "text-emerald-800", className: "border-emerald-200 bg-emerald-50 text-emerald-800 enabled:hover:bg-emerald-100" },
  { status: "scheduled_insufficient_evidence", label: "Evidencia insuficiente", tone: "text-amber-800", className: "border-amber-200 bg-amber-50 text-amber-800 enabled:hover:bg-amber-100" },
  { status: "scheduled_no_evidence", label: "Sin evidencia", tone: "text-zinc-700", className: "border-zinc-200 bg-zinc-100 text-zinc-700 enabled:hover:bg-zinc-200" },
] as const;

function MatchSummaryGroup({ title, detail, rows, matchFee = 0, tone, onOpenWindow, emptyTitle, detailMode, table = false }: { title: string; detail: string; rows: SummaryDayRow[]; matchFee?: number; tone: "scheduled" | "outside"; onOpenWindow: (date: string, windowId?: number | null) => void; emptyTitle?: string; detailMode?: MatchSummaryDetail; table?: boolean }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (detailMode) headingRef.current?.focus();
  }, [detailMode]);
  const total = countSummaryWindows(rows);
  const showIncome = table && tone === "scheduled";
  const accent = tone === "outside" ? "text-red-700" : "text-emerald-700";
  const badge = tone === "outside" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800";
  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
      <header className="flex items-start justify-between gap-3 border-b border-zinc-200 px-4 py-3.5">
        <div className="min-w-0">
          <h3 ref={headingRef} tabIndex={detailMode ? -1 : undefined} className="mt-0.5 text-sm font-extrabold text-zinc-900 focus:outline-none">{title}</h3>
          {detail ? <p className="mt-1 text-[9px] text-zinc-500">{detail}</p> : null}
        </div>
        <span className={`shrink-0 rounded-lg px-2.5 py-1.5 text-center ${badge}`}><strong className="block text-sm tabular-nums">{compactNumber(total)}</strong><span className="block text-[7px] font-extrabold uppercase">partidos</span></span>
      </header>
      {rows.length && (table || detailMode) ? (
        <MatchDetailsTable key={title} title={title} rows={rows} matchFee={matchFee} showIncome={showIncome} formatTime={timeLabel} scheduledStatus={scheduledWindowPresentation} onOpenWindow={onOpenWindow} />
      ) : rows.length ? (
        <div className="station-scrollbar divide-y divide-zinc-100 xl:max-h-[430px] xl:overflow-y-auto">
          {rows.map(({ date, windows }) => (
            <article key={date} className="grid gap-3 px-4 py-3 sm:grid-cols-[170px_minmax(0,1fr)] sm:items-center">
              <time className="text-xs font-semibold text-zinc-800" dateTime={date}>{dateLabel(date, { includeYear: false })}</time>
              <div className="grid grid-cols-3 gap-2" aria-label={`Partidos de ${dateLabel(date)}`}>
                {dailyEvidenceGroups.map(({ status, label, className }) => {
                  const matching = windows.filter((window) => window.window_status === status);
                  return <button
                    key={status}
                    type="button"
                    disabled={!matching.length}
                    onClick={() => onOpenWindow(date, matching[0].id)}
                    aria-label={`${label}, ${compactNumber(matching.length)} · ${dateLabel(date)}`}
                    className={`min-h-10 rounded-lg border px-2 py-1.5 text-left disabled:cursor-default ${className}`}
                  >
                    <span className="block text-xs font-bold tabular-nums">{compactNumber(matching.length)}</span>
                    <span className="block text-[9px] leading-tight">{label}</span>
                  </button>;
                })}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="flex min-h-36 flex-col items-center justify-center px-5 py-8 text-center"><CheckCircle2 size={22} className={tone === "scheduled" ? "text-zinc-300" : "text-emerald-500"} /><strong className="mt-2 text-xs text-zinc-700">{emptyTitle || (tone === "scheduled" ? "Sin partidos esperados" : "Sin partidos fuera de horario")}</strong><p className="mt-1 text-[9px] text-zinc-400">No hay actividad de este tipo en el mes seleccionado.</p></div>
      )}
      {showIncome && <footer className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-4 py-3">
        <span className="text-[8px] font-extrabold uppercase tracking-wider text-zinc-500">Total estimado</span>
        <strong className={`text-base tabular-nums ${accent}`}>{currency(sumSummaryFees(rows, matchFee))}</strong>
      </footer>}
    </section>
  );
}

function scheduledWindowPresentation(window: MatchWindow) {
  if (isExpectedByHours(window)) {
    return { label: ignoredMatchLabel, className: `${ignoredMatchAppearance} hover:bg-zinc-200` };
  }
  const evidenceGroup = dailyEvidenceGroups.find(({ status }) => status === window.window_status);
  if (evidenceGroup) return evidenceGroup;
  return { label: "Pendiente", className: "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100" };
}

function localDate(value: string) {
  return new Date(`${value}T12:00:00`);
}

function isoLocalDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfWeek(date: string) {
  const value = localDate(date);
  const offset = (value.getDay() + 6) % 7;
  value.setDate(value.getDate() - offset);
  return isoLocalDate(value);
}

function weekDates(weekStart: string) {
  return Array.from({ length: 7 }, (_, index) => shiftDate(weekStart, index));
}

function weekTitle(weekStart: string) {
  const dates = weekDates(weekStart);
  const startLabel = dateLabel(dates[0], { includeYear: dates[0].slice(0, 4) !== dates[6].slice(0, 4) });
  const endLabel = dateLabel(dates[6]);
  return `${startLabel} — ${endLabel}`;
}

function isAcademySchedule(item: Pick<MatchScheduleItem, "category" | "tournament">) {
  if (item.category === "academy") return true;
  return /academia|curso/i.test(String(item.tournament || ""));
}

function CalendarLegend({ tone, label }: { tone: string; label: string }) {
  return <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={`size-2 rounded-full ${tone}`} />{label}</span>;
}

function CalendarPeriodSwitch({ period, onChange }: { period: MatchCalendarPeriod; onChange: (period: MatchCalendarPeriod) => void }) {
  return (
    <div className="inline-grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-1" role="group" aria-label="Periodo del calendario">
      {([["week", "Semana"], ["month", "Mes"]] as const).map(([value, label]) => (
        <button key={value} type="button" aria-pressed={period === value} onClick={() => onChange(value)} className={`min-h-8 rounded-md px-3 text-[9px] font-extrabold transition ${period === value ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}>{label}</button>
      ))}
    </div>
  );
}

function monthTitle(month: string) {
  const title = localDate(`${month}-01`).toLocaleDateString("es-MX", { month: "long", year: "numeric" });
  return title.charAt(0).toUpperCase() + title.slice(1);
}

function monthCells(month: string) {
  const first = localDate(`${month}-01`);
  const offset = (first.getDay() + 6) % 7;
  first.setDate(first.getDate() - offset);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(first);
    date.setDate(date.getDate() + index);
    return isoLocalDate(date);
  });
}

type WeekEventKind = "academy" | "registered" | "expected" | "outside";

interface WeekCalendarEvent {
  key: string;
  date: string;
  windowId: number;
  startsAt: string;
  endsAt: string;
  startMinute: number;
  endMinute: number;
  label: string;
  participantCount: number;
  kind: WeekEventKind;
  lane: number;
  laneCount: number;
}

function calendarEventEndMinute(startsAt: string, endsAt: string) {
  const start = minutesInDay(startsAt);
  let end = minutesInDay(endsAt);
  if (end <= start) end += 24 * 60;
  return end;
}

function scheduleEventLabel(item: MatchScheduleItem) {
  const teams = [item.home_team, item.away_team].filter(Boolean).join(" vs ");
  return teams || item.tournament || (isAcademySchedule(item) ? "Academia" : "Partido registrado");
}

function layoutWeekEvents(events: Omit<WeekCalendarEvent, "lane" | "laneCount">[]) {
  const ordered = [...events].sort((left, right) => (
    left.startMinute - right.startMinute || left.endMinute - right.endMinute
  ));
  const laneEnds: number[] = [];
  const placed = ordered.map((event) => {
    let lane = laneEnds.findIndex((endMinute) => endMinute <= event.startMinute);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = event.endMinute;
    return { ...event, lane, laneCount: 1 };
  });
  const laneCount = Math.max(1, laneEnds.length);
  return placed.map((event) => ({ ...event, laneCount }));
}

function weekEventsForDate(
  date: string,
  day: MatchAnalysisDay | undefined,
  schedule: MatchScheduleItem[],
) {
  const events: Omit<WeekCalendarEvent, "lane" | "laneCount">[] = [];
  schedule.forEach((item, index) => {
    const window = scheduleWindow(item, date, index);
    events.push({
      key: `schedule:${item.id}`,
      date,
      windowId: window.id,
      startsAt: item.starts_at,
      endsAt: item.ends_at,
      startMinute: minutesInDay(item.starts_at),
      endMinute: calendarEventEndMinute(item.starts_at, item.ends_at),
      label: scheduleEventLabel(item),
      participantCount: Number(item.participant_count || 0),
      kind: isAcademySchedule(item) ? "academy" : "registered",
    });
  });
  for (const window of day?.windows || []) {
    if (window.window_type !== "unscheduled") continue;
    const expected = isExpectedByHours(window);
    events.push({
      key: `detected:${window.id}`,
      date,
      windowId: window.id,
      startsAt: window.starts_at,
      endsAt: window.ends_at,
      startMinute: minutesInDay(window.starts_at),
      endMinute: calendarEventEndMinute(window.starts_at, window.ends_at),
      label: expected ? ignoredMatchLabel : "Fuera de horario",
      participantCount: Number(window.participant_count || 0),
      kind: expected ? "expected" : "outside",
    });
  }
  return layoutWeekEvents(events.filter((event) => (
    event.endMinute > 0
    && event.startMinute < WEEK_CALENDAR_END_MINUTE
  )));
}

function MatchWeekCalendar({
  weekStart,
  daysByDate,
  scheduleByDate,
  paperReviews,
  scheduleLoaded,
  onPrevious,
  onNext,
  onCurrent,
  onOpenWindow,
}: {
  weekStart: string;
  daysByDate: Map<string, MatchAnalysisDay>;
  scheduleByDate: Map<string, MatchScheduleItem[]>;
  paperReviews: Record<string, BetisPaperReview>;
  scheduleLoaded: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onCurrent: () => void;
  onOpenWindow: (date: string, windowId?: number | null) => void;
}) {
  const dates = weekDates(weekStart);
  const today = isoLocalDate(new Date());
  const hourHeight = 44;
  const eventsByDate = new Map(dates.map((date) => [
    date,
    weekEventsForDate(date, daysByDate.get(date), scheduleByDate.get(date) || []),
  ]));
  const allEvents = Array.from(eventsByDate.values()).flat();
  const calendarStart = Math.min(WEEK_CALENDAR_START_MINUTE, ...allEvents.map((event) => Math.floor(event.startMinute / 60) * 60));
  const timelineHours = (WEEK_CALENDAR_END_MINUTE - calendarStart) / 60;
  const timelineHeight = timelineHours * hourHeight;
  const hourMarks = Array.from({ length: timelineHours + 1 }, (_, index) => calendarStart + index * 60);
  const academyCount = allEvents.filter((event) => event.kind === "academy").length;
  const registeredCount = allEvents.filter((event) => event.kind === "registered").length;
  const expectedCount = allEvents.filter((event) => event.kind === "expected").length;
  const outsideCount = allEvents.filter((event) => event.kind === "outside").length;
  const weekGrid = "grid grid-cols-[68px_repeat(7,minmax(138px,1fr))]";

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-zinc-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Semana anterior" onClick={onPrevious} className="grid size-9 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-amber-300 hover:bg-amber-50"><ChevronLeft size={16} /></button>
          <div className="min-w-52 text-center">
            <p className="text-[8px] font-extrabold uppercase tracking-widest text-amber-700">Semana seleccionada</p>
            <h3 className="text-base font-extrabold text-zinc-900 sm:text-lg">{weekTitle(weekStart)}</h3>
          </div>
          <button type="button" aria-label="Semana siguiente" onClick={onNext} className="grid size-9 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-amber-300 hover:bg-amber-50"><ChevronRight size={16} /></button>
          {startOfWeek(today) !== weekStart ? <button type="button" onClick={onCurrent} className="ml-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[8px] font-extrabold text-amber-800">Semana actual</button> : null}
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <MonthStat label="Academia" value={academyCount} tone="text-emerald-700" />
          <MonthStat label="Registrados" value={registeredCount} tone="text-blue-700" />
          <MonthStat label={ignoredMatchGroupLabel} value={expectedCount} tone="text-zinc-900" />
          <MonthStat label="Fuera de horario" value={outsideCount} tone={outsideCount ? "text-red-700" : "text-zinc-400"} />
        </div>
      </div>

      <div className="station-scrollbar overflow-x-auto">
        <div className="min-w-[1080px]">
          <div className={`${weekGrid} border-b border-zinc-200 bg-zinc-50`}>
            <div className="border-r border-zinc-200 px-2 py-3 text-center text-[8px] font-extrabold uppercase tracking-wide text-zinc-400">Hora</div>
            {dates.map((date, index) => (
              <button key={date} type="button" onClick={() => onOpenWindow(date)} className={`border-r border-zinc-200 px-2 py-2.5 text-center transition last:border-r-0 hover:bg-amber-50 ${date === today ? "bg-amber-50" : ""}`}>
                <span className="block text-[8px] font-extrabold uppercase tracking-wide text-zinc-500">{WEEK_DAYS[index]}</span>
                <strong className={`mt-0.5 block text-sm ${date === today ? "text-amber-800" : "text-zinc-900"}`}>{localDate(date).getDate()}</strong>
                {paperReviews[date] ? <BetisPaperBadge review={paperReviews[date]} /> : null}
              </button>
            ))}
          </div>
          <div className={weekGrid}>
            <div className="relative border-r border-zinc-200 bg-zinc-50" style={{ height: timelineHeight }}>
              {hourMarks.map((minute) => (
                <span key={minute} className="absolute right-2 -translate-y-1/2 text-[8px] font-semibold tabular-nums text-zinc-400" style={{ top: ((minute - calendarStart) / 60) * hourHeight }}>
                  {minute === WEEK_CALENDAR_END_MINUTE ? "24:00" : `${String(Math.floor(minute / 60)).padStart(2, "0")}:00`}
                </span>
              ))}
            </div>
            {dates.map((date) => (
              <div
                key={date}
                className={`relative border-r border-zinc-200 last:border-r-0 ${date === today ? "bg-amber-50/25" : "bg-white"}`}
                style={{
                  height: timelineHeight,
                  backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${hourHeight - 1}px, rgb(228 228 231) ${hourHeight}px)`,
                }}
              >
                {(eventsByDate.get(date) || []).map((event) => {
                  const visibleStart = Math.max(event.startMinute, calendarStart);
                  const visibleEnd = Math.min(event.endMinute, WEEK_CALENDAR_END_MINUTE);
                  const top = ((visibleStart - calendarStart) / 60) * hourHeight;
                  const height = Math.max(28, ((visibleEnd - visibleStart) / 60) * hourHeight - 3);
                  const width = 100 / event.laneCount;
                  const timeRange = `${timeLabel(event.startsAt)}–${timeLabel(event.endsAt)}`;
                  const tone = event.kind === "academy"
                    ? "border-emerald-700 bg-emerald-600 text-white hover:bg-emerald-700"
                    : event.kind === "registered"
                      ? "border-blue-700 bg-blue-600 text-white hover:bg-blue-700"
                      : event.kind === "expected"
                        ? `${ignoredMatchAppearance} hover:bg-zinc-200`
                        : "border-red-700 bg-red-600 text-white hover:bg-red-700";
                  return (
                    <button
                      key={event.key}
                      type="button"
                      onClick={() => onOpenWindow(event.date, event.windowId)}
                      className={`absolute z-10 overflow-hidden rounded-md border px-1.5 py-1 text-left shadow-sm transition hover:z-20 hover:shadow-md focus:z-30 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:ring-offset-1 ${tone}`}
                      style={{
                        top,
                        height,
                        left: `calc(${event.lane * width}% + 2px)`,
                        width: `calc(${width}% - 4px)`,
                      }}
                      title={`${event.label} · ${timeRange} · ${event.participantCount} personas`}
                    >
                      <strong className="block truncate text-[8px] leading-tight">{event.label}</strong>
                      <span className="mt-0.5 block truncate text-[7px] font-semibold opacity-90">{timeLabel(event.startsAt)} · {event.participantCount} personas</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center gap-2 border-t border-zinc-200 bg-zinc-50 px-4 py-2 text-[8px] font-semibold text-zinc-500">
        <CalendarDays size={12} className="text-amber-700" /> {scheduleLoaded ? "Horarios actualizados" : "Cargando plantilla"} · toca un bloque para abrir su evidencia.
      </div>
    </div>
  );
}

function MatchMonthCalendar({
  month,
  daysByDate,
  scheduleByDate,
  paperReviews,
  scheduleLoaded,
  firstMonth,
  lastMonth,
  onPrevious,
  onNext,
  onLatest,
  onOpenDate,
}: {
  month: string;
  daysByDate: Map<string, MatchAnalysisDay>;
  scheduleByDate: Map<string, MatchScheduleItem[]>;
  paperReviews: Record<string, BetisPaperReview>;
  scheduleLoaded: boolean;
  firstMonth: string;
  lastMonth: string;
  onPrevious: () => void;
  onNext: () => void;
  onLatest: () => void;
  onOpenDate: (date: string) => void;
}) {
  const cells = monthCells(month);
  const monthDays = Array.from(daysByDate.values()).filter((day) => day.analysis_date.startsWith(month));
  const monthSchedule = Array.from(scheduleByDate.values()).flat().filter((item) => item.match_date.startsWith(month));
  const analyzedWindows = monthDays.flatMap((day) => day.windows || []);
  const academyPeople = scheduleLoaded
    ? monthSchedule.filter(isAcademySchedule).reduce((sum, item) => sum + Number(item.participant_count || 0), 0)
    : analyzedWindows.filter((window) => window.window_type === "scheduled" && isAcademyWindow(window)).reduce((sum, window) => sum + Number(window.participant_count || 0), 0);
  const registeredPeople = scheduleLoaded
    ? monthSchedule.filter((item) => !isAcademySchedule(item)).reduce((sum, item) => sum + Number(item.participant_count || 0), 0)
    : analyzedWindows.filter((window) => window.window_type === "scheduled" && !isAcademyWindow(window)).reduce((sum, window) => sum + Number(window.participant_count || 0), 0);
  const outsidePeople = analyzedWindows.filter(isOutsideMatch)
    .reduce((sum, window) => sum + Number(window.participant_count || 0), 0);
  const expectedPeople = analyzedWindows.filter(isExpectedByHours)
    .reduce((sum, window) => sum + Number(window.participant_count || 0), 0);

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-zinc-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Mes anterior" disabled={month <= firstMonth} onClick={onPrevious} className="grid size-9 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-amber-300 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-30"><ChevronLeft size={16} /></button>
          <div className="min-w-44 text-center">
            <p className="text-[8px] font-extrabold uppercase tracking-widest text-amber-700">Mes seleccionado</p>
            <h3 className="text-lg font-extrabold text-zinc-900">{monthTitle(month)}</h3>
          </div>
          <button type="button" aria-label="Mes siguiente" disabled={month >= lastMonth} onClick={onNext} className="grid size-9 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-amber-300 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-30"><ChevronRight size={16} /></button>
          {month !== lastMonth ? <button type="button" onClick={onLatest} className="ml-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[8px] font-extrabold text-amber-800">Último mes</button> : null}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-5">
          <MonthStat label="Personas academia" value={academyPeople} tone="text-emerald-700" />
          <MonthStat label="Personas registradas" value={registeredPeople} tone="text-blue-700" />
          <MonthStat label="Personas en partidos a ignorar" value={expectedPeople} tone="text-zinc-900" />
          <MonthStat label="Fuera de horario" value={outsidePeople} tone={outsidePeople ? "text-red-700" : "text-zinc-400"} />
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-zinc-200 bg-zinc-100/80">
        {WEEK_DAYS.map((label) => <div key={label} className="px-1 py-2 text-center text-[8px] font-extrabold uppercase tracking-wider text-zinc-500">{label}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-px bg-zinc-200">
        {cells.map((date) => (
          <CalendarDay
            key={date}
            date={date}
            day={daysByDate.get(date)}
            paperReview={paperReviews[date]}
            schedule={scheduleByDate.get(date) || []}
            scheduleLoaded={scheduleLoaded}
            inMonth={date.startsWith(month)}
            onOpen={() => onOpenDate(date)}
          />
        ))}
      </div>
      <div className="flex items-center justify-center gap-2 border-t border-zinc-200 bg-zinc-50 px-4 py-2 text-[8px] font-semibold text-zinc-500">
        <CalendarDays size={12} className="text-amber-700" /> Haz clic en cualquier día del mes para abrir su detalle por horas.
      </div>
    </div>
  );
}

function MonthStat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <span className="text-center sm:text-right"><span className="block text-[7px] font-bold uppercase tracking-wide text-zinc-400">{label}</span><strong className={`text-base tabular-nums ${tone}`}>{compactNumber(value)}</strong></span>;
}

function CalendarDay({ date, day, paperReview, schedule, scheduleLoaded, inMonth, onOpen }: { date: string; day?: MatchAnalysisDay; paperReview?: BetisPaperReview; schedule: MatchScheduleItem[]; scheduleLoaded: boolean; inMonth: boolean; onOpen: () => void }) {
  const processing = Boolean(day && day.status !== "complete");
  const analyzedWindows = day?.windows || [];
  const academySlots = scheduleLoaded
    ? schedule.filter(isAcademySchedule)
    : analyzedWindows.filter((window) => window.window_type === "scheduled" && isAcademyWindow(window));
  const registeredSlots = scheduleLoaded
    ? schedule.filter((item) => !isAcademySchedule(item))
    : analyzedWindows.filter((window) => window.window_type === "scheduled" && !isAcademyWindow(window));
  const outsideWindows = analyzedWindows.filter(isOutsideMatch);
  const expectedWindows = analyzedWindows.filter(isExpectedByHours);
  const academyPeople = academySlots.reduce((sum, item) => sum + Number(item.participant_count || 0), 0);
  const registeredPeople = registeredSlots.reduce((sum, item) => sum + Number(item.participant_count || 0), 0);
  const outsidePeople = outsideWindows.reduce((sum, item) => sum + Number(item.participant_count || 0), 0);
  const expectedPeople = expectedWindows.reduce((sum, item) => sum + Number(item.participant_count || 0), 0);
  const hasSchedule = academySlots.length > 0 || registeredSlots.length > 0;
  const surface = !inMonth
    ? "bg-zinc-50 text-zinc-300"
    : processing
      ? "bg-blue-50 hover:bg-blue-100"
      : outsideWindows.length
        ? "bg-red-50 hover:bg-red-100"
        : academySlots.length
          ? "bg-emerald-50/70 hover:bg-emerald-100"
          : registeredSlots.length
            ? "bg-blue-50/60 hover:bg-blue-100"
            : "bg-white hover:bg-zinc-50";

  return (
    <button
      type="button"
      disabled={!inMonth}
      onClick={onOpen}
      className={`relative min-h-20 overflow-hidden p-1.5 text-left transition sm:min-h-[90px] sm:p-2.5 ${surface} disabled:cursor-default`}
      aria-label={`Abrir ${dateLabel(date)}`}
    >
      <div className="flex items-center justify-between">
        <strong className={`text-xs tabular-nums ${inMonth ? "text-zinc-800" : "text-zinc-300"}`}>{localDate(date).getDate()}</strong>
        {inMonth ? <span aria-hidden="true" className={`size-2 rounded-full ${processing ? "animate-pulse bg-blue-500" : outsideWindows.length ? "bg-red-500" : academySlots.length ? "bg-emerald-500" : registeredSlots.length ? "bg-blue-600" : expectedWindows.length ? `border ${ignoredMatchAppearance}` : "bg-zinc-300"}`} /> : null}
      </div>
      {inMonth && paperReview ? <BetisPaperBadge review={paperReview} /> : null}
      {inMonth && (day || hasSchedule) ? (
        <div className="mt-1.5 space-y-1">
          {processing ? <span className="inline-flex items-center gap-1 text-[7px] font-extrabold text-blue-700"><RefreshCw size={9} className="animate-spin" /> Procesando</span> : null}
          {academySlots.length ? <p className="truncate rounded bg-emerald-600 px-1.5 py-0.5 text-[7px] font-extrabold text-white sm:text-[8px]">{academyPeople} academia</p> : null}
          {registeredSlots.length ? <p className="truncate rounded bg-blue-600 px-1.5 py-0.5 text-[7px] font-extrabold text-white sm:text-[8px]">{registeredPeople} registrados</p> : null}
          {expectedWindows.length ? <p className={`truncate rounded border px-1.5 py-0.5 text-[7px] font-extrabold sm:text-[8px] ${ignoredMatchAppearance}`}>{expectedPeople} en partidos a ignorar</p> : null}
          {outsideWindows.length ? <p className="inline-flex max-w-full items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[7px] font-extrabold text-white sm:text-[8px]"><AlertTriangle size={8} /> {outsidePeople} fuera de horario</p> : null}
          {day ? <p className="hidden truncate text-[7px] text-zinc-400 sm:block">{compactNumber(day.source_crop_count)} recortes</p> : <p className="hidden truncate text-[7px] font-semibold text-amber-700 sm:block">Pendiente de análisis</p>}
        </div>
      ) : inMonth ? <p className="mt-3 text-[7px] font-semibold text-zinc-300 sm:text-[8px]">Sin datos</p> : null}
    </button>
  );
}

function shiftDate(date: string, days: number) {
  const shifted = localDate(date);
  shifted.setDate(shifted.getDate() + days);
  return isoLocalDate(shifted);
}

function minutesInDay(value: string) {
  return billingMinute(value) ?? 0;
}

function minuteLabel(minutes: number) {
  const date = new Date(2026, 0, 1, Math.floor(minutes / 60), Math.round(minutes % 60));
  return date.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
}

interface MatchScheduleTemplateDraft extends MatchScheduleTemplateItem {
  draftId: string;
  ends_at: string;
}

function templateClockMinute(value: string) {
  if (value === "24:00") return WEEK_CALENDAR_END_MINUTE;
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

function templateClockText(minute: number) {
  if (minute === WEEK_CALENDAR_END_MINUTE) return "24:00";
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function templateClockLabel(value: string) {
  const minute = templateClockMinute(value);
  if (!Number.isFinite(minute)) return value;
  if (minute === WEEK_CALENDAR_END_MINUTE) return "12:00 a. m.";
  const date = new Date(2026, 0, 1, Math.floor(minute / 60), minute % 60);
  return date.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
}

function templateClockOptions(firstMinute: number, lastMinute: number) {
  const values: string[] = [];
  for (let minute = firstMinute; minute <= lastMinute; minute += 10) values.push(templateClockText(minute));
  return values;
}

const TEMPLATE_START_OPTIONS = templateClockOptions(
  WEEK_CALENDAR_START_MINUTE,
  WEEK_CALENDAR_END_MINUTE - 30,
);
const TEMPLATE_END_OPTIONS = templateClockOptions(
  WEEK_CALENDAR_START_MINUTE + 30,
  WEEK_CALENDAR_END_MINUTE,
);

function templateDraft(item: MatchScheduleTemplateItem, index: number): MatchScheduleTemplateDraft {
  const start = templateClockMinute(item.starts_at);
  const computedEnd = Number.isFinite(start)
    ? templateClockText(start + Number(item.duration_minutes || 50))
    : "09:00";
  return {
    ...item,
    category: item.category || "registered",
    label: item.label || (item.category === "academy" ? "Academia" : "Partido registrado"),
    ends_at: item.ends_at || computedEnd,
    draftId: `${item.id ?? "new"}:${item.weekday}:${item.starts_at}:${index}`,
  };
}

function MatchScheduleTemplateDialog({
  expectedHours,
  onClose,
  onSaved,
  onExpectedHoursSaved,
  onNotify,
}: {
  expectedHours: MatchExpectedHours | null;
  onClose: () => void;
  onSaved: (payload: MatchScheduleTemplateResponse) => void;
  onExpectedHoursSaved: (hours: MatchExpectedHours) => void;
  onNotify: (text: string, tone?: ToastMessage["tone"]) => void;
}) {
  const [items, setItems] = useState<MatchScheduleTemplateDraft[]>([]);
  const [activeDay, setActiveDay] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingHours, setSavingHours] = useState(false);
  const [error, setError] = useState("");
  const [siteName, setSiteName] = useState("");
  const busy = saving || savingHours;

  useEffect(() => {
    let active = true;
    void stationApi<MatchScheduleTemplateResponse>("/api/match-schedule/template")
      .then((payload) => {
        if (!active) return;
        const drafts = (payload.items || []).map(templateDraft);
        setItems(drafts);
        setSiteName(payload.site_name || "");
        const firstDay = drafts.find((item) => item.weekday >= 0)?.weekday;
        if (firstDay != null) setActiveDay(firstDay);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "No se pudo cargar la plantilla semanal.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, busy]);

  const activeItems = items
    .filter((item) => item.weekday === activeDay)
    .sort((left, right) => left.starts_at.localeCompare(right.starts_at));

  function updateItem(draftId: string, patch: Partial<MatchScheduleTemplateDraft>) {
    setItems((current) => current.map((item) => item.draftId === draftId ? { ...item, ...patch } : item));
  }

  function addItem() {
    const lastEnd = activeItems.reduce(
      (latest, item) => Math.max(latest, templateClockMinute(item.ends_at)),
      WEEK_CALENDAR_START_MINUTE,
    );
    const startMinute = Math.max(WEEK_CALENDAR_START_MINUTE, lastEnd);
    const endMinute = Math.min(WEEK_CALENDAR_END_MINUTE, startMinute + 50);
    if (endMinute - startMinute < 30) {
      onNotify(`${FULL_WEEK_DAYS[activeDay]} ya no tiene espacio para otro bloque antes de medianoche.`, "error");
      return;
    }
    const stamp = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
    setItems((current) => [...current, {
      draftId: stamp,
      weekday: activeDay,
      starts_at: templateClockText(startMinute),
      ends_at: templateClockText(endMinute),
      duration_minutes: endMinute - startMinute,
      category: "registered",
      label: "Partido registrado",
    }]);
  }

  function removeItem(draftId: string) {
    setItems((current) => current.filter((item) => item.draftId !== draftId));
  }

  async function saveTemplate() {
    if (busy) return;
    if (!items.length) {
      onNotify("La plantilla necesita al menos un horario.", "error");
      return;
    }
    const payloadItems: MatchScheduleTemplateItem[] = [];
    for (const item of items) {
      const startMinute = templateClockMinute(item.starts_at);
      const endMinute = templateClockMinute(item.ends_at);
      const duration = endMinute - startMinute;
      if (!Number.isFinite(startMinute) || !Number.isFinite(endMinute) || duration < 30 || duration > 180) {
        setActiveDay(item.weekday);
        onNotify(`Revisa ${FULL_WEEK_DAYS[item.weekday]}: cada bloque debe durar entre 30 minutos y 3 horas.`, "error");
        return;
      }
      payloadItems.push({
        weekday: item.weekday,
        starts_at: item.starts_at,
        duration_minutes: duration,
        category: item.category,
        label: item.label.trim() || (item.category === "academy" ? "Academia" : "Partido registrado"),
      });
    }
    setSaving(true);
    try {
      const saved = await stationApi<MatchScheduleTemplateResponse>("/api/match-schedule/template", {
        method: "PUT",
        body: JSON.stringify({ items: payloadItems }),
      });
      onSaved(saved);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo guardar la plantilla semanal.";
      setError(message);
      onNotify(message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/55 p-2 backdrop-blur-[2px] sm:p-4" role="dialog" aria-modal="true" aria-label="Editar plantilla semanal">
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 shadow-2xl">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-3 sm:px-5">
          <div>
            <p className="text-[8px] font-extrabold uppercase tracking-widest text-amber-700">Configuración de la sede</p>
            <h2 className="mt-0.5 text-lg font-extrabold text-zinc-900">Plantilla semanal de horarios{siteName ? ` · ${siteName}` : ""}</h2>
            <p className="mt-1 text-[9px] text-zinc-500">Define los bloques exactos de cada día entre 8:00 a. m. y medianoche. Los cambios se comparten con el calendario de FUTSI.</p>
          </div>
          <button type="button" aria-label="Cerrar plantilla" disabled={busy} onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"><X size={16} /></button>
        </header>

        <div className="shrink-0 border-b border-zinc-200 bg-white px-3 py-2 sm:px-5">
          <div className="station-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-zinc-100 p-1" role="tablist" aria-label="Día de la plantilla">
            {FULL_WEEK_DAYS.map((label, weekday) => {
              const count = items.filter((item) => item.weekday === weekday).length;
              return (
                <button
                  key={label}
                  type="button"
                  role="tab"
                  aria-selected={activeDay === weekday}
                  onClick={() => setActiveDay(weekday)}
                  className={`min-w-[116px] flex-1 rounded-lg px-3 py-2 text-left transition ${activeDay === weekday ? "bg-white text-zinc-900 shadow-sm ring-1 ring-zinc-200" : "text-zinc-500 hover:text-zinc-800"}`}
                >
                  <strong className="block text-[9px]">{label}</strong>
                  <span className="mt-0.5 block text-[7px] font-semibold">{count} {count === 1 ? "horario" : "horarios"}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="station-scrollbar flex-1 overflow-y-auto p-3 sm:p-5">
          <MatchExpectedHoursForm
            key={expectedHours ? `${expectedHours.starts_at}:${expectedHours.ends_at}` : "unavailable"}
            hours={expectedHours}
            disabled={saving}
            onSaved={onExpectedHoursSaved}
            onSavingChange={setSavingHours}
          />
          {loading ? (
            <LoadingState label="Cargando plantilla semanal..." />
          ) : error && !items.length ? (
            <EmptyState error title="No se pudo abrir la plantilla" detail={error} />
          ) : (
            <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
              <div className="flex items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50 px-3 py-3 sm:px-4">
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-900">{FULL_WEEK_DAYS[activeDay]}</h3>
                  <p className="mt-0.5 text-[8px] text-zinc-500">Los horarios no pueden traslaparse.</p>
                </div>
                <button type="button" onClick={addItem} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-[9px] font-extrabold text-zinc-700 shadow-sm transition hover:border-amber-300 hover:bg-amber-50"><Plus size={13} /> Agregar horario</button>
              </div>
              {activeItems.length ? (
                <div className="divide-y divide-zinc-100">
                  {activeItems.map((item) => (
                    <div key={item.draftId} className="grid gap-2 p-3 sm:grid-cols-[minmax(160px,1fr)_120px_120px_150px_40px] sm:items-end">
                      <label className="min-w-0 text-[8px] font-bold uppercase tracking-wide text-zinc-500">
                        Nombre del bloque
                        <input value={item.label} maxLength={120} onChange={(event) => updateItem(item.draftId, { label: event.target.value })} className="mt-1 min-h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-[10px] font-semibold normal-case tracking-normal text-zinc-800 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100" />
                      </label>
                      <label className="text-[8px] font-bold uppercase tracking-wide text-zinc-500">
                        Empieza
                        <select value={item.starts_at} onChange={(event) => updateItem(item.draftId, { starts_at: event.target.value })} className="mt-1 min-h-10 w-full rounded-lg border border-zinc-200 bg-white px-2 text-[9px] font-semibold normal-case tracking-normal text-zinc-800 outline-none focus:border-amber-500">
                          {TEMPLATE_START_OPTIONS.map((value) => <option key={value} value={value}>{templateClockLabel(value)}</option>)}
                        </select>
                      </label>
                      <label className="text-[8px] font-bold uppercase tracking-wide text-zinc-500">
                        Termina
                        <select value={item.ends_at} onChange={(event) => updateItem(item.draftId, { ends_at: event.target.value })} className="mt-1 min-h-10 w-full rounded-lg border border-zinc-200 bg-white px-2 text-[9px] font-semibold normal-case tracking-normal text-zinc-800 outline-none focus:border-amber-500">
                          {TEMPLATE_END_OPTIONS.map((value) => <option key={value} value={value}>{templateClockLabel(value)}</option>)}
                        </select>
                      </label>
                      <label className="text-[8px] font-bold uppercase tracking-wide text-zinc-500">
                        Tipo
                        <select value={item.category} onChange={(event) => updateItem(item.draftId, { category: event.target.value as MatchScheduleTemplateItem["category"] })} className={`mt-1 min-h-10 w-full rounded-lg border px-2 text-[9px] font-extrabold normal-case tracking-normal outline-none ${item.category === "academy" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-blue-200 bg-blue-50 text-blue-800"}`}>
                          <option value="academy">Academia</option>
                          <option value="registered">Partido registrado</option>
                        </select>
                      </label>
                      <button type="button" aria-label={`Eliminar ${item.label}`} onClick={() => removeItem(item.draftId)} className="grid size-10 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"><Trash2 size={14} /></button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex min-h-44 flex-col items-center justify-center px-4 text-center">
                  <CalendarDays size={24} className="text-zinc-300" />
                  <strong className="mt-2 text-xs text-zinc-700">Sin horarios para {FULL_WEEK_DAYS[activeDay].toLowerCase()}</strong>
                  <p className="mt-1 text-[9px] text-zinc-400">Agrega academia o partidos registrados cuando la cancha opere este día.</p>
                </div>
              )}
            </section>
          )}
        </div>

        <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-zinc-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="flex flex-wrap items-center gap-2 text-[8px] font-semibold text-zinc-700"><CalendarLegend tone="bg-emerald-500" label="Academia" /><CalendarLegend tone="bg-blue-600" label="Partido registrado" /><CalendarLegend tone={`border ${ignoredMatchAppearance}`} label={ignoredMatchGroupLabel} /><CalendarLegend tone="bg-red-600" label="Fuera de horario" /></p>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border border-zinc-200 bg-white px-4 text-[9px] font-extrabold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50">Cancelar</button>
            <button type="button" disabled={loading || busy || !items.length} onClick={() => void saveTemplate()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-amber-900 px-4 text-[9px] font-extrabold text-white shadow-sm transition hover:bg-amber-950 disabled:cursor-wait disabled:opacity-50">{saving ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}{saving ? "Guardando..." : "Guardar plantilla"}</button>
          </div>
        </footer>
      </div>
    </div>
  );
}

export function MatchDayTimelineDialog({
  date,
  day,
  paperReview,
  initialWindowId,
  openedFromSummary = false,
  onClose,
  onSelectDate,
}: {
  date: string;
  day?: MatchAnalysisDay;
  paperReview?: BetisPaperReview;
  initialWindowId?: number | null;
  openedFromSummary?: boolean;
  onClose: () => void;
  onSelectDate?: (date: string) => void;
}) {
  const sortedWindows = useMemo(() => (day?.windows ?? [])
    .filter((window) => !openedFromSummary || isOutsideMatch(window) || (window.window_type === "scheduled" && !isAcademyWindow(window)))
    .sort((left, right) => left.starts_at.localeCompare(right.starts_at)), [day, openedFromSummary]);
  const [selectedWindowId, setSelectedWindowId] = useState<number | null>(null);
  const selectionContextRef = useRef("");

  useEffect(() => {
    const context = `${date}:${initialWindowId ?? "default"}`;
    setSelectedWindowId((current) => {
      const currentStillExists = sortedWindows.some((window) => window.id === current);
      if (selectionContextRef.current === context && currentStillExists) return current;
      selectionContextRef.current = context;
      const preferred = sortedWindows.find((window) => window.id === initialWindowId)
        || sortedWindows.find(isOutsideMatch)
        || sortedWindows.find((window) => window.participant_count > 0)
        || sortedWindows[0];
      return preferred?.id ?? null;
    });
  }, [date, initialWindowId, sortedWindows]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") onSelectDate?.(shiftDate(date, -1));
      if (event.key === "ArrowRight") onSelectDate?.(shiftDate(date, 1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [date, onClose, onSelectDate]);

  const selectedWindow = sortedWindows.find((window) => window.id === selectedWindowId);
  const outsideWindows = sortedWindows.filter(isOutsideMatch).length;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/55 p-2 backdrop-blur-[2px] sm:p-4" role="dialog" aria-modal="true" aria-label={`Detalle de ${dateLabel(date)}`}>
      <div className="flex max-h-[95vh] w-full max-w-[1500px] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200 bg-white px-3 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            {onSelectDate ? <button type="button" aria-label="Día anterior" onClick={() => onSelectDate(shiftDate(date, -1))} className="grid size-9 shrink-0 place-items-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-amber-50"><ChevronLeft size={16} /></button> : null}
            <div className="min-w-0">
              <p className="text-[8px] font-extrabold uppercase tracking-widest text-amber-700">Detalle del día</p>
              <h2 className="text-lg font-extrabold leading-tight text-zinc-900 sm:text-xl"><time dateTime={date}>{dateLabel(date)}</time></h2>
            </div>
            {onSelectDate ? <button type="button" aria-label="Día siguiente" onClick={() => onSelectDate(shiftDate(date, 1))} className="grid size-9 shrink-0 place-items-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-amber-50"><ChevronRight size={16} /></button> : null}
          </div>
          <div className="hidden items-center gap-5 sm:flex">
            {openedFromSummary ? dailyEvidenceGroups.map(({ status, label, tone }) => (
              <MonthStat key={status} label={label} value={sortedWindows.filter((window) => window.window_status === status).length} tone={tone} />
            )) : <>
              <MonthStat label="Programados" value={Number(day?.scheduled_count || 0)} tone="text-blue-700" />
              <MonthStat label="Con evidencia" value={Number(day?.scheduled_confirmed_count || 0)} tone="text-emerald-700" />
              <MonthStat label={ignoredMatchGroupLabel} value={sortedWindows.filter(isExpectedByHours).length} tone="text-zinc-900" />
              <MonthStat label="Recortes" value={Number(day?.source_crop_count || 0)} tone="text-zinc-800" />
            </>}
            {(!openedFromSummary || outsideWindows > 0) && <MonthStat label="Fuera de horario" value={outsideWindows} tone={outsideWindows ? "text-red-700" : "text-zinc-400"} />}
          </div>
          <button type="button" aria-label="Cerrar detalle" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"><X size={16} /></button>
        </header>

        <div className="station-scrollbar flex-1 overflow-y-auto p-3 sm:p-5">
          {!day ? (
            <EmptyState title="Sin análisis para este día" detail={`No hay recortes ni horarios procesados en esta fecha.${onSelectDate ? " Usa las flechas para revisar el día anterior o siguiente." : ""}`} />
          ) : day.status !== "complete" ? (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-[9px] font-semibold text-blue-800"><RefreshCw size={12} className="animate-spin" /> Quedan {compactNumber(day.unresolved_queue_count)} recortes por procesar; la línea de tiempo se completará al terminar la cola.</div>
          ) : null}

          {paperReview ? <div className="mb-4"><BetisPaperReviewCard review={paperReview} /></div> : null}

          {day && sortedWindows.length ? (
            <>
              <DayTimeline windows={sortedWindows} openedFromSummary={openedFromSummary} selectedWindowId={selectedWindowId} onSelectWindow={setSelectedWindowId} />
              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between">
                  <div><p className="text-[8px] font-extrabold uppercase tracking-widest text-zinc-400">Bloque seleccionado</p><p className="text-[9px] text-zinc-500">Toca otro horario en la línea para cambiar el detalle.</p></div>
                  <span className="hidden text-[8px] font-semibold text-zinc-400 sm:inline">{onSelectDate ? "← → cambia de día · " : ""}Esc cierra</span>
                </div>
                {selectedWindow ? <MatchWindowCard key={selectedWindow.id} window={selectedWindow} /> : null}
              </div>
            </>
          ) : day ? (
            <EmptyState title="Sin bloques detectados" detail="Este día no contiene partidos programados ni alertas fuera de horario." />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function DayTimeline({ windows, openedFromSummary, selectedWindowId, onSelectWindow }: { windows: MatchWindow[]; openedFromSummary: boolean; selectedWindowId: number | null; onSelectWindow: (id: number) => void }) {
  const showUnscheduledLane = !openedFromSummary || windows.some(isOutsideMatch);
  const starts = windows.map((window) => minutesInDay(window.starts_at));
  const ends = windows.map((window, index) => {
    const end = minutesInDay(window.ends_at);
    return end < starts[index] ? 1440 : end;
  });
  const startMinute = Math.max(0, Math.floor((Math.min(...starts) - 15) / 60) * 60);
  const endMinute = Math.min(1440, Math.max(startMinute + 180, Math.ceil((Math.max(...ends) + 15) / 60) * 60));
  const duration = Math.max(60, endMinute - startMinute);
  const hourMarks = Array.from({ length: Math.floor(duration / 60) + 1 }, (_, index) => startMinute + index * 60).filter((minute) => minute <= endMinute);

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm" aria-label="Línea de tiempo del día">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-3 py-2.5">
        <h3 className="text-xs font-extrabold text-zinc-900">Línea de tiempo</h3>
        {!openedFromSummary && <div className="flex flex-wrap gap-3 text-[8px] font-bold text-zinc-500"><CalendarLegend tone="bg-emerald-500" label="Academia" /><CalendarLegend tone="bg-blue-600" label="Partido registrado" /><CalendarLegend tone={`border ${ignoredMatchAppearance}`} label={ignoredMatchGroupLabel} /><CalendarLegend tone="bg-red-600" label="Fuera de horario" /></div>}
      </div>
      <div className="station-scrollbar overflow-x-auto px-3 pb-3 pt-2">
        <div className={`relative min-w-[920px] ${showUnscheduledLane ? "h-36" : "h-24"}`}>
          {hourMarks.map((minute) => {
            const left = ((minute - startMinute) / duration) * 100;
            return <div key={minute} className="absolute bottom-0 top-0 border-l border-dashed border-zinc-200" style={{ left: `${left}%` }}><span className="absolute left-1 top-0 whitespace-nowrap text-[7px] font-semibold text-zinc-400">{minuteLabel(minute)}</span></div>;
          })}
          <span className="absolute left-0 top-7 text-[7px] font-extrabold uppercase text-zinc-400">Programados</span>
          {showUnscheduledLane && <span className="absolute left-0 top-[86px] text-[7px] font-extrabold uppercase text-zinc-400">
            {openedFromSummary ? "Fuera de horario" : "Sin reserva"}
          </span>}
          {windows.map((window, index) => {
            const start = starts[index];
            const end = ends[index];
            const left = ((start - startMinute) / duration) * 100;
            const width = Math.max(1.5, ((end - start) / duration) * 100);
            const scheduled = window.window_type === "scheduled";
            const ignored = isExpectedByHours(window);
            const selected = window.id === selectedWindowId;
            const rangeLabel = `${timeLabel(window.starts_at)} — ${timeLabel(window.ends_at)} · ${window.participant_count} participantes`;
            const presentation = openedFromSummary && scheduled ? scheduledWindowPresentation(window) : undefined;
            const label = presentation?.label ?? (ignored ? ignoredMatchLabel : isOutsideMatch(window) ? "Fuera de horario" : undefined);
            const tone = presentation ? presentation.className : scheduled
              ? isAcademyWindow(window)
                ? "border-emerald-700 bg-emerald-600 text-white"
                : "border-blue-700 bg-blue-600 text-white"
              : ignored ? ignoredMatchAppearance : "border-red-600 bg-red-600 text-white";
            return (
              <button
                key={window.id}
                type="button"
                onClick={() => onSelectWindow(window.id)}
                className={`absolute z-10 h-10 overflow-hidden rounded-lg border px-1.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${tone} ${selected ? "ring-2 ring-zinc-900 ring-offset-2" : ""}`}
                style={{ left: `${left}%`, width: `${width}%`, top: scheduled ? 40 : 96 }}
                title={label ? `${label} · ${rangeLabel}` : rangeLabel}
                aria-label={label ? `${label} · ${rangeLabel}` : undefined}
                aria-pressed={selected}
              >
                <strong className="block truncate text-[8px]">{ignored ? "A ignorar" : timeLabel(window.starts_at)}</strong>
                <span className="block truncate text-[7px] opacity-80">{ignored ? `${timeLabel(window.starts_at)} · ` : ""}{window.participant_count} personas</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function MatchWindowCard({ window }: { window: MatchWindow }) {
  const scheduled = window.window_type === "scheduled";
  const expected = isExpectedByHours(window);
  const confirmed = window.window_status === "scheduled_with_evidence";
  const academy = scheduled && isAcademyWindow(window);
  const hasEvidence = Number(window.participant_count || 0) > 0;
  const [participants, setParticipants] = useState<MatchParticipant[]>(window.participants || []);
  const [videos, setVideos] = useState<MatchVideoEvidence[]>([]);
  const [evidenceLoaded, setEvidenceLoaded] = useState(false);
  const [loadingParticipants, setLoadingParticipants] = useState(false);
  const [participantError, setParticipantError] = useState("");

  const loadParticipants = useCallback(async () => {
    if (evidenceLoaded || loadingParticipants || participantError) return;
    setLoadingParticipants(true);
    setParticipantError("");
    try {
      const payload = await stationApi<{ items: MatchParticipant[]; videos?: MatchVideoEvidence[] }>(
        `/api/match-analysis/windows/${window.id}/participants`,
      );
      setParticipants(payload.items || []);
      setVideos(payload.videos || []);
      setEvidenceLoaded(true);
    } catch (reason) {
      setParticipantError(reason instanceof Error ? reason.message : "No se pudo cargar la evidencia.");
    } finally {
      setLoadingParticipants(false);
    }
  }, [evidenceLoaded, loadingParticipants, participantError, window.id]);

  useEffect(() => {
    if (hasEvidence) void loadParticipants();
  }, [hasEvidence, loadParticipants]);

  const cardTone = scheduled
    ? academy
      ? "border-emerald-200 bg-emerald-50/50"
      : "border-blue-200 bg-blue-50/50"
    : expected ? ignoredMatchAppearance : "border-red-200 bg-red-50/50";
  const accent = scheduled
    ? academy
      ? "text-emerald-700"
      : "text-blue-700"
    : expected ? "text-zinc-900" : "text-red-700";
  const label = scheduled
    ? academy
      ? confirmed
        ? "Academia · evidencia disponible"
        : "Academia · sin evidencia suficiente"
      : confirmed
        ? "Partido registrado · evidencia disponible"
      : window.window_status === "scheduled"
        ? "Próximo partido registrado"
        : window.window_status === "scheduled_insufficient_evidence"
          ? "Partido registrado · evidencia insuficiente"
          : "Partido registrado · sin evidencia"
    : expected ? `${ignoredMatchLabel} · sin reserva` : "Alerta · fuera de horario";
  const teams = scheduled
    ? `${window.home_team || "Equipo por confirmar"} vs ${window.away_team || "Equipo por confirmar"}`
    : expected ? "Detectado dentro del horario a ignorar" : "Partido detectado fuera del horario a ignorar";

  return (
    <section className={`rounded-xl border p-3 ${cardTone}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className={`text-[8px] font-extrabold uppercase tracking-wider ${accent}`}>{label}</p>
          <h4 className="mt-0.5 truncate text-xs font-bold text-zinc-900">{scheduled && window.tournament ? `${window.tournament} · ` : ""}{teams}</h4>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[9px] font-semibold text-zinc-600">
            <Clock3 size={12} className={accent} /> {timeLabel(window.starts_at)} — {timeLabel(window.ends_at)}
            <span className="font-medium text-zinc-400">
              {scheduled
                ? `· horario base · tolerancia ±${compactNumber(window.tolerance_minutes || 0)} min`
                : `· ventana analítica de ${compactNumber(window.duration_minutes)} min`}
            </span>
          </p>
          {window.evidence_starts_at && window.evidence_ends_at ? (
            <p className="mt-1 text-[8px] text-zinc-500">Evidencia observada: {timeLabel(window.evidence_starts_at)} — {timeLabel(window.evidence_ends_at)}. Este rango no se interpreta como duración exacta del partido.</p>
          ) : scheduled ? (
            <p className="mt-1 text-[8px] text-zinc-500">Todavía no hay suficientes rostros dentro de este horario.</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <WindowStat icon={<UsersRound size={11} />} label={`${compactNumber(window.participant_count)} participantes`} />
          <WindowStat icon={<ShieldCheck size={11} />} label={`${compactNumber(window.known_count)} reconocidos`} />
          <WindowStat icon={<UserRound size={11} />} label={`${compactNumber(window.unknown_count)} no reconocidos`} />
        </div>
      </div>
      {hasEvidence ? (
        participantError ? (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[9px] font-semibold text-red-700">{participantError}</div>
        ) : loadingParticipants && !participants.length ? (
          <div className="mt-3 flex min-h-20 items-center justify-center gap-2 text-[9px] font-semibold text-amber-800"><RefreshCw size={12} className="animate-spin" /> Cargando evidencia...</div>
        ) : (
          <div className="mt-3 space-y-3">
            <div>
              {!scheduled ? (
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[8px] font-extrabold uppercase tracking-wider text-red-800"><UsersRound size={11} /> Evidencia fotográfica</p>
                  <span className="text-[8px] font-semibold text-zinc-500">{compactNumber(participants.length)} personas</span>
                </div>
              ) : null}
              <div className="station-scrollbar flex gap-2 overflow-x-auto pb-1" aria-label="Evidencia fotográfica de participantes">
                {participants.map((participant) => (
                  <MatchParticipantEvidence key={`${participant.kind}:${participant.key}`} participant={participant} />
                ))}
              </div>
            </div>
            {!scheduled ? (
              videos.length ? (
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[8px] font-extrabold uppercase tracking-wider text-red-800"><Video size={11} /> Video conservado durante 7 dÃ­as</p>
                    <span className="text-[8px] font-semibold text-zinc-500">{compactNumber(videos.length)} segmentos</span>
                  </div>
                  <div className="station-scrollbar grid max-h-[520px] gap-2 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3" aria-label="Videos de evidencia">
                    {videos.map((video) => (
                      <MatchVideoEvidenceCard key={video.video_id} windowId={window.id} video={video} />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-red-200 bg-white/70 px-3 py-2 text-[8px] font-semibold text-red-700">No hay video disponible para esta alerta. La evidencia se conserva durante siete días; si el evento es anterior, el archivo ya pudo expirar.</div>
              )
            ) : null}
          </div>
        )
      ) : null}
    </section>
  );
}

function MatchVideoEvidenceCard({ windowId, video }: { windowId: number; video: MatchVideoEvidence }) {
  const source = `/api/match-analysis/windows/${windowId}/videos/${encodeURIComponent(video.video_id)}`;
  return (
    <article className="overflow-hidden rounded-lg border border-red-200 bg-white shadow-sm">
      <video className="aspect-square w-full bg-zinc-950 object-contain" controls preload="metadata" src={source}>
        Tu navegador no puede reproducir este video.
      </video>
      <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[8px]">
        <div className="min-w-0">
          <strong className="block truncate text-zinc-800">{video.camera_label || video.camera_key}</strong>
          <span className="mt-0.5 block tabular-nums text-zinc-500">{timeLabel(video.started_at)} â€” {timeLabel(video.finished_at)}</span>
        </div>
        <span className="shrink-0 rounded-md bg-red-50 px-1.5 py-1 font-bold text-red-700">7 dÃ­as</span>
      </div>
    </article>
  );
}

function WindowStat({ icon, label }: { icon: React.ReactNode; label: string }) {
  return <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-white px-2 py-1 text-[8px] font-bold text-zinc-600">{icon}{label}</span>;
}

function MatchParticipantEvidence({ participant }: { participant: MatchParticipant }) {
  const fallback = `/api/images/${participant.kind === "known" ? "person" : "unknown"}/${encodeURIComponent(participant.key)}`;
  const [src, setSrc] = useState(`/api/match-analysis/evidence/${participant.best_crop_id}`);
  return (
    <div className="w-24 shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-sm">
      <img
        className="h-20 w-full bg-zinc-100 object-cover"
        src={src}
        alt={`Evidencia de ${participant.name}`}
        loading="lazy"
        decoding="async"
        onError={(event) => {
          if (src !== fallback) setSrc(fallback);
          else event.currentTarget.style.visibility = "hidden";
        }}
      />
      <div className="p-1.5">
        <strong className="block truncate text-[8px] text-zinc-800" title={participant.name}>{participant.name}</strong>
        <span className="mt-0.5 block truncate text-[7px] text-zinc-400">
          {participant.kind === "known" ? identityTypeLabel(participant.person_type) : "No reconocido"}
        </span>
        <span
          className="mt-1 flex items-center gap-1 text-[7px] font-semibold tabular-nums text-zinc-600"
          title={`Recorte capturado a las ${cropTimeLabel(participant.best_crop_seen_at || participant.first_seen_at)}`}
        >
          <Clock3 size={8} className="shrink-0 text-amber-700" />
          {cropTimeLabel(participant.best_crop_seen_at || participant.first_seen_at)}
        </span>
      </div>
    </div>
  );
}

function cropTimeLabel(value: string) {
  if (!value) return "Hora no disponible";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Hora no disponible";
  return parsed.toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: MATCH_BILLING_TIME_ZONE,
  });
}

function timeLabel(value: string) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", timeZone: MATCH_BILLING_TIME_ZONE });
}
