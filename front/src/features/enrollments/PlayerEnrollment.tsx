import { reportScannerFailure, type ScannerFailure } from "../../appErrors";
import { DocumentZoom } from './DocumentZoom';
import { Signature } from './EnrollmentSignaturePad';
import { EnrollmentPermits } from './EnrollmentPermits';
import { roleReminders } from '../game-roles/roleReminders';
import { Button, Card, Dialog, Input, Label, NativeSelect } from '../../components/ui/enrollment-ui';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, LogOut, Trophy, UsersRound, ClipboardList, Send, ListChecks, CirclePlus, UserPlus, Eye, Printer, Menu, X } from "lucide-react";
import { API_URL, ApiError, apiRequest } from "../../api";
import "./enrollments.css";
import "./enrollmentAdmin.css";
import "./rosterIdentity.css";
import rosterWatermark from "./assets/bpower-roster-watermark.png";
import "./enrollmentButtons.css";
import "./enrollmentSelects.css";
import "./enrollmentValidation.css";
import "./localEnrollment.css";
import "../../components/ui/enrollment-ui.css";
import { adultIdentityLabels, birthDateError, documentErrors, playerFieldErrors, type EnrollmentErrors } from './enrollmentValidation';
import { PrintableDelegate } from "./PrintableDelegate";
import { EnrollmentBrand } from "./EnrollmentBrand";
import { WhatsAppIcon } from "./WhatsAppIcon";
import { EnrollmentDatePicker } from "./EnrollmentDatePicker";
import { EnrollmentNavigation, useEnrollmentNavigation, useEnrollmentViewState, useEnrollmentScrollReady } from './EnrollmentNavigation';
import { isAcademySection, isGameRolesSection, type EnrollmentSection } from './enrollmentHistory';
import { SanctionBadge, type SanctionSummary } from "./SanctionBadge";
import { WithdrawalPlayerCard, type WithdrawalPlayer } from "./WithdrawalPlayerCard";
import { WithdrawalHistory } from "./WithdrawalHistory";
import { NewSanction } from "./NewSanction";
import { DisciplinaryRecords } from "./DisciplinaryRecords";
import { PlayersDirectory } from "./PlayersDirectory";
import type { AppData, Team, Tournament, Site, StudentDeletionConfirmation, StudentDeletionResult } from "../../types";
import { emptyData } from "../../appState";
import type { TournamentSection } from "../tournaments";
import { CameraCapture } from "./CameraCapture";
import { autoCropIdentity } from "./autoCropIdentity";
import { compressEnrollmentPhoto } from "./compressEnrollmentPhoto";
import { enrollmentDirectUpload } from './enrollmentDirectUpload';
import { fetchEnrollmentDocument } from './fetchEnrollmentDocument';
import { ChangeDelegate } from "./ChangeDelegate";
import { sampleLighting, type LightingResult } from './photoLighting';
import { LightingIndicator } from './LightingIndicator';

const AcademyRegistration = lazy(() => import("./AcademyEnrollment").then(module => ({ default: module.AcademyRegistration })));
const AcademyAttendance = lazy(() => import("./AcademyEnrollment").then(module => ({ default: module.AcademyAttendance })));

const EnrollmentApproval = lazy(() => import("./EnrollmentApproval").then(module => ({ default: module.EnrollmentApproval })));
const TournamentsPanel = lazy(() => import("../tournaments/TournamentsPanel").then(module => ({ default: module.TournamentsPanel })));
const CreateTeamDialog = lazy(() => import("../tournaments/TournamentManagementDialogs").then(module => ({ default: module.CreateTeamDialog })));
const GameRoles = lazy(() => import("../game-roles/GameRoles").then(module => ({ default: module.GameRoles })));
const GameRolePlanner = lazy(() => import("../game-roles/GameRolePlanner").then(module => ({ default: module.GameRolePlanner })));

const labels: Record<string, string> = {
  player_photo: "Foto del jugador", ine_front: "INE frente", ine_back: "INE reverso",
  identity_document: "Documento de identidad", minor_credential: "Documento del menor", curp: "CURP",
  guardian_ine_front: "Frente del INE del padre o tutor (opcional)", guardian_ine_back: "INE del tutor reverso",
  player_signature: "Firma del jugador", guardian_signature: "Firma del tutor",
};
const ENROLLMENT_FILE_MAX_BYTES = 20_000_000;
type Document = { id: number; kind: string };
type Enrollment = {
  id: number; name: string; birth_date: string; team: string; tournament: string; team_id: number | null; tournament_id: number | null;
  phone: string; phone_secondary: string; guardian_name: string; signed_at: string; identity_type?: string;
  terms_text: string[]; documents: Document[]; is_delegate?: boolean; sanctions?: SanctionSummary[];
};
type Defaults = { direct_upload?: boolean; team: string; tournament: string; terms: string[]; is_delegate?: boolean; delegate_name?: string; delegate_phone?: string };
type EnrollmentCatalog = { sites: Pick<Site, "id" | "name">[]; tournaments: Tournament[]; teams: (Pick<Team, "id" | "name" | "tournament" | "is_active"> & {validated_player_count?: number})[]; deletable_tournament_ids?: number[] };

export function under18(date: string, today = new Date()) {
  if (!date) return false;
  const [year, month, day] = date.split("-").map(Number);
  return today.getFullYear() - year - (today.getMonth() + 1 < month ||
    (today.getMonth() + 1 === month && today.getDate() < day) ? 1 : 0) < 18;
}


function Upload({ label, photo = false, scanner = false, cropAttachment = false, onChange, onProcessing }: {
  label: string; photo?: boolean; scanner?: boolean; cropAttachment?: boolean; onChange: (file: File | null) => void; onProcessing?: (busy: boolean) => void;
}) {
  const upload = useRef<HTMLInputElement>(null);
  const scanRequest = useRef<AbortController | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scanHint, setScanHint] = useState("");
  const [scanning, setScanning] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [name, setName] = useState(""), [preview, setPreview] = useState("");
  const [lighting, setLighting] = useState<LightingResult | null>(null);
  const [lightingUnavailable, setLightingUnavailable] = useState(false);
  const previewRef = useRef("");
  const selection = useRef(0);
  const [processing, setProcessing] = useState(false), [uploadError, setUploadError] = useState("");
  useEffect(() => () => { scanRequest.current?.abort(); selection.current++; if (previewRef.current) URL.revokeObjectURL(previewRef.current); onProcessing?.(false); }, []);
  function cancelScan() {
    if (!scanRequest.current) return;
    scanRequest.current.abort();
    scanRequest.current = null;
    setScanning(false);
    onProcessing?.(false);
  }
  async function select(file: File | null, scanned = false) {
    setZoomOpen(false);
    const version = ++selection.current;
    setLighting(null); setLightingUnavailable(false);
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = ""; setPreview(""); setName(""); setUploadError(""); onChange(null);
    setProcessing(true); onProcessing?.(true);
    try {
      const source = file && (scanned || cropAttachment) ? await autoCropIdentity(file, scanned) : file;
      const prepared = source ? await compressEnrollmentPhoto(source) : null;
      if (version !== selection.current) return;
      if (scanned && source === file) setUploadError("Revisa la imagen completa. Si sobra espacio, ajusta el área en el escáner y vuelve a escanear.");
      const url = prepared?.type.startsWith("image/") ? URL.createObjectURL(prepared) : "";
      previewRef.current = url; setPreview(url);
      setName(prepared ? `${prepared.name} · ${(prepared.size / 1_000_000).toFixed(2)} MB${prepared !== file ? " · comprimida" : ""}` : ""); onChange(prepared);
    } catch (reason) {
      if (version === selection.current) {
        if (scanned) reportScannerFailure("ImageProcessing");
        setUploadError(reason instanceof Error ? reason.message : "No se pudo procesar la foto.");
      }
    }
    finally { if (version === selection.current) { setProcessing(false); onProcessing?.(false); } }
  }
  async function scanDocument() {
    if (scanRequest.current) return;
    const request = new AbortController();
    scanRequest.current = request;
    setUploadError(""); setScanning(true); onProcessing?.(true);
    let failure: ScannerFailure = "ScanDisconnected";
    let hintTimer: number | undefined;
    let signal = request.signal;
    try {
      setScanHint("Revisa la ventana del escáner en Windows.");
      hintTimer = window.setTimeout(() => {
        if (scanRequest.current === request) setScanHint("Si no ves la ventana del escáner, búscala con Alt + Tab. También puedes cancelar y adjuntar la imagen.");
      }, 15000);
      signal = AbortSignal.any([request.signal, AbortSignal.timeout(180000)]);
      const response = await fetch("http://127.0.0.1:47631/scan", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal,
      });
      window.clearTimeout(hintTimer);
      if (request.signal.aborted) return;
      if (response.status === 409) { setUploadError("El escaneo fue cancelado."); return; }
      if (!response.ok) { failure = "DeviceError"; throw new Error(); }
      if (!response.headers.get("content-type")?.startsWith("image/jpeg")) { failure = "InvalidImage"; throw new Error(); }
      failure = "ImageTransfer";
      setScanHint("Recibiendo la imagen…");
      const blob = await response.blob();
      if (request.signal.aborted) return;
      if (!blob.size || blob.size > ENROLLMENT_FILE_MAX_BYTES) { failure = "InvalidImage"; throw new Error(); }
      scanRequest.current = null;
      setScanning(false);
      await select(new File([blob], photo ? "foto-escaneada.jpg" : "documento-escaneado.jpg", {type: "image/jpeg"}), true);
      setZoomOpen(true);
    } catch {
      if (request.signal.aborted) return;
      if (signal.aborted && failure === "ScanDisconnected") failure = "ScanTimeout";
      reportScannerFailure(failure);
      const messages = {
        ScanTimeout: "El escáner no entregó la imagen en 3 minutos. Cierra la ventana de escaneo de Windows.",
        ScanDisconnected: "No se pudo comunicar con el escáner. Abre el conector de Windows y permite el acceso local en el navegador.",
        DeviceError: "El conector no pudo escanear. Revisa el equipo y su controlador.",
        ImageTransfer: "Se interrumpió la recepción de la imagen.",
        InvalidImage: "La imagen escaneada no es válida.",
      };
      setUploadError(messages[failure] + " Puedes usar Adjuntar o Tomar foto. (" + failure + ")");
    } finally {
      window.clearTimeout(hintTimer);
      if (scanRequest.current === request) {
        scanRequest.current = null;
        setScanning(false);
        onProcessing?.(false);
      }
    }
  }
  return <Card as="section" className={"upload-box " + (photo ? "player-photo" : "")}>
    <p>{label}</p>
    {photo && <small>Sin lentes, gorras u objetos que tapen la cara.</small>}
    {preview && (scanner ? <button type="button" className="upload-document-preview" onClick={() => setZoomOpen(true)} aria-label={`Ampliar imagen de ${label}`}><img key={preview} src={preview} alt={label + " adjunta"} onLoad={event => {
      if (previewRef.current !== preview) return;
      try {
        const source = event.currentTarget;
        setLighting(sampleLighting(source, source.naturalWidth, source.naturalHeight, document.createElement('canvas')));
      } catch { setLightingUnavailable(true); }
    }} onError={() => { if (previewRef.current === preview) setLightingUnavailable(true); }} /></button> : <img key={preview} src={preview} alt={label + " adjunta"} onLoad={event => {
      if (previewRef.current !== preview) return;
      try { const source = event.currentTarget; setLighting(sampleLighting(source, source.naturalWidth, source.naturalHeight, document.createElement("canvas"))); }
      catch { setLightingUnavailable(true); }
    }} onError={() => { if (previewRef.current === preview) setLightingUnavailable(true); }} />)}
    {preview && scanner && <Button type="button" onClick={() => setZoomOpen(true)}>{photo ? "Ampliar foto" : "Ampliar documento"}</Button>}
    {preview && zoomOpen && <DocumentZoom url={preview} title={label} onClose={() => setZoomOpen(false)} />}
    {preview && <LightingIndicator result={lighting} checking={!lighting && !lightingUnavailable} unavailable={lightingUnavailable} />}
    <div className="upload-actions">
      <Button type="button" onClick={() => upload.current?.click()}>Adjuntar</Button>
      <Button type="button" onClick={() => setCameraOpen(true)}>Tomar foto</Button>
      {scanner && <Button type="button" disabled={scanning || processing} onClick={() => void scanDocument()}>{scanning ? "Escaneando…" : photo ? "Escanear foto" : "Escanear documento"}</Button>}
      {scanning && <Button type="button" onClick={() => { cancelScan(); setUploadError("Si la ventana del escáner sigue abierta, ciérrala. Puedes usar Adjuntar o Tomar foto."); }}>Cancelar escaneo</Button>}
    </div>
    <Input ref={upload} type="file" hidden accept={photo ? "image/jpeg,image/png" : "image/jpeg,image/png,application/pdf"}
      onChange={event => {
        const file = event.target.files?.[0] || null;
        if (file) { cancelScan(); void select(file); }
        event.target.value = "";
      }} />
    {cameraOpen && <CameraCapture selfie={photo} onClose={() => setCameraOpen(false)}
      onCapture={file => { cancelScan(); void select(file); setCameraOpen(false); }} />}
    {scanning && <small role="status">{scanHint}</small>}
    {processing && <small role="status">Comprimiendo foto…</small>}
    {uploadError && <p className="error" role="alert">{uploadError}</p>}
    {scanner && <p><small>En Windows, abre el conector de escáner y selecciona la Brother; el recorte se hará automáticamente. <a href="https://github.com/marcoantonio1999/futsi/releases/download/conector-escaner-v1.0.0/Conector-escaner-Inscripciones.zip">Descargar conector para Windows</a></small></p>}
    <small>{name || (photo ? "JPG o PNG · compresión automática a máximo 3 MB" : "Fotos: compresión automática a máximo 3 MB · PDF: máximo 20 MB")}</small>
  </Card>;
}

