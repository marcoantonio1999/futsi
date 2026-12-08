import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { stationApi } from "./api";
import { Button, ModalCloseButton, SectionHeading } from "./components";
import { isReviewFixture, matchKey, normalizeLegacyReview, resolveOverlaps, reviewGroupKey, reviewGroups, summarizeAttendance } from "./nocturnoAttendance";
import type { AttendanceSummary, DetectionEntry, Fixture, Review, RoundSummary, TeamCount } from "./nocturnoAttendance";

type Role = { number: number; tournament: string; site: string; starts_on: string; matches: Fixture[] };
type RoleSnapshot = { roles: Role[]; synced_at: string | null };
type FixtureRow = { role: Role; match: Fixture };

const apiPath = "/api/nocturno-review";
const PLAYED_ATTENDANCE_THRESHOLD = 13;
const cacheKey = "faceguard.nocturno.jornada1";
const summaryPath = "/static/nocturno-review/round-totals.json";
const stationClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Mexico_City", dateStyle: "short", timeStyle: "short",
});
const dateFormat = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const syncDate = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", dateStyle: "medium", timeStyle: "short" });
const inputClass = "min-h-9 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm";
const coverageText: Record<Review["coverage"], string> = {
  recorded: "",
  capture_only: "Hay registros de captura, pero ninguna identidad contabilizada.",
  pending: "La franja todavía tiene detecciones pendientes de procesar.",
  missing: "Sin registros de captura en esta franja.",
  future: "El horario revisado todavía no comienza.",
};

function cachedRole(): Role | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(cacheKey) ?? "null") as Role | null;
    return value && typeof value.starts_on === "string" && Array.isArray(value.matches) ? { ...value, number: value.number ?? 1 } : null;
  } catch {
    return null;
  }
}

async function loadFixtureGroup(fixtures: Fixture[], shift: number, signal: AbortSignal) {
  const reports = await Promise.all(fixtures.map(async (match) => {
    const result = await stationApi<Review>(`${apiPath}/match`, {
      method: "POST", body: JSON.stringify({ ...match, shift_minutes: shift }), signal,
    });
    return [matchKey(match), normalizeLegacyReview(result)] as const;
  }));
  return resolveOverlaps(new Map(reports));
}

function roundMatchKey(round: number, key: string) {
  return `${round}:${key}`;
}

function formatDate(day: string) {
  return dateFormat.format(new Date(`${day}T12:00:00Z`));
}

async function post<T>(endpoint: string, data: unknown) {
  return stationApi<T>(`${apiPath}/${endpoint}`, { method: "POST", body: JSON.stringify(data) });
}

