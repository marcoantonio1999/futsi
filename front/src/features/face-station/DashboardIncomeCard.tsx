import { useRef, useState } from "react";
import { Banknote } from "lucide-react";
import { stationApi } from "./api";
import { Button, ModalCloseButton } from "./components";
import type { StationDashboardSummary } from "./dashboardSummary";
import { currency } from "./format";
import { isFeeAmount, readMatchFee } from "./matchRevenue";
import type { StationConfig } from "./types";

const feeFields = [
  ["monthly_fee_amount", "Mensualidad por niño"],
  ["match_fee_amount", "Partido en otros horarios"],
] as const;
type FeeKey = typeof feeFields[number][0];
type FeeConfig = Pick<StationConfig, FeeKey>;
type FeeDraft = Record<FeeKey, string>;

function editableRates(draft: FeeDraft | null): FeeConfig | null {
  if (!draft) return null;
  const values = feeFields.map(([key]) => [key, Number(draft[key])] as const);
  if (values.some(([key, value]) => !draft[key].trim() || !isFeeAmount(value))) return null;
  return Object.fromEntries(values) as FeeConfig;
}

export function DashboardIncomeCard({ summary, total, loading, onRatesSaved }: {
  summary: StationDashboardSummary | null;
  total: number | null;
  loading: boolean;
  onRatesSaved: (monthlyFee: number, matchFee: number) => void;
}) {
  const [draft, setDraft] = useState<FeeDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const editor = useRef<HTMLDialogElement>(null);
  const savedRates: FeeConfig | null = summary && summary.monthlyFee !== null && summary.matchFee !== null ? {
    monthly_fee_amount: summary.monthlyFee,
    match_fee_amount: summary.matchFee,
  } : null;
  const values = editableRates(draft);
  const canSave = Boolean(savedRates && values && feeFields.some(([key]) => values[key] !== savedRates[key]));

  function openEditor() {
    if (!savedRates) return;
    setDraft(Object.fromEntries(feeFields.map(([key]) => [key, String(savedRates[key])])) as FeeDraft);
    setSaveError(false);
    editor.current?.showModal();
  }

  function closeEditor() { editor.current?.close(); }

  async function saveRates() {
    if (!canSave || saving || !savedRates || !values) return;
    const patch: Partial<FeeConfig> = {};
    for (const [key] of feeFields) if (values[key] !== savedRates[key]) patch[key] = values[key];
    setSaving(true);
    setSaveError(false);
    try {
      const result = await stationApi<{ config?: FeeConfig }>("/api/config", { method: "PATCH", body: JSON.stringify(patch) });
      const monthlyFee = result.config?.monthly_fee_amount;
      const matchFee = readMatchFee(result.config);
      if (!isFeeAmount(monthlyFee) || matchFee === null) throw new Error("Tarifas no disponibles.");
      onRatesSaved(monthlyFee, matchFee);
      closeEditor();
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="station-dashboard-income station-dashboard-income-columns border-t border-border bg-muted/35" aria-labelledby="dashboard-income-title" aria-busy={loading}>
      <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1.5 sm:gap-x-3">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <span className="station-dashboard-icon grid shrink-0 place-items-center rounded-md bg-emerald-50 text-emerald-700"><Banknote size={16} aria-hidden="true" /></span>
          <div className="min-w-0">
            <h2 id="dashboard-income-title" className="text-xs leading-tight font-semibold sm:text-sm">Total mensual esperado</h2>
          </div>
        </div>
        <Button type="button" className="h-7 shrink-0 px-2 text-[11px]" aria-label="Editar tarifas" disabled={!savedRates} onClick={openEditor}><span className="hidden sm:inline">Editar </span>tarifas</Button>
      </div>
      <strong data-testid="dashboard-expected-income" className="station-dashboard-value col-start-3 min-w-0 text-right font-semibold tracking-tight tabular-nums" aria-live="polite">{total === null ? "—" : currency(total)}</strong>
      <dialog ref={editor} aria-labelledby="dashboard-fee-title" onCancel={(event) => { if (saving) event.preventDefault(); }} onClose={() => { setDraft(null); setSaveError(false); }}
        className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-sm max-h-[calc(100dvh_-_2rem)] overflow-auto rounded-xl border border-border bg-card p-4 text-foreground shadow-lg backdrop:bg-black/45">
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void saveRates(); }}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="dashboard-fee-title" className="text-sm font-semibold">Editar tarifas (MXN)</h2>
            <ModalCloseButton label="Cerrar tarifas" onClick={closeEditor} disabled={saving} />
          </div>
          {feeFields.map(([key, label], index) => (
            <label key={key} className="text-xs font-medium text-muted-foreground">{label}
              <input name={key} type="number" min="0" max="1000000" step="0.01" required autoFocus={index === 0} disabled={saving}
                className="mt-1 block h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm tabular-nums text-foreground"
                value={draft?.[key] ?? ""} onChange={(event) => { const value = event.target.value; setDraft((current) => current ? { ...current, [key]: value } : current); setSaveError(false); }} />
            </label>
          ))}
          {saveError && <p className="text-xs text-destructive" role="alert">No se pudieron guardar las tarifas.</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" disabled={saving} onClick={closeEditor}>Cancelar</Button>
            <Button tone="primary" type="submit" disabled={!canSave || saving}>{saving ? "Guardando…" : "Guardar tarifas"}</Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
