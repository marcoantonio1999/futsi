import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, LoaderCircle, UserRound } from "lucide-react";
import { stationApi, toQuery } from "./api";
import { Button, SectionHeading } from "./components";
import { compactNumber, dateLabel } from "./format";
import type { AgeGroup } from "./AgeReviewView";
import type { CropEvidence } from "./types";

type Attendee = { key: string; name: string; crop_id: number | null; alternate_crop_ids?: number[]; age_group?: AgeGroup; age_source?: "manual" | "mivolo" | null };
type DailyGroup = { code: string; category: string; attendees: Attendee[] };
type DailyBlock = {
  starts_at: string;
  ends_at: string;
  coverage: "captured" | "missing" | "future" | "pending";
  groups: DailyGroup[];
  unknowns: Attendee[];
};
type AcademyReport = { day: string; blocks: DailyBlock[]; out_of_schedule?: Attendee[] };
type DayResult = { report: AcademyReport } | { error: string };
type Counts = { known: number; outOfSchedule: number; unknown: number; possible: number; allUnknown: number; reportedUnknown: number; adults: number; possibleAdults: number; total: number; reportedTotal: number };
type AcademyDaySummary = { day: string; has_data: boolean; known: number; out_of_schedule: number; unknown: number; possible: number; all_unknown: number; adults: number; possible_adults: number };
type WeekResult = { counts: Counts | undefined } | { error: string };
type DevCount = Exclude<keyof Counts, "reportedUnknown" | "reportedTotal">;
type PeopleCount = Exclude<keyof Counts, "total" | "reportedTotal">;
type CandidateReference = { key: string; name: string; kind: IdentityKind };
type ReviewCandidate = { id: string; day: string; crop_id: number; alternate_crop_ids?: number[]; seen_at: string; reference: CandidateReference | null; reference_confirmed: boolean; review_only?: boolean };
type CountRow = { key: keyof Counts; label: string; detail?: boolean };
type IdentityKind = "person" | "unknown";
type PersonEntry = { person: Attendee; identityKind: IdentityKind; day: string };
type AttendanceWindow = Pick<DailyBlock, "starts_at" | "ends_at">;
type PeopleList = { label: string; identityKind: IdentityKind; people: Attendee[]; context?: string; window?: AttendanceWindow; summaryVisible?: boolean; confirmationGroup?: "minor" | "adult" };
type View =
  | { kind: "week" }
  | { kind: "day"; day: string }
  | { kind: "total"; day?: string; fromDay?: boolean }
  | { kind: "summary-people"; key: PeopleCount; day?: string }
  | ({ kind: "people"; day: string } & PeopleList);

const dateInMexico = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit",
});
const headerDate = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "short" });
const weekdayLabels = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"];
const outOfScheduleRow = { key: "outOfSchedule", label: "Conocidos sin grupo programado", detail: true } as const;
const devCountRows: { key: DevCount; label: string; detail?: boolean }[] = [
  { key: "known", label: "Conocidos" },
  outOfScheduleRow,
  { key: "allUnknown", label: "Desconocidos" },
  { key: "possibleAdults", label: "Posibles adultos", detail: true },
  { key: "possible", label: "Posibles menores", detail: true },
  { key: "unknown", label: "Menores", detail: true },
  { key: "adults", label: "Adultos", detail: true },
  { key: "total", label: "Total de asistencia" },
];
const summaryCountRows: CountRow[] = [
  { key: "known", label: "Conocidos" },
  outOfScheduleRow,
  { key: "reportedUnknown", label: "Desconocidos" },
  { key: "reportedTotal", label: "Total" },
];
const panelClass = "overflow-hidden rounded-xl border border-border bg-card";
const tableHeaderClass = "bg-muted/50 text-xs text-muted-foreground";
const cellClass = "px-3 py-3 sm:px-5";
const countLinkClass = "min-h-8 min-w-8 rounded-md px-2 font-semibold text-emerald-800 underline decoration-emerald-300 underline-offset-4 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-emerald-600";

function shiftDay(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function mondayOf(day: string) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return shiftDay(day, -((weekday + 6) % 7));
}

const currentMonday = () => mondayOf(dateInMexico.format(new Date()));
const confirmedMinors = (people: Attendee[]) => people.filter((person) => person.age_group === "minor" && person.age_source === "manual");
const possibleAdults = (people: Attendee[]) => people.filter((person) => person.age_group === "adult" && person.age_source !== "manual");
const possibleMinors = (people: Attendee[]) => people.filter((person) => person.age_group === "minor" && person.age_source !== "manual");

function uniquePeople(people: Attendee[]) {
  const byKey = new Map<string, Attendee>();
  for (const person of people) {
    const previous = byKey.get(person.key);
    if (!previous || (!previous.crop_id && person.crop_id)) byKey.set(person.key, person);
    else if (person.crop_id && previous.crop_id !== person.crop_id && !previous.alternate_crop_ids?.includes(person.crop_id)) {
      byKey.set(person.key, { ...previous, alternate_crop_ids: [...(previous.alternate_crop_ids ?? []), person.crop_id] });
    }
  }
  return Array.from(byKey.values());
}

function dayAttendance(report: AcademyReport) {
  const outOfSchedule = report.out_of_schedule ?? [];
  const known = uniquePeople([
    ...report.blocks.flatMap((block) => block.groups.flatMap((group) => group.attendees)),
    ...outOfSchedule,
  ]);
  const allUnknown = uniquePeople(report.blocks.flatMap((block) => block.unknowns));
  const unknown = confirmedMinors(allUnknown);
  const possible = possibleMinors(allUnknown);
  const adults = allUnknown.filter((person) => person.age_group === "adult" && person.age_source === "manual");
  const hasData = known.length + allUnknown.length > 0 || report.blocks.some((block) => block.coverage === "captured");
  return { known, outOfSchedule, unknown, possible, reportedUnknown: [...unknown, ...possible], adults, possibleAdults: possibleAdults(allUnknown), allUnknown, hasData };
}

