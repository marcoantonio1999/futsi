/**
 * Folios de comprobante: consecutivos por sede.
 * Formato: `{TIPO}-{CODSEDE}-{AAAA}-{######}`
 * Ej.: NP-CANA1-2026-000001 · NPU-CANA1-2026-000003 · GC-CANA1-2026-000010
 */

const STOP_WORDS = new Set([
  'SEDE',
  'MERIDA',
  'YUCATAN',
  'FILIAL',
  'BETIS',
  'ACADEMIA',
  'CLUB',
  'DE',
  'LA',
  'EL',
  'LOS',
  'LAS',
]);

/** Código corto y estable de sede para el prefijo del folio (máx. 5 chars). */
export function codigoSedeParaFolio(
  nombre: string | null | undefined,
  sedeId: string
): string {
  const idHex = sedeId.replace(/-/g, '').toUpperCase();
  const idTail = (idHex.slice(0, 2) || 'XX').padEnd(2, 'X');
  const tokens = (nombre || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  const word = (tokens[tokens.length - 1] || tokens[0] || 'SED').slice(0, 3);
  return `${word}${idTail}`.slice(0, 5);
}

export function prefijoFolioPorSede(opts: {
  tipo: 'NP' | 'NE' | 'NPU' | 'NEU' | 'GC';
  anio: number;
  codigoSede: string;
}): string {
  return `${opts.tipo}-${opts.codigoSede}-${opts.anio}-`;
}

/** Construye el siguiente folio `prefix` + secuencia de 6 dígitos a partir del último. */
export function construirFolioSiguiente(
  lastFolio: string | null | undefined,
  prefix: string
): string {
  let seq = 1;
  if (lastFolio) {
    if (lastFolio.startsWith(prefix)) {
      const n = Number.parseInt(lastFolio.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > 0) seq = n + 1;
    } else {
      const m = lastFolio.match(/(\d+)$/);
      if (m) {
        const n = Number.parseInt(m[1]!, 10);
        if (Number.isFinite(n) && n > 0) seq = n + 1;
      }
    }
  }
  return `${prefix}${String(seq).padStart(6, '0')}`;
}
