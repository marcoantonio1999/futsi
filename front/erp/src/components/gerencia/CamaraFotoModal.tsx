/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Modal para capturar una foto con la cámara del dispositivo (getUserMedia).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, SwitchCamera, X } from 'lucide-react';

interface CamaraFotoModalProps {
  open: boolean;
  onClose: () => void;
  onCaptura: (file: File) => void;
  /** Prefijo del nombre del archivo generado. */
  nombreBase?: string;
}

export default function CamaraFotoModal({
  open,
  onClose,
  onCaptura,
  nombreBase = 'jugador',
}: CamaraFotoModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [capturando, setCapturando] = useState(false);

  const detenerCamara = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setListo(false);
  }, []);

  const iniciarCamara = useCallback(async (facing: 'user' | 'environment') => {
    detenerCamara();
    setError(null);
    setListo(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Este navegador no permite usar la cámara.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: facing },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
        setListo(true);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Permiso de cámara denegado. Actívalo en el navegador.'
          : err instanceof Error
            ? err.message
            : 'No se pudo abrir la cámara.';
      setError(msg);
    }
  }, [detenerCamara]);

  useEffect(() => {
    if (!open) {
      detenerCamara();
      return;
    }
    void iniciarCamara(facingMode);
    return () => detenerCamara();
  }, [open, facingMode, iniciarCamara, detenerCamara]);

  const capturar = async () => {
    const video = videoRef.current;
    if (!video || !listo || video.videoWidth <= 0) return;
    setCapturando(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No se pudo capturar el fotograma.');
      ctx.drawImage(video, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92)
      );
      if (!blob) throw new Error('No se pudo generar la imagen.');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = new File([blob], `${nombreBase}-${stamp}.jpg`, { type: 'image/jpeg' });
      onCaptura(file);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al capturar.');
    } finally {
      setCapturando(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Capturar foto"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-gray-100">
          <p className="text-sm font-black text-gray-900">Tomar foto</p>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600 cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-black aspect-[4/3] relative">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
          />
          {!listo && !error ? (
            <div className="absolute inset-0 flex items-center justify-center text-white text-sm gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              Abriendo cámara…
            </div>
          ) : null}
          {error ? (
            <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-amber-100 bg-black/80">
              {error}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-gray-50">
          <button
            type="button"
            onClick={() =>
              setFacingMode((f) => (f === 'user' ? 'environment' : 'user'))
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
          >
            <SwitchCamera className="w-3.5 h-3.5" />
            Cambiar cámara
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg text-xs font-bold text-gray-600 hover:bg-gray-200 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!listo || Boolean(error) || capturando}
              onClick={() => void capturar()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-betis-green text-white text-xs font-black disabled:opacity-50 cursor-pointer"
            >
              {capturando ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              Capturar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
