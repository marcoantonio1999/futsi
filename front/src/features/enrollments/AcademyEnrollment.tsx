import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Camera, Check, UserRound } from "lucide-react";
import { API_URL, apiFormRequest, apiRequest } from "../../api";
import { Button, Card, Input, Label, NativeSelect } from "../../components/ui/enrollment-ui";
import { StudentPhotoInput } from "../../components/views/studentPhoto";
import { CameraCapture } from "./CameraCapture";
import "./academyEnrollment.css";
import "../../components/views/students.css";

const base = "/enrollment-academy/";
const todayMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit" });
const monthFormat = new Intl.DateTimeFormat("es-MX", { month: "long", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" });
const nameOrder = new Intl.Collator("es-MX", { sensitivity: "base", numeric: true });
type Site = { id: number; name: string };
type Row = { key: string; name: string; dates: string[]; photo_id: number | null };
type Group = { code: string; category: string; weekdays: number[]; starts_at?: string; ends_at?: string; rows: Row[] };
type Report = { through: string | null; groups: Group[] };

function useAcademySites(token: string) {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [site, setSite] = useState("");
  const [siteError, setSiteError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<{ sites: Site[] }>(base, token, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      setSites(data.sites);
      setSite(String(data.sites.find(({ name }) => name === "Colegio Franco")?.id ?? data.sites[0]?.id ?? ""));
    }).catch((error: Error) => { if (!controller.signal.aborted) setSiteError(error.message); });
    return () => controller.abort();
  }, [token]);
  return { sites, site, setSite, siteError };
}

function SiteField({ sites, site, onChange }: { sites: Site[]; site: string; onChange: (site: string) => void }) {
  return <Label>Sede<NativeSelect value={site} required onChange={event => onChange(event.target.value)}>
    {sites.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
  </NativeSelect></Label>;
}

export function AcademyRegistration({ token, onAttendance }: { token: string; onAttendance: () => void }) {
  const { sites, site, setSite, siteError } = useAcademySites(token);
  const [category, setCategory] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const categoryList = useId();

  useEffect(() => {
    if (!site) return;
    const controller = new AbortController();
    setCategories([]);
    void apiRequest<{ categories: string[] }>(base + "?site=" + site, token, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setCategories(data.categories); })
      .catch(() => {});
    return () => controller.abort();
  }, [site, token]);

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("site", site);
    data.set("category", category.trim());
    if (photo) data.set("photo", photo);
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const student = await apiFormRequest<{ full_name: string }>(base, token, data);
      setSaved(student.full_name);
      setPhoto(null);
      setCategory("");
      form.reset();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo guardar al alumno.");
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  if (siteError) return <p role="alert">{siteError}</p>;
  if (!sites) return <p role="status">Cargando sedes…</p>;
  if (!sites.length) return <p role="status">No hay sedes de academia disponibles.</p>;
  return <Card className="academy-portal-card">
    {saved ? <div className="academy-saved" role="status">
      <h2>Alumno inscrito</h2><p>{saved}</p>
      <div className="academy-actions"><Button onClick={() => setSaved("")}>Inscribir otro alumno</Button>
        <Button onClick={onAttendance}>Ver asistencia</Button></div>
    </div> : <form onSubmit={register} className="academy-registration-form">
      <h2>Inscribir en academia</h2>
      <div className="academy-controls">
        <SiteField sites={sites} site={site} onChange={next => { setSite(next); setCategory(""); }} />
        <Label>Categoría<Input name="category" list={categoryList} required maxLength={60} value={category}
          onChange={event => setCategory(event.target.value)} />
          <datalist id={categoryList}>{categories.map(item => <option key={item} value={item} />)}</datalist>
        </Label>
        <Label>Nombre completo<Input name="full_name" autoComplete="off" required maxLength={160} /></Label>
        <Label>Fecha de nacimiento<Input name="birth_date" required type="date" /></Label>
        <Label>Contacto de emergencia<Input name="emergency_contact" maxLength={160} /></Label>
        <Label>Teléfono de emergencia<Input name="emergency_phone" type="tel" maxLength={30} /></Label>
      </div>
      <div className="academy-photo-fields">
        <StudentPhotoInput file={photo} onChange={setPhoto} disabled={busy} />
        <Button type="button" disabled={busy} onClick={() => setCamera(true)}><Camera size={16} />Tomar foto</Button>
      </div>
      {camera && <CameraCapture selfie={false} onClose={() => setCamera(false)}
        onCapture={file => { setPhoto(file); setCamera(false); }} />}
      {error && <p role="alert" className="academy-error">{error}</p>}
      <Button type="submit" variant="default" disabled={busy || !category.trim()}>{busy ? "Guardando…" : "Inscribir alumno"}</Button>
    </form>}
  </Card>;
}

function AcademyPortrait({ id, token }: { id: number | null; token: string }) {
  const reference = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState("");
  useEffect(() => {
    const observerNode = reference.current;
    if (!id || !observerNode) return;
    const controller = new AbortController();
    let url = "";
    const load = () => {
      void fetch(API_URL + base + "photos/" + id + "/", {
        headers: { Authorization: "Token " + token }, signal: controller.signal,
      }).then(async response => {
        if (!response.ok) return;
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      }).catch(() => {});
    };
    const observer = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer?.disconnect();
        load();
      }
    }) : null;
    if (observer) observer.observe(observerNode);
    else load();
    return () => { observer?.disconnect(); controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [id, token]);
  return <span ref={reference} className="academy-portrait">{src ? <img src={src} alt="" /> : <UserRound size={16} aria-label="Foto no disponible" />}</span>;
}