function EnrollmentField({ name, error, children, full = false }: { name: string; error?: string; children: ReactNode; full?: boolean }) {
  return <div data-enrollment-field={name} tabIndex={-1} role="group" aria-describedby={error ? `enrollment-error-${name}` : undefined} className={`enrollment-validation-field${error ? ' enrollment-invalid' : ''}${full ? ' full' : ''}`}>
    {children}{error && <p id={`enrollment-error-${name}`} className="enrollment-field-error">{error}</p>}
  </div>;
}

function Terms({ items, guardian, player }: { items: string[]; guardian?: string; player?: string }) {
  return <section className="commitments">
    <h2>Compromisos Generales</h2>
    {items.map((text, index) => <p key={index}>{text}</p>)}
    {guardian && <p>Yo {guardian}, como tutor de {player || "el menor"}, autorizo la participación del menor,
      deslindando de toda responsabilidad a la liga, al club, al colegio y a su personal.</p>}
  </section>;
}

type PaperEnrollment = {name: string; phone: string; photo: Blob; identity: Blob; folio?: number};

function PaperEnrollmentSheet({ data, birthDate, defaults }: { data: PaperEnrollment; birthDate: string; defaults: Defaults | null }) {
  const [photo, setPhoto] = useState("");
  const [identity, setIdentity] = useState("");
  const [loaded, setLoaded] = useState({photo: false, identity: false});
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    const photoUrl = URL.createObjectURL(data.photo);
    const identityUrl = data.identity.type === "application/pdf" ? "" : URL.createObjectURL(data.identity);
    setPhoto(photoUrl);
    if (identityUrl) setIdentity(identityUrl);
    else {
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30000)]);
      void import("./renderRegistrationPdf")
        .then(({ renderRegistrationPdf }) => renderRegistrationPdf(data.identity, signal, 1))
        .then(([first]) => {
          if (request.signal.aborted) return;
          if (first) setIdentity(first);
          else setFailed(true);
        })
        .catch(() => { if (!request.signal.aborted) setFailed(true); });
    }
    return () => {
      request.abort();
      URL.revokeObjectURL(photoUrl);
      if (identityUrl) URL.revokeObjectURL(identityUrl);
    };
  }, [data]);
  const ready = loaded.photo && loaded.identity;
  return <>
    <div className="no-print">
      <Button type="button" disabled={!ready} onClick={() => window.print()}>Imprimir hoja para firma</Button>
      {!ready && !failed && <p role="status">Preparando la hoja para imprimir…</p>}
      {failed && <p role="alert">La inscripción quedó guardada. Una imagen no se pudo preparar aquí.</p>}
      {data.folio && <p>Folio {data.folio}</p>}
      <p>Para volver a imprimir, busca el nombre del jugador en Validar y elige Ver hoja para imprimir.</p>
    </div>
    <section className="enrollment-paper-signature">
      <h1>Hoja de inscripción</h1>
      <p><strong>Nombre:</strong> {data.name}</p>
      <p><strong>Fecha de nacimiento:</strong> {birthDate}</p>
      <p><strong>Equipo:</strong> {defaults?.team} · <strong>Torneo:</strong> {defaults?.tournament}</p>
      <p><strong>Teléfono:</strong> {data.phone || "No registrado"}</p>
      <div className="enrollment-paper-images">
        {photo && <img src={photo} alt="Foto del jugador" width={120}
          onLoad={() => setLoaded(current => ({...current, photo: true}))} onError={() => setFailed(true)} />}
        {identity && <img src={identity} alt="Documento de identidad" width={240}
          onLoad={() => setLoaded(current => ({...current, identity: true}))} onError={() => setFailed(true)} />}
      </div>
      <Terms items={defaults?.terms || []} />
      <p className="enrollment-paper-signature-line">Firma del jugador</p>
    </section>
  </>;
}