function dayCounts(day: AcademyDaySummary): Counts | undefined {
  if (!day.has_data) return undefined;
  const reportedUnknown = day.unknown + day.possible;
  return {
    known: day.known, outOfSchedule: day.out_of_schedule, unknown: day.unknown, possible: day.possible,
    allUnknown: day.all_unknown, reportedUnknown, adults: day.adults, possibleAdults: day.possible_adults,
    total: day.known + day.unknown, reportedTotal: day.known + reportedUnknown,
  };
}

function countsFromDetail(report: AcademyReport) {
  const day = dayAttendance(report);
  return dayCounts({
    day: report.day, has_data: day.hasData, known: day.known.length, out_of_schedule: day.outOfSchedule.length,
    unknown: day.unknown.length, possible: day.possible.length, all_unknown: day.allUnknown.length,
    adults: day.adults.length, possible_adults: day.possibleAdults.length,
  });
}

function weekDates(weekStart: string) {
  return weekdayLabels.map((label, i) => ({ label, day: shiftDay(weekStart, i) }));
}

function summaryPeople(report: AcademyReport, key: PeopleCount): PersonEntry[] {
  const attendance = dayAttendance(report);
  const entries = (people: Attendee[], identityKind: IdentityKind) =>
    people.map((person) => ({ person, identityKind, day: report.day }));
  if (key === "known") return entries(attendance.known, "person");
  if (key === "outOfSchedule") return entries(attendance.outOfSchedule, "person");
  return entries(attendance[key], "unknown");
}

function AttendanceSpinner() {
  return <LoaderCircle size={16} aria-hidden="true" className="shrink-0 text-emerald-700 motion-safe:animate-spin" />;
}

function AttendanceLoading() {
  return <p role="status" className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">
    <AttendanceSpinner /> Cargando asistencia…
  </p>;
}

function countLabel(count: number | undefined) {
  return count === undefined ? "—" : compactNumber(count);
}

