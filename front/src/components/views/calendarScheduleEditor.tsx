import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Plus, RefreshCw, Save, Trash2, X } from "lucide-react";
import { apiRequest } from "../../api";
import type {
  MatchScheduleTemplateItem,
  MatchScheduleTemplateResponse,
  Site,
} from "../../types";


const DAY_START_MINUTE = 8 * 60;
const DAY_END_MINUTE = 24 * 60;
const WEEK_DAYS = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

type ScheduleDraft = MatchScheduleTemplateItem & {
  draftId: string;
  ends_at: string;
};

function clockMinute(value: string) {
  if (value === "24:00") return DAY_END_MINUTE;
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

function clockText(minute: number) {
  if (minute === DAY_END_MINUTE) return "24:00";
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function clockLabel(value: string) {
  const minute = clockMinute(value);
  if (!Number.isFinite(minute)) return value;
  if (minute === DAY_END_MINUTE) return "12:00 a. m.";
  return new Date(2026, 0, 1, Math.floor(minute / 60), minute % 60).toLocaleTimeString("es-MX", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function clockOptions(firstMinute: number, lastMinute: number) {
  const result: string[] = [];
  for (let minute = firstMinute; minute <= lastMinute; minute += 10) {
    result.push(clockText(minute));
  }
  return result;
}

const START_OPTIONS = clockOptions(DAY_START_MINUTE, DAY_END_MINUTE - 30);
const END_OPTIONS = clockOptions(DAY_START_MINUTE + 30, DAY_END_MINUTE);

function toDraft(item: MatchScheduleTemplateItem, index: number): ScheduleDraft {
  const start = clockMinute(item.starts_at);
  return {
    ...item,
    ends_at: item.ends_at || clockText(start + Number(item.duration_minutes || 50)),
    draftId: `${item.id ?? "new"}:${item.weekday}:${item.starts_at}:${index}`,
  };
}

export function CalendarScheduleEditor({
  token,
  site,
  template,
  onClose,
  onSaved,
}: {
  token: string;
  site: Site;
  template: MatchScheduleTemplateResponse;
  onClose: () => void;
  onSaved: (payload: MatchScheduleTemplateResponse) => void;
}) {
  const [items, setItems] = useState<ScheduleDraft[]>(() =>
    template.items.map(toDraft),
  );
  const [activeDay, setActiveDay] = useState(
    template.items[0]?.weekday ?? 0,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose, saving]);

  const activeItems = useMemo(
    () => items
      .filter((item) => item.weekday === activeDay)
      .sort((left, right) => left.starts_at.localeCompare(right.starts_at)),
    [activeDay, items],
  );

  function updateItem(draftId: string, patch: Partial<ScheduleDraft>) {
    setItems((current) => current.map((item) =>
      item.draftId === draftId ? { ...item, ...patch } : item,
    ));
  }

  function addItem() {
    const latestEnd = activeItems.reduce(
      (latest, item) => Math.max(latest, clockMinute(item.ends_at)),
      DAY_START_MINUTE,
    );
    const startMinute = Math.max(DAY_START_MINUTE, latestEnd);
    const endMinute = Math.min(DAY_END_MINUTE, startMinute + 50);
    if (endMinute - startMinute < 30) {
      setError(`${WEEK_DAYS[activeDay]} ya no tiene espacio para otro bloque antes de medianoche.`);
      return;
    }
    setError("");
    setItems((current) => [
      ...current,
      {
        draftId: `${Date.now()}:${Math.random().toString(36).slice(2)}`,
        weekday: activeDay,
        starts_at: clockText(startMinute),
        ends_at: clockText(endMinute),
        duration_minutes: endMinute - startMinute,
        category: "registered",
        label: "Partido registrado",
      },
    ]);
  }

  function removeItem(draftId: string) {
    setItems((current) => current.filter((item) => item.draftId !== draftId));
  }

  async function save() {
    if (!items.length) {
      setError("La plantilla necesita al menos un horario.");
      return;
    }
    const payloadItems: MatchScheduleTemplateItem[] = [];
    const orderedItems = [...items].sort((left, right) =>
      left.weekday - right.weekday || left.starts_at.localeCompare(right.starts_at),
    );
    let previous: ScheduleDraft | null = null;
    for (const item of orderedItems) {
      const startMinute = clockMinute(item.starts_at);
      const endMinute = clockMinute(item.ends_at);
      const duration = endMinute - startMinute;
      if (!Number.isFinite(startMinute) || !Number.isFinite(endMinute) || duration < 30 || duration > 180) {
        setActiveDay(item.weekday);
        setError(`Revisa ${WEEK_DAYS[item.weekday]}: cada bloque debe durar entre 30 minutos y 3 horas.`);
        return;
      }
      if (previous?.weekday === item.weekday && startMinute < clockMinute(previous.ends_at)) {
        setActiveDay(item.weekday);
        setError(`Revisa ${WEEK_DAYS[item.weekday]}: los horarios no pueden traslaparse.`);
        return;
      }
      payloadItems.push({
        weekday: item.weekday,
        starts_at: item.starts_at,
        duration_minutes: duration,
        category: item.category,
        label: item.label.trim() || (item.category === "academy" ? "Academia" : "Partido registrado"),
      });
      previous = item;
    }

    setSaving(true);
    setError("");
    try {
      const payload = await apiRequest<MatchScheduleTemplateResponse>(
        "/match-schedule-template/",
        token,
        {
          method: "PUT",
          body: JSON.stringify({ site_id: site.id, items: payloadItems }),
        },
      );
      onSaved(payload);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo guardar la plantilla semanal.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-zinc-950/55 p-2 backdrop-blur-sm sm:p-5" role="dialog" aria-modal="true" aria-label={`Editar horarios de ${site.name}`}>
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 shadow-2xl dark:border-zinc-700 dark:bg-zinc-950">
        <header className="flex items-start justify-between gap-4 border-b border-zinc-200 bg-white px-4 py-4 dark:border-zinc-800 dark:bg-zinc-950 sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">Configuración por sede</p>
            <h2 className="mt-1 text-xl font-semibold text-zinc-950 dark:text-zinc-50">Plantilla semanal · {site.name}</h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Estos bloques se repiten cada semana y también se sincronizan con FaceGuard.</p>
          </div>
          <button type="button" aria-label="Cerrar" disabled={saving} onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-md border border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"><X size={17} /></button>
        </header>

        <div className="shrink-0 overflow-x-auto border-b border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950 sm:px-6">
          <div className="flex min-w-[760px] gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900" role="tablist" aria-label="Día de la semana">
            {WEEK_DAYS.map((label, weekday) => {
              const count = items.filter((item) => item.weekday === weekday).length;
              return (
                <button key={label} type="button" role="tab" aria-selected={activeDay === weekday} onClick={() => setActiveDay(weekday)} className={`min-w-[100px] flex-1 rounded-md px-3 py-2 text-left transition ${activeDay === weekday ? "bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50" : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"}`}>
                  <strong className="block text-sm">{label}</strong>
                  <span className="text-xs">{count} {count === 1 ? "bloque" : "bloques"}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-6">
          {error ? <p className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{error}</p> : null}
          <section className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
              <div>
                <h3 className="font-semibold text-zinc-950 dark:text-zinc-50">{WEEK_DAYS[activeDay]}</h3>
                <p className="text-xs text-zinc-500">Horario permitido: 8:00 a. m. a medianoche.</p>
              </div>
              <button type="button" onClick={addItem} className="inline-flex h-9 items-center gap-2 rounded-md border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-700 hover:border-emerald-400 hover:bg-emerald-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"><Plus size={15} /> Agregar</button>
            </div>
            {activeItems.length ? (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {activeItems.map((item) => (
                  <div key={item.draftId} className="grid gap-3 p-3 sm:grid-cols-[minmax(180px,1fr)_130px_130px_170px_40px] sm:items-end">
                    <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">Nombre
                      <input value={item.label} maxLength={120} onChange={(event) => updateItem(item.draftId, { label: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm font-normal text-zinc-950 outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50" />
                    </label>
                    <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">Empieza
                      <select value={item.starts_at} onChange={(event) => updateItem(item.draftId, { starts_at: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-zinc-300 bg-white px-2 text-sm font-normal dark:border-zinc-700 dark:bg-zinc-900">
                        {START_OPTIONS.map((value) => <option key={value} value={value}>{clockLabel(value)}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">Termina
                      <select value={item.ends_at} onChange={(event) => updateItem(item.draftId, { ends_at: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-zinc-300 bg-white px-2 text-sm font-normal dark:border-zinc-700 dark:bg-zinc-900">
                        {END_OPTIONS.map((value) => <option key={value} value={value}>{clockLabel(value)}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">Tipo
                      <select value={item.category} onChange={(event) => updateItem(item.draftId, { category: event.target.value as ScheduleDraft["category"] })} className={`mt-1 h-10 w-full rounded-md border px-2 text-sm font-semibold ${item.category === "academy" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200" : "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200"}`}>
                        <option value="academy">Academia</option>
                        <option value="registered">Partido registrado</option>
                      </select>
                    </label>
                    <button type="button" aria-label={`Eliminar ${item.label}`} onClick={() => removeItem(item.draftId)} className="grid size-10 place-items-center rounded-md border border-zinc-300 bg-white text-zinc-400 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-zinc-700 dark:bg-zinc-900"><Trash2 size={16} /></button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid min-h-44 place-items-center p-6 text-center text-zinc-500">
                <div><CalendarDays className="mx-auto text-zinc-300" size={28} /><p className="mt-2 text-sm">No hay bloques para {WEEK_DAYS[activeDay].toLowerCase()}.</p></div>
              </div>
            )}
          </section>
        </div>

        <footer className="flex flex-col-reverse gap-2 border-t border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-zinc-500"><span className="font-semibold text-emerald-700 dark:text-emerald-300">Verde: academia</span> · <span className="font-semibold text-blue-700 dark:text-blue-300">Azul: partido registrado</span></p>
          <div className="flex justify-end gap-2">
            <button type="button" disabled={saving} onClick={onClose} className="h-10 rounded-md border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">Cancelar</button>
            <button type="button" disabled={saving || !items.length} onClick={() => void save()} className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-50">{saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}{saving ? "Guardando..." : "Guardar plantilla"}</button>
          </div>
        </footer>
      </div>
    </div>
  );
}