export function PublicPlayerEnrollment({ invitation, embedded = false, staffToken, onCompleted, onBusyChange }: {
  invitation: string; embedded?: boolean; staffToken?: string; onCompleted?: (completed: boolean) => void; onBusyChange?: (busy: boolean) => void;
}) {
  const [step, setStep] = useState(embedded ? 1 : 0), [accepted, setAccepted] = useState(false);
  const [birthDate, setBirthDate] = useState("");
  const [identity, setIdentity] = useState("unknown");
  const [minorMode, setMinorMode] = useState(false);
  const [extracted, setExtracted] = useState({given_names: "", paternal_surname: "", maternal_surname: ""});
  const minor = minorMode || under18(birthDate);
  const [minorRead, setMinorRead] = useState(false);
  const [readBusy, setReadBusy] = useState(false);
  const identityRead = useRef<AbortController | null>(null);
  useEffect(() => () => identityRead.current?.abort(), []);
  const [documentAge, setDocumentAge] = useState("");
  const [extractedCurp, setExtractedCurp] = useState("");
  const [paperData, setPaperData] = useState<PaperEnrollment | null>(null);
  const paperFlow = !minor;
  function cancelIdentityRead() {
    if (!identityRead.current) return;
    identityRead.current.abort();
    identityRead.current = null;
    setReadBusy(false);
  }
  async function readIdentity() {
    if (identityRead.current) return;
    const file = minorMode ? files.minor_credential : files.ine_front;
    if (!file) {
      setError(minorMode ? "Adjunta el documento del menor para procesar los datos." : "Adjunta la identificación para procesar los datos.");
      return;
    }
    const request = new AbortController();
    identityRead.current = request;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(60000)]);
    setError(""); setReadBusy(true);
    try {
      const body = new FormData();
      let image = file;
      if (file.type === "application/pdf") {
        const { renderRegistrationPdf } = await import("./renderRegistrationPdf");
        const pages = await renderRegistrationPdf(file, signal, 1);
        if (!pages.length) throw new Error("El PDF no contiene páginas.");
        image = await (await fetch(pages[0], {signal})).blob();
      }
      body.append(minorMode ? "minor_credential" : "ine_front", image, "documento.jpg");
      body.append("document_type", minorMode ? "minor" : "auto");
      const response = await fetch(API_URL + "/player-enrollments/public/" + encodeURIComponent(invitation) + "/extract-identity/", {method:"POST", body, signal});
      const result = await response.json().catch(() => {
        signal.throwIfAborted();
        throw new Error("La lectura no respondió correctamente. Puedes reintentar o capturar los datos manualmente.");
      });
      if (request.signal.aborted) return;
      if (!response.ok) throw new Error(result.detail || "No se pudo leer el documento.");
      const names = {
        given_names: result.given_names?.trim() || "",
        paternal_surname: result.paternal_surname?.trim() || "",
        maternal_surname: result.maternal_surname?.trim() || "",
      };
      setExtracted(names);
      if (minorMode) {
        setBirthDate(!birthDateError(result.birth_date || "", maxDate) && under18(result.birth_date) ? result.birth_date : "");
      } else if (result.birth_date) setBirthDate(result.birth_date);
      setDocumentAge(result.age || "");
      setExtractedCurp(result.curp || "");
      if (minorMode) {
        const missing = [
          !names.given_names && "nombre",
          !names.paternal_surname && "apellido paterno",
          !names.maternal_surname && "apellido materno",
          (birthDateError(result.birth_date || "", maxDate) || !under18(result.birth_date)) && "fecha de nacimiento del menor",
        ].filter(Boolean);
        setMinorRead(true);
        if (missing.length) {
          setError("No se pudo leer: " + missing.join(", ") + ". Puedes volver a escanear o completar los datos manualmente.");
        } else {
          navigate(2);
        }
        return;
      }
      if (result.birth_date && under18(result.birth_date)) {
        setFiles(current => ({ ...current, minor_credential: file }));
        setMinorRead(true);
        setMinorMode(true);
        setError("La fecha leída indica que el jugador es menor. Revisa los datos del menor antes de continuar.");
        return;
      }
      if (Object.hasOwn(adultIdentityLabels, result.detected_type)) setIdentity(result.detected_type);
      else if (identity === "unknown") {
        setError("Selecciona el tipo de documento para continuar o vuelve a tomar la foto.");
        return;
      }
      navigate(2);
    } catch (reason) {
      if (request.signal.aborted) return;
      setError(reason instanceof DOMException && reason.name === "TimeoutError"
        ? "La lectura tardó demasiado. Puedes volver a intentarlo o capturar los datos manualmente."
        : reason instanceof Error ? reason.message : "No se pudo leer el documento.");
    } finally {
      if (identityRead.current === request) {
        identityRead.current = null;
        setReadBusy(false);
      }
    }
  }
  const [defaults, setDefaults] = useState<Defaults | null>(null);
  const [files, setFiles] = useState<Record<string, Blob | null>>({});
  const [processingFiles, setProcessingFiles] = useState<Record<string, boolean>>({});
  const processingPhoto = Object.values(processingFiles).some(Boolean);
  function processing(kind: string, value: boolean) { setProcessingFiles(current => ({ ...current, [kind]: value })); }
  const [error, setError] = useState(""), [done, setDone] = useState(false), [busy, setBusy] = useState(false);
  const saving = useRef(false);
  useEffect(() => { onCompleted?.(done); }, [done, onCompleted]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  const content = useRef<HTMLDivElement>(null);
  const [fieldErrors, setFieldErrors] = useState<EnrollmentErrors>({});
  const [focusIssue, setFocusIssue] = useState(0);
  useEffect(() => {
    if (!focusIssue) return;
    const first = content.current?.querySelector<HTMLElement>('section:not([hidden]) .enrollment-invalid');
    first?.scrollIntoView({ block: 'center', behavior: 'auto' });
    (first?.querySelector<HTMLElement>('input:not([hidden]):not([type=hidden]), button, canvas') || first)?.focus({ preventScroll: true });
  }, [focusIssue, step]);
  function showIssues(issues: EnrollmentErrors, targetStep = step) {
    setFieldErrors(issues); setStep(targetStep);
    setError('Completa o corrige los campos marcados en rojo.'); setFocusIssue(value => value + 1);
  }
  function clearIssue(name: string) { setFieldErrors(current => { const next = { ...current }; delete next[name]; return next; }); }
  function accessibility(name: string) { return { 'aria-invalid': !!fieldErrors[name], 'aria-describedby': fieldErrors[name] ? `enrollment-error-${name}` : undefined }; }
  const today = new Date();
  const maxDate = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join("-");
  useEffect(() => {
    if (!embedded) document.title = "Inscripción BPower";
    let active = true;
    fetch(API_URL + "/player-enrollments/public/" + encodeURIComponent(invitation) + "/")
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.detail || "No se pudo abrir el registro.");
        if (active) { if (body.completed) setDone(true); else setDefaults(body); }
      }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [invitation, embedded]);
  function attach(kind: string, file: Blob | null) {
    setFiles(current => ({ ...current, [kind]: file }));
    if (kind === "minor_credential" || kind === "ine_front") {
      cancelIdentityRead();
      setMinorRead(false);
      setExtracted({given_names: "", paternal_surname: "", maternal_surname: ""}); setDocumentAge(""); setExtractedCurp("");
      setBirthDate("");
      if (kind === "ine_front") setIdentity("unknown");
    }
    if (file && file.size <= ENROLLMENT_FILE_MAX_BYTES) clearIssue(kind);
  }
  const kind = minor ? "minor" : identity;
  const documentKinds = minor ? ["minor_credential", "guardian_ine_front"] : ["ine_front"];
  const signatureKind = minor ? 'guardian_signature' : 'player_signature';
  const documentsToSubmit = documentKinds.filter(item => item !== "guardian_ine_front" || files[item]);
  const uploadKinds = ["player_photo", ...documentsToSubmit];
  if (!paperFlow && files[signatureKind]) uploadKinds.push(signatureKind);
  function navigate(next: number) { cancelIdentityRead(); setError(""); setFieldErrors({}); setStep(next); if (content.current) content.current.scrollTop = 0; }
  function identityErrors() {
    const issues = documentErrors(documentsToSubmit, files, labels);
    if (!minorMode && identity === "unknown") return {ine_front: "Selecciona el tipo de documento o vuelve a procesarlo.", ...issues};
    const dateError = birthDateError(birthDate, maxDate) || (minorMode && birthDate && !under18(birthDate) ? "Para un adulto selecciona Registrar adulto." : "");
    return dateError ? { birth_date: dateError, ...issues } : issues;
  }
  const needsMinorRead = step === 1 && minorMode && !minorRead;
  function next(manual = false) {
    if (readBusy) return;
    setError("");
    if (processingPhoto) { setError("Espera a que termine de comprimirse la foto."); return; }
    if (step === 0) { if (accepted) navigate(1); else showIssues({ accepted_terms: 'Acepta los compromisos y el aviso de privacidad para continuar.' }); return; }
    if (needsMinorRead && !manual) {
      void readIdentity();
      return;
    }
    const issues = documentErrors(documentsToSubmit, files, labels);
    if (Object.keys(issues).length) { showIssues(issues); return; }
    navigate(2);
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    if (step !== 2) { next(); return; }
    if (!embedded && !accepted) { showIssues({ accepted_terms: 'Acepta los compromisos para continuar.' }, 0); return; }
    if (processingPhoto) { setError("Espera a que termine de comprimirse la foto."); return; }
    setError("");
    const formElement = event.currentTarget;
    const identityIssues = identityErrors();
    if (Object.keys(identityIssues).length) { showIssues(identityIssues, identityIssues.birth_date && Object.keys(identityIssues).length === 1 ? 2 : 1); return; }
    const nameForm = new FormData(formElement);
    const issues = { ...documentErrors(['player_photo'], files, labels), ...playerFieldErrors(Object.fromEntries([...nameForm].map(([key, value]) => [key, String(value)]))) };

    if (Object.keys(issues).length) { showIssues(issues); return; }
    setFieldErrors({});
    saving.current = true; setBusy(true);
    try {
      const form = new FormData(formElement);
      form.set("birth_date", birthDate); form.set("identity_type", kind); form.set("accepted_terms", embedded ? "false" : "true");
      if (embedded) form.set("local_registration", "true");
      if (paperFlow) form.set("paper_signature", "true");
      const endpoint = "/player-enrollments/public/" + encodeURIComponent(invitation) + "/";
      const uploadedFiles = Object.fromEntries(uploadKinds.map(item => [!minor && item === "ine_front" ? (identity === "ine" ? "ine_front" : identity === "curp" ? "curp" : "identity_document") : item, files[item]!]));
      if (!defaults?.direct_upload) Object.entries(uploadedFiles).forEach(([item, file]) => form.append(item, file,
        item.includes("signature") ? item + ".png" : (file as File).name));
      const response = defaults?.direct_upload
        ? await enrollmentDirectUpload(endpoint, uploadedFiles, form, embedded ? staffToken : undefined)
        : await fetch(API_URL + endpoint, { method: "POST", headers: embedded && staffToken ? {Authorization: `Token ${staffToken}`} : undefined, body: form, signal: AbortSignal.timeout(180000) });
      const body = await response.json().catch(() => { throw new Error("El servidor no respondió correctamente. Intenta de nuevo."); });
      if (!response.ok) {
        const fieldNames = ['birth_date', ...uploadKinds, 'given_names', 'paternal_surname', 'maternal_surname', 'phone', 'phone_secondary', 'guardian_name', 'curp_text', 'accepted_terms'];
        const issues: EnrollmentErrors = {};
        if (body && typeof body === 'object') for (const name of fieldNames) {
          if (body[name]) issues[name] = Array.isArray(body[name]) ? body[name].join(' ') : String(body[name]);
        }
        if (body?.name) for (const name of ['given_names', 'paternal_surname', 'maternal_surname']) issues[name] = Array.isArray(body.name) ? body.name.join(' ') : String(body.name);
        if (Object.keys(issues).length) {
          showIssues(issues, issues.accepted_terms ? 0 : documentKinds.some(name => issues[name]) ? 1 : 2); return;
        }
        throw new Error(body.detail || Object.values(body).flat().join(" ") || "No se pudo guardar. Intenta de nuevo.");
      }
      if (paperFlow && files.player_photo && files.ine_front) setPaperData({
        name: [form.get("given_names"), form.get("paternal_surname"), form.get("maternal_surname")].join(" "),
        phone: String(form.get("phone") || ""), photo: files.player_photo, identity: files.ine_front, folio: body.folio,
      });
      setDone(true);
    } catch (err) { setError(err instanceof Error ? err.message : "No se pudo guardar."); }
    finally { saving.current = false; setBusy(false); }
  }
  const consent = <EnrollmentField name="accepted_terms" error={fieldErrors.accepted_terms}><Label className={`consent enrollment-consent-card${accepted ? " is-accepted" : ""}`}><Input type="checkbox" {...accessibility('accepted_terms')} checked={accepted} onChange={event => { setAccepted(event.target.checked); if (event.target.checked) clearIssue('accepted_terms'); }} />
    He leído y acepto los compromisos generales. Autorizo el resguardo privado de los datos, identificación, foto y firmas para gestionar mi inscripción.
  </Label></EnrollmentField>;
  return <main className={`enrollment-page public-enrollment-wizard${embedded ? ' enrollment-wizard-embedded' : ''}`}>
    <div className="enrollment-public-brand no-print"><EnrollmentBrand /></div>
    {done ? <Card as="section" className="registration-sheet">
      <div className="no-print"><h1>Inscripción recibida</h1><p>La inscripción está pendiente de validación.</p></div>
      {paperData && <PaperEnrollmentSheet data={paperData} birthDate={birthDate} defaults={defaults} />}
    </Card> :
      <Card as="form" className="registration-sheet enrollment-wizard-sheet" onSubmit={submit} noValidate onChange={(event: React.FormEvent<HTMLFormElement>) => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || !fieldErrors[input.name]) return;
        const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, String(value)]));
        const updated = playerFieldErrors(values);
        setFieldErrors(current => Object.fromEntries(Object.entries(current).filter(([key]) => !['given_names', 'paternal_surname', 'maternal_surname', 'phone', 'guardian_name'].includes(key) || !!updated[key]).map(([key, message]) => [key, updated[key] || message])));
      }}>
        <header className="enrollment-wizard-header"><span>Paso {embedded ? step : step + 1} de {embedded ? 2 : 3}</span><h1>{["Aviso y aceptación", "Identificación", paperFlow ? "Selfie y datos del jugador" : "Foto y datos del menor"][step]}</h1></header>
        <div ref={content} className="enrollment-wizard-content">
          {!defaults ? <p>{error ? "Solicita otro enlace si este ya no está disponible." : "Cargando…"}</p> : <>
            <section hidden={step !== 0}>
              <EnrollmentField name="accepted_terms_top" error={fieldErrors.accepted_terms}><Label className={`consent enrollment-consent-card${accepted ? ' is-accepted' : ''}`}><Input type="checkbox" aria-invalid={!!fieldErrors.accepted_terms} aria-describedby={fieldErrors.accepted_terms ? 'enrollment-error-accepted_terms_top' : undefined} checked={accepted} onChange={event => { setAccepted(event.target.checked); if (event.target.checked) clearIssue('accepted_terms'); }} />
                He leído y acepto los compromisos generales. Autorizo el resguardo privado de los datos, identificación, foto y firmas para gestionar mi inscripción.
              </Label></EnrollmentField>
              <Terms items={defaults.terms} />
              {consent}
            </section>
            <section hidden={step !== 1}>
              <div className="enrollment-wizard-person-switch"><Button type="button" className="primary" onClick={() => { cancelIdentityRead(); setMinorRead(false); setMinorMode(value => !value); setExtracted({given_names: "", paternal_surname: "", maternal_surname: ""}); setDocumentAge(""); setExtractedCurp(""); setBirthDate(""); setIdentity("unknown"); setError(""); }}>{minorMode ? "Registrar adulto" : "Registrar menor de edad"}</Button></div>
              <div className="enrollment-wizard-identity-fields">
              {!minorMode && files.ine_front && <Label>Tipo de documento<NativeSelect value={identity} disabled={readBusy} onChange={event => setIdentity(event.target.value)}>
                <option value="unknown">Selecciona el tipo</option>
                {Object.entries(adultIdentityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </NativeSelect></Label>}
              </div>
              {<div className="enrollment-wizard-uploads">{documentKinds.map(item =>
                <EnrollmentField key={item} name={item} error={fieldErrors[item]}><Upload label={item === "ine_front" ? "Documento de identidad" : labels[item]} scanner cropAttachment={item === "ine_front"}
                  onChange={file => attach(item, file)} onProcessing={value => processing(item, value)} /></EnrollmentField>)}</div>}
              {minorMode && !minorRead && <Button type="button" disabled={readBusy || processingPhoto} onClick={() => next(true)}>Capturar datos manualmente</Button>}
              {(minorMode ? minorRead : !minor) && <Button type="button" disabled={readBusy || processingPhoto} onClick={() => void readIdentity()}>{readBusy ? "Procesando datos…" : "Procesar documento"}</Button>}
              {readBusy && <Button type="button" onClick={cancelIdentityRead}>Cancelar lectura</Button>}
              {files.ine_front && !minorMode && <Button type="button" disabled={identity === "unknown" || processingPhoto} onClick={() => navigate(2)}>Continuar con selección manual</Button>}
              {minorMode && minorRead && !readBusy && Object.values(extracted).some(Boolean) && (
                <p role="status">Nombre leído: <strong>{[extracted.given_names, extracted.paternal_surname, extracted.maternal_surname].filter(Boolean).join(" ")}</strong></p>
              )}
              {minorMode && documentAge && <p>Edad indicada en el documento: {documentAge}. Verifica que sea correcta.</p>}
            </section>
            <section hidden={step !== 2}>
              <div className="enrollment-wizard-player">
                <EnrollmentField name="player_photo" error={fieldErrors.player_photo}><Upload label={paperFlow ? "Selfie del jugador" : "Foto del menor"} photo scanner={!paperFlow} onChange={file => attach("player_photo", file)} onProcessing={value => processing("player_photo", value)} /></EnrollmentField>
                <div className="player-fields">
                  <EnrollmentField name="given_names" full error={fieldErrors.given_names}><Label>Nombre(s)<Input {...accessibility('given_names')} name="given_names" key={extracted.given_names} defaultValue={extracted.given_names} required maxLength={80} autoComplete="given-name" disabled={step !== 2} /></Label></EnrollmentField>
                  <EnrollmentField name="paternal_surname" error={fieldErrors.paternal_surname}><Label>Apellido paterno<Input {...accessibility('paternal_surname')} name="paternal_surname" key={extracted.paternal_surname} defaultValue={extracted.paternal_surname} required maxLength={80} autoComplete="family-name" disabled={step !== 2} /></Label></EnrollmentField>
                  <EnrollmentField name="maternal_surname" error={fieldErrors.maternal_surname}><Label>Apellido materno<Input {...accessibility('maternal_surname')} name="maternal_surname" key={extracted.maternal_surname} defaultValue={extracted.maternal_surname} required maxLength={80} disabled={step !== 2} /></Label></EnrollmentField>
                  {defaults.is_delegate && <p className="full">Esta es la primera inscripción del equipo. Esta persona quedará registrada como delegado.</p>}
                  {minor && <EnrollmentField name="curp_text" full error={fieldErrors.curp_text}><Label>CURP del menor (opcional)<Input {...accessibility('curp_text')} name="curp_text" key={extractedCurp} defaultValue={extractedCurp} maxLength={18} autoCapitalize="characters" onChange={() => clearIssue("curp_text")} disabled={step !== 2} /></Label></EnrollmentField>}
                  <Label>Equipo<Input readOnly value={defaults.team} /></Label>
                  <Label>Torneo<Input readOnly value={defaults.tournament} /></Label>
                  <EnrollmentField name="birth_date" error={fieldErrors.birth_date}><EnrollmentDatePicker label="Fecha de nacimiento" name="birth_date" required birthday value={birthDate} max={maxDate} invalid={!!fieldErrors.birth_date} onChange={value => { setBirthDate(value); if (!birthDateError(value, maxDate)) clearIssue("birth_date"); }} /></EnrollmentField>
                  <EnrollmentField name="phone" error={fieldErrors.phone}><Label>Teléfono de contacto (opcional)<Input {...accessibility('phone')} name="phone" type="tel" maxLength={30} defaultValue={defaults.delegate_phone || ""} disabled={step !== 2} /></Label></EnrollmentField>
                  <EnrollmentField name="phone_secondary" error={fieldErrors.phone_secondary}><Label>Teléfono de emergencia (opcional)<Input {...accessibility('phone_secondary')} name="phone_secondary" type="tel" maxLength={30} disabled={step !== 2} /></Label></EnrollmentField>
                  {minor && <EnrollmentField name="guardian_name" full error={fieldErrors.guardian_name}><Label>Nombre del padre o tutor (opcional)<Input {...accessibility('guardian_name')} name="guardian_name" maxLength={160} disabled={step !== 2} /></Label></EnrollmentField>}
                </div>
              </div>
              {!paperFlow && <div className="enrollment-wizard-signatures"><EnrollmentField key={signatureKind} name={signatureKind} error={fieldErrors[signatureKind]}><Signature label={labels[signatureKind] + " (opcional)"} onChange={blob => attach(signatureKind, blob)} /></EnrollmentField></div>}
              {minor && files.guardian_signature && <p>El padre o tutor autoriza la participación del menor y acepta los compromisos anteriores.</p>}
            </section>
          </>}
        </div>
        <div className="enrollment-wizard-footer">
        {error && <p className="error" role="alert">{error}</p>}
        {defaults && <footer className="enrollment-wizard-actions">
          {step > (embedded ? 1 : 0) && <Button type="button" disabled={busy} onClick={() => navigate(step - 1)}>Atrás</Button>}
          {step < 2 ? (step === 1 && !minorMode ? null : <Button type="button" className="primary" disabled={processingPhoto || readBusy} onClick={() => next()}>{processingPhoto ? "Procesando foto…" : step === 0 ? "Aceptar y continuar" : readBusy ? "Procesando documento…" : needsMinorRead ? "Procesar documento" : "Siguiente"}</Button>)
            : <Button className="primary" disabled={busy || processingPhoto}>{processingPhoto ? "Procesando foto…" : busy ? "Guardando…" : "Confirmar inscripción"}</Button>}
        </footer>}
        </div>
      </Card>}
  </main>;
}

