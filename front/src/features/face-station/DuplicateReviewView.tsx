import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, CheckSquare2, GitMerge, ImageOff, Images, LoaderCircle, RefreshCw, Search, ShieldAlert, Square, X } from "lucide-react";
import { stationApi } from "./api";
import { Button, EmptyState, FilterChip, LoadingState, MetricCard, panelClass } from "./components";
import { compactNumber, normalizeSearch } from "./format";
import type {
  DetectionTarget,
  DuplicateReviewCluster,
  DuplicateReviewEvidence,
  DuplicateReviewMember,
  DuplicateReviewResponse,
  ToastMessage,
  UnknownAttendance,
  UnknownMergeResponse,
} from "./types";
import { UnknownMergeModal } from "./UnknownMergeModal";
import { useEscape } from "./hooks";

const REVIEW_THRESHOLD = 0.60;

export function DuplicateReviewView({
  evidenceRevision,
  onOpenDetail,
  onNotify,
}: {
  evidenceRevision: number;
  onOpenDetail: (target: DetectionTarget) => void;
  onNotify: (text: string, tone?: ToastMessage["tone"]) => void;
}) {
  const [data, setData] = useState<DuplicateReviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [minimumStrength, setMinimumStrength] = useState(REVIEW_THRESHOLD);
  const [expandedClusterIds, setExpandedClusterIds] = useState<string[]>([]);
  const [activeClusterId, setActiveClusterId] = useState("");
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergeReviewOpen, setMergeReviewOpen] = useState(false);
  const [merging, setMerging] = useState(false);
  const [discardCandidate, setDiscardCandidate] = useState<DuplicateReviewMember | null>(null);
  const [discarding, setDiscarding] = useState(false);

  const loadClusters = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await stationApi<DuplicateReviewResponse>(
        `/api/unknowns/duplicates?threshold=${REVIEW_THRESHOLD}`,
      );
      setData(payload);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo ejecutar el comparador facial.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClusters();
  }, [evidenceRevision, loadClusters]);

  const filteredClusters = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    return (data?.clusters || []).filter((cluster) => {
      if (Number(cluster.strongest_similarity || 0) < minimumStrength) return false;
      if (!normalizedQuery) return true;
      return cluster.members.some((member) => normalizeSearch(
        `${member.temporary_name} ${member.subject_id}`,
      ).includes(normalizedQuery));
    });
  }, [data?.clusters, minimumStrength, query]);

  const activeCluster = useMemo(
    () => data?.clusters.find((cluster) => cluster.cluster_id === activeClusterId) || null,
    [activeClusterId, data?.clusters],
  );
  const selectedRows = useMemo<UnknownAttendance[]>(() => {
    if (!activeCluster) return [];
    return activeCluster.members
      .filter((member) => selectedSubjectIds.includes(member.subject_id))
      .map((member) => ({
        subject_id: member.subject_id,
        temporary_name: member.temporary_name,
        status: member.status,
        first_seen_at: member.first_seen_at,
        last_seen_at: member.last_seen_at,
        detection_count: member.detection_count,
        best_quality: member.best_quality,
      }));
  }, [activeCluster, selectedSubjectIds]);

  function toggleSelection(clusterId: string, subjectId: string) {
    if (activeClusterId !== clusterId) {
      setActiveClusterId(clusterId);
      setSelectedSubjectIds([subjectId]);
      return;
    }
    setSelectedSubjectIds((current) => current.includes(subjectId)
      ? current.filter((item) => item !== subjectId)
      : [...current, subjectId]);
  }

  function reviewMerge() {
    if (selectedRows.length < 2) return;
    const recommended = [...selectedRows].sort((left, right) => (
      Number(right.best_quality || 0) - Number(left.best_quality || 0)
      || Number(right.detection_count || 0) - Number(left.detection_count || 0)
    ))[0];
    setMergeTargetId(recommended.subject_id);
    setMergeReviewOpen(true);
  }

  async function confirmMerge() {
    const sourceSubjectIds = selectedSubjectIds.filter((subjectId) => subjectId !== mergeTargetId);
    if (!mergeTargetId || !sourceSubjectIds.length) return;
    setMerging(true);
    try {
      const result = await stationApi<UnknownMergeResponse>("/api/unknowns/merge", {
        method: "POST",
        body: JSON.stringify({
          target_subject_id: mergeTargetId,
          source_subject_ids: sourceSubjectIds,
        }),
      });
      onNotify(
        `${result.merged_names.length + 1} identidades unidas como ${result.target.temporary_name}. `
        + `${compactNumber(result.crops_moved)} recortes y su asistencia histórica quedaron juntos.`,
      );
      setMergeReviewOpen(false);
      setActiveClusterId("");
      setSelectedSubjectIds([]);
      setMergeTargetId("");
      await loadClusters();
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : "No se pudieron unir las identidades.", "error");
    } finally {
      setMerging(false);
    }
  }

  async function confirmDiscardIdentity() {
    if (!discardCandidate || discarding) return;
    setDiscarding(true);
    try {
      await stationApi(`/api/unknowns/${encodeURIComponent(discardCandidate.subject_id)}/quarantine`, {
        method: "POST",
        body: JSON.stringify({
          reason: "Descartado manualmente desde Revisión de duplicados: identidad o recortes sin sentido.",
        }),
      });
      onNotify(
        `${discardCandidate.temporary_name} fue descartado. Ya no generará asistencia ni participará en comparaciones.`,
      );
      setSelectedSubjectIds((current) => current.filter(
        (subjectId) => subjectId !== discardCandidate.subject_id,
      ));
      setDiscardCandidate(null);
      await loadClusters();
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : "No se pudo descartar la identidad.", "error");
    } finally {
      setDiscarding(false);
    }
  }

  function toggleEvidence(clusterId: string) {
    setExpandedClusterIds((current) => current.includes(clusterId)
      ? current.filter((item) => item !== clusterId)
      : [...current, clusterId]);
  }

  return (
    <div>
      <header className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[9px] font-extrabold uppercase tracking-widest text-emerald-700">Auditoría facial manual</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-900">Revisión de duplicados</h1>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-zinc-500">
            Clusters de desconocidos con al menos una comparación directa de 60% o más. Nada se une automáticamente desde esta pantalla.
          </p>
        </div>
        <Button disabled={loading} onClick={() => void loadClusters()} tone="secondary" type="button">
          <RefreshCw className={loading ? "animate-spin" : ""} size={13} /> {loading ? "Comparando..." : "Actualizar comparador"}
        </Button>
      </header>

      <section className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3.5" aria-label="Resumen del comparador">
        <MetricCard label="Clusters para revisar" value={compactNumber(data?.cluster_count)} detail="Grupos conectados desde 60%" accent="violet" />
        <MetricCard label="Identidades involucradas" value={compactNumber(data?.identities_in_clusters)} detail={`De ${compactNumber(data?.eligible_identity_count)} con referencias`} accent="emerald" />
        <MetricCard label="Coincidencias directas" value={compactNumber(data?.edge_count)} detail="Cada relación tiene evidencia visual" accent="blue" />
        <MetricCard label="Referencias comparadas" value={compactNumber(data?.reference_count)} detail="Operación matricial local" accent="amber" />
      </section>

      <section className={`${panelClass} mb-4`}>
        <div className="flex flex-col gap-3 p-3.5 lg:flex-row lg:items-end lg:justify-between">
          <label className="block w-full max-w-lg text-[9px] font-extrabold uppercase tracking-wider text-zinc-500">
            Buscar desconocido
            <span className="relative mt-1.5 block">
              <Search className="absolute left-3 top-3 text-zinc-400" size={14} />
              <input
                className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-3 text-xs font-medium normal-case tracking-normal text-zinc-800 shadow-inner"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                maxLength={100}
                placeholder="Ej. Desconocido 14789"
                type="search"
              />
            </span>
          </label>
          <div>
            <p className="mb-1.5 text-[9px] font-extrabold uppercase tracking-wider text-zinc-500">Coincidencia máxima del cluster</p>
            <div className="flex flex-wrap gap-1.5">
              {[0.60, 0.70, 0.80].map((threshold) => (
                <FilterChip key={threshold} active={minimumStrength === threshold} onClick={() => setMinimumStrength(threshold)}>
                  ≥ {Math.round(threshold * 100)}%
                </FilterChip>
              ))}
            </div>
          </div>
        </div>
      </section>

      {loading && !data ? (
        <section className={panelClass}><LoadingState label="Comparando las galerías faciales locales..." /></section>
      ) : error && !data ? (
        <section className={panelClass}><EmptyState error title="No se pudo ejecutar la revisión" detail={error} action={<Button onClick={() => void loadClusters()}>Reintentar</Button>} /></section>
      ) : !filteredClusters.length ? (
        <section className={panelClass}>
          <EmptyState
            title="No hay clusters con este filtro"
            detail={query ? "No encontramos ese número dentro de las coincidencias actuales." : "No hay evidencia facial que alcance el nivel seleccionado."}
            action={query ? <Button onClick={() => setQuery("")}>Limpiar búsqueda</Button> : undefined}
          />
        </section>
      ) : (
        <div className="grid gap-4">
          {filteredClusters.map((cluster, index) => (
            <DuplicateClusterCard
              key={cluster.cluster_id}
              cluster={cluster}
              displayNumber={(data?.clusters || []).findIndex((item) => item.cluster_id === cluster.cluster_id) + 1 || index + 1}
              evidenceExpanded={expandedClusterIds.includes(cluster.cluster_id)}
              selectedSubjectIds={activeClusterId === cluster.cluster_id ? selectedSubjectIds : []}
              onToggleEvidence={() => toggleEvidence(cluster.cluster_id)}
              onToggleSelection={(subjectId) => toggleSelection(cluster.cluster_id, subjectId)}
              onReviewMerge={reviewMerge}
              onOpenDetail={(member) => onOpenDetail({
                scope: "month",
                kind: "unknown",
                subjectKey: member.subject_id,
                month: member.last_seen_at.slice(0, 7),
                includeAllCrops: true,
              })}
              onDiscardIdentity={setDiscardCandidate}
            />
          ))}
        </div>
      )}

      {mergeReviewOpen ? (
        <UnknownMergeModal
          rows={selectedRows}
          targetId={mergeTargetId}
          saving={merging}
          onTargetChange={setMergeTargetId}
          onClose={() => !merging && setMergeReviewOpen(false)}
          onConfirm={() => void confirmMerge()}
        />
      ) : null}
      {discardCandidate ? (
        <DiscardIdentityModal
          member={discardCandidate}
          saving={discarding}
          onClose={() => !discarding && setDiscardCandidate(null)}
          onConfirm={() => void confirmDiscardIdentity()}
        />
      ) : null}
    </div>
  );
}