export function NocturnoReviewView() {
  const [snapshot, setSnapshot] = useState<RoleSnapshot>({ roles: [], synced_at: null });
  const [round, setRound] = useState<number | null>(null);
  const { roles } = snapshot;
  const filteredRole = roles.find((role) => role.number === round);
  const visibleRoles = filteredRole ? [filteredRole] : roles;
  const matches = visibleRoles.flatMap((role) => role.matches.filter(isReviewFixture).map((match) => ({ role, match })));
  const sites = [...new Set(visibleRoles.map((role) => role.site))].filter(Boolean);
  const [roundTotals, setRoundTotals] = useState<{ roles: Role[]; matches: Map<string, AttendanceSummary | null> } | null>(null);
  const activeTotals = roundTotals?.roles === roles ? roundTotals.matches : undefined;
  const [stationNow, setStationNow] = useState(() => stationClock.format(new Date()).replace(" ", "T"));
  useEffect(() => {
    const timer = window.setInterval(() => setStationNow(stationClock.format(new Date()).replace(" ", "T")), 5 * 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const [opening, setOpening] = useState(true);
  const [link, setLink] = useState("");
  const [selected, setSelected] = useState<FixtureRow | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void stationApi<RoleSnapshot>(`${apiPath}/roles`, { cache: "no-store", signal: controller.signal })
      .then((saved) => { if (!controller.signal.aborted) setSnapshot(saved); })
      .catch(() => {
        if (controller.signal.aborted) return;
        const cached = cachedRole();
        if (cached) setSnapshot({ roles: [cached], synced_at: null });
        setError("No se pudo consultar el rol guardado en Futsi Asistencia.");
      })
      .finally(() => { if (!controller.signal.aborted) setOpening(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!roles.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    const groups = roles.flatMap((role) => reviewGroups(role.matches.filter(isReviewFixture))
      .filter((group) => group.some((match) => `${match.day}T${match.starts_at}` <= stationNow))
      .map((fixtures) => ({ number: role.number, fixtures })));

    function showTotals(entries: Map<string, AttendanceSummary | null>) {
      if (signal.aborted) return;
      setRoundTotals((previous) => ({
        roles,
        matches: new Map([...(previous?.roles === roles ? previous.matches : []), ...entries]),
      }));
    }

    async function loadTotals() {
      const snapshot = await stationApi<RoundSummary>(summaryPath, { cache: "no-cache", signal }).catch(() => null);
      if (signal.aborted) return;
      const cached = new Map<string, AttendanceSummary | null>();
      const missing = groups.filter(({ number, fixtures }) => {
        const entries = snapshot?.version === 1 ? snapshot.groups?.[reviewGroupKey(fixtures)]?.matches : undefined;
        const keys = fixtures.map(matchKey);
        if (!entries || !keys.every((key) => entries[key])) return true;
        for (const key of keys) cached.set(roundMatchKey(number, key), entries[key]);
        return false;
      });
      showTotals(cached);
      for (const { number, fixtures } of missing) {
        if (signal.aborted) return;
        try {
          const reports = await loadFixtureGroup(fixtures, 0, signal);
          showTotals(new Map([...reports].map(([key, report]) => [roundMatchKey(number, key), summarizeAttendance(report)])));
        } catch {
          showTotals(new Map(fixtures.map((match) => [roundMatchKey(number, matchKey(match)), null])));
        }
      }
    }

    void loadTotals();
    return () => controller.abort();
  }, [roles, stationNow]);

  async function load(endpoint: string, data: unknown) {
    setLoading(true);
    setError("");
    try {
      const next = await post<Role>(endpoint, data);
      const saved = await stationApi<RoleSnapshot>(`${apiPath}/roles`, { cache: "no-store" });
      setSnapshot(saved);
      setRound(next.number);
      setSelected(null);
      setLink("");
      try { window.localStorage.setItem(cacheKey, JSON.stringify(next)); } catch { /* Storage can be disabled. */ }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo abrir el rol.");
    } finally {
      setLoading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (link.trim()) void load("role", { link: link.trim() });
  }

  async function importFile(file: File) {
    try {
      if (file.size > 128 * 1024) throw new Error("El archivo del rol supera 128 KB.");
      await load("import", JSON.parse(await file.text()));
    } catch (err) {
      setError(err instanceof SyntaxError ? "El archivo no contiene un rol en formato JSON." : String(err));
    }
  }

  const roleForm = (
      <div className="mt-3">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
          <label className="min-w-52 flex-1 text-sm font-medium">
            Enlace de Compartir rol
            <input className={`${inputClass} mt-1`} value={link} onChange={(e) => setLink(e.target.value)} type="url" required placeholder="https://…" />
          </label>
          <Button type="submit" disabled={loading || !link.trim()}>{loading ? "Cargando…" : "Cargar rol"}</Button>
        </form>
        <label className="mt-3 block text-xs text-muted-foreground">
          Archivo JSON del rol
          <input className="ml-2 max-w-full" type="file" accept=".json,application/json" disabled={loading} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void importFile(file);
          }} />
        </label>
      </div>
  );

  return (
    <section className="space-y-4">
      <SectionHeading title="Nocturno · Prueba" description="Revisa los partidos del rol de Inscripciones B Power con el padrón del torneo anterior." />
      {opening && <p role="status" className="text-sm text-muted-foreground">Abriendo el rol de la jornada…</p>}
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      {roles.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border p-4">
            <label className="w-full max-w-xs text-sm font-medium">Jornada
              <select className={`${inputClass} mt-1`} value={filteredRole?.number ?? ""} onChange={(event) => {
                setRound(event.target.value === "" ? null : Number(event.target.value));
                setSelected(null);
              }}>
                <option value="">Todas las jornadas</option>
                {roles.map((item) => <option key={item.number} value={item.number}>Jornada {item.number} · {formatDate(item.starts_on)}</option>)}
              </select>
            </label>
            <div className="text-sm text-muted-foreground">
              <p>{sites.length > 0 && `${sites.join(", ")} · `}{matches.length} {matches.length === 1 ? "partido" : "partidos"}</p>
              {snapshot.synced_at && <p>Rol de Supabase actualizado el {syncDate.format(new Date(snapshot.synced_at))}</p>}
            </div>
          </div>
          {matches.length ? <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-muted-foreground"><tr>
              <th scope="col" className="px-4 py-2">Jornada</th>
              <th className="px-4 py-2">Fecha</th><th className="px-4 py-2">Horario del rol</th>
              <th className="px-4 py-2">
                <div>Partido</div>
                <span className="text-xs font-normal">Detectados / padrón</span>
              </th>
              <th scope="col" className="whitespace-nowrap px-4 py-2 text-center">Total asistentes</th>
              <th scope="col" className="whitespace-nowrap px-4 py-2">
                Según cámaras
                <span className="block text-xs font-normal">{PLAYED_ATTENDANCE_THRESHOLD} o más asistentes</span>
              </th>
              <th className="px-4 py-2">Estado en el rol</th><th className="px-4 py-2">Revisión</th>
            </tr></thead>
            <tbody>{matches.map(({ role, match }) => {
              const key = roundMatchKey(role.number, matchKey(match));
              const summary = activeTotals?.get(key);
              const loadingTotal = `${match.day}T${match.starts_at}` <= stationNow && summary === undefined;
              const teamCounts = summary?.teams;
              return (
                <tr className="border-t border-border" key={key}>
                  <td className="whitespace-nowrap px-4 py-2">Jornada {role.number}</td>
                  <td className="whitespace-nowrap px-4 py-2">{formatDate(match.day)}</td>
                  <td className="whitespace-nowrap px-4 py-2">{match.starts_at}–{match.ends_at}</td>
                  <td className="px-4 py-2">
                    <div className="grid min-w-[23rem] grid-cols-[minmax(0,1fr)_3rem_1.5rem_3rem_minmax(0,1fr)] items-center gap-2 font-medium">
                      <span className="text-right">{match.home}</span>
                      <TeamDetectionCount count={teamCounts?.[0]} />
                      <span className="text-center text-muted-foreground">vs</span>
                      <TeamDetectionCount count={teamCounts?.[1]} />
                      <span>{match.away}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-center">
                    <FixtureAttendanceTotal summary={summary} loading={loadingTotal} />
                  </td>
                  <td className="px-4 py-2">
                    <CameraMatchStatus summary={summary} loading={loadingTotal} />
                  </td>
                  <td className="px-4 py-2">{match.played ? "Marcado como jugado" : "Sin marcar como jugado"}</td>
                  <td className="px-4 py-2"><Button tone="secondary" aria-label={`Revisar ${match.home} vs ${match.away}`} onClick={() => setSelected({ role, match })}>Revisar</Button></td>
                </tr>
              );
            })}</tbody>
          </table> : <p className="p-4 text-sm text-muted-foreground">{filteredRole ? "Esta jornada aún no tiene partidos publicados." : "Todavía no hay partidos publicados."}</p>}
        </div>
      )}
      {selected && <FixtureReview key={roundMatchKey(selected.role.number, matchKey(selected.match))}
        match={selected.match} fixtures={selected.role.matches}
        onClose={() => setSelected(null)} />}
      {!opening && !snapshot.synced_at && (
        <details className="rounded-lg border border-border bg-card p-4" open={!roles.length}>
          <summary className="cursor-pointer text-sm font-medium">{roles.length ? "Actualizar rol" : "Cargar rol"}</summary>
          {roleForm}
        </details>
      )}
    </section>
  );
}

function FixtureAttendanceTotal({ summary, loading }: { summary?: AttendanceSummary | null; loading: boolean }) {
  if (summary?.coverage === "recorded" || summary?.coverage === "pending") {
    const label = summary.coverage === "pending"
      ? "Total provisional · quedan detecciones pendientes de procesar"
      : "Conocidos y desconocidos contabilizados";
    return <span className="font-semibold tabular-nums" title={label}>{summary.total}</span>;
  }
  return <span className="text-muted-foreground" title={loading ? "Cargando total" : "Total sin evidencia suficiente"}>
    {loading ? "…" : "—"}
  </span>;
}

function CameraMatchStatus({ summary, loading }: { summary?: AttendanceSummary | null; loading: boolean }) {
  if (loading) return <span className="text-muted-foreground" title="Cargando detecciones">…</span>;

  if (summary?.coverage !== "recorded" && summary?.coverage !== "pending") {
    return <span className="text-xs text-muted-foreground">Sin datos</span>;
  }

  if (summary.total >= PLAYED_ATTENDANCE_THRESHOLD) {
    return <span className="whitespace-nowrap rounded bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">
      {summary.coverage === "pending" ? "Jugado · provisional" : "Jugado"}
    </span>;
  }

  return <span className="whitespace-nowrap text-xs text-muted-foreground">
    {summary.coverage === "pending" ? "Pendiente de procesar" : "Sin confirmar"}
  </span>;
}

function TeamDetectionCount({ count }: { count?: TeamCount }) {
  if (!count?.roster_size || count.detected_count === null) {
    const label = count?.roster_size ? "Franja pendiente" : count ? "Equipo sin padrón histórico" : "Conteo no disponible";
    return <span title={label} className="text-center text-muted-foreground">—</span>;
  }
  return (
    <span className="rounded bg-emerald-50 px-1 py-0.5 text-center text-xs font-semibold tabular-nums text-emerald-800"
      title={`${count.detected_count} de ${count.roster_size} jugadores del padrón detectados`}>
      {count.detected_count}/{count.roster_size}
    </span>
  );
}

function FixtureReview({ match, fixtures, onClose }: {
  match: Fixture; fixtures: Fixture[]; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shift, setShift] = useState("0");
  const [request, setRequest] = useState({ shiftMinutes: 0 });
  const [report, setReport] = useState<Review | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [video, setVideo] = useState<Review["videos"][number] | null>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const key = matchKey(match);
    const group = reviewGroups(fixtures.filter(isReviewFixture))
      .find((items) => items.some((item) => matchKey(item) === key)) ?? [match];
    void loadFixtureGroup(group, request.shiftMinutes, controller.signal).then((next) => {
      if (!controller.signal.aborted) setReport(next.get(key) ?? null);
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "No se pudo revisar el partido.");
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, [fixtures, match, request]);

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReport(null);
    setError("");
    setVideo(null);
    setError("");
    setBusy(true);
    setRequest({ shiftMinutes: Number(shift) });
  }

  return (
    <dialog ref={dialog} aria-labelledby="nocturno-fixture-title"
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-4xl space-y-3 overflow-y-auto rounded-lg border border-border bg-card p-4 text-card-foreground shadow-xl backdrop:bg-black/40"
      onCancel={(event) => { event.preventDefault(); dialog.current?.close(); onClose(); }}>
      <div className="flex items-start justify-between gap-3">
        <h2 id="nocturno-fixture-title" className="text-lg font-semibold">{match.home} vs {match.away}</h2>
        <ModalCloseButton label="Cerrar revisión" onClick={() => { dialog.current?.close(); onClose(); }} />
      </div>
      <p className="text-sm text-muted-foreground">{formatDate(match.day)} · Horario del rol {match.starts_at}–{match.ends_at}</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={review}>
        <label className="block text-sm font-medium">
          Ajuste de horario para la prueba (min)
          <input className={`${inputClass} mt-1 block max-w-28`} type="number" required min={-60} max={60} step={1} value={shift} onChange={(e) => setShift(e.target.value)} />
        </label>
        <Button type="submit" disabled={busy}>Consultar detecciones</Button>
      </form>
      {busy && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden="true" className="size-4 rounded-full border-2 border-emerald-600 border-r-transparent motion-safe:animate-spin" />
        Consultando detecciones…
      </p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {report && (
        <div className="space-y-4">
          <p role="status" className="text-sm">
            Franja revisada <strong>{report.starts_at.slice(11, 16)}–{report.ends_at.slice(11, 16)}</strong>
            {report.detection_margin_minutes ? ` (±${report.detection_margin_minutes} min)` : ""}. {coverageText[report.coverage]}
          </p>
          <dl className="grid grid-cols-3 gap-2">
            {[
              { label: "Conocidos contabilizados", count: report.known_count },
              { label: "Desconocidos", count: report.unknown_count, detail: "Sin ficha vinculada" },
              { label: "Total", count: summarizeAttendance(report).total },
            ].map(({ label, count, detail }) => (
              <div key={label} className="rounded-md border border-border bg-muted/30 p-3">
                <dt className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{count}</dd>
                {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
              </div>
            ))}
          </dl>
          {!!report.pending_overlap?.length && (
            <section aria-labelledby="nocturno-overlap-title" className="rounded-lg border border-amber-300 p-3">
              <h3 id="nocturno-overlap-title" className="text-sm font-semibold">Cruces por revisar · {report.pending_overlap.length}</h3>
              <p className="text-xs text-muted-foreground">Estos casos quedan fuera del conteo hasta confirmar el partido.</p>
              <ul className="mt-2 divide-y divide-border">
                {report.pending_overlap.map(({ key, detection, unknown, reason }) => (
                  <li className="py-1.5" key={key}>
                    <DetectionEvidence detection={detection} teamLabel={reason}
                      photoUrl={!detection.crop_id && unknown?.queue_crop_id
                        ? `/api/crop-queue/${unknown.queue_crop_id}/image` : undefined} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="nocturno-team-matches-title">
            <h3 id="nocturno-team-matches-title" className="text-sm font-semibold">Coincidencias por equipo</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {report.teams.map((team) => (
                <div key={team.team} className="rounded-md border border-border p-3 text-sm">
                  <h4 className="font-semibold">{team.team}</h4>
                  <p className="text-muted-foreground">{team.roster_size ? `${team.players.length} de ${team.roster_size} jugadores del padrón detectados` : "Equipo sin coincidencia en el padrón anterior"}</p>
                  {team.players.length > 0 && <ul className="mt-2 divide-y divide-border">
                    {team.players.map((player) => (
                      <li className="py-1.5" key={player.name}>
                        <DetectionEvidence detection={player} />
                      </li>
                    ))}
                  </ul>}
                </div>
              ))}
            </div>
            {report.ambiguous_count > 0 && <p className="mt-2 text-sm text-muted-foreground">Jugadores con más de un equipo histórico, sin asignar: {report.ambiguous_count}.</p>}
          </section>
          {!!report.other_known?.length && (
            <section aria-labelledby="nocturno-other-known-title">
              <h3 id="nocturno-other-known-title" className="text-sm font-semibold">
                {report.other_known.length} conocidos sin asignar a este partido
              </h3>
              <p className="text-xs text-muted-foreground">El equipo registrado viene del padrón general. Su equipo en el Nocturno actual está por confirmar.</p>
              <ul className="mt-2 divide-y divide-border rounded-md border border-border px-3">
                {report.other_known.map((person, index) => (
                  <li className="py-1.5" key={index}>
                    <DetectionEvidence detection={person} teamLabel={person.registered_team
                      ? `Registro general · ${person.registered_team}`
                      : person.historical_teams.length
                        ? `Padrón histórico · ${person.historical_teams.join(", ")}`
                        : "Sin equipo registrado"} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!!report.unknowns?.length && (
            <section aria-labelledby="nocturno-unknowns-title">
              <h3 id="nocturno-unknowns-title" className="text-sm font-semibold">Desconocidos de la franja</h3>
              <ul className="mt-2 divide-y divide-border rounded-md border border-border px-3">
                {report.unknowns.map((person) => {
                  const reference = !person.crop_id && !person.queue_crop_id && !!person.reference_crop_id;
                  const photoUrl = person.queue_crop_id
                    ? `/api/crop-queue/${person.queue_crop_id}/image`
                    : reference ? `/api/crops/${person.reference_crop_id}/image` : undefined;
                  return (
                    <li className="py-1.5" key={person.subject_id}>
                      <DetectionEvidence detection={person} photoUrl={photoUrl} reference={reference} />
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Videos de evidencia</h3>
            {report.videos.length ? <div className="flex flex-wrap gap-2">
              {report.videos.map((item) => (
                <Button key={item.video_id} tone="secondary" onClick={() => setVideo(item)}>
                  {item.camera_label || "Cámara"} · {item.started_at.slice(11, 16)}
                </Button>
              ))}
            </div> : <p className="text-sm text-muted-foreground">No hay clips disponibles en esta franja.</p>}
            {video && <video className="max-h-[65vh] w-full rounded-md bg-black" controls preload="metadata" key={video.video_id} src={`/api/match-analysis/windows/${video.window_id}/videos/${encodeURIComponent(video.video_id)}`} />}
          </div>
          <p className="text-xs text-muted-foreground">Las detecciones indican presencia ante las cámaras. El rol y el video ayudan a confirmar que el partido se jugó.</p>
        </div>
      )}
    </dialog>
  );
}

function DetectionEvidence({ detection, teamLabel, photoUrl, reference = false }: {
  detection: DetectionEntry; teamLabel?: string; photoUrl?: string; reference?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const evidence = photoUrl ?? (detection.crop_id ? `/api/crops/${detection.crop_id}/image` : "");
  const profile = detection.profile_person_key ? `/api/images/person/${encodeURIComponent(detection.profile_person_key)}` : "";
  const showProfile = (!evidence || failed.includes(evidence)) && !!profile;
  const image = showProfile ? profile : evidence;
  const imageAvailable = !!image && !failed.includes(image);
  const photoType = showProfile ? "del padrón" : reference ? "de referencia" : "de evidencia";

  return (
    <div className="flex items-center gap-3 text-sm">
      {imageAvailable ? (
        <a className="shrink-0 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          href={image} target="_blank" rel="noreferrer" aria-label={`Abrir foto ${photoType} de ${detection.name}`}>
          <img className="size-12 rounded-md object-cover" src={image} alt="" loading="lazy" decoding="async"
            onError={() => setFailed((previous) => [...previous, image])} />
        </a>
      ) : (
        <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted px-1 text-center text-[10px] text-muted-foreground">Sin foto</span>
      )}
      <div className="min-w-0 flex-1">
        <div>{detection.name}</div>
        {teamLabel && <div className="text-xs text-muted-foreground">{teamLabel}</div>}
        {imageAvailable && showProfile && <div className="text-xs text-muted-foreground">Foto del padrón</div>}
        {imageAvailable && reference && !showProfile && <div className="text-xs text-muted-foreground">Foto de referencia · fuera de esta franja</div>}
      </div>
      <span className="text-right tabular-nums text-muted-foreground">{detection.first.slice(11, 16)}–{detection.last.slice(11, 16)}</span>
    </div>
  );
}