function PrivateImage({ document, token, alt, onReady }: { document?: Document; token: string; alt: string; onReady?: (ok: boolean) => void }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    if (!document) return;
    let active = true, objectUrl = "";
    const controller = new AbortController();
    fetchEnrollmentDocument("/player-enrollments/documents/" + document.id + "/", token, controller.signal).then(async response => {
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("image/")) throw new Error("Imagen no disponible");
      objectUrl = URL.createObjectURL(await response.blob());
      if (active) setUrl(objectUrl); else URL.revokeObjectURL(objectUrl);
    }).catch(() => { if (active) { setFailed(true); ready.current?.(false); } });
    return () => { active = false; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [document?.id, token]);
  return url ? <img src={url} alt={alt} onLoad={() => ready.current?.(true)} onError={() => ready.current?.(false)} /> : <span className="photo-placeholder">{failed ? "Imagen no disponible" : document ? "Cargando imagen…" : "Sin foto"}</span>;
}

export function PublicPlayerWithdrawal({ invitation, embedded = false, onCompleted, onBusyChange }: {
  invitation: string; embedded?: boolean; onCompleted?: (completed: boolean) => void; onBusyChange?: (busy: boolean) => void;
}) {
  const [details, setDetails] = useState<{team: string; tournament: string; players: WithdrawalPlayer[]; direct_upload?: boolean} | null>(null);
  const [selected, setSelected] = useState<number[]>([]), [accepted, setAccepted] = useState(false);
  const selectedPlayers = details?.players.filter(player => selected.includes(player.id)) || [];
  function togglePlayer(id: number) {
    if (details?.players.find(player => player.id === id)?.can_withdraw === false) return;
    setSelected(previous => previous.includes(id) ? previous.filter(value => value !== id) : [...previous, id].sort((a, b) => a - b));
    setAccepted(false); setSignature(null);
  }
  const [signature, setSignature] = useState<Blob | null>(null);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  useEffect(() => { onCompleted?.(done); }, [done, onCompleted]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  const saving = useRef(false);
  const endpoint = API_URL + "/player-enrollments/withdrawal/" + encodeURIComponent(invitation) + "/";
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, {signal: controller.signal}).then(async response => {
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || "No se pudo abrir el enlace de baja.");
      setDetails(body);
    }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [endpoint]);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (saving.current) return;
    if (!selected.length || !accepted || !signature) { setError("Selecciona uno o más integrantes, confirma las bajas y firma."); return; }
    saving.current = true; setBusy(true); setError("");
    try {
      const data = new FormData(); selected.forEach(id => data.append("enrollment_ids", String(id))); data.append("accepted", "true");
      if (!details?.direct_upload) data.append("withdrawal_signature", signature, "firma-baja.png");
      const response = details?.direct_upload
        ? await enrollmentDirectUpload('/player-enrollments/withdrawal/' + encodeURIComponent(invitation) + '/', {withdrawal_signature: signature}, data)
        : await fetch(endpoint, {method: "POST", body: data}); const body = await response.json();
      if (!response.ok) throw new Error(body.detail || "No se pudo guardar la baja."); setDone(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo guardar la baja."); }
    finally { saving.current = false; setBusy(false); }
  }
  return <main className={`enrollment-page${embedded ? " enrollment-wizard-embedded" : ""}`}><section className="registration-sheet">
    <div className="enrollment-public-brand"><EnrollmentBrand /></div>
    <h1>Dar de baja</h1>{done ? <p role="status">{selected.length} baja(s) firmada(s) y registrada(s). Se conservan las fichas de los jugadores.</p> : <>
      {details && <form onSubmit={submit}><p>{details.team} · {details.tournament}</p><fieldset disabled={busy}>
        <legend>Selecciona uno o más integrantes</legend><p>Los jugadores con sanciones pendientes no pueden darse de baja hasta cumplir su período.</p>
        <div className="withdrawal-player-list">{details.players.map(player => <WithdrawalPlayerCard key={player.id} player={player} endpoint={endpoint} selected={selected.includes(player.id)} onChange={() => togglePlayer(player.id)} />)}</div>
        {!details.players.length && <p>No hay integrantes activos para dar de baja.</p>}
        {!!selected.length && <><p>{selected.length} integrante(s) seleccionado(s):</p><ul>{selectedPlayers.map(player => <li key={player.id}>{player.name}</li>)}</ul><Label className="consent"><Input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} />Confirmo la baja de todos los integrantes seleccionados de este equipo. Mi firma aplica a todas estas bajas.</Label><Signature key={selected.join(",")} label="Firma de las bajas seleccionadas" onChange={setSignature} /></>}
        <Button className="primary" disabled={!selected.length || !accepted || !signature || busy}>{busy ? "Guardando bajas…" : `Firmar y confirmar ${selected.length || ""} baja(s)`}</Button>
      </fieldset></form>}{!details && !error && <p role="status">Cargando integrantes…</p>}{error && <p className="error" role="alert">{error}</p>}
    </>}</section></main>;
}

