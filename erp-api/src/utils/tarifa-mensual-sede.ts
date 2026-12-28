/**
 * Tarifa mensual efectiva por sede (Gerencia → Montos clave ACA).
 * Si no hay monto ACA configurado, usa la tarifa del grupo como respaldo.
 */

import db from '../config/database.js';
import { resolverClaveIngresoPorCodigo } from './claveIngresoLookup.js';

const CLAVE_MENSUALIDAD = 'ACA';

/** Cache en memoria por sede (evita N consultas en listados). */
const cacheTarifaPorSede = new Map<string, { tarifa: number; expiresAt: number }>();
const CACHE_TTL_MS = 30_000;

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function obtenerTarifaMensualSede(
  sedeId: string,
  fallbackGrupo?: number | null
): Promise<number> {
  const cached = cacheTarifaPorSede.get(sedeId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.tarifa;
  }

  const clave = await resolverClaveIngresoPorCodigo(CLAVE_MENSUALIDAD, sedeId);

  let tarifa = 0;
  if (clave?.activo) {
    const monto = await db.montoClaveIngreso.findUnique({
      where: {
        sedeId_claveIngresoId: {
          sedeId,
          claveIngresoId: clave.id,
        },
      },
      select: { monto: true },
    });
    const val = monto ? Number(monto.monto) : 0;
    if (val > 0) tarifa = money(val);
  }

  if (tarifa <= 0) {
    const fb = Number(fallbackGrupo ?? 0);
    if (fb > 0) tarifa = money(fb);
  }

  cacheTarifaPorSede.set(sedeId, { tarifa, expiresAt: Date.now() + CACHE_TTL_MS });
  return tarifa;
}

/** Invalida cache tras actualizar montos (opcional, exportado por si se necesita). */
export function invalidarCacheTarifaMensualSede(sedeId?: string): void {
  if (sedeId) cacheTarifaPorSede.delete(sedeId);
  else cacheTarifaPorSede.clear();
}