function DuplicateClusterCard({
  cluster,
  displayNumber,
  evidenceExpanded,
  selectedSubjectIds,
  onToggleEvidence,
  onToggleSelection,
  onReviewMerge,
  onOpenDetail,
  onDiscardIdentity,
}: {
  cluster: DuplicateReviewCluster;
  displayNumber: number;
  evidenceExpanded: boolean;
  selectedSubjectIds: string[];
  onToggleEvidence: () => void;
  onToggleSelection: (subjectId: string) => void;
  onReviewMerge: () => void;
  onOpenDetail: (member: DuplicateReviewMember) => void;
  onDiscardIdentity: (member: DuplicateReviewMember) => void;
}) {
  return (
    <section className={panelClass}>
      <header className="flex flex-col gap-3 border-b border-zinc-200 bg-gradient-to-r from-violet-50 via-white to-white px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-800"><GitMerge size={17} /></span>
          <div>
            <h2 className="text-sm font-extrabold text-zinc-900">Cluster {displayNumber}</h2>
            <p className="mt-0.5 text-[9px] text-zinc-500">
              {compactNumber(cluster.member_count)} identidades · {compactNumber(cluster.edge_count)} coincidencias directas
            </p>
          </div>
        </div>
        <span className={`inline-flex w-fit rounded-lg px-2.5 py-1.5 text-[9px] font-extrabold ${similarityTone(cluster.strongest_similarity)}`}>
          Máxima {formatSimilarity(cluster.strongest_similarity)}
        </span>
      </header>

      <div className="grid gap-2.5 p-3 sm:grid-cols-2 xl:grid-cols-3">
        {cluster.members.map((member) => {
          const selected = selectedSubjectIds.includes(member.subject_id);
          return (
            <article key={member.subject_id} className={`grid grid-cols-[72px_minmax(0,1fr)] overflow-hidden rounded-xl border bg-white transition ${selected ? "border-emerald-400 ring-2 ring-emerald-100" : "border-zinc-200"}`}>
              <img
                className="h-full min-h-[126px] w-[72px] bg-zinc-100 object-cover"
                src={`/api/images/unknown/${encodeURIComponent(member.subject_id)}?v=${encodeURIComponent(member.last_seen_at)}`}
                alt={member.temporary_name}
                loading="lazy"
                decoding="async"
              />
              <div className="min-w-0 p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <strong className="truncate text-[11px] text-zinc-800">{member.temporary_name}</strong>
                  <span className={`shrink-0 rounded-md px-1.5 py-1 text-[7px] font-extrabold ${similarityTone(member.strongest_similarity)}`}>
                    {formatSimilarity(member.strongest_similarity)}
                  </span>
                </div>
                <p className="mt-1.5 text-[9px] leading-4 text-zinc-500">
                  {compactNumber(member.reference_count)} referencias · {compactNumber(member.detection_count)} detecciones
                </p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <Button className="px-2 text-[9px]" onClick={() => onOpenDetail(member)} type="button">
                    <Images size={11} /> Ver recortes
                  </Button>
                  <Button
                    aria-pressed={selected}
                    className="px-2"
                    onClick={() => onToggleSelection(member.subject_id)}
                    tone={selected ? "primary" : "secondary"}
                    type="button"
                  >
                    {selected ? <CheckSquare2 size={11} /> : <Square size={11} />} {selected ? "Elegido" : "Elegir"}
                  </Button>
                  <Button className="px-2 text-[9px]" onClick={() => onOpenDetail(member)} tone="danger" type="button">
                    <ImageOff size={11} /> Descartar recortes
                  </Button>
                  <Button
                    className="px-2 text-[9px]"
                    onClick={() => onDiscardIdentity(member)}
                    tone="danger"
                    type="button"
                  >
                    <Ban size={11} /> Descartar identidad completa
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <footer className="flex flex-col gap-2 border-t border-zinc-100 bg-zinc-50 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <Button onClick={onToggleEvidence} tone="secondary" type="button">
          <Images size={12} /> {evidenceExpanded ? "Ocultar evidencia directa" : `Ver evidencia directa (${cluster.edge_count})`}
        </Button>
        <Button disabled={selectedSubjectIds.length < 2} onClick={onReviewMerge} tone="primary" type="button">
          <GitMerge size={12} /> Revisar unión ({selectedSubjectIds.length})
        </Button>
      </footer>

      {evidenceExpanded ? (
        <div className="grid gap-2 border-t border-zinc-200 bg-white p-3 lg:grid-cols-2">
          {cluster.evidence.map((evidence) => (
            <EvidencePair key={`${evidence.left_subject_id}:${evidence.right_subject_id}`} evidence={evidence} members={cluster.members} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function DiscardIdentityModal({
  member,
  saving,
  onClose,
  onConfirm,
}: {
  member: DuplicateReviewMember;
  saving: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  useEscape(onClose, !saving);
  return (
    <div
      className="fixed inset-0 z-[85] grid place-items-center bg-emerald-950/80 p-4 backdrop-blur-sm"
      onMouseDown={(event) => event.target === event.currentTarget && !saving && onClose()}
      role="presentation"
    >
      <section
        aria-labelledby="discard-identity-title"
        aria-modal="true"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-red-100 bg-white shadow-2xl"
        role="alertdialog"
      >
        <header className="flex items-start justify-between gap-4 border-b border-zinc-100 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-red-50 text-red-700">
              <ShieldAlert size={19} />
            </span>
            <div>
              <h2 id="discard-identity-title" className="text-sm font-bold text-zinc-900">Descartar identidad completa</h2>
              <p className="mt-1 text-[11px] leading-5 text-zinc-500">
                Usa esta opción solamente cuando todo el grupo sea basura, una cara inválida o mezcle personas distintas.
              </p>
            </div>
          </div>
          <button
            aria-label="Cerrar"
            className="grid size-9 shrink-0 place-items-center rounded-lg border border-zinc-200 text-zinc-500 hover:bg-zinc-50"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            <X size={16} />
          </button>
        </header>
        <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-4 p-5">
          <img
            alt={member.temporary_name}
            className="size-[92px] rounded-xl border border-zinc-200 bg-zinc-100 object-cover"
            src={`/api/images/unknown/${encodeURIComponent(member.subject_id)}?v=${encodeURIComponent(member.last_seen_at)}`}
          />
          <div className="min-w-0">
            <strong className="block truncate text-sm text-zinc-900">{member.temporary_name}</strong>
            <p className="mt-1 text-[10px] text-zinc-500">
              {compactNumber(member.reference_count)} referencias · {compactNumber(member.detection_count)} detecciones
            </p>
            <p className="mt-3 text-[10px] leading-5 text-red-800">
              Dejará de generar asistencia y de participar en comparaciones. Los datos se conservan en cuarentena para auditoría.
            </p>
          </div>
        </div>
        <footer className="flex justify-end gap-2 border-t border-zinc-100 bg-zinc-50 px-5 py-4">
          <Button disabled={saving} onClick={onClose} type="button">Cancelar</Button>
          <Button disabled={saving} onClick={onConfirm} tone="danger" type="button">
            {saving ? <LoaderCircle className="animate-spin" size={13} /> : <Ban size={13} />}
            {saving ? "Descartando..." : "Sí, descartar identidad"}
          </Button>
        </footer>
      </section>
    </div>
  );
}

function EvidencePair({ evidence, members }: { evidence: DuplicateReviewEvidence; members: DuplicateReviewMember[] }) {
  const names = new Map(members.map((member) => [member.subject_id, member.temporary_name]));
  return (
    <article className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-2">
      <EvidencePortrait referenceId={evidence.left_reference_id} name={names.get(evidence.left_subject_id) || evidence.left_subject_id} />
      <div className="text-center">
        <span className={`inline-flex rounded-md px-2 py-1 text-[8px] font-black ${similarityTone(evidence.similarity)}`}>
          {formatSimilarity(evidence.similarity)}
        </span>
        <small className="mt-1 block text-[7px] font-semibold text-zinc-400">directa</small>
      </div>
      <EvidencePortrait referenceId={evidence.right_reference_id} name={names.get(evidence.right_subject_id) || evidence.right_subject_id} />
    </article>
  );
}

function EvidencePortrait({ referenceId, name }: { referenceId: number; name: string }) {
  return (
    <div className="min-w-0 text-center">
      <img
        className="mx-auto size-16 rounded-lg border border-zinc-200 bg-zinc-100 object-cover"
        src={`/api/unknown-references/${referenceId}/image`}
        alt={name}
        loading="lazy"
        decoding="async"
      />
      <strong className="mt-1 block truncate text-[8px] text-zinc-700">{name}</strong>
    </div>
  );
}

function formatSimilarity(value: number) {
  return `${Math.round(Number(value || 0) * 100)}%`;
}

function similarityTone(value: number) {
  if (Number(value) >= 0.80) return "bg-emerald-100 text-emerald-800";
  if (Number(value) >= 0.70) return "bg-blue-100 text-blue-800";
  return "bg-amber-100 text-amber-800";
}
