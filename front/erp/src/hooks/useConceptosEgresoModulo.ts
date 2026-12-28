/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Carga el catálogo de egreso (seed del módulo + claves creadas en Gerencia)
 * y se actualiza al sync/crear claves.
 */

import { useEffect, useMemo, useState } from 'react';
import { ApiService } from '../api';
import type { ConceptoPreset } from '../constants/pagos';
import {
  conceptosEgresoModulo,
  subscribeClavesEgresoCatalogo,
} from '../utils/clavesEgresoCatalogo';

/**
 * @param seedIds — IDs seed del módulo (`IDS_EGRESO_ACADEMIA|TORNEO|CURSO_VERANO`).
 *   `null`/`undefined`/vacío → no aplica (p. ej. corporativo u override).
 *
 * Devuelve una referencia estable mientras no cambien el seed ni el catálogo API,
 * para no resetear formularios ni re-disparar cargas de historial en cada render.
 */
export function useConceptosEgresoModulo(
  seedIds: readonly string[] | null | undefined
): ConceptoPreset[] | null {
  const [version, setVersion] = useState(0);
  const seedKey = seedIds?.length ? seedIds.join('|') : '';

  useEffect(() => subscribeClavesEgresoCatalogo(() => setVersion((n) => n + 1)), []);

  useEffect(() => {
    void ApiService.getClavesEgreso(true).catch(() => {
      /* sin catálogo API: se usan solo presets seed */
    });
  }, []);

  return useMemo(() => {
    if (!seedKey) return null;
    return conceptosEgresoModulo(seedKey.split('|'));
  }, [seedKey, version]);
}
