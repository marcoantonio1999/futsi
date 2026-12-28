/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Campo de foto para alta/edición de jugador: archivo, cámara y descarga.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Download, ImagePlus, Trash2, User as UserIcon } from 'lucide-react';
import { resolveMediaUrl } from '../../utils/mediaUrl';
import { descargarFotoDesdeFile, descargarFotoDesdeUrl } from '../../utils/descargarFoto';
import CamaraFotoModal from './CamaraFotoModal';

interface JugadorFotoCampoProps {
  /** Foto ya guardada en servidor (ruta relativa o URL). */
  fotoUrlActual?: string | null;
  /** Archivo pendiente de subir al guardar. */
  archivo: File | null;
  onArchivoChange: (file: File | null) => void;
  disabled?: boolean;
  nombreDescarga?: string;
  className?: string;
}

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';
const MAX_BYTES = 2 * 1024 * 1024;

export default function JugadorFotoCampo({
  fotoUrlActual,
  archivo,
  onArchivoChange,
  disabled = false,
  nombreDescarga = 'jugador',
  className = '',
}: JugadorFotoCampoProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [camaraOpen, setCamaraOpen] = useState(false);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  const previewArchivo = useMemo(() => {
    if (!archivo) return null;
    return URL.createObjectURL(archivo);
  }, [archivo]);

  useEffect(() => {
    return () => {
      if (previewArchivo) URL.revokeObjectURL(previewArchivo);
    };
  }, [previewArchivo]);

  const previewUrl = previewArchivo || resolveMediaUrl(fotoUrlActual);
  const puedeDescargar = Boolean(archivo || resolveMediaUrl(fotoUrlActual));

  const validarYAsignar = (file: File | null) => {
    setErrorLocal(null);
    if (!file) {
      onArchivoChange(null);
      return;
    }
    if (!ACCEPT.split(',').some((t) => file.type === t || file.type.startsWith('image/'))) {
      setErrorLocal('Formato no válido. Usa JPG, PNG, WEBP o GIF.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setErrorLocal('La foto supera 2 MB.');
      return;
    }
    onArchivoChange(file);
  };

  const descargar = async () => {
    const base = `${nombreDescarga}`.trim() || 'jugador';
    if (archivo) {
      descargarFotoDesdeFile(archivo, archivo.name.startsWith(base) ? archivo.name : `${base}.jpg`);
      return;
    }
    const url = resolveMediaUrl(fotoUrlActual);
    if (!url) return;
    const ext = url.includes('.png')
      ? 'png'
      : url.includes('.webp')
        ? 'webp'
        : url.includes('.gif')
          ? 'gif'
          : 'jpg';
    await descargarFotoDesdeUrl(url, `${base}.${ext}`);
  };

  return (
    <div className={`space-y-2 ${className}`}>
      <p className="text-[9px] font-bold text-gray-400 uppercase">
        Foto (JPG/PNG/WEBP/GIF ≤ 2MB)
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-16 h-16 rounded-full overflow-hidden border border-gray-200 bg-gray-50 flex items-center justify-center shrink-0">
          {previewUrl ? (
            <img src={previewUrl} alt="Vista previa" className="w-full h-full object-cover" />
          ) : (
            <UserIcon className="w-7 h-7 text-gray-300" />
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800 text-[10px] font-bold hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            Subir archivo
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setCamaraOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 text-[10px] font-bold hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            Usar cámara
          </button>
          {puedeDescargar ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => void descargar()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-900 text-[10px] font-bold hover:bg-sky-100 disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar
            </button>
          ) : null}
          {archivo ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                validarYAsignar(null);
                if (inputRef.current) inputRef.current.value = '';
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-[10px] font-bold hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Quitar nueva
            </button>
          ) : null}
        </div>
      </div>
      {archivo ? (
        <p className="text-[10px] text-emerald-800 font-semibold">
          Nueva foto lista: {archivo.name}
        </p>
      ) : null}
      {errorLocal ? <p className="text-[10px] text-red-700 font-semibold">{errorLocal}</p> : null}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        disabled={disabled}
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          validarYAsignar(f);
        }}
      />

      <CamaraFotoModal
        open={camaraOpen}
        onClose={() => setCamaraOpen(false)}
        nombreBase={nombreDescarga}
        onCaptura={(file) => validarYAsignar(file)}
      />
    </div>
  );
}