export function TeamRosterPage({ team, tournament, token, onBack, autoPrint = false, alignment = false }: { team: Team; tournament?: Tournament; token: string; onBack: () => void; autoPrint?: boolean; alignment?: boolean }) {
  const [players, setPlayers] = useState<Enrollment[]>([]);
  const [changingDelegate, setChangingDelegate] = useState(false);
  const [delegateMessage, setDelegateMessage] = useState("");
  const [busy, setBusy] = useState(true), [error, setError] = useState("");
  const [date, setDate] = useEnrollmentViewState(`paper.${team.id}.date`, ""), [round, setRound] = useEnrollmentViewState(`paper.${team.id}.round`, "");
  const [time, setTime] = useEnrollmentViewState(`paper.${team.id}.time`, "");
  useEnrollmentScrollReady(!busy);
  const [imageResults, setImageResults] = useState<Record<number, boolean>>({});
  const [watermarkReady, setWatermarkReady] = useState(false);
  const [watermarkFailed, setWatermarkFailed] = useState(false);
  const printed = useRef(false);
  const photos = alignment ? [] : players.flatMap(row => row.documents.filter(doc => doc.kind === "player_photo"));
  const photosReady = photos.every(doc => imageResults[doc.id] === true) && (alignment || watermarkReady);
  const photoFailed = Object.values(imageResults).includes(false);
  useEffect(() => {
    if (!autoPrint || printed.current || busy || error || !photosReady) return;
    const frame = requestAnimationFrame(() => { printed.current = true; window.print(); });
    return () => cancelAnimationFrame(frame);
  }, [autoPrint, busy, error, photosReady]);
  useEffect(() => {
    const controller = new AbortController();
    async function loadRoster() {
      try {
        const all: Enrollment[] = [];
        let page = 1, count = 0;
        do {
          const params = new URLSearchParams({ team_id: String(team.id), tournament_id: String(team.tournament), page: String(page), active_only: "true" });
          const result = await apiRequest<{ results: Enrollment[]; count: number }>("/player-enrollments/?" + params, token, { signal: controller.signal });
          count = result.count;
          if (!result.results.length && all.length < count) throw new Error("No se pudo cargar la plantilla completa.");
          all.push(...result.results); page += 1;
        } while (all.length < count);
        if (!controller.signal.aborted) setPlayers(Array.from(new Map(all.map(row => [row.id, row])).values()));
      } catch (reason) { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "No se pudo cargar la plantilla."); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    }
    void loadRoster(); return () => controller.abort();
  }, [team.id, team.tournament, token]);
  const slots = tournament?.max_players_per_team || 16;
  const pages = Array.from({ length: Math.max(1, Math.ceil(players.length / slots)) }, (_, page) => players.slice(page * slots, (page + 1) * slots));
  const formattedDate = date ? date.split("-").reverse().join("/") : "";
  return <section className="enrollment-team-roster-view">
    <div className="operator-controls no-print"><div className="enrollment-delegate-toolbar"><div className="enrollment-delegate-actions"><Button type="button" onClick={onBack}>Volver</Button>
      {!alignment && <Button type="button" disabled={busy || Boolean(error) || !players.some(row => !row.is_delegate)} onClick={() => { setDelegateMessage(""); setChangingDelegate(true); }}>Cambiar delegado</Button>}</div>
      {!alignment && <p>Delegado: <strong>{players.find(row => row.is_delegate)?.name || "Sin delegado"}</strong></p>}</div>
      <div className="control-grid"><Label>Fecha<Input type="date" value={date} onChange={event => setDate(event.target.value)} /></Label><Label>Horario<Input type="time" value={time} onChange={event => setTime(event.target.value)} /></Label>{!alignment && <Label>Jornada<Input value={round} maxLength={30} onChange={event => setRound(event.target.value)} /></Label>}<Button type="button" disabled={busy || Boolean(error) || !photosReady} onClick={() => window.print()}>Imprimir / guardar PDF</Button></div>
    </div>
    {busy && <p role="status">Cargando plantilla…</p>}{error && <p className="error" role="alert">{error}</p>}
    {delegateMessage && <p className="no-print" role="status">{delegateMessage}</p>}
    {changingDelegate && <ChangeDelegate teamId={team.id} teamName={team.name} players={players} token={token} onClose={() => setChangingDelegate(false)} onChanged={id => {
      setPlayers(previous => previous.map(row => ({ ...row, is_delegate: row.id === id })).sort((a, b) => Number(Boolean(b.is_delegate)) - Number(Boolean(a.is_delegate))));
      setChangingDelegate(false); setDelegateMessage("Delegado actualizado.");
    }} />}
    {(photoFailed || watermarkFailed) && <p className="error no-print" role="alert">No se pudieron cargar todas las fotos o la marca de agua. Actualiza antes de imprimir.</p>}
    {!busy && !error && <div className="enrollment-team-roster-scroll">{pages.map((pagePlayers, page) => <section key={page} className={`roster-sheet match-paper ${alignment ? "alignment-paper" : "photo-paper"}`}>
      {!alignment && <div className="roster-watermark-frame" aria-hidden="true"><img className="roster-watermark" src={rosterWatermark} alt="" onLoad={() => setWatermarkReady(true)} onError={() => { setWatermarkReady(false); setWatermarkFailed(true); }} /></div>}
      <h1 className="alignment-title">{alignment ? "HOJA DE ALINEACIÓN" : "SÁBANA DE JUGADORES"}</h1>
      <div className="match-paper-header"><div><strong>{team.name}</strong><small>EQUIPO</small><b>{tournament?.name || players[0]?.tournament || ""}</b><small>CATEGORÍA</small></div><div><strong>{formattedDate || "\u00a0"}</strong><small>FECHA</small><b>{time || "\u00a0"}</b><small>HORARIO</small></div></div>
      {!alignment && <p className="match-round">{round || "\u00a0"}</p>}
      <PrintableDelegate name={players.find(row => row.is_delegate)?.name} />
      <div className="match-paper-columns">{[0, 1].map(column => <div key={column} className="match-paper-column">{Array.from({ length: slots / 2 }, (_, index) => {
        const row = pagePlayers[column * (slots / 2) + index];
        const imageReady = (kind: string, ok: boolean) => {
          const id = row?.documents.find(doc => doc.kind === kind)?.id;
          if (id) setImageResults(previous => previous[id] === ok ? previous : { ...previous, [id]: ok });
        };
        return <article className={`match-player-box${row?.sanctions?.length ? " is-sanctioned" : ""}`} key={index}>{alignment ? <><div className="alignment-number"><span>Número</span></div><div className="alignment-fields"><div><small>Nombre</small><strong>{row?.name || "\u00a0"}</strong></div><div>{row?.sanctions?.length ? <SanctionBadge sanctions={row.sanctions} /> : <small>Firma</small>}</div></div></> : <>
          <div className="alignment-number roster-dorsal"><span>Dorsal</span></div>
          <div className="match-photo">{row && <PrivateImage document={row.documents.find(doc => doc.kind === "player_photo")} token={token} alt={`Foto de ${row.name}`} onReady={ok => imageReady("player_photo", ok)} />}</div>
          <div className="roster-identity-fields"><div className="roster-name"><small>Nombre</small><strong>{row?.name || "\u00a0"}</strong><SanctionBadge sanctions={row?.sanctions} /></div>
            <div className="roster-player-signature" aria-label={row ? `Espacio para firma presencial de ${row.name}` : 'Espacio para firma presencial'}><small>Firma</small></div>
          </div>
        </>}</article>;
      })}</div>)}</div>
      {alignment && <footer className="alignment-signatures"><div><span>FIRMA DEL CAPITÁN</span></div><div><span>FIRMA DEL ÁRBITRO</span></div><div className="alignment-count"><span>Nº DE JUGADORES</span></div></footer>}
    </section>)}</div>}
  </section>;
}

