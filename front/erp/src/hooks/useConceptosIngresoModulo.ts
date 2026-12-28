/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Carga el catálogo de ingreso (seed del módulo + claves creadas en Gerencia)
 * y se actualiza al sync/crear claves.
 */

import { useEffect, useMemo, useState } from 'react';
import { ApiService } from '../api';
import type { ClaveIngreso, ConceptoPreset, ConceptoCursoVeranoPreset } from '../constants/pagos';
import {
  clavesIngresoModulo,
  conceptosCursoVeranoConExtras,
  conceptosIngresoModulo,
  subscribeClavesIngresoCatalogo,
  syncMontosClaveIngresoDesdeApi,
  tarifaMensualDesdeMontosCatalogo,
} from '../utils/clavesIngresoCatalogo';

function useCatalogoIngresoVersion(): number {
  const [version, setVersion] = useState(0);

  useEffect(() => subscribeClavesIngresoCatalogo(() => setVersion((n) => n + 1)), []);

  return version;
}

/**
 * Carga montos de Gerencia por sede y los aplica al catálogo de conceptos academia.
 * Devuelve la mensualidad ACA configurada (si monto > 0).
 */
export function useMontosClaveIngresoSede(sedeId: string | undefined): {
  tarifaMensualAca: number | null;
} {
  const version = useCatalogoIngresoVersion();
  const [tarifaMensualAca, setTarifaMensualAca] = useState<number | null>(() =>
    tarifaMensualDesdeMontosCatalogo()
  );

  useEffect(() => {
    if (!sedeId) {
      syncMontosClaveIngresoDesdeApi([]);
      setTarifaMensualAca(null);
      return;
    }
    let cancelled = false;
    void Promise.all([
      ApiService.getClavesIngresoMontos(sedeId),
      ApiService.getClavesIngreso(true, sedeId).catch(() => []),
    ])
      .then(([informe]) => {
        if (cancelled) return;
        syncMontosClaveIngresoDesdeApi(informe.montos ?? []);
        setTarifaMensualAca(tarifaMensualDesdeMontosCatalogo());
      })
      .catch(() => {
        if (cancelled) return;
        syncMontosClaveIngresoDesdeApi([]);
        setTarifaMensualAca(null);
      });
    return () => {
      cancelled = true;
    };
  }, [sedeId]);

  useEffect(() => {
    setTarifaMensualAca(tarifaMensualDesdeMontosCatalogo());
  }, [version]);

  return { tarifaMensualAca };
}

/**
 * Academia / formularios con ConceptoPreset.
 * Devuelve referencia estable mientras no cambien seed ni catálogo API.
 */
export function useConceptosIngresoModulo(
  seed: readonly ConceptoPreset[] | null | undefined,
  opts?: { modulo?: 'ACADEMIA' | 'TORNEO' }
): ConceptoPreset[] | null {
  const version = useCatalogoIngresoVersion();
  const modulo = opts?.modulo ?? 'ACADEMIA';
  const seedKey =
    seed?.map((s) => `${s.id}:${s.clave ?? ''}:${s.montoSugerido ?? ''}:${s.porcentajeMensualidad ?? ''}`).join('|') ??
    '';

  return useMemo(() => {
    if (!seed?.length) return null;
    return conceptosIngresoModulo(seed, { modulo });
    // seed se relee vía seedKey (contenido); version reacciona al API / montos sede.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedKey, version, modulo]);
}

/** Torneos: claves seleccionables (estáticas filtradas ∪ API + montos sede). */
export function useClavesIngresoModulo(
  excluidas: ReadonlySet<string> | readonly string[] = [],
  opts?: { modulo?: 'ACADEMIA' | 'TORNEO' }
): ClaveIngreso[] {
  const version = useCatalogoIngresoVersion();
  const modulo = opts?.modulo ?? 'TORNEO';
  const excluidasSet = useMemo(() => {
    if (excluidas instanceof Set) return excluidas;
    return new Set(excluidas);
  }, [excluidas]);
  const excluidasKey = useMemo(
    () => [...excluidasSet].sort().join('|'),
    [excluidasSet]
  );

  return useMemo(
    () => clavesIngresoModulo(excluidasSet, { modulo }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [excluidasKey, version, modulo]
  );
}

/** Curso de verano: presets del curso ∪ claves API nuevas. */
export function useConceptosPagoCursoVerano(
  seed: ConceptoCursoVeranoPreset[],
  sedeId?: string
): ConceptoCursoVeranoPreset[] {
  const version = useCatalogoIngresoVersion();

  useEffect(() => {
    if (!sedeId) return;
    void ApiService.getClavesIngreso(true, sedeId).catch(() => {
      /* sin catálogo de la sede */
    });
  }, [sedeId]);
  const seedKey = seed.map((s) => `${s.id}:${s.clave ?? ''}:${s.montoSugerido ?? ''}`).join('|');

  return useMemo(
    () => conceptosCursoVeranoConExtras(seed),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seedKey, version]
  );
}
