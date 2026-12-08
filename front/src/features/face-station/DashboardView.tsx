import { memo, useEffect, useMemo, useRef, useState } from "react";
import { BriefcaseBusiness, ChevronRight, CupSoda, RefreshCw, ShieldCheck, Trophy, UsersRound } from "lucide-react";
import { stationApi } from "./api";
import { attendanceMonths, attendancePeriodLabel } from "./attendanceBase";
import { loadBeverageReport, loadDailyBeverageGroups, readBeverageVerdicts, summarizeBeverageReview } from "./beverageReview";
import type { BeverageReport } from "./beverageReview";
import { Button, panelClass } from "./components";
import { compactNumber, currency } from "./format";
import { AcademyRegistrationSummary } from "./AcademyRegistrationSummary";
import { DashboardIncomeCard } from "./DashboardIncomeCard";
import { calculateMonthlyExpectedIncome, dashboardMatchLabels, loadStationDashboard } from "./dashboardSummary";
import type { DashboardMatchGroup, StationDashboardSummary } from "./dashboardSummary";
import { loadDashboardUnknownAttendance } from "./attendanceVisualReview";

export type DashboardSection = "known-students" | "unrecognized-minors" | "known-adults" | "unrecognized-adults" | "collaborators" | "attendance-base" | "matches" | "beverages" | DashboardMatchGroup;

type DashboardMetric = {
  section: DashboardSection;
  label: string;
  value?: number;
  detail?: string;
  income?: { id: "known" | "unknown" | "registered" | "outside"; amount: number | null };
  icon: typeof Trophy;
  tone: string;
};

