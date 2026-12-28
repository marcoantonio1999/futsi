/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function unwrap(raw: unknown): unknown {
  const o = asRecord(raw);
  if (o && o.data != null) return o.data;
  return raw;
}

export type EstadoDeudaCobro = 'PENDIENTE' | 'ABIERTO' | 'CUBIERTO' | 'CANCELADO';
export type OrigenDeudaCobro = 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO';

export interface DeudaCobro {
  id: string;
  folio: string;
  origen: OrigenDeudaCobro;
  sedeId?: string;
  alumnoId?: string | null;
  inscripcionCursoVeranoId?: string | null;
  cursoVeranoId?: string | null;
  equipoTorneoId?: string | null;
  conceptoTexto?: string | null;
  concepto?: string | null;
  mesAplicado?: string | null;
  conceptoAcademia?: string | null;
  montoBruto: number;
  montoDescuento: number;
  montoNeto: number;
  montoPagado: number;
  montoPendiente: number;
  pendiente: number;
  estado: EstadoDeudaCobro;
  motivoDescuento?: string | null;
}

export function parseDeudaCobro(raw: unknown): DeudaCobro | null {
  const o = asRecord(unwrap(raw));
  if (!o || o.id == null) return null;

  const estadoRaw = String(o.estado ?? 'PENDIENTE').toUpperCase();
  const estado: EstadoDeudaCobro =
    estadoRaw === 'CUBIERTO'
      ? 'CUBIERTO'
      : estadoRaw === 'CANCELADO'
        ? 'CANCELADO'
        : estadoRaw === 'ABIERTO'
          ? 'ABIERTO'
          : estadoRaw === 'PENDIENTE'
            ? 'PENDIENTE'
            : 'ABIERTO';

  const montoBruto = num(o.montoBruto);
  const montoDescuento = num(o.montoDescuento);
  const montoNeto = num(o.montoNeto ?? Math.max(0, montoBruto - montoDescuento));
  const montoPagado = num(o.montoPagado);
  const pendiente = num(o.montoPendiente ?? o.pendiente ?? Math.max(0, montoNeto - montoPagado));
  const origenRaw = String(o.origen ?? 'ACADEMIA').toUpperCase();

  return {
    id: String(o.id),
    folio: String(o.folio ?? ''),
    origen:
      origenRaw === 'TORNEO'
        ? 'TORNEO'
        : origenRaw === 'CURSO_VERANO'
          ? 'CURSO_VERANO'
          : 'ACADEMIA',
    sedeId: o.sedeId != null ? String(o.sedeId) : undefined,
    alumnoId: o.alumnoId != null ? String(o.alumnoId) : null,
    inscripcionCursoVeranoId:
      o.inscripcionCursoVeranoId != null ? String(o.inscripcionCursoVeranoId) : null,
    cursoVeranoId: o.cursoVeranoId != null ? String(o.cursoVeranoId) : null,
    equipoTorneoId: o.equipoTorneoId != null ? String(o.equipoTorneoId) : null,
    conceptoTexto: o.conceptoTexto != null ? String(o.conceptoTexto) : null,
    concepto: o.concepto != null ? String(o.concepto) : null,
    mesAplicado: o.mesAplicado != null ? String(o.mesAplicado) : null,
    conceptoAcademia:
      o.conceptoAcademia != null ? String(o.conceptoAcademia) : null,
    montoBruto,
    montoDescuento,
    montoNeto,
    montoPagado,
    montoPendiente: pendiente,
    pendiente,
    estado,
    motivoDescuento: o.motivoDescuento != null ? String(o.motivoDescuento) : null,
  };
}

/** GrupoCobro de mensualidad: ya entra en el bloque de mensualidades del resumen. */
export function esDeudaGrupoMensualidadEnAdeudos(deuda: DeudaCobro): boolean {
  if (deuda.conceptoAcademia === 'MENSUALIDAD') return true;
  const texto = (deuda.conceptoTexto ?? deuda.concepto ?? '').trim().toLowerCase();
  return texto.startsWith('mensualidad') || texto.includes('mensualidades');
}

/**
 * Deudas de "otros conceptos" para resumen/ticket:
 * una fila por GrupoCobro real (id), sin mensualidades ni previews.
 */
