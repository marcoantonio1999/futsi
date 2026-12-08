import { useState } from "react";
import { Clock3 } from "lucide-react";
import { stationApi } from "./api";
import { Button } from "./components";
import { defaultMatchExpectedHours, ignoredMatchAppearance, ignoredMatchGroupLabel } from "./matchExpectedHours";
import type { MatchExpectedHours } from "./types";

export function MatchExpectedHoursForm({ hours, disabled, onSaved, onSavingChange }: {
  hours: MatchExpectedHours | null;
  disabled: boolean;
  onSaved: (hours: MatchExpectedHours) => void;
  onSavingChange: (saving: boolean) => void;
}) {
  const [start, setStart] = useState((hours ?? defaultMatchExpectedHours).starts_at);
  const [end, setEnd] = useState((hours ?? defaultMatchExpectedHours).ends_at);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const changed = hours !== null && (start !== hours.starts_at || end !== hours.ends_at);

  async function save() {
    if (disabled || saving || !changed) return;
    if (start === end) {
      setError("La hora de inicio y la de cierre deben ser distintas.");
      return;
    }
    setSaving(true);
    onSavingChange(true);
    setError("");
    try {
      const result = await stationApi<MatchExpectedHours>("/api/match-analysis/expected-hours", {
        method: "PUT", body: JSON.stringify({ starts_at: start, ends_at: end }),
      });
      onSaved(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo guardar el horario.");
    } finally {
      setSaving(false);
      onSavingChange(false);
    }
  }

  const inputClass = "mt-1.5 block h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums";
  return (
    <form className={`mb-4 rounded-xl border p-3 sm:px-4 ${ignoredMatchAppearance}`} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <fieldset disabled={disabled || saving || !hours} aria-busy={saving}>
        <legend className="flex items-center gap-2 text-sm font-semibold text-zinc-900"><Clock3 size={15} aria-hidden="true" /> {ignoredMatchGroupLabel}</legend>
        <div className="mt-2 grid grid-cols-2 items-end gap-3 sm:grid-cols-[130px_130px_auto] sm:justify-start">
          <label className="text-xs font-medium">Hora de inicio<input required type="time" className={inputClass} value={start} onChange={(event) => { setStart(event.target.value); setError(""); }} /></label>
          <label className="text-xs font-medium">Hora de cierre<input required type="time" className={inputClass} value={end} onChange={(event) => { setEnd(event.target.value); setError(""); }} /></label>
          <div className="col-span-2 sm:col-span-1"><Button type="submit" disabled={!changed} tone="primary">{saving ? "Guardando…" : "Guardar franja"}</Button></div>
        </div>
      </fieldset>
      {!hours && <p className="mt-2 text-xs text-zinc-700">Para editar esta franja, primero hay que actualizar el servicio.</p>}
      {hours && start && end && start > end && <p className="mt-2 text-xs text-muted-foreground">La hora de cierre corresponde al día siguiente.</p>}
      {error && <p className="mt-2 text-xs text-red-700" role="alert">{error}</p>}
    </form>
  );
}
