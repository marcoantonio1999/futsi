/**
 * Descarga una imagen desde URL o File/Blob con nombre sugerido.
 */

export async function descargarFotoDesdeUrl(
  url: string,
  nombreArchivo: string
): Promise<void> {
  const safeName = nombreArchivo.replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ ]+/gi, '_').trim() || 'foto.jpg';
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('URL de foto no permitida.');
  }
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    dispararDescargaBlob(blob, safeName);
  } catch {
    // Fallback: abrir en pestaña (algunos hosts bloquean CORS en /uploads).
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

export function descargarFotoDesdeFile(file: File, nombreArchivo?: string): void {
  dispararDescargaBlob(file, nombreArchivo || file.name || 'foto.jpg');
}

function dispararDescargaBlob(blob: Blob, nombreArchivo: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
