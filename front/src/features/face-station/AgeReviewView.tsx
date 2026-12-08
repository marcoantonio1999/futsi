import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { stationApi } from "./api";
import { AttendancePhoto } from "./BetisAcademyView";
import { Button, SectionHeading } from "./components";
import { dateLabel } from "./format";

export type AgeGroup = "minor" | "adult" | "review";
const labels: Record<AgeGroup, string> = { minor: "Posible menor", adult: "Adulto", review: "Por revisar" };
const actions: Record<AgeGroup, string> = { minor: "Confirmar menor", adult: "Confirmar adulto", review: "Dejar por revisar" };
const groups = ["minor", "adult", "review"] as const;
const pageSize = 40;

type Review = { key: string; name: string; crop_id: number | null; age_group: AgeGroup; age_source?: "manual" | "mivolo" | null };

export function AgeReviewView({ day, pending, onAll, onBack }: { day?: string; pending?: boolean; onAll: () => void; onBack: () => void }) {
  const [filter, setFilter] = useState<AgeGroup | "all">(day && !pending ? "all" : "review");
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<{ items: Review[]; total: number }>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ age_group: filter === "review" ? "pending" : filter, offset: String(page * pageSize), limit: String(pageSize) });
    if (day) params.set("day", day);
    setLoading(true);
    setError("");
    void stationApi<{ items: Review[]; total: number }>(`/api/unknown-age-review?${params}`, { signal: controller.signal })
      .then((next) => {
        if (controller.signal.aborted) return;
        if (page && !next.items.length) setPage(page - 1);
        setData(next);
      })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [day, filter, page, revision]);

  async function save(person: Review, ageGroup: AgeGroup) {
    setSaving(person.key);
    setError("");
    try {
      await stationApi(`/api/unknown-age-review/${encodeURIComponent(person.key)}`, {
        method: "PUT", body: JSON.stringify({ age_group: ageGroup }),
      });
      setRevision((value) => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo guardar la clasificación.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <SectionHeading title="Validar edades" description={day ? dateLabel(day) : undefined}
        action={day ? <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={onBack}><ArrowLeft size={15} />Academia</Button>
          <Button type="button" onClick={onAll}>Todos los días</Button>
        </div> : undefined} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <label className="flex items-center gap-2 text-sm">Mostrar
          <select className="rounded-md border border-border bg-background px-2 py-1.5" value={filter}
            onChange={(event) => { setFilter(event.target.value as AgeGroup | "all"); setPage(0); }}>
            <option value="all">Todos</option>
            {groups.map((group) => <option key={group} value={group}>{group === "review" ? "Por validar" : labels[group]}</option>)}
          </select>
        </label>
        <span className="text-sm text-muted-foreground">{loading ? "Cargando…" : `${data?.total ?? 0} fichas`}</span>
      </div>
      {error && <p role="alert" className="p-4 text-sm text-destructive">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] text-left text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
            <th scope="col" className="p-3">Foto</th><th scope="col" className="p-3">Desconocido</th>
            <th scope="col" className="p-3">Clasificación</th><th scope="col" className="p-3">Validar</th>
          </tr></thead>
          <tbody className="divide-y divide-border">
            {data?.items.map((person) => <tr key={person.key}>
              <td className="p-3"><AttendancePhoto person={person} kind="unknown" /></td>
              <th scope="row" className="p-3 font-medium">{person.name}</th>
              <td className="p-3">{person.age_group === "minor" && person.age_source === "manual" ? "Menor validado" : person.age_group === "adult" && person.age_source === "mivolo" ? "Posible adulto" : labels[person.age_group]}{person.age_source && <small className="block text-muted-foreground">{person.age_source === "manual" ? "Manual" : "MiVOLO"}</small>}</td>
              <td className="p-3"><div className="flex flex-wrap gap-1.5">
                {groups.map((group) => <Button key={group} type="button" tone={person.age_group === group ? "primary" : "secondary"}
                  aria-pressed={person.age_source === "manual" && person.age_group === group} aria-label={`${actions[group]} para ${person.name}`}
                  disabled={loading || saving !== null} onClick={() => void save(person, group)}>{actions[group]}</Button>)}
              </div></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {!loading && !error && data?.items.length === 0 && <p className="p-4 text-sm text-muted-foreground">No hay fichas para este filtro.</p>}
      {(page > 0 || (data?.total ?? 0) > pageSize) && <div className="flex justify-end gap-2 border-t border-border p-4">
        <Button type="button" disabled={loading || page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
        <Button type="button" disabled={loading || (page + 1) * pageSize >= (data?.total ?? 0)} onClick={() => setPage(page + 1)}>Siguiente</Button>
      </div>}
    </section>
  );
}