export function deduplicarDeudasGrupoResumen(deudas: DeudaCobro[]): DeudaCobro[] {
  const mapa = new Map<string, DeudaCobro>();
  for (const d of deudas) {
    if (!deudaCobroCobrable(d)) continue;
    if (d.id.startsWith('preview-') || d.id.startsWith('grupo-resumen:')) continue;
    if (esDeudaGrupoMensualidadEnAdeudos(d)) continue;
    mapa.set(d.id, d);
  }
  return [...mapa.values()];
}

/** Deuda GrupoCobro vigente: activa (PENDIENTE/ABIERTO) con saldo; excluye CANCELADO y CUBIERTO.
 * También admite deuda 100 % cubierta por descuento pendiente de confirmar en el adeudo.
 */
export function deudaCobroCobrable(deuda: DeudaCobro | null | undefined): boolean {
  if (!deuda) return false;
  if (deuda.estado === 'CANCELADO' || deuda.estado === 'CUBIERTO') return false;
  if (deuda.estado !== 'PENDIENTE' && deuda.estado !== 'ABIERTO') return false;
  if (deuda.pendiente > 0.009) return true;
  return (
    Math.max(0, Number(deuda.montoDescuento) || 0) > 0.009 &&
    Math.max(0, Number(deuda.montoPagado) || 0) <= 0.009
  );
}

/** Reconstruye la deuda del grupo a partir de la nota emitida tras un abono. */
export function deudaCobroDesdeNotaGrupo(nota: {
  grupoCobroId?: string | null;
  grupoCobroFolio?: string | null;
  grupoCobroEstado?: string | null;
  sedeId?: string;
  alumnoId?: string | null;
  concepto?: string;
  montoBruto?: number;
  montoDescuento?: number;
  montoNeto?: number;
  esteAbono?: number;
  pagadoAcumulado?: number;
  pendiente?: number;
}): DeudaCobro | null {
  const id = nota.grupoCobroId?.trim();
  if (!id) return null;

  const estadoGrupoRaw = nota.grupoCobroEstado?.trim().toUpperCase();
  if (estadoGrupoRaw === 'CANCELADO' || estadoGrupoRaw === 'CUBIERTO') return null;

  const montoBruto = num(nota.montoBruto);
  const montoDescuento = num(nota.montoDescuento);
  const montoNeto = num(nota.montoNeto ?? Math.max(0, montoBruto - montoDescuento));
  const pendienteExplicito =
    nota.pendiente != null && Number.isFinite(nota.pendiente)
      ? Math.max(0, num(nota.pendiente))
      : null;
  const montoPagado =
    nota.pagadoAcumulado != null && Number.isFinite(nota.pagadoAcumulado)
      ? Math.max(0, num(nota.pagadoAcumulado))
      : pendienteExplicito != null
        ? Math.max(0, montoNeto - pendienteExplicito)
        : Math.max(0, num(nota.esteAbono));
  const pendiente =
    pendienteExplicito != null
      ? pendienteExplicito
      : Math.max(0, Math.round((montoNeto - montoPagado) * 100) / 100);
  const estado: EstadoDeudaCobro =
    estadoGrupoRaw === 'PENDIENTE' || estadoGrupoRaw === 'ABIERTO'
      ? estadoGrupoRaw
      : pendiente <= 0.009
        ? 'CUBIERTO'
        : montoPagado > 0.009
          ? 'ABIERTO'
          : 'PENDIENTE';

  const deuda: DeudaCobro = {
    id,
    folio: nota.grupoCobroFolio?.trim() ?? '',
    origen: 'ACADEMIA',
    sedeId: nota.sedeId,
    alumnoId: nota.alumnoId ?? null,
    conceptoTexto: nota.concepto?.trim() || null,
    concepto: nota.concepto?.trim() || null,
    montoBruto,
    montoDescuento,
    montoNeto,
    montoPagado,
    montoPendiente: pendiente,
    pendiente,
    estado,
  };
  return deudaCobroCobrable(deuda) ? deuda : null;
}

export function parseDeudaCobroList(raw: unknown): DeudaCobro[] {
  const o = asRecord(unwrap(raw));
  const rows = Array.isArray(o?.data) ? o!.data : Array.isArray(raw) ? raw : [];
  return rows.map(parseDeudaCobro).filter((d): d is DeudaCobro => d != null);
}