export function BetisAcademyView({ initialDay, devMode, onValidate }: { initialDay?: string; devMode: boolean; onValidate: (day: string, pending?: true) => void }) {
  const [weekStart, setWeekStart] = useState(() => initialDay ? mondayOf(initialDay) : currentMonday());
  const [view, setView] = useState<View>(() => initialDay ? { kind: "day", day: initialDay } : { kind: "week" });
  const [days, setDays] = useState<Record<string, DayResult>>({});
  const [weekResults, setWeekResults] = useState<Record<string, WeekResult>>({});
  const [attempt, setAttempt] = useState(0);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [confirmationError, setConfirmationError] = useState("");
  const reviewRevision = useRef<string | undefined>(undefined);
  const detailRevision = useRef(new Map<string, number>());
  const summaryKey = view.kind === "summary-people"
    ? (!devMode && view.key === "unknown" ? "reportedUnknown" : view.key) : undefined;
  const showPeople = devMode || view.kind === "total" || summaryKey === "known" || summaryKey === "outOfSchedule" || summaryKey === "reportedUnknown"
    || (view.kind === "people" && view.summaryVisible);
  const showWeek = view.kind === "week" || (view.kind !== "day" && !showPeople);
  const detailScope = view.kind === "day" ? view.day : view.kind === "week" || showWeek ? undefined : view.day ?? "week";

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function refreshReviewRevision() {
      try {
        const { revision } = await stationApi<{ revision: string }>("/api/unknown-age-review/revision", { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (reviewRevision.current !== undefined && reviewRevision.current !== revision) setAttempt((value) => value + 1);
        reviewRevision.current = revision;
      } catch {
        // The currently displayed week remains available if the poll fails.
      }
      if (!controller.signal.aborted) timer = window.setTimeout(() => void refreshReviewRevision(), 15000);
    }
    void refreshReviewRevision();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!showWeek) return;
    const controller = new AbortController();
    const dates = weekDates(weekStart).map(({ day }) => day);
    function applyWeek(summary: AcademyDaySummary[]) {
      if (!controller.signal.aborted) {
        setWeekResults(Object.fromEntries(summary.map((day) => [day.day, { counts: dayCounts(day) }])));
      }
    }

    async function loadDays(requested: string[]) {
      await Promise.all(requested.map(async (day) => {
        try {
          const report = await stationApi<AcademyReport>(`/api/academy/betis?day=${day}`, { signal: controller.signal });
          if (controller.signal.aborted) return;
          detailRevision.current.set(day, attempt);
          setDays((previous) => ({ ...previous, [day]: { report } }));
          setWeekResults((previous) => ({ ...previous, [day]: { counts: countsFromDetail(report) } }));
        } catch (error) {
          if (!controller.signal.aborted) setWeekResults((previous) => ({ ...previous, [day]: { error: String(error) } }));
        }
      }));
    }

    async function loadWeek() {
      const today = dateInMexico.format(new Date());
      if (attempt === 0) {
        const summary = await stationApi<{ days: AcademyDaySummary[] }>(
          `/static/betis-academy/weekly/${weekStart}.json`,
          { cache: "no-cache", signal: controller.signal },
        ).catch(() => null);
        if (controller.signal.aborted) return;
        const savedDays = Array.isArray(summary?.days) ? summary.days : [];
        if (savedDays.length > 0 || weekStart === mondayOf(today)) {
          const saved = new Map(savedDays.map((day) => [day.day, day]));
          const entries: Record<string, WeekResult> = {};
          const live: string[] = [];
          for (const day of dates) {
            const row = saved.get(day);
            if (day > today) entries[day] = { counts: undefined };
            else if (row && day < today) entries[day] = { counts: dayCounts(row) };
            else live.push(day);
          }
          setWeekResults(entries);
          await loadDays(live);
          return;
        }
      }
      const response = await fetch(`/api/academy/betis/weekly?start=${weekStart}`, { signal: controller.signal });
      if (response.status === 404) {
        // The station can serve new UI assets before the API process reloads.
        await loadDays(dates);
        return;
      }
      if (!response.ok) throw new Error("No se pudo cargar la semana.");
      const { days: summary }: { days: AcademyDaySummary[] } = await response.json();
      applyWeek(summary);
    }
    void loadWeek().catch((error: Error) => {
      if (!controller.signal.aborted) setWeekResults(Object.fromEntries(dates.map((day) => [day, { error: error.message }])));
    });
    return () => controller.abort();
  }, [weekStart, attempt, showWeek]);

  useEffect(() => {
    if (!detailScope) return;
    const controller = new AbortController();
    const dates = detailScope === "week" ? weekDates(weekStart).map(({ day }) => day) : [detailScope];
    for (const day of dates) {
      if (detailRevision.current.get(day) === attempt) continue;
      void stationApi<AcademyReport>(`/api/academy/betis?day=${day}`, { signal: controller.signal })
        .then((report) => {
          if (!controller.signal.aborted) {
            detailRevision.current.set(day, attempt);
            setDays((previous) => ({ ...previous, [day]: { report } }));
          }
        })
        .catch((error: Error) => {
          if (!controller.signal.aborted) setDays((previous) => ({ ...previous, [day]: { error: error.message } }));
        });
    }
    return () => controller.abort();
  }, [weekStart, attempt, detailScope]);

  function changeWeek(offset: number) {
    detailRevision.current.clear();
    setDays({});
    setWeekResults({});
    setWeekStart(shiftDay(weekStart, offset));
  }

  function retryWeek() {
    setDays({});
    setWeekResults({});
    setAttempt((value) => value + 1);
  }

  async function confirmAge(person: Attendee, ageGroup: "minor" | "adult") {
    setConfirming(person.key);
    setConfirmationError("");
    try {
      await stationApi(`/api/unknown-age-review/${encodeURIComponent(person.key)}`, {
        method: "PUT", body: JSON.stringify({ age_group: ageGroup }),
      });
      setView((current) => current.kind === "people" && current.confirmationGroup === ageGroup
        ? { ...current, people: current.people.filter((item) => item.key !== person.key) }
        : current);
      setDays((previous) => Object.fromEntries(Object.entries(previous).map(([day, result]) => [day,
        "report" in result ? { report: { ...result.report, blocks: result.report.blocks.map((block) => ({
          ...block, unknowns: block.unknowns.map((item) => item.key === person.key
            ? { ...item, age_group: ageGroup, age_source: "manual" } : item),
        })) } } : result,
      ])));
      setAttempt((value) => value + 1);
    } catch (error) {
      setConfirmationError(error instanceof Error ? error.message : "No se pudo guardar la clasificación.");
    } finally {
      setConfirming(null);
    }
  }

  const selectedDay = view.kind === "day" ? days[view.day] : undefined;
  const isWeekList = view.kind === "summary-people" && !view.day;
  const listDays = view.kind === "summary-people" || view.kind === "total"
    ? (view.day ? [view.day] : weekDates(weekStart).map(({ day }) => day))
    : [];
  const adultReport = view.kind === "people" && view.confirmationGroup === "adult" ? days[view.day] : undefined;
  const entries: PersonEntry[] = summaryKey ? listDays.flatMap((day) => {
    const result = days[day];
    return result && "report" in result ? summaryPeople(result.report, summaryKey) : [];
  }) : view.kind === "people" ? (
    (adultReport && "report" in adultReport ? dayAttendance(adultReport.report).possibleAdults : view.people)
      .map((person) => ({ person, identityKind: view.identityKind, day: view.day }))
  ) : [];
  const listLabel = summaryKey
    ? [...devCountRows, ...summaryCountRows].find(({ key }) => key === summaryKey)?.label
    : view.kind === "people" ? view.label : undefined;
  const confirmationGroup = view.kind === "summary-people"
    ? view.key === "possibleAdults" ? "adult" : view.key === "possible" ? "minor" : undefined
    : view.kind === "people" ? view.confirmationGroup : undefined;
  const action = confirmationGroup === "adult" ? "Confirmar adulto" : "Confirmar menor";
  const listLoading = listDays.some((day) => !days[day]);
  const listFailed = listDays.some((day) => days[day] && "error" in days[day]);
  const showCropGallery = devMode && entries.some(({ identityKind }) => identityKind === "unknown");

  return (
    <section className="space-y-4">
      <SectionHeading title="Academia Betis" />
      {view.kind === "week" || (view.kind !== "day" && !showPeople) ? (
        <WeekAttendance
          weekStart={weekStart}
          results={weekResults}
          onChangeWeek={changeWeek}
          onOpenDay={(day) => setView({ kind: "day", day })}
          onOpenTotal={(day) => {
            setConfirmationError("");
            setView({ kind: "total", day });
          }}
          devMode={devMode}
          onOpenPeople={(key, day) => {
            setConfirmationError("");
            setView({ kind: "summary-people", key, day });
          }}
          onRetry={retryWeek}
        />
      ) : view.kind === "day" ? (
        <section className={panelClass} aria-label="Detalle por día">
          <DetailHeader title={dateLabel(view.day)} backLabel="Volver a la semana" onBack={() => setView({ kind: "week" })} />
          {selectedDay && "report" in selectedDay ? (
            <DayAttendance report={selectedDay.report} devMode={devMode} onValidate={devMode ? () => onValidate(view.day) : undefined}
              onOpenTotal={() => {
                setConfirmationError("");
                setView({ kind: "total", day: view.day, fromDay: true });
              }}
              onOpenPeople={(list) => {
                setConfirmationError("");
                setView({ kind: "people", day: view.day, ...list });
              }} />
          ) : selectedDay ? (
            <div className="space-y-3 p-4 text-sm">
              <p role="alert" className="text-destructive">{selectedDay.error}</p>
              <Button type="button" onClick={retryWeek}>Reintentar</Button>
            </div>
          ) : <AttendanceLoading />}
        </section>
      ) : view.kind === "total" ? (
        <section className={panelClass} aria-label="Total de asistencia">
          <DetailHeader title="Total de asistencia" backLabel={view.fromDay ? "Volver al día" : "Volver a la semana"}
            onBack={() => setView(view.fromDay && view.day ? { kind: "day", day: view.day } : { kind: "week" })}>
            <p className="text-sm text-muted-foreground">{view.day ? dateLabel(view.day) : weekLabel(weekStart)}</p>
          </DetailHeader>
          {listLoading && <AttendanceLoading />}
          {listFailed && <div className="px-4 py-2"><Button type="button" onClick={retryWeek}>Reintentar días pendientes</Button></div>}
          <TotalAttendance
            days={listDays}
            reports={listDays.flatMap((day) => {
              const result = days[day];
              return result && "report" in result ? [result.report] : [];
            })}
            loading={listLoading}
            devMode={devMode}
            confirmingAge={confirming}
            ageError={confirmationError}
            onConfirmAge={(person) => void confirmAge(person, "minor")}
            onUpdate={(report) => {
              setDays((previous) => ({ ...previous, [report.day]: { report } }));
              setWeekResults((previous) => ({ ...previous, [report.day]: { counts: countsFromDetail(report) } }));
              setAttempt((value) => value + 1);
            }}
          />
        </section>
      ) : (
        <section className={panelClass} aria-label={listLabel}>
          <DetailHeader title={listLabel ?? ""} backLabel={view.kind === "people" ? "Volver al día" : "Volver a la semana"}
            onBack={() => setView(view.kind === "people" ? { kind: "day", day: view.day } : { kind: "week" })}>
            <p className="text-sm text-muted-foreground">
              {view.day ? dateLabel(view.day) : weekLabel(weekStart)}
              {view.kind === "people" && view.context ? ` · ${view.context}` : ""}
            </p>
            {devMode && view.day && (view.kind === "people" ? view.identityKind === "unknown" : view.key !== "known") &&
              <Button type="button" onClick={() => onValidate(view.day!, confirmationGroup === "adult" ? true : undefined)}>Validar edades</Button>}
          </DetailHeader>
          {listLoading && <AttendanceLoading />}
          {listFailed && <div className="px-4 py-2"><Button type="button" onClick={retryWeek}>Reintentar días pendientes</Button></div>}
          {!listLoading && !listFailed && !entries.length && <p role="status" className="p-4 text-sm text-muted-foreground">
            {confirmationGroup === "adult" ? "Ya no quedan posibles adultos en esta lista."
              : confirmationGroup === "minor" ? "Ya no quedan posibles menores en esta lista." : "Sin personas en esta lista."}
          </p>}
          {confirmationGroup && confirmationError && <p role="alert" className="px-4 py-2 text-sm text-destructive">{confirmationError}</p>}
          {entries.length > 0 && (
            <table className="w-full text-left text-sm">
              <thead className={tableHeaderClass}>
                <tr>
                  <th scope="col" className={`${cellClass} ${showCropGallery ? "w-3/5" : "w-24"}`}>{showCropGallery ? "Recortes" : "Foto"}</th>
                  <th scope="col" className={cellClass}>{listLabel === "Desconocidos" ? "ID" : "Nombre"}</th>
                  {isWeekList && <th scope="col" className={cellClass}>Día</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {entries.map(({ person, identityKind, day }) => {
                  const result = days[day];
                  const blocks = result && "report" in result ? result.report.blocks : [];
                  const cropWindow = view.kind === "people" && view.window ? view.window : {
                    starts_at: blocks[0]?.starts_at ?? "00:00",
                    ends_at: blocks.at(-1)?.ends_at ?? "24:00",
                  };
                  return (
                    <tr key={`${day}:${identityKind}:${person.key}`}>
                      <td className={cellClass}>
                        {devMode && identityKind === "unknown" ? (
                          <UnknownAttendanceCrops key={`${cropWindow.starts_at}:${cropWindow.ends_at}`} person={person} day={day} window={cropWindow} />
                        ) : identityKind === "unknown" && person.alternate_crop_ids?.length ? (
                          <BestUnknownAttendancePhoto person={person} day={day} />
                        ) : <AttendancePhoto key={person.crop_id} person={person} kind={identityKind} />}
                      </td>
                      <th scope="row" className={`${cellClass} font-medium`}>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                          <span>{person.name}</span>
                          {devMode && confirmationGroup && <Button type="button" aria-label={`${action} para ${person.name}`}
                            disabled={confirming !== null} onClick={() => void confirmAge(person, confirmationGroup)}>
                            {confirming === person.key ? "Confirmando…" : action}
                          </Button>}
                        </div>
                      </th>
                      {isWeekList && <td className={cellClass}>{dateLabel(day, { includeYear: false })}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      )}
    </section>
  );
}

function weekLabel(weekStart: string) {
  return `${dateLabel(weekStart, { includeYear: false })} al ${dateLabel(shiftDay(weekStart, 4))}`;
}

function WeekAttendance({ weekStart, results, onChangeWeek, onOpenDay, devMode, onOpenPeople, onOpenTotal, onRetry }: {
  weekStart: string;
  results: Record<string, WeekResult>;
  onChangeWeek: (offset: number) => void;
  onOpenDay: (day: string) => void;
  devMode: boolean;
  onOpenPeople: (key: PeopleCount, day?: string) => void;
  onOpenTotal: (day?: string) => void;
  onRetry: () => void;
}) {
  const dates = weekDates(weekStart).map(({ label, day }) => {
    const result = results[day];
    const counts = result && "counts" in result ? result.counts : undefined;
    return { day, label, result, counts };
  });
  const loading = dates.some(({ result }) => !result);
  const failed = dates.some(({ result }) => result && "error" in result);
  const hasData = dates.some(({ counts }) => counts);
  const countRows = (devMode ? devCountRows : summaryCountRows).map(({ key, ...row }) => ({
    ...row, key, open: key === "reportedTotal" || key === "total" ? onOpenTotal : (day?: string) => onOpenPeople(key, day),
  }));
  return (
    <section className={panelClass} aria-label="Resumen semanal">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
        <div>
          <h2 className="text-base font-semibold">Resumen semanal</h2>
          <p className="text-sm text-muted-foreground">
            {weekLabel(weekStart)}
          </p>
        </div>
        <div className="flex gap-2" aria-label="Seleccionar semana">
          <Button type="button" className="size-9 p-0" aria-label="Semana anterior" onClick={() => onChangeWeek(-7)}><ChevronLeft size={17} /></Button>
          <Button type="button" className="size-9 p-0" aria-label="Semana siguiente" disabled={weekStart >= currentMonday()} onClick={() => onChangeWeek(7)}><ChevronRight size={17} /></Button>
        </div>
      </div>
      {loading && <span className="sr-only" role="status">Cargando asistencia semanal…</span>}
      <div className="station-scrollbar overflow-x-auto">
        <table aria-busy={loading} className="min-w-[610px] w-full table-fixed text-sm">
          <thead className={tableHeaderClass}>
            <tr>
              <th scope="col" className={`${cellClass} w-[22%] text-left`}>Detectados</th>
              {dates.map(({ day, label, result }) => {
                const header = <><span className="inline-flex items-center justify-center gap-1.5">
                    {label}{!result && <AttendanceSpinner />}
                  </span>
                  <span className="block font-normal text-muted-foreground">{headerDate.format(new Date(`${day}T00:00:00Z`))}</span></>;
                return (
                <th key={day} scope="col" className="px-1 py-2 text-center">
                  <button type="button" onClick={() => onOpenDay(day)} aria-label={`Ver asistencia del ${dateLabel(day)}`}
                    className="min-h-10 w-full rounded-md px-1 font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-emerald-600">
                    {header}
                  </button>
                </th>
                );
              })}
              <th scope="col" className="bg-emerald-50 px-2 text-center text-emerald-900">
                <span className="inline-flex items-center justify-center gap-1.5">
                  Semana{loading && <AttendanceSpinner />}
                </span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {countRows.map(({ key, label, detail, open }) => {
              const total = !loading && !failed && hasData ? dates.reduce((sum, { counts }) => sum + (counts?.[key] ?? 0), 0) : undefined;
              return (
                <tr key={key} className={key === "total" || key === "reportedTotal" ? "bg-muted/30 font-semibold" : undefined}>
                  <th scope="row" className={`${cellClass} text-left ${detail ? "pl-6 text-xs font-medium text-muted-foreground sm:pl-8" : "font-semibold"}`}>
                    {open ? <button type="button" className={`${countLinkClass} -ml-2 text-left`} onClick={() => open()}
                      aria-label={`Ver ${label.toLowerCase()} de la semana`}>{label}</button> : label}
                  </th>
                  {dates.map(({ day, counts, result }) => (
                    <td key={day} className={`${cellClass} text-center tabular-nums`}>
                      {counts && open ? (
                        <button type="button" className={countLinkClass} onClick={() => open(day)}
                          aria-label={`${countLabel(counts[key])} · ${label} del ${dateLabel(day)}`}>
                          {countLabel(counts[key])}
                        </button>
                      ) : result ? countLabel(counts?.[key]) : null}
                    </td>
                  ))}
                  <td className={`${cellClass} bg-emerald-50 text-center font-semibold tabular-nums text-emerald-900`}>
                    {total !== undefined && open ? (
                      <button type="button" className={countLinkClass} onClick={() => open()}
                        aria-label={`${countLabel(total)} · ${label} de la semana`}>{countLabel(total)}</button>
                    ) : loading ? null : countLabel(total)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {failed && (
        <div className="border-t border-border px-4 py-3 sm:px-5">
          <Button type="button" onClick={onRetry}>Reintentar días pendientes</Button>
        </div>
      )}
    </section>
  );
}

function DetailHeader({ title, backLabel, onBack, children }: {
  title: string;
  backLabel: string;
  onBack: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-2 border-b border-border px-4 py-4 sm:px-5">
      <Button type="button" onClick={onBack}><ArrowLeft size={15} />{backLabel}</Button>
      <h2 className="text-lg font-semibold capitalize">{title}</h2>
      {children}
    </div>
  );
}

function AttendanceColumn({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return <section className="min-w-0 rounded-lg border border-border bg-card" aria-label={title}>
    <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900 tabular-nums" aria-label={`${count} en ${title}`}>{compactNumber(count)}</span>
    </div>
    <div className="station-scrollbar lg:max-h-[65vh] lg:overflow-y-auto">{children}</div>
  </section>;
}

function TotalPeople({ title, entries, showDay, loading }: { title: string; entries: PersonEntry[]; showDay: boolean; loading: boolean }) {
  return <AttendanceColumn title={title} count={entries.length}>
    {entries.length ? <ul className="divide-y divide-border">
      {entries.map(({ person, identityKind, day }) => <li key={`${day}:${person.key}`} className="flex min-w-0 items-center gap-2.5 px-3 py-2">
        <AttendancePhoto key={person.crop_id} person={person} kind={identityKind} />
        <div className="min-w-0 text-sm">
          <span className="break-words font-medium">{person.name}</span>
          {showDay && <span className="block text-xs text-muted-foreground">{dateLabel(day, { includeYear: false })}</span>}
        </div>
      </li>)}
    </ul> : !loading && <p className="p-3 text-sm text-muted-foreground">Sin personas en esta lista.</p>}
  </AttendanceColumn>;
}

function TotalAttendance({ days, reports, loading, devMode, confirmingAge, ageError, onConfirmAge, onUpdate }: {
  days: string[];
  reports: AcademyReport[];
  loading: boolean;
  devMode: boolean;
  confirmingAge: string | null;
  ageError: string;
  onConfirmAge: (person: Attendee) => void;
  onUpdate: (report: AcademyReport) => void;
}) {
  const [candidates, setCandidates] = useState<ReviewCandidate[] | null>(null);
  const [listError, setListError] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const [confirmingCrop, setConfirmingCrop] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const query = days.map((day) => `day=${encodeURIComponent(day)}`).join("&");

  useEffect(() => {
    if (!devMode) return;
    const controller = new AbortController();
    setCandidates(null);
    setListError("");
    void stationApi<{ items: ReviewCandidate[] }>(`/api/academy/betis/candidates?${query}`, { signal: controller.signal })
      .then(({ items }) => { if (!controller.signal.aborted) setCandidates(items); })
      .catch((error: Error) => { if (!controller.signal.aborted) setListError(error.message); });
    return () => controller.abort();
  }, [devMode, query, retry]);

  async function confirmCrop(candidate: ReviewCandidate, useReference = false) {
    const key = `${candidate.day}:${candidate.id}`;
    setConfirmingCrop(key);
    setConfirmError("");
    try {
      const { report } = await stationApi<{ report: AcademyReport }>(
        `/api/academy/betis/candidates/${candidate.day}/${encodeURIComponent(candidate.id)}/confirm`,
        { method: "POST", body: JSON.stringify({ use_reference: useReference }) },
      );
      onUpdate(report);
      setCandidates((previous) => previous?.filter((entry) => `${entry.day}:${entry.id}` !== key) ?? null);
    } catch (error) {
      setConfirmError(error instanceof Error ? error.message : "No se pudo registrar la asistencia.");
    } finally {
      setConfirmingCrop(null);
    }
  }

  const summaries = reports.map((report) => ({ day: report.day, attendance: dayAttendance(report) }));
  const known = summaries.flatMap(({ day, attendance }) => attendance.known.map((person) => ({ person, identityKind: "person" as const, day })));
  const unknown = summaries.flatMap(({ day, attendance }) => (devMode ? attendance.unknown : attendance.reportedUnknown)
    .map((person) => ({ person, identityKind: "unknown" as const, day })));
  const unconfirmed = summaries.flatMap(({ day, attendance }) => attendance.allUnknown
    .filter((person) => person.crop_id && (person.age_group === "review" || (person.age_group === "minor" && person.age_source !== "manual")))
    .map((person) => ({ person, day })));
  const showDay = days.length > 1;
  const busy = confirmingAge !== null || confirmingCrop !== null;

  return <div className={`grid gap-3 p-3 sm:p-4 ${devMode ? "lg:grid-cols-3" : "sm:grid-cols-2"}`}>
    <TotalPeople title="Conocidos" entries={known} showDay={showDay} loading={loading} />
    <TotalPeople title="Desconocidos" entries={unknown} showDay={showDay} loading={loading} />
    {devMode && <AttendanceColumn title="Posibles desconocidos nuevos" count={unconfirmed.length + (candidates?.length ?? 0)}>
      {(confirmError || ageError) && <p role="alert" className="px-3 py-2 text-sm text-destructive">{confirmError || ageError}</p>}
      {listError ? <div className="space-y-2 p-3 text-sm"><p role="alert" className="text-destructive">{listError}</p>
        <Button type="button" onClick={() => setRetry((value) => value + 1)}>Reintentar candidatos</Button></div>
        : candidates === null && <p role="status" className="flex items-center gap-2 p-3 text-sm text-muted-foreground"><AttendanceSpinner /> Cargando candidatos…</p>}
      <ul className="divide-y divide-border">
        {candidates?.map((candidate) => {
          const key = `${candidate.day}:${candidate.id}`;
          const cropIds = [candidate.crop_id, ...(candidate.alternate_crop_ids ?? [])];
          return <li key={key} className="flex items-start gap-2.5 px-3 py-2.5">
            <div className="flex max-w-40 flex-wrap gap-1">
              {cropIds.map((cropId, index) => {
                const photo = `/api/unassigned/${cropId}/image`;
                return <a key={cropId} href={photo} target="_blank" rel="noreferrer" aria-label={`Foto ${index + 1} de ${candidate.id}`} className="size-12 shrink-0 overflow-hidden rounded-md border border-border bg-muted focus-visible:ring-2 focus-visible:ring-primary">
                  <img src={photo} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                </a>;
              })}
            </div>
            <div className="min-w-0 flex-1 space-y-1 text-sm">
              <p className="font-medium">{candidate.id}</p>
              <p className="text-xs text-muted-foreground">{showDay ? `${dateLabel(candidate.day, { includeYear: false })} · ` : ""}{candidate.seen_at.slice(11, 16)}</p>
              {candidate.review_only && <p className="text-xs text-muted-foreground">Fuera del horario de Betis</p>}
              {candidate.reference && <div className="flex items-center gap-2 py-1 text-xs text-muted-foreground">
                <AttendancePhoto person={{ ...candidate.reference, crop_id: null }} kind={candidate.reference.kind} />
                <span>{candidate.reference_confirmed ? "Ficha" : "Posible ficha"} · {candidate.reference.name}</span>
              </div>}
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" disabled={busy} aria-label={`Confirmar menor ${candidate.id}`} onClick={() => void confirmCrop(candidate)}>
                  {confirmingCrop === key ? "Confirmando…" : "Confirmar menor"}
                </Button>
                {candidate.reference && !candidate.reference_confirmed && <Button type="button" disabled={busy} aria-label={`Usar ficha para ${candidate.id}`} onClick={() => void confirmCrop(candidate, true)}>Usar ficha</Button>}
              </div>
            </div>
          </li>;
        })}
        {unconfirmed.map(({ person, day }) => <li key={`${day}:${person.key}`} className="flex flex-wrap items-center gap-2.5 px-3 py-2.5">
          <AttendancePhoto key={person.crop_id} person={person} kind="unknown" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">{person.name}</p>
            {showDay && <p className="text-xs text-muted-foreground">{dateLabel(day, { includeYear: false })}</p>}
          </div>
          <Button type="button" disabled={busy} aria-label={`Confirmar menor ${person.name}`} onClick={() => onConfirmAge(person)}>
            {confirmingAge === person.key ? "Confirmando…" : "Confirmar menor"}
          </Button>
        </li>)}
      </ul>
      {!loading && candidates && !candidates.length && !unconfirmed.length && <p className="p-3 text-sm text-muted-foreground">Sin candidatos pendientes.</p>}
    </AttendanceColumn>}
  </div>;
}

function DayAttendance({ report, devMode, onOpenPeople, onOpenTotal, onValidate }: { report: AcademyReport; devMode: boolean; onOpenPeople: (list: PeopleList) => void; onOpenTotal: () => void; onValidate?: () => void }) {
  const day = dayAttendance(report);
  const unknownLabel = devMode ? "Menores" : "Desconocidos";
  const total = day.known.length + (devMode ? day.unknown.length : day.reportedUnknown.length);
  const totalCell = day.hasData ? <button type="button" className={countLinkClass} aria-label={`Ver los ${total} asistentes del día`} onClick={onOpenTotal}>
    {compactNumber(total)}
  </button> : "—";
  if (!report.blocks.length) {
    return <div className="space-y-2 p-4 text-sm text-muted-foreground">
      <p>Sin entrenamiento programado.</p>
      {devMode && <Button type="button" onClick={onOpenTotal}>Revisar candidatos</Button>}
    </div>;
  }

  function audienceCount(label: string, kind: PeopleList["identityKind"], people: Attendee[], showCount: boolean, context?: string, confirmationGroup?: "minor" | "adult", window?: AttendanceWindow) {
    if (!people.length) return countLabel(showCount ? 0 : undefined);
    return (
      <button type="button" className={countLinkClass} aria-label={`Ver ${label.toLowerCase()}${context ? ` de ${context}` : " del día"}`}
        onClick={() => onOpenPeople({ label, identityKind: kind, people, context, confirmationGroup, window, summaryVisible: !devMode || kind === "person" })}>
        {compactNumber(people.length)}
      </button>
    );
  }

  function evidence(people: Attendee[], kind: IdentityKind) {
    const captures = people.filter((person) => person.crop_id);
    if (!captures.length) return <span className="text-muted-foreground" aria-label="Sin recortes disponibles">—</span>;

    return <div className="flex flex-wrap items-center gap-1.5">
      {captures.map((person) => <AttendancePhoto key={person.crop_id} person={person} kind={kind} evidenceOnly />)}
    </div>;
  }

  return (
    <>
      <div className="station-scrollbar overflow-x-auto">
        <table className={`w-full text-sm ${devMode ? "min-w-[490px]" : ""}`}>
          <thead className={tableHeaderClass}>
            <tr>
              <th scope="col" className={`${cellClass} text-left`}>Categoría</th>
              <th scope="col" className={`${cellClass} text-center`}>{devMode ? "Conocidos" : "Asistencia"}</th>
              {!devMode && <th scope="col" className={`${cellClass} w-[44%] text-left sm:w-[60%]`}>Evidencia</th>}
              {devMode && <>
                <th scope="col" className={`${cellClass} text-center`}>Menores</th>
                <th scope="col" className={`${cellClass} text-center`}>Posibles menores</th>
                <th scope="col" className={`${cellClass} text-center`}>Total</th>
              </>}
            </tr>
          </thead>
          {report.blocks.map((block) => {
            const range = `${block.starts_at}–${block.ends_at}`;
            const showZero = block.coverage === "captured";
            const unknown = confirmedMinors(block.unknowns);
            const minors = possibleMinors(block.unknowns);
            const visibleUnknown = devMode ? unknown : [...unknown, ...minors];
            return (
              <tbody key={range} className="divide-y divide-border">
                {block.groups.map((group) => {
                  const showCount = showZero || group.attendees.length > 0;
                  return (
                    <tr key={group.code}>
                      <th scope="row" className={`${cellClass} text-left font-medium`}>{group.category}</th>
                      <td className={`${cellClass} text-center tabular-nums`}>{audienceCount("Conocidos", "person", group.attendees, showCount, group.category)}</td>
                      {!devMode && <td className={cellClass}>{evidence(group.attendees, "person")}</td>}
                      {devMode && <>
                        <td className={`${cellClass} text-center text-muted-foreground`}>—</td>
                        <td className={`${cellClass} text-center text-muted-foreground`}>—</td>
                        <td className={`${cellClass} text-center tabular-nums`}>{countLabel(showCount ? group.attendees.length : undefined)}</td>
                      </>}
                    </tr>
                  );
                })}
                {(unknown.length > 0 || minors.length > 0) && (
                  <tr className="border-b border-border bg-muted/30">
                    <th scope="row" className={`${cellClass} text-left font-medium`}>
                      {devMode ? "Sin categoría" : "Sin categoría / Desconocidos"}
                      <span className="block text-xs font-normal text-muted-foreground">{range}</span>
                    </th>
                    {devMode && <td className={`${cellClass} text-center text-muted-foreground`}>—</td>}
                    <td className={`${cellClass} text-center tabular-nums`}>{audienceCount(unknownLabel, "unknown", visibleUnknown, showZero || visibleUnknown.length > 0, range, undefined, block)}</td>
                    {!devMode && <td className={cellClass}>{evidence(visibleUnknown, "unknown")}</td>}
                    {devMode && <>
                      <td className={`${cellClass} text-center tabular-nums`}>{audienceCount("Posibles menores", "unknown", minors, showZero, range, "minor", block)}</td>
                      <td className={`${cellClass} text-center tabular-nums`}>{compactNumber(visibleUnknown.length)}</td>
                    </>}
                  </tr>
                )}
              </tbody>
            );
          })}
          {day.outOfSchedule.length > 0 && (
            <tbody className="border-t border-border bg-muted/30">
              <tr>
                <th scope="row" className={`${cellClass} text-left font-medium`}>{outOfScheduleRow.label}</th>
                <td className={`${cellClass} text-center tabular-nums`}>{audienceCount(outOfScheduleRow.label, "person", day.outOfSchedule, true)}</td>
                {devMode ? <>
                  <td className={`${cellClass} text-center text-muted-foreground`}>—</td>
                  <td className={`${cellClass} text-center text-muted-foreground`}>—</td>
                  <td className={`${cellClass} text-center tabular-nums`}>{compactNumber(day.outOfSchedule.length)}</td>
                </> : <td className={cellClass}>{evidence(day.outOfSchedule, "person")}</td>}
              </tr>
            </tbody>
          )}
          <tfoot className="divide-y divide-emerald-100 border-t border-border bg-emerald-50 font-semibold text-emerald-900">
            {devMode ? (
              <tr>
                <th scope="row" className={`${cellClass} text-left`}>Total</th>
                <td className={`${cellClass} text-center tabular-nums`}>{audienceCount("Conocidos", "person", day.known, day.hasData)}</td>
                <td className={`${cellClass} text-center tabular-nums`}>{audienceCount("Menores", "unknown", day.unknown, day.hasData)}</td>
                <td className={`${cellClass} text-center tabular-nums`}>{audienceCount("Posibles menores", "unknown", day.possible, day.hasData, undefined, "minor")}</td>
                <td className={`${cellClass} text-center tabular-nums`}>{totalCell}</td>
              </tr>
            ) : (
              <>
                <tr>
                  <th scope="row" className={`${cellClass} text-left`}>Conocidos del día</th>
                  <td className={`${cellClass} text-center tabular-nums`}>{audienceCount("Conocidos", "person", day.known, day.hasData)}</td>
                  <td aria-hidden="true" />
                </tr>
                <tr>
                  <th scope="row" className={`${cellClass} text-left`}>Desconocidos del día</th>
                  <td className={`${cellClass} text-center tabular-nums`}>{audienceCount("Desconocidos", "unknown", day.reportedUnknown, day.hasData)}</td>
                  <td aria-hidden="true" />
                </tr>
                <tr>
                  <th scope="row" className={`${cellClass} text-left`}>Total del día</th>
                  <td className={`${cellClass} text-center tabular-nums`}>{totalCell}</td>
                  <td aria-hidden="true" />
                </tr>
              </>
            )}
          </tfoot>
        </table>
      </div>
      {devMode && onValidate && day.allUnknown.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3 text-sm sm:px-5">
          <Button type="button" onClick={() => onValidate()}>Validar edades</Button>
          {day.adults.length > 0 && <Button type="button" onClick={() => onOpenPeople({ label: "Desconocidos adultos", identityKind: "unknown", people: day.adults })}>Adultos · {compactNumber(day.adults.length)}</Button>}
          {day.possibleAdults.length > 0 && <Button type="button" onClick={() => onOpenPeople({ label: "Posibles adultos", identityKind: "unknown", people: day.possibleAdults, confirmationGroup: "adult" })}>Posibles adultos · {compactNumber(day.possibleAdults.length)}</Button>}
        </div>
      )}
      {report.blocks.some((block) => block.coverage === "pending") && (
        <p role="status" className="border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-5">Hay capturas pendientes de procesar.</p>
      )}
    </>
  );
}

type CropPage = { crops: CropEvidence[]; next_cursor?: string | null };

function getUnknownCrops(key: string, day: string, signal: AbortSignal, cursor?: string | null, includeAll = false) {
  const query = toQuery({ date: day, limit: 100, ...(cursor ? { cursor } : {}), ...(includeAll ? { include_all: 1 } : {}) });
  return stationApi<CropPage>(`/api/detections/unknown/${encodeURIComponent(key)}?${query}`, { signal });
}

function BestUnknownAttendancePhoto({ person, day }: { person: Attendee; day: string }) {
  const [bestId, setBestId] = useState<number | null>(null);
  const choices = [person.crop_id, ...(person.alternate_crop_ids ?? [])].join(",");

  useEffect(() => {
    const controller = new AbortController();
    const ids = new Set(choices.split(",").map(Number));
    setBestId(null);
    void getUnknownCrops(person.key, day, controller.signal).then(({ crops }) => {
      if (controller.signal.aborted) return;
      const best = crops.filter((crop) => ids.has(crop.id) && crop.evidence_reason !== "manual_rejected")
        .sort((a, b) => Number(Boolean(b.quality_pass)) - Number(Boolean(a.quality_pass))
          || (b.quality ?? 0) - (a.quality ?? 0) || b.id - a.id)[0];
      if (best) setBestId(best.id);
    }).catch(() => { /* The attendance report already selected a photo for each block. */ });
    return () => controller.abort();
  }, [person.key, day, choices]);

  const cropId = bestId ?? person.crop_id;
  return <AttendancePhoto key={cropId} person={{ ...person, crop_id: cropId }} kind="unknown" />;
}

function UnknownAttendanceCrops({ person, day, window }: { person: Attendee; day: string; window: AttendanceWindow }) {
  const row = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [cropIds, setCropIds] = useState<number[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [retry, setRetry] = useState(0);
  const { starts_at, ends_at } = window;

  useEffect(() => {
    if (!row.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "160px" });
    observer.observe(row.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    async function loadCrops() {
      setStatus("loading");
      let cursor: string | null | undefined;
      const ids = new Set<number>();
      do {
        const page = await getUnknownCrops(person.key, day, controller.signal, cursor, true);
        for (const photo of page.crops) {
          const time = photo.seen_at.slice(11, 16);
          if (time >= starts_at && time < ends_at && photo.evidence_reason !== "manual_rejected") ids.add(photo.id);
        }
        cursor = page.next_cursor;
      } while (cursor && !controller.signal.aborted);
      if (!controller.signal.aborted) {
        setCropIds([...ids]);
        setStatus("ready");
      }
    }
    void loadCrops().catch(() => {
      if (!controller.signal.aborted) setStatus("error");
    });
    return () => controller.abort();
  }, [visible, day, person.key, starts_at, ends_at, retry]);

  const allIds = person.crop_id ? [person.crop_id, ...cropIds.filter((id) => id !== person.crop_id)] : cropIds;
  return <div ref={row} aria-busy={status === "loading"} className="flex flex-wrap items-center gap-1.5">
    {allIds.length ? allIds.map((cropId) => (
      <AttendancePhoto key={cropId} person={{ ...person, crop_id: cropId }} kind="unknown" hideMissing={cropId !== person.crop_id} />
    )) : <AttendancePhoto key={person.crop_id} person={person} kind="unknown" />}
    {status === "loading" && <span role="status" aria-label="Cargando recortes"><AttendanceSpinner /></span>}
    {status === "error" && <Button type="button" onClick={() => setRetry((value) => value + 1)}>Reintentar recortes</Button>}
  </div>;
}

export function AttendancePhoto({ person, kind, evidenceOnly = false, hideMissing = false }: { person: Attendee; kind: IdentityKind; evidenceOnly?: boolean; hideMissing?: boolean }) {
  const captured = person.crop_id ? `/api/crops/${person.crop_id}/image` : "";
  const reference = !evidenceOnly && !hideMissing && person.key ? `/api/images/${kind}/${encodeURIComponent(person.key)}` : "";
  const [src, setSrc] = useState(captured || reference);
  const description = src === captured ? "Foto de la detección" : "Foto de referencia";
  const size = evidenceOnly ? "size-8" : "size-12";

  return src ? (
    <a href={src} target="_blank" rel="noreferrer" title={description} aria-label={`${description} de ${person.name}`}
      className={`block ${size} overflow-hidden rounded-md border border-border bg-muted focus-visible:ring-2 focus-visible:ring-primary`}>
      <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover"
        onError={() => setSrc(src === captured ? reference : "")} />
    </a>
  ) : hideMissing ? null : (
    <span title="Foto no disponible" className={`grid ${size} place-items-center rounded-md border border-border bg-muted text-muted-foreground`}>
      <UserRound size={17} aria-label="Foto no disponible" />
    </span>
  );
}
