/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ApiService } from '../api';
import {
  deudaCobroCobrable,
  type DeudaCobro,
  type OrigenDeudaCobro,
} from '../api/deudaCobroMappers';

type FiltrosDeudaPendiente = {
  origen: OrigenDeudaCobro;
  alumnoId?: string;
  inscripcionId?: string;
  equipoTorneoId?: string;
};

/** Carga la deuda pendiente/abierta más reciente del participante. */
export function useDeudaCobroPendiente(
  entityKey: string | null | undefined,
  filtros: FiltrosDeudaPendiente | null
) {
  const [deuda, setDeuda] = useState<DeudaCobro | null>(null);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    setDeuda(null);
    if (!entityKey || !filtros) return;

    let cancelled = false;
    setCargando(true);

    void (async () => {
      try {
        const lista = await ApiService.listar(filtros);
        if (cancelled) return;
        const candidatas = lista.filter(deudaCobroCobrable);
        setDeuda(candidatas[0] ?? null);
      } catch {
        if (!cancelled) setDeuda(null);
      } finally {
        if (!cancelled) setCargando(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [entityKey, filtros?.origen, filtros?.alumnoId, filtros?.inscripcionId, filtros?.equipoTorneoId]);

  return { deuda, setDeuda, cargando };
}