/** Mismo concepto de academia (uniformes, inscripción…). */
export function deudaCoincideConcepto(
  deuda: DeudaCobro,
  payload: { conceptoAcademia?: string | null; conceptoTexto?: string | null }
): boolean {
  const conceptoPayload = (payload.conceptoAcademia ?? '').trim().toUpperCase();
  const conceptoDeuda = (deuda.conceptoAcademia ?? '').trim().toUpperCase();
  if (conceptoPayload && conceptoDeuda && conceptoPayload === conceptoDeuda) {
    return true;
  }
  const ct = (payload.conceptoTexto ?? '').trim().toLowerCase();
  const dc = (deuda.conceptoTexto ?? deuda.concepto ?? '').trim().toLowerCase();
  if (ct !== '' && dc !== '') {
    if (ct === dc) return true;
    if (dc.includes(ct) || ct.includes(dc)) return true;
  }
  return false;
}

/** Deuda GrupoCobro abierta ya registrada para el concepto del formulario. */
export function deudaExistenteParaPayload(
  deudas: DeudaCobro[],
  payload: { conceptoAcademia?: string | null; conceptoTexto?: string | null }
): DeudaCobro | null {
  return deudas.filter(deudaCobroCobrable).find((d) => deudaCoincideConcepto(d, payload)) ?? null;
}

/** Deudas de grupo listas para abonar (una por GrupoCobro; prioridad opcional). */
export function deudasGrupoParaCobro(
  deudas: DeudaCobro[],
  prioridadId?: string | null
): DeudaCobro[] {
  const lista = deduplicarDeudasGrupoResumen(deudas).filter(deudaCobroCobrable);
  if (!prioridadId) return lista;
  return [...lista].sort((a, b) => {
    if (a.id === prioridadId) return -1;
    if (b.id === prioridadId) return 1;
    return 0;
  });
}

/** Compara deuda persistida con lo configurado en el formulario (paso 1). */
export function deudaCoincidePayload(
  deuda: DeudaCobro,
  payload: {
    montoBruto: number;
    montoDescuento?: number;
    conceptoTexto?: string;
    mesAplicado?: string;
  }
): boolean {
  if (Math.abs(deuda.montoBruto - payload.montoBruto) > 0.01) return false;
  if (Math.abs(deuda.montoDescuento - (payload.montoDescuento ?? 0)) > 0.01) return false;
  const ct = (payload.conceptoTexto ?? '').trim();
  const dc = (deuda.conceptoTexto ?? deuda.concepto ?? '').trim();
  if (ct && dc && ct !== dc) return false;
  if (
    payload.mesAplicado &&
    deuda.mesAplicado &&
    payload.mesAplicado !== deuda.mesAplicado
  ) {
    return false;
  }
  return true;
}

/** Deuda por concepto aún no guardada (uniformes, inscripción…) para el desglose. */
export function deudaPreviewDesdePayload(
  payload: {
    sedeId?: string;
    alumnoId?: string;
    montoBruto: number;
    montoDescuento?: number;
    conceptoTexto: string;
    conceptoAcademia?: string | null;
    mesAplicado?: string;
  },
  deudaGuardada?: DeudaCobro | null
): DeudaCobro | null {
  if (deudaGuardada && deudaCobroCobrable(deudaGuardada)) return null;
  if (payload.conceptoAcademia === 'MENSUALIDAD' && payload.mesAplicado) return null;

  const montoBruto = num(payload.montoBruto);
  const montoDescuento = num(payload.montoDescuento);
  const montoNeto = Math.max(0, montoBruto - montoDescuento);
  if (montoNeto <= 0.009) return null;

  const concepto = payload.conceptoTexto.trim() || 'Deuda';
  return {
    id: `preview-${payload.conceptoAcademia ?? 'OTRO'}-${concepto}`,
    folio: '',
    origen: 'ACADEMIA',
    sedeId: payload.sedeId,
    alumnoId: payload.alumnoId ?? null,
    conceptoTexto: concepto,
    concepto,
    montoBruto,
    montoDescuento,
    montoNeto,
    montoPagado: 0,
    montoPendiente: montoNeto,
    pendiente: montoNeto,
    estado: 'PENDIENTE',
  };
}