export const DashboardView = memo(function DashboardView({ month, onMonthChange, onNavigate, completionKey, evidenceRevision }: {
  month: string;
  onMonthChange: (month: string) => void;
  onNavigate: (section: DashboardSection, month: string) => void;
  completionKey: string | null;
  evidenceRevision: number;
}) {
  const [data, setData] = useState<StationDashboardSummary | null>(null);
  const [unknownAttendance, setUnknownAttendance] = useState<{ month: string; total: number }>();
  const [beverageReports, setBeverageReports] = useState<{ month: string; data: { legacy: BeverageReport | null; groups: string[][] | null } | "unavailable" }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [analysisRevision, setAnalysisRevision] = useState(0);
  const lastCompletion = useRef(completionKey);
  const validMonth = attendanceMonths(month, 1).length > 0;
  const visibleData = data?.month === month ? data : null;
  const visibleUnknown = unknownAttendance?.month === month ? unknownAttendance : undefined;
  const beverageData = beverageReports?.month === month ? beverageReports.data : undefined;
  const beverageSummary = useMemo(() => validMonth && beverageData && beverageData !== "unavailable"
    ? summarizeBeverageReview(beverageData.legacy, month, readBeverageVerdicts(), beverageData.groups)
    : null, [beverageData, month, validMonth]);

  useEffect(() => {
    if (completionKey === null) return;
    if (lastCompletion.current !== null && lastCompletion.current !== completionKey) {
      setAnalysisRevision((revision) => revision + 1);
    }
    lastCompletion.current = completionKey;
  }, [completionKey]);

  useEffect(() => {
    if (!validMonth) { setError(""); setLoading(false); return; }
    setError("");
    const controller = new AbortController();
    setLoading(true);
    loadStationDashboard(month, <T,>(path: string) => stationApi<T>(path, { signal: controller.signal }))
      .then((summary) => {
        if (controller.signal.aborted) return;
        setData(summary);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          controller.abort();
          setError(reason instanceof Error ? reason.message : "No se pudo cargar el resumen.");
          setLoading(false);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [analysisRevision, evidenceRevision, month, refresh, validMonth]);

  useEffect(() => {
    if (!validMonth) return;
    const controller = new AbortController();
    Promise.all([loadBeverageReport(controller.signal), loadDailyBeverageGroups(month, controller.signal)])
      .then(([legacy, groups]) => { if (!controller.signal.aborted) setBeverageReports({ month, data: { legacy, groups } }); })
      .catch(() => { if (!controller.signal.aborted) setBeverageReports({ month, data: "unavailable" }); });
    return () => controller.abort();
  }, [month, refresh, validMonth]);

  useEffect(() => {
    if (!validMonth) return;
    const controller = new AbortController();
    void loadDashboardUnknownAttendance(month, null, <T,>(path: string) => stationApi<T>(path, { signal: controller.signal }))
      .then(({ total }) => { if (!controller.signal.aborted) setUnknownAttendance({ month, total }); })
      .catch(() => { if (!controller.signal.aborted) setUnknownAttendance(undefined); });
    return () => controller.abort();
  }, [analysisRevision, evidenceRevision, month, refresh, validMonth]);

  function reload() { setRefresh((value) => value + 1); }

  function refreshSavedRates(monthlyFee: number, matchFee: number) {
    setData((current) => current ? { ...current, monthlyFee, matchFee } : current);
    // If a refresh was already in flight, reload from the saved rates rather than
    // letting the earlier response overwrite the confirmed values.
    if (loading) reload();
  }

  const income = calculateMonthlyExpectedIncome(visibleData);
  const incomeRows: DashboardMetric[] = [
    {
      section: "known-students", label: "Niños conocidos", value: visibleData?.knownStudents,
      income: { id: "known", ...income.known }, icon: ShieldCheck, tone: "bg-emerald-50 text-emerald-700",
    },
    {
      section: "unrecognized-minors", label: "Niños desconocidos",
      value: visibleData?.confirmedMinors,
      income: { id: "unknown", ...income.unknown },
      icon: UsersRound, tone: "bg-sky-50 text-sky-700",
    },
  ];
  const matchRows: DashboardMetric[] = [
    {
      section: "registered-matches", label: dashboardMatchLabels["registered-matches"], value: visibleData?.registeredMatches,
      income: { id: "registered", ...income.registered }, icon: Trophy, tone: "bg-emerald-50 text-emerald-700",
    },
    {
      section: "unregistered-matches", label: dashboardMatchLabels["unregistered-matches"], value: visibleData?.unregisteredMatches,
      income: { id: "outside", amount: null }, icon: Trophy, tone: "bg-red-50 text-red-700",
    },
  ];
  const otherRows: DashboardMetric[] = [
    { section: "collaborators", label: "Colaboradores", value: visibleData?.collaborators, icon: BriefcaseBusiness, tone: "bg-cyan-50 text-cyan-700" },
    { section: "attendance-base", label: "Total de desconocidos", value: visibleUnknown?.total, icon: UsersRound, tone: "bg-sky-50 text-sky-700" },
  ];
  const beverages: DashboardMetric = {
    section: "beverages", label: "Bebidas por revisar", value: beverageSummary?.pending,
    detail: beverageSummary ? `${compactNumber(beverageSummary.confirmed)} ${beverageSummary.confirmed === 1 ? "confirmado" : "confirmados"} · ${compactNumber(beverageSummary.dismissed)} ${beverageSummary.dismissed === 1 ? "descartado" : "descartados"}`
      : beverageData === "unavailable" ? "No disponible" : validMonth && beverageData !== undefined ? "Sin análisis este mes" : "",
    icon: CupSoda, tone: "bg-amber-50 text-amber-700",
  };

  return (
    <div className="station-dashboard" data-testid="station-dashboard">
      <header className="flex flex-wrap items-center justify-between gap-1.5">
        <div><h1 className="text-lg font-semibold tracking-tight sm:text-2xl">Dashboard</h1><p className="station-dashboard-subtitle hidden text-xs text-muted-foreground sm:block">Resumen de {attendancePeriodLabel(month)}</p></div>
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <label><span className="sr-only">Mes</span>
            <input type="month" min="0001-01" max="9998-12" value={month} onChange={(event) => onMonthChange(event.target.value)} className="block h-9 w-32 rounded-md border border-input bg-card px-2 text-xs text-foreground sm:w-40" />
          </label>
          <Button type="button" aria-label="Actualizar" disabled={loading || !validMonth} onClick={reload}><RefreshCw size={14} className={loading ? "animate-spin" : ""} /><span className="hidden sm:inline">Actualizar</span></Button>
        </div>
      </header>
      {error ? <div role="alert" className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-800"><span>No se pudo actualizar el resumen.</span><button type="button" onClick={reload} className="font-semibold underline underline-offset-2">Reintentar</button></div> : null}
      {!validMonth || loading ? <p className={validMonth ? "sr-only" : "text-xs text-muted-foreground"} role="status">{!validMonth ? "Selecciona un mes válido." : "Actualizando resumen…"}</p> : null}
      <section className={panelClass} aria-label="Mensualidades de Academia Betis">
        <div className="station-dashboard-income-columns station-dashboard-income-heading border-b border-border text-[10px] font-medium text-muted-foreground">
          <span className="text-left font-semibold">Academia Betis</span>
          <span>Cantidad</span>
          <span>Mensualidad estimada</span>
        </div>
        <ul className="divide-y divide-border" aria-label="Detalle del ingreso esperado" aria-busy={loading}>
          {incomeRows.map((row) => (
            <li key={row.section}>
              <DashboardListRow metric={row} disabled={!validMonth} onOpen={() => onNavigate(row.section, month)} />
            </li>
          ))}
        </ul>
        <DashboardIncomeCard summary={visibleData} total={income.tuitionTotal} loading={validMonth && loading} onRatesSaved={refreshSavedRates} />
        {validMonth && <AcademyRegistrationSummary month={month} refresh={refresh} />}
      </section>
      <section className={panelClass} aria-label="Partidos de adultos">
        <div className="station-dashboard-income-columns station-dashboard-income-heading border-b border-border text-[10px] font-medium text-muted-foreground">
          <span className="text-left font-semibold">Partidos de adultos</span>
          <span>Cantidad</span>
          <span>Valor de referencia</span>
        </div>
        <ul className="divide-y divide-border">
          {matchRows.map((row) => (
            <li key={row.section}><DashboardListRow metric={row} disabled={!validMonth} onOpen={() => onNavigate(row.section, month)} /></li>
          ))}
        </ul>
      </section>
      <ul className={`${panelClass} divide-y divide-border`} aria-label="Otros datos del mes">
        {otherRows.map((row) => (
          <li key={row.section}>
            <DashboardListRow metric={row} disabled={!validMonth} onOpen={() => onNavigate(row.section, month)} />
          </li>
        ))}
      </ul>
      <div className={panelClass}><DashboardListRow metric={beverages} onOpen={() => onNavigate("beverages", month)} /></div>
    </div>
  );
});

function DashboardListRow({ metric, disabled = false, onOpen }: { metric: DashboardMetric; disabled?: boolean; onOpen: () => void }) {
  const { section, label, value, detail, income, icon: Icon, tone } = metric;
  return (
    <button
      type="button"
      data-testid={`dashboard-details-${section}`}
      disabled={disabled}
      onClick={onOpen}
      className={`station-dashboard-row ${income ? "station-dashboard-income-columns" : "flex"} w-full items-center gap-2 text-left transition-colors hover:bg-muted/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:opacity-50 sm:gap-3`}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <span className={`station-dashboard-icon grid shrink-0 place-items-center rounded-md ${tone}`}><Icon size={15} aria-hidden="true" /></span>
        <span className="min-w-0">
          <span className="block text-xs font-semibold leading-tight sm:text-sm">{label}</span>
          {detail && <span className="station-dashboard-detail block text-muted-foreground">{detail}</span>}
        </span>
      </span>
      <strong data-testid={`dashboard-count-${section}`} className="station-dashboard-row-value shrink-0 font-semibold tracking-tight tabular-nums">{value === undefined ? "—" : compactNumber(value)}</strong>
      {income && <span className="text-right leading-tight">
        <span className="sr-only">Valor estimado </span>
        <strong data-testid={`dashboard-income-${income.id}`} className="text-xs font-semibold tabular-nums sm:text-sm">{income.amount === null ? "—" : currency(income.amount)}</strong>
      </span>}
      <ChevronRight size={15} aria-hidden="true" className="shrink-0 text-muted-foreground" />
    </button>
  );
}
