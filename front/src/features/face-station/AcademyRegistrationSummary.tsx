import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { stationApi } from "./api";
import { attendancePeriodLabel } from "./attendanceBase";
import { compactNumber } from "./format";

type Coverage = { registered: number; total: number };
type RegistrationSummary = {
  months: Record<string, { regular: Coverage; cumulative: Coverage; trial: number }>;
};

const percentage = new Intl.NumberFormat("es-MX", { style: "percent", maximumFractionDigits: 1 });
const emptyCoverage = { registered: 0, total: 0 };

export function AcademyRegistrationSummary({ month, refresh }: { month: string; refresh: number }) {
  const [summary, setSummary] = useState<RegistrationSummary | "unavailable">();
  useEffect(() => {
    const controller = new AbortController();
    stationApi<RegistrationSummary>("/static/betis-academy/registration.json", {
      signal: controller.signal,
      cache: "no-cache",
    }).then((payload) => {
      if (!controller.signal.aborted) setSummary(payload);
    }).catch(() => {
      if (!controller.signal.aborted) setSummary("unavailable");
    });
    return () => controller.abort();
  }, [month, refresh]);

  if (!summary || summary === "unavailable") {
    return (
      <div role="status" className="flex items-center gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
        {!summary && <LoaderCircle aria-hidden="true" size={14} className="text-emerald-600 motion-safe:animate-spin" />}
        {summary ? "Cobertura de registros no disponible" : "Cargando cobertura de registros…"}
      </div>
    );
  }

  const monthly = summary.months[month];
  const months = Object.keys(summary.months).filter((key) => key <= month).sort();
  const last = months.at(-1);
  const accumulated = last ? summary.months[last].cumulative : emptyCoverage;
  const range = last && (months[0] === last
    ? attendancePeriodLabel(last)
    : `${attendancePeriodLabel(months[0])} a ${attendancePeriodLabel(last)}`);

  return (
    <dl aria-label="Cobertura de registros de Academia Betis" className="grid divide-y divide-border border-t border-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      <CoverageMetric label="Registrados este mes" coverage={monthly?.regular ?? emptyCoverage} detail="4 días o más" />
      <CoverageMetric label="Registrados en el acumulado" coverage={accumulated} detail={range} />
      <div className="px-3 py-2 sm:px-4">
        <dt className="text-xs font-medium text-muted-foreground">Posible periodo de prueba</dt>
        <dd className="text-lg font-semibold tabular-nums">{compactNumber(monthly?.trial ?? 0)}</dd>
        <dd className="text-xs text-muted-foreground">1–3 días este mes</dd>
      </div>
    </dl>
  );
}

function CoverageMetric({ label, coverage, detail }: { label: string; coverage: Coverage; detail?: string }) {
  const { registered, total } = coverage;
  return (
    <div className="px-3 py-2 sm:px-4">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums text-emerald-700">{total ? percentage.format(registered / total) : "—"}</dd>
      <dd className="text-xs text-muted-foreground">
        {total ? `${compactNumber(registered)} de ${compactNumber(total)}` : "Sin alumnos con 4 días o más"}
        {detail && total > 0 ? ` · ${detail}` : ""}
      </dd>
    </div>
  );
}
