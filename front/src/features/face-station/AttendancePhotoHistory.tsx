import { useMemo, useState } from "react";
import { Ban, Camera } from "lucide-react";
import { attendancePhotosByDate } from "./attendanceEvidence";
import { EmptyState } from "./components";
import { dateLabel, localTime } from "./format";
import type { CropEvidence, DetectionDaySummary } from "./types";

export function AttendancePhotoHistory({ days, photos, canReject, rejectingCropId, onPreview, onReject }: {
  days: DetectionDaySummary[];
  photos: CropEvidence[];
  canReject: boolean;
  rejectingCropId: number | null;
  onPreview: (photo: CropEvidence, date: string) => void;
  onReject: (photo: CropEvidence) => void;
}) {
  const [missingPhotos, setMissingPhotos] = useState<Set<number>>(() => new Set());
  const photosByDate = useMemo(() => attendancePhotosByDate(photos), [photos]);
  if (!days.length) return <EmptyState title="Sin asistencias en este periodo" />;

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="station-table station-attendance-list w-full border-collapse text-left" aria-label="Historial por fecha">
        <thead>
          <tr>
            <th scope="col">Fecha</th>
            <th scope="col">Primera vez</th>
            <th scope="col">Última vez</th>
            <th scope="col">Evidencia</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => {
            const photo = photosByDate.get(day.date)?.find(({ id }) => !missingPhotos.has(id));
            const date = dateLabel(day.date);
            return (
              <tr key={day.date}>
                <td className="leading-tight tabular-nums"><time dateTime={day.date}>{date}</time></td>
                <td className="whitespace-nowrap tabular-nums">{localTime(day.first_seen_at)}</td>
                <td className="whitespace-nowrap tabular-nums">{localTime(day.last_seen_at)}</td>
                <td className="!py-1">
                  {photo ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        className="relative grid size-9 shrink-0 place-items-center overflow-hidden rounded border border-border bg-muted text-muted-foreground hover:border-primary focus-visible:outline-2"
                        aria-label={`Ver foto del ${date}`}
                        aria-haspopup="dialog"
                        onClick={() => onPreview(photo, day.date)}
                      >
                        <Camera size={14} aria-hidden="true" />
                        <img key={photo.id} className="absolute inset-0 size-full object-cover" src={`/api/crops/${photo.id}/image`} alt="" width={36} height={36} loading="lazy" decoding="async" onError={() => setMissingPhotos((previous) => new Set(previous).add(photo.id))} />
                      </button>
                      {canReject && <button type="button" className="grid size-7 place-items-center rounded text-muted-foreground hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 disabled:opacity-50" aria-label={`Rechazar foto del ${date}`} disabled={rejectingCropId !== null} onClick={() => onReject(photo)}><Ban size={13} /></button>}
                    </div>
                  ) : (
                    <span className="whitespace-nowrap text-[10px] text-muted-foreground">Sin foto</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