export function EnrollmentDashboard(props: { token: string; onLogout: () => void; canManageRoles?: boolean; canManageAcademy?: boolean; userId?: number }) {
  return <EnrollmentNavigation key={props.userId || 0} userId={props.userId || 0} hideGameRoles={props.canManageRoles === false} hideAcademy={!props.canManageAcademy}><EnrollmentDashboardContent {...props} /></EnrollmentNavigation>;
}
function EnrollmentDashboardContent({ token, onLogout, canManageRoles = true, canManageAcademy = false, userId }: {
  token: string; onLogout: () => void; canManageRoles?: boolean; canManageAcademy?: boolean; userId?: number;
}) {
  const navigation = useEnrollmentNavigation()!;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileViewport, setMobileViewport] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuWasOpen = useRef(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    const update = () => { setMobileViewport(media.matches); if (!media.matches) setMobileMenuOpen(false); };
    update(); media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!mobileMenuOpen) { if (menuWasOpen.current) menuButtonRef.current?.focus(); menuWasOpen.current = false; return; }
    menuWasOpen.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebarRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setMobileMenuOpen(false); }
      if (event.key !== "Tab") return;
      const items = Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled)") || []);
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", onKey); };
  }, [mobileMenuOpen]);
  const [search, setSearch] = useEnrollmentViewState('roster.search', ""), [team, setTeam] = useEnrollmentViewState('roster.team', ""), [tournament, setTournament] = useEnrollmentViewState('roster.tournament', "");
  const [link, setLink] = useState(""), [error, setError] = useState(""), [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [catalog, setCatalog] = useState<EnrollmentCatalog>({ sites: [], tournaments: [], teams: [] });
  const [catalogBusy, setCatalogBusy] = useState(true), [catalogError, setCatalogError] = useState("");
  const [inviteTournament, setInviteTournament] = useEnrollmentViewState('invite.tournament', ""), [inviteTeam, setInviteTeam] = useEnrollmentViewState('invite.team', "");
  const tournamentSection = navigation.screen.section.startsWith('tournament-') ? navigation.screen.section.slice('tournament-'.length) as TournamentSection : null;
  const enrollmentSection = tournamentSection || navigation.screen.section === 'tools' || (!canManageRoles && isGameRolesSection(navigation.screen.section)) || (!canManageAcademy && isAcademySection(navigation.screen.section)) ? 'history' : navigation.screen.section;
  function setTournamentSection(section: TournamentSection | null) {
    if (section) navigation.navigate({ section: `tournament-${section}` as EnrollmentSection, roster: null, detail: null, alignment: false });
  }
  function setEnrollmentSection(section: EnrollmentSection) {
    navigation.navigate({ section, roster: null, detail: null, alignment: false });
  }
  const rosterTeam = catalog.teams.find(row => row.id === navigation.screen.roster) as Team | undefined;
  const showingRosterDirectory = enrollmentSection === "history" && !tournamentSection && !navigation.screen.roster;
  const [rosterCounts, setRosterCounts] = useState<Record<number, number> | null>(null);
  const [rosterCountsError, setRosterCountsError] = useState(false);
  const [rosterCountsRetry, setRosterCountsRetry] = useState(0);
  useEffect(() => {
    setRosterCounts(null);
    setRosterCountsError(false);
    if (!showingRosterDirectory || catalogBusy || !catalog.teams.length) return;
    const controller = new AbortController();
    void apiRequest<{ counts?: Record<number, number>; teams?: EnrollmentCatalog["teams"] }>(
      "/player-enrollments/catalog/?player_counts=only", token, { signal: controller.signal },
    ).then(result => {
      if (controller.signal.aborted) return;
      const counts = result.counts ?? result.teams?.reduce<Record<number, number>>((counts, team) => {
        if (team.validated_player_count !== undefined) counts[team.id] = team.validated_player_count;
        return counts;
      }, {});
      if (counts) setRosterCounts(counts);
      else setRosterCountsError(true);
    }).catch(() => {
      if (!controller.signal.aborted) setRosterCountsError(true);
    });
    return () => controller.abort();
  }, [showingRosterDirectory, catalogBusy, catalog.teams, token, rosterCountsRetry]);
  const [printRoster, setPrintRoster] = useState(false);
  const [creatingTeam, setCreatingTeam] = useState(false);
  // Old alignment links now open the unified roster, without a second tool.
  const alignmentSheet = false;
  useEnrollmentScrollReady(!catalogBusy);
  useEffect(() => { setMobileMenuOpen(false); setCreatingTeam(false); if (!navigation.screen.roster) setPrintRoster(false); setError(''); setMessage(''); }, [navigation.screen.section, navigation.screen.roster]);
  const [rosterRevision, setRosterRevision] = useState(0);
  const [pendingValidationCount, setPendingValidationCount] = useState<number | null>(null);
  const invitationSaving = useRef(false);
  const [localRegistration, setLocalRegistration] = useState<{ token: string; team: string; tournament: string; purpose: "enroll" | "withdraw" } | null>(null);
  const [localCompleted, setLocalCompleted] = useState(false), [localSaving, setLocalSaving] = useState(false);
  const pendingCountContext = useRef("");
  const countContext = JSON.stringify([token, rosterRevision, localCompleted]);
  const updatePendingCount = useCallback((count: number) => {
    pendingCountContext.current = countContext;
    setPendingValidationCount(count);
  }, [countContext]);
  const validating = enrollmentSection === "validate";
  useEffect(() => {
    if (validating) return;
    let controller: AbortController | undefined;
    function refresh() {
      if (document.hidden) return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      void apiRequest<{ pending_validation_count: number }>("/player-enrollments/?validation_count_only=true", token, { signal: request.signal })
        .then(result => { if (!request.signal.aborted) updatePendingCount(result.pending_validation_count); })
        .catch(() => { /* Keep the latest known count. */ });
    }
    if (pendingCountContext.current !== countContext) refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => { controller?.abort(); document.removeEventListener("visibilitychange", refresh); };
  }, [token, countContext, validating, updatePendingCount]);
  const localDialogRef = useRef<HTMLDialogElement>(null), localButtonRef = useRef<HTMLButtonElement>(null);
  const restoreLocalFocus = useRef(false);
  useEffect(() => {
    if (restoreLocalFocus.current && !localRegistration && !catalogBusy) {
      localButtonRef.current?.focus(); restoreLocalFocus.current = false;
    }
  }, [localRegistration, catalogBusy]);
  useEffect(() => {
    if (!localRegistration) return;
    const dialog = localDialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (dialog && !dialog.open) dialog.showModal();
    return () => { dialog?.close(); document.body.style.overflow = previousOverflow; localButtonRef.current?.focus(); };
  }, [localRegistration]);
  function closeLocalRegistration() {
    if (localSaving) return;
    if (!localCompleted && !window.confirm(localRegistration?.purpose === 'withdraw' ? '¿Cerrar la baja local? Los datos que no hayas enviado se perderán.' : '¿Cerrar el registro local? Los datos que no hayas enviado se perderán.')) return;
    restoreLocalFocus.current = true; setLocalRegistration(null);
    if (localCompleted) { setRosterRevision(value => value + 1); void loadCatalog().catch(() => undefined); }
  }
  const selectedTournament = catalog.tournaments.find(item => String(item.id) === inviteTournament);
  const availableTeams = catalog.teams.filter(item => String(item.tournament) === inviteTournament);
  // The shared workspace only uses catalog fields in setupOnly mode. It never
  // loads students, finance, matches or representative contact details here.
  const tournamentData: AppData = { ...emptyData, sites: catalog.sites as Site[],
    tournaments: catalog.tournaments, teams: catalog.teams as Team[] };
  const unsupportedAction = async () => { throw new Error("Acción no disponible en Inscripciones."); };
  async function updateTournament(id: number, payload: unknown) {
    const updated = await apiRequest<Tournament>(`/player-enrollments/tournaments/${id}/`, token, {method: "PATCH", body: JSON.stringify(payload)});
    setCatalog(previous => ({...previous, tournaments: previous.tournaments.map(row => row.id === id ? updated : row)}));
    setRosterRevision(value => value + 1);
    await loadCatalog().catch(() => undefined);
    return updated;
  }
  async function renameTeam(id: number, name: string) {
    const updated = await apiRequest<Pick<Team, "id" | "name">>(`/player-enrollments/teams/${id}/`, token, {
      method: "PATCH", body: JSON.stringify({ name }),
    });
    setCatalog(previous => ({
      ...previous, teams: previous.teams.map(team => team.id === id ? { ...team, name: updated.name } : team),
    }));
  }
  async function deleteTeam(id: number, confirmation: StudentDeletionConfirmation) {
    const result = await apiRequest<StudentDeletionResult>(`/player-enrollments/teams/${id}/`, token, {method: "DELETE", body: JSON.stringify(confirmation)});
    setCatalog(previous => ({...previous, teams: previous.teams.filter(team => team.id !== id)}));
    if (inviteTeam === String(id)) {setInviteTeam(""); setLink("");}
    await loadCatalog().catch(() => undefined);
    return result;
  }
  async function loadCatalog() {
    setCatalogBusy(true); setCatalogError("");
    try {
      const result = await apiRequest<EnrollmentCatalog>("/player-enrollments/catalog/?player_counts=omit", token);
      setCatalog(result); return result;
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : "No pudimos cargar los torneos y equipos.");
      throw err;
    } finally { setCatalogBusy(false); }
  }
  function chooseTournament(value: string) {
    setInviteTournament(value); setInviteTeam(""); setLink("");
  }
  async function saveCatalog(kind: "team" | "tournament", payload: unknown) {
    const created = await apiRequest<Team | Tournament>("/player-enrollments/catalog/", token, {
      method: "POST", body: JSON.stringify({ ...(payload as Record<string, unknown>), kind }),
    });
    setCatalog(previous => kind === "team"
      ? { ...previous, teams: [...previous.teams, created as Team] }
      : { ...previous, tournaments: [...previous.tournaments, created as Tournament] });
    // Creation succeeded: a failed refresh must not invite a duplicate POST.
    await loadCatalog().catch(() => undefined);
    return created;
  }
  async function saveEnrollmentTeam(payload: unknown) {
    try {
      const created = await saveCatalog("team", payload) as Team;
      setInviteTournament(String(created.tournament));
      setInviteTeam(String(created.id));
      setLink("");
      return created;
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        void loadCatalog().catch(() => undefined);
        throw new Error(reason.message.slice(0, -(` (${reason.path})`.length)));
      }
      throw reason;
    }
  }
  useEffect(() => { document.title = "Inscripciones BPower"; void loadCatalog().catch(() => undefined); }, [token]);
  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await createInvitation();
  }
  async function createInvitation(local = false) {
    if (invitationSaving.current) return;
    if (!selectedTournament?.is_active || !availableTeams.some(item => String(item.id) === inviteTeam)) {
      setError("Selecciona un torneo y uno de sus equipos."); return;
    }
    invitationSaving.current = true; setBusy(true); setError(""); setMessage(""); setLink("");
    try {
      const data = { tournament_id: Number(inviteTournament), team_id: Number(inviteTeam), purpose: enrollmentSection === "withdraw" ? "withdraw" : "enroll" };
      const result = await apiRequest<{ token: string }>("/player-enrollments/", token, { method: "POST", body: JSON.stringify(data) });
      if (local) {
        setLocalCompleted(false); setLocalSaving(false);
        setLocalRegistration({ token: result.token, purpose: enrollmentSection === "withdraw" ? "withdraw" : "enroll", team: availableTeams.find(item => String(item.id) === inviteTeam)!.name, tournament: selectedTournament.name });
      } else setLink(window.location.origin + window.location.pathname + (enrollmentSection === "withdraw" ? "#/baja/" : "#/inscripcion/") + result.token);
    } catch (err) { setError(err instanceof Error ? err.message : "No se pudo crear el enlace."); }
    finally { invitationSaving.current = false; setBusy(false); }
  }
  const filteredTeams = catalog.teams.filter(item => (!tournament || String(item.tournament) === tournament)
    && (!team || String(item.id) === team) && item.name.toLocaleLowerCase("es").includes(search.trim().toLocaleLowerCase("es")));
  function openRoster(item: typeof catalog.teams[number], print = false, alignment = false) {
    navigation.navigate({ roster: item.id, alignment, detail: null });
    setPrintRoster(print);
  }
  return <main className={`enrollment-page enrollment-admin-layout${tournamentSection === "overview" || tournamentSection === "teams" || tournamentSection === "team-create" || (tournamentSection === null && enrollmentSection === "history") ? " enrollment-directory-layout" : ""}${tournamentSection === "teams" || tournamentSection === "team-create" ? " enrollment-teams-layout" : ""}${rosterTeam ? " enrollment-roster-layout" : ""}${isGameRolesSection(enrollmentSection) ? " enrollment-game-roles-layout" : ""}`}>
    {mobileMenuOpen && <Button type="button" className="enrollment-menu-backdrop no-print" aria-label="Cerrar menú de inscripciones" onClick={() => setMobileMenuOpen(false)} />}
    <aside ref={sidebarRef} id="enrollment-sections-menu" className={`enrollment-admin-sidebar no-print${mobileMenuOpen ? " is-open" : ""}`} role={mobileViewport && mobileMenuOpen ? "dialog" : undefined} aria-modal={mobileViewport && mobileMenuOpen ? true : undefined} aria-label="Secciones de inscripciones" aria-hidden={mobileViewport && !mobileMenuOpen ? true : undefined}>
      <Button type="button" className="enrollment-menu-close" aria-label="Cerrar secciones" onClick={() => setMobileMenuOpen(false)}><X size={20} /></Button>
      <h2 className="enrollment-sidebar-brand"><EnrollmentBrand /></h2><p>Administración de inscripciones</p>
      <nav aria-label="Administración de inscripciones" onClickCapture={() => { setPrintRoster(false); setMobileMenuOpen(false); }}>
        <div className="enrollment-sidebar-heading"><ClipboardList size={18} aria-hidden="true" />Inscripciones</div>
        <div className="enrollment-sidebar-submenu">
          <Button aria-current={tournamentSection === null && (enrollmentSection === "send" || enrollmentSection === "academy-register") ? "page" : undefined} onClick={() => { setTournamentSection(null); setEnrollmentSection("send"); setLink(""); setError(""); setMessage(""); }}><Send size={16} aria-hidden="true" />Registrar</Button>
          <Button aria-current={tournamentSection === null && enrollmentSection === "validate" ? "page" : undefined} onClick={() => setEnrollmentSection("validate")}><ListChecks size={16} aria-hidden="true" />Validar{pendingValidationCount !== null && <span className="enrollment-validation-count" aria-label={`${pendingValidationCount} inscripciones pendientes de validar`}>{pendingValidationCount}</span>}</Button>
          <Button aria-current={tournamentSection === null && enrollmentSection === "history" ? "page" : undefined} onClick={() => { setTournamentSection(null); setEnrollmentSection("history"); setError(""); setMessage(""); }}><ClipboardList size={16} aria-hidden="true" />Sábana</Button>
          {canManageAcademy && <Button aria-current={enrollmentSection === "academy-attendance" ? "page" : undefined}
            onClick={() => setEnrollmentSection("academy-attendance")}><CalendarDays size={16} aria-hidden="true" />Asistencia academia</Button>}
        </div>
        {canManageRoles && <><div className="enrollment-sidebar-heading"><CalendarDays size={18} aria-hidden="true" />Roles de juego</div>
        <div className="enrollment-sidebar-submenu">
          <Button aria-current={enrollmentSection === "game-roles" ? "page" : undefined} onClick={() => setEnrollmentSection("game-roles")}>Matriz de equipos</Button>
          <Button aria-current={enrollmentSection === "game-roles-planner" ? "page" : undefined} onClick={() => setEnrollmentSection("game-roles-planner")}>Programar jornada</Button>
          <Button aria-current={enrollmentSection === "game-roles-schedule" ? "page" : undefined} onClick={() => setEnrollmentSection("game-roles-schedule")}>Horarios</Button>
        </div></>}
        <div className="enrollment-sidebar-heading"><ClipboardList size={18} aria-hidden="true" />Permisos</div>
        <div className="enrollment-sidebar-submenu"><Button aria-current={enrollmentSection === "permits" ? "page" : undefined} onClick={() => { setTournamentSection(null); setEnrollmentSection("permits"); }}>Permisos de 24 horas</Button></div>
        <div className="enrollment-sidebar-heading"><LogOut size={18} aria-hidden="true" />Bajas</div>
        <div className="enrollment-sidebar-submenu">
          <Button aria-current={tournamentSection === null && enrollmentSection === "withdraw" ? "page" : undefined} onClick={() => { setTournamentSection(null); setEnrollmentSection("withdraw"); setLink(""); setError(""); setMessage(""); }}><UserPlus size={16} aria-hidden="true" />Nueva baja</Button>
          <Button aria-current={tournamentSection === null && enrollmentSection === "withdraw-history" ? "page" : undefined} onClick={() => { setTournamentSection(null); setEnrollmentSection("withdraw-history"); setError(""); setMessage(""); }}><ListChecks size={16} aria-hidden="true" />Histórico de bajas</Button>
        </div>
        <div className="enrollment-sidebar-heading"><ClipboardList size={18} />Sanciones</div>
        <div className="enrollment-sidebar-submenu">{([['commission','Comisión disciplinaria'],['sanction-new','Nueva sanción'],['blacklist','Lista negra']] as const).map(([section,label])=><Button key={section} aria-current={tournamentSection===null&&enrollmentSection===section?'page':undefined} onClick={()=>{setTournamentSection(null);setEnrollmentSection(section);setError('');setMessage('')}}>{label}</Button>)}</div>
        <div className="enrollment-sidebar-heading"><Trophy size={18} />Torneos</div>
        <div className="enrollment-sidebar-submenu">
          <Button disabled={catalogBusy || busy} aria-current={tournamentSection === "overview" ? "page" : undefined} onClick={() => setTournamentSection("overview")}><ListChecks size={16} aria-hidden="true" />Torneos activos</Button>
          <Button disabled={catalogBusy || busy} aria-current={tournamentSection === "create" ? "page" : undefined} onClick={() => setTournamentSection("create")}><CirclePlus size={16} aria-hidden="true" />Crear torneo</Button>
          <Button disabled={catalogBusy || busy} aria-current={tournamentSection === "teams" ? "page" : undefined} onClick={() => setTournamentSection("teams")}><UsersRound size={16} />Equipos</Button>
          <Button aria-current={enrollmentSection === "players" ? "page" : undefined} onClick={() => setEnrollmentSection("players")}><UsersRound size={16} aria-hidden="true" />Jugadores</Button>
          <Button disabled={catalogBusy || busy} aria-current={tournamentSection === "team-create" ? "page" : undefined} onClick={() => setTournamentSection("team-create")}><UserPlus size={16} aria-hidden="true" />Crear equipo</Button>
        </div>
      </nav>
    </aside>
    <div className="operator-page">
      <header className="operator-header enrollment-admin-header no-print">{mobileViewport && <Button ref={menuButtonRef} type="button" className="enrollment-menu-open" aria-label="Abrir secciones" aria-expanded={mobileMenuOpen} aria-controls="enrollment-sections-menu" onClick={() => setMobileMenuOpen(true)}><Menu size={20} /></Button>}<h1>{rosterTeam ? (alignmentSheet ? "Hoja de alineación · " : "Sábana · ") + rosterTeam.name : tournamentSection === "create" ? "Crear torneo" : tournamentSection === "team-create" ? "Crear equipo" : tournamentSection === "teams" ? "Equipos" : tournamentSection === "overview" ? "Torneos" : enrollmentSection === "validate" ? "Validar" : enrollmentSection === "permits" ? "Permisos" : enrollmentSection === "academy-register" ? "Registrar academia" : enrollmentSection === "academy-attendance" ? "Asistencia academia" : enrollmentSection === "send" ? "Registrar" : enrollmentSection === "withdraw" ? "Nueva baja" : enrollmentSection === "withdraw-history" ? "Histórico de bajas" : enrollmentSection === "sanction-new" ? "Nueva sanción" : enrollmentSection === "commission" ? "Comisión disciplinaria" : enrollmentSection === "blacklist" ? "Lista negra" : enrollmentSection === "players" ? "Jugadores" : enrollmentSection === "game-roles-planner" ? "Programar jornada" : enrollmentSection === "game-roles-schedule" ? "Horarios" : enrollmentSection === "game-roles" ? "Roles de juego" : "Sábana"}</h1><div>
        <Button aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => {
          if (roleReminders) void roleReminders.clear().finally(onLogout).catch(() => undefined);
          else onLogout();
        }}><LogOut size={19} /><span>Cerrar sesión</span></Button>
      </div></header>
      {error && <p className="error no-print" role="alert">{error}</p>}
      {message && <p className="no-print" role="status">{message}</p>}
      {catalogError && <p className="error no-print" role="alert">{catalogError} <Button onClick={() => void loadCatalog().catch(() => undefined)}>Volver a cargar equipos y torneos</Button></p>}
      <Suspense fallback={<p role="status">Cargando sección…</p>}>{catalogBusy && navigation.screen.roster && !rosterTeam ? <p role="status">Cargando equipo…</p> : rosterTeam ? <TeamRosterPage key={`${rosterTeam.id}:${rosterRevision}:${alignmentSheet}`} team={rosterTeam} tournament={catalog.tournaments.find(row => row.id === rosterTeam.tournament)} token={token} autoPrint={printRoster} alignment={alignmentSheet} onBack={() => { navigation.back(); setPrintRoster(false); }} /> : tournamentSection !== null ? <Card as="section" className={`operator-controls enrollment-tournament-workspace no-print${tournamentSection === "create" ? " enrollment-tournament-create" : ""}`}>
        <TournamentsPanel token={token} data={tournamentData} scope="adult" setupOnly
          onTeamsReused={async () => { await loadCatalog(); }}
          deletionCollectionPath="player-enrollments/tournaments"
          section={tournamentSection} onSelectSection={setTournamentSection}
          selectedTournamentId={inviteTournament ? Number(inviteTournament) : undefined}
          onSelectTournament={id => chooseTournament(String(id))}
          onCreateTournament={payload => saveCatalog("tournament", payload)}
          onCreateTeam={saveEnrollmentTeam}
          onRenameTeam={renameTeam} onDeleteTeam={deleteTeam} onUpdateTournament={updateTournament} onRegisterStudent={unsupportedAction}
          onViewTeamRoster={item => openRoster(item)}
          onUpdateRegistration={unsupportedAction} onCreateMatch={unsupportedAction} onUpdateMatch={unsupportedAction} />
      </Card> : enrollmentSection === "game-roles-planner" ? <GameRolePlanner token={token} userId={userId} tournaments={catalog.tournaments} sites={catalog.sites}
        onOpenMatrix={() => setEnrollmentSection("game-roles")} /> : isGameRolesSection(enrollmentSection) ? <GameRoles token={token} showSchedule={enrollmentSection === "game-roles-schedule"}
        onOpenSchedule={() => setEnrollmentSection("game-roles-schedule")} onOpenMatrix={() => setEnrollmentSection("game-roles")} tournaments={catalog.tournaments} sites={catalog.sites} loading={catalogBusy} onTeamCreated={() => { void loadCatalog().catch(() => undefined); }} /> : enrollmentSection === "academy-register" ? <>
        <div className="academy-actions"><Button onClick={() => setEnrollmentSection("send")}>Inscribir liga</Button></div>
        <AcademyRegistration token={token} onAttendance={() => setEnrollmentSection("academy-attendance")} />
      </> : enrollmentSection === "academy-attendance" ? <AcademyAttendance token={token} /> : enrollmentSection === "validate" ? <EnrollmentApproval token={token} onPendingCount={updatePendingCount} onChanged={()=>{setRosterRevision(r=>r+1);void loadCatalog().catch(()=>undefined)}} /> : enrollmentSection === "permits" ? <EnrollmentPermits token={token} catalog={catalog} /> : enrollmentSection === "players" ? <PlayersDirectory token={token} revision={rosterRevision} /> : (enrollmentSection === "commission" || enrollmentSection === "blacklist") ? <DisciplinaryRecords key={enrollmentSection} token={token} mode={enrollmentSection} revision={rosterRevision} /> : enrollmentSection === "sanction-new" ? <NewSanction token={token} catalog={catalog} /> : enrollmentSection === "withdraw-history" ? <WithdrawalHistory token={token} revision={rosterRevision} renderSignature={(document, name) => <PrivateImage document={document} token={token} alt={`Firma de la baja de ${name}`} />} /> : (enrollmentSection === "send" || enrollmentSection === "withdraw") ?
      <Card as="section" className="operator-controls no-print">
        <h2>{enrollmentSection === "withdraw" ? "Nueva baja" : "Registrar"}</h2>
        {canManageAcademy && enrollmentSection === "send" &&
          <div className="academy-actions"><Button type="button" onClick={() => setEnrollmentSection("academy-register")}><UserPlus size={16} aria-hidden="true" />Inscribir academia</Button></div>}
        <form onSubmit={invite} className="control-grid">
          <Label>Torneo<NativeSelect required value={inviteTournament} disabled={catalogBusy || busy}
            onChange={event => chooseTournament(event.target.value)}><option value="">Selecciona un torneo</option>
            {catalog.tournaments.filter(item => item.is_active).map(item => <option key={item.id} value={item.id}>{item.name} · {catalog.sites.find(site => site.id === item.site)?.name}</option>)}</NativeSelect></Label>
          <Label>Equipo del torneo<NativeSelect required value={inviteTeam} disabled={catalogBusy || busy || !inviteTournament}
            onChange={event => { setInviteTeam(event.target.value); setLink(""); }}><option value="">Selecciona un equipo</option>
            {availableTeams.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</NativeSelect></Label>
          {enrollmentSection === "send" && <Button type="button" disabled={catalogBusy || busy || !selectedTournament?.is_active}
            onClick={() => setCreatingTeam(true)}>Crear equipo</Button>}
          <Button disabled={busy || catalogBusy || !inviteTeam} className="primary">Crear enlace</Button>
          <Button ref={localButtonRef} type="button" disabled={busy || catalogBusy || !inviteTeam} onClick={() => void createInvitation(true)}><UserPlus size={18} aria-hidden="true" />{enrollmentSection === "withdraw" ? "Baja local" : "Registro local"}</Button>
        </form>
        {creatingTeam && enrollmentSection === "send" && selectedTournament &&
          <CreateTeamDialog tournament={selectedTournament} adult onClose={() => setCreatingTeam(false)}
            onSave={async payload => {
              await saveEnrollmentTeam(payload);
              setMessage("Equipo creado. Ya puedes registrar jugadores.");
            }} />}
        {!catalogBusy && !catalog.tournaments.length && <p>Primero crea un torneo en la subsección «Crear torneo» del menú izquierdo.</p>}
        {!catalogBusy && inviteTournament && !availableTeams.length && <p>Este torneo todavía no tiene equipos.</p>}
        {link && <div className="share-link"><Input readOnly value={link} aria-label={enrollmentSection === "withdraw" ? "Enlace de baja" : "Enlace de inscripción"} /><div>
          <Button onClick={() => { void navigator.clipboard.writeText(link).then(() => setMessage("Enlace copiado."), () => setError("Copia el enlace manualmente.")); }}>Copiar enlace</Button>
          <a className="enrollment-whatsapp-share" href={"https://wa.me/?text=" + encodeURIComponent((enrollmentSection === "withdraw" ? "Completa y firma la baja del equipo aquí: " : "Hola, completa y firma tu inscripción aquí: ") + link)} target="_blank" rel="noreferrer"><WhatsAppIcon /><span>Compartir por WhatsApp</span></a>
          <a href={link} target="_blank" rel="noreferrer">Ver formulario</a>
        </div></div>}
      </Card> : <section className="enrollment-sabana-directory">
        <Card as="section" className="operator-controls no-print">
          <div className="control-grid enrollment-sabana-filters">
            <Label>Torneo<NativeSelect value={tournament} disabled={catalogBusy} onChange={event => { setTournament(event.target.value); setTeam(""); }}>
              <option value="">Todos los torneos</option>{catalog.tournaments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </NativeSelect></Label>
            <Label>Equipo<NativeSelect value={team} disabled={catalogBusy} onChange={event => setTeam(event.target.value)}>
              <option value="">Todos los equipos</option>{catalog.teams.filter(item => !tournament || String(item.tournament) === tournament).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </NativeSelect></Label>
            <Label>Buscar equipo<Input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Label>
          </div>
        </Card>
        <p className="enrollment-sabana-count" role="status">{catalogBusy ? "Cargando equipos…" : `${filteredTeams.length} equipos`}</p>
        {rosterCountsError && <p role="alert">No se pudieron cargar los conteos. <Button type="button" onClick={() => setRosterCountsRetry(value => value + 1)}>Reintentar</Button></p>}
        <div className="tournament-directory-scroll" tabIndex={0} role="region" aria-label="Equipos y sábanas">
          <table className="tournament-directory-table enrollment-sabana-table">
            <thead><tr><th scope="col">Equipo</th><th scope="col">Torneo</th><th scope="col">Sede</th><th scope="col">Estado</th><th scope="col">Jugadores</th><th scope="col">Detalle</th><th scope="col">Imprimir / PDF</th></tr></thead>
            <tbody>{!catalogBusy && filteredTeams.map(item => {
              const tournamentRow = catalog.tournaments.find(row => row.id === item.tournament);
              return <tr key={item.id}><th scope="row">{item.name}</th><td>{tournamentRow?.name || "Sin torneo"}</td>
                <td>{catalog.sites.find(site => site.id === tournamentRow?.site)?.name || "—"}</td>
                <td>{item.is_active ? "Activo" : "Inactivo"}</td>
                <td className="enrollment-sabana-players" title="Jugadores validados en la sábana / límite del torneo">{rosterCounts ? (rosterCounts[item.id] ?? 0) : '—'}/{tournamentRow?.max_players_per_team ?? '—'}</td>
                <td><Button type="button" className="enrollment-sabana-action" aria-label={`Ver sábana de ${item.name}`} onClick={() => openRoster(item)}><Eye size={16} aria-hidden="true" />Ver sábana</Button></td>
                <td><Button type="button" className="enrollment-sabana-action" aria-label={`Imprimir o guardar PDF de ${item.name}`} onClick={() => openRoster(item, true)}><Printer size={16} aria-hidden="true" />Imprimir / PDF</Button></td>
              </tr>;
            })}
            {!catalogBusy && !filteredTeams.length && <tr><td colSpan={7} className="tournament-directory-empty">No hay equipos con estos filtros.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>}</Suspense>
    </div>
    <Dialog ref={localDialogRef} className="local-enrollment-dialog no-print" aria-labelledby="local-enrollment-title" onCancel={event => { event.preventDefault(); closeLocalRegistration(); }}>
      {localRegistration && <><header className="local-enrollment-header"><div><h2 id="local-enrollment-title">{localRegistration.purpose === "withdraw" ? "Baja local" : "Registro local"}</h2><p>{localRegistration.tournament} · {localRegistration.team}</p></div>{!(localCompleted && localRegistration.purpose === 'enroll') && <Button type="button" disabled={localSaving} onClick={closeLocalRegistration}>{localRegistration.purpose === 'withdraw' ? (localCompleted ? 'Finalizar baja local' : 'Cerrar baja local') : 'Cerrar registro local'}</Button>}</header><div className="local-enrollment-content"><>{localRegistration.purpose === "withdraw" ? <PublicPlayerWithdrawal key={localRegistration.token} invitation={localRegistration.token} embedded onCompleted={setLocalCompleted} onBusyChange={setLocalSaving} /> : <PublicPlayerEnrollment key={localRegistration.token} invitation={localRegistration.token} embedded staffToken={token} onCompleted={setLocalCompleted} onBusyChange={setLocalSaving} />}</></div>{localCompleted && localRegistration.purpose === 'enroll' && <footer className="local-enrollment-finish no-print"><Button type="button" className="primary" disabled={localSaving} onClick={closeLocalRegistration}>Finalizar registro local</Button></footer>}</>}
    </Dialog>
  </main>;
}