function monthColumns(month: string, group: Group) {
  const observed = new Set(group.rows.flatMap(row => row.dates));
  const date = new Date(month + "-01T12:00:00Z");
  const days: { date: string; weekday: string; day: number }[] = [];
  while (date.toISOString().startsWith(month)) {
    const iso = date.toISOString().slice(0, 10);
    if (group.weekdays.includes((date.getUTCDay() + 6) % 7) || observed.has(iso)) {
      days.push({ date: iso, weekday: dayFormat.format(date), day: date.getUTCDate() });
    }
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return days;
}

function AcademySheet({ group, month, token, search }: { group: Group; month: string; token: string; search: string }) {
  const title = useId();
  const rows = group.rows.filter(row => !search || row.name.toLocaleLowerCase("es-MX").includes(search))
    .sort((a, b) => nameOrder.compare(a.name, b.name));
  if (!rows.length) return null;
  const columns = monthColumns(month, group);
  const counts = new Map<string, number>();
  for (const row of rows) for (const day of row.dates) counts.set(day, (counts.get(day) ?? 0) + 1);
  return <section className="academy-sheet" aria-labelledby={title}>
    <header><h3 id={title}>{group.category}</h3>{group.starts_at && group.ends_at && <span>{group.starts_at}–{group.ends_at}</span>}</header>
    <div className="academy-table-scroll" role="region" aria-labelledby={title} tabIndex={0}>
      <table aria-labelledby={title}>
        <thead><tr><th scope="col">No.</th><th scope="col">Foto</th><th scope="col">Alumno</th>
          {columns.map(day => <th scope="col" key={day.date}><time dateTime={day.date}>{day.weekday} {day.day}</time></th>)}
          <th scope="col">Total</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.key}>
          <td>{index + 1}</td><td><AcademyPortrait key={row.photo_id} id={row.photo_id} token={token} /></td>
          <th scope="row">{row.name}</th>
          {columns.map(day => <td key={day.date} className={row.dates.includes(day.date) ? "academy-present" : undefined}>
            {row.dates.includes(day.date) && <Check size={17} aria-label="Asistió" />}
          </td>)}
          <td>{row.dates.length}</td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row" colSpan={3}>Total</th>
          {columns.map(day => <td key={day.date}>{counts.get(day.date) ?? "—"}</td>)}
          <td>{rows.reduce((total, row) => total + row.dates.length, 0)}</td></tr></tfoot>
      </table>
    </div>
  </section>;
}

export function AcademyAttendance({ token }: { token: string }) {
  const { sites, site, setSite, siteError } = useAcademySites(token);
  const now = todayMonth.formatToParts(new Date());
  const currentMonth = now.find(part => part.type === "year")!.value + "-" + now.find(part => part.type === "month")!.value;
  const [month, setMonth] = useState(currentMonth);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!site || !month) return;
    const controller = new AbortController();
    setError("");
    setReport(null);
    void apiRequest<Report>(base + site + "/attendance/?month=" + encodeURIComponent(month), token, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setReport(data); })
      .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [site, month, token]);

  if (siteError) return <p role="alert">{siteError}</p>;
  if (!sites) return <p role="status">Cargando sedes…</p>;
  if (!sites.length) return <p role="status">No hay sedes de academia disponibles.</p>;
  const groups = (report?.groups ?? []).filter(group => !category || group.code === category);
  const term = search.trim().toLocaleLowerCase("es-MX");
  const hasMatches = groups.some(group => group.rows.some(row => row.name.toLocaleLowerCase("es-MX").includes(term)));
  return <section className="academy-portal">
    <Card className="academy-portal-card">
      <div className="academy-controls">
        <SiteField sites={sites} site={site} onChange={next => { setSite(next); setCategory(""); }} />
        <Label>Mes<Input type="month" required min="2000-01" max={currentMonth} value={month}
          onChange={event => { if (event.target.value) setMonth(event.target.value); }} /></Label>
        <Label>Categoría<NativeSelect value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">Todas</option>{report?.groups.map(group => <option key={group.code} value={group.code}>{group.category}</option>)}
        </NativeSelect></Label>
        <Label>Buscar alumno<Input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Label>
      </div>
    </Card>
    {error ? <p role="alert" className="academy-error">{error}</p> : !report ? <p role="status">Cargando asistencia…</p> : <>
      {!report.through && <p role="status">Esta sede todavía no ha sincronizado el histórico de FaceGuard.</p>}
      {report.through && <p>FaceGuard actualizado al {report.through.slice(8)} de {monthFormat.format(new Date(report.through + "T12:00:00Z"))}.</p>}
      {hasMatches ? groups.map(group => <AcademySheet key={group.code} month={month} group={group} token={token} search={term} />)
        : <p role="status">No hay alumnos para estos filtros.</p>}
    </>}
  </section>;
}
