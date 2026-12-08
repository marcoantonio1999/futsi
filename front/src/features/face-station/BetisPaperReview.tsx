import { useEffect, useState } from "react";

type RecognitionCount = { automatic: number; linked: number };

export type BetisPaperReview = {
  day: string;
  starts_at: string;
  ends_at: string;
  paper_present: number;
  minicourt: number;
  during: RecognitionCount;
  full_day: RecognitionCount;
};

const noReviews: Record<string, BetisPaperReview> = {};
const reviewUrl = `${import.meta.env.BASE_URL}attendance-review/betis-paper.json`;
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const isTime = (value: unknown): value is string => typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const isRecognitionCount = (value: Partial<RecognitionCount> | null | undefined): value is RecognitionCount =>
  !!value && isCount(value.automatic) && isCount(value.linked);

function parseReviews(payload: unknown): Record<string, BetisPaperReview> {
  if (!Array.isArray(payload)) return noReviews;
  const rows = payload.filter((row: Partial<BetisPaperReview> | null): row is BetisPaperReview => {
    if (!row || typeof row.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.day)
      || !isTime(row.starts_at) || !isTime(row.ends_at) || row.starts_at >= row.ends_at
      || !isCount(row.paper_present) || !isCount(row.minicourt) || row.minicourt > row.paper_present
      || !isRecognitionCount(row.during) || !isRecognitionCount(row.full_day)) return false;
    return named(row.during) <= named(row.full_day) && named(row.full_day) <= row.paper_present - row.minicourt;
  });
  return Object.fromEntries(rows.map((row) => [row.day, row]));
}

export function useBetisPaperReviews() {
  const [reviews, setReviews] = useState(noReviews);
  useEffect(() => {
    const abort = new AbortController();
    void fetch(reviewUrl, { cache: "no-store", signal: abort.signal })
      .then(async (response) => response.ok ? parseReviews(await response.json()) : noReviews)
      .then((value) => { if (!abort.signal.aborted) setReviews(value); })
      .catch(() => { if (!abort.signal.aborted) setReviews(noReviews); });
    return () => abort.abort();
  }, []);
  return reviews;
}

function named(count: RecognitionCount) {
  return count.automatic + count.linked;
}

export function BetisPaperBadge({ review }: { review: BetisPaperReview }) {
  return <span className="mt-1 block rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-900">
    Cotejo Betis · {named(review.full_day)}/{review.paper_present - review.minicourt} con nombre
  </span>;
}

export function BetisPaperReviewCard({ review }: { review: BetisPaperReview }) {
  const eligible = review.paper_present - review.minicourt;
  const identified = named(review.full_day);
  const training = named(review.during);
  return (
    <section aria-label="Cruce con lista de Óscar" className="space-y-3 rounded-xl border border-emerald-200 bg-white p-4">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">Betis · Cruce con lista de Óscar</h3>
        <p className="text-xs text-muted-foreground">La Minicancha se excluye porque no tiene cámara.</p>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[
          ["Presentes en papel", review.paper_present],
          ["Minicancha", review.minicourt],
          ["Evaluables", eligible],
          ["Con nombre en el día", identified],
          ["Sin identificar en el día", eligible - identified],
        ].map(([label, count]) => <div key={label} className="rounded-md bg-emerald-50 px-2.5 py-2">
          <dt className="text-xs font-medium text-emerald-950">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums text-emerald-950">{count}</dd>
        </div>)}
      </dl>
      <p className="text-xs text-zinc-700">
        <strong>Durante el entrenamiento ({review.starts_at}–{review.ends_at})</strong> · {training} de {eligible} con nombre.
        { " " }{review.during.automatic} reconocidos automáticamente y {review.during.linked} vinculados después.
      </p>
      <p className="text-xs text-muted-foreground">Un alumno sin identificar pudo haber quedado registrado como desconocido.</p>
    </section>
  );
}
