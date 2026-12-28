/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ApiCajaFinalSede {
  sedeId: string;
  sedeNombre: string;
  cajaMesPasado: number;
  ventasMesActual: number;
  aportacionesMesActual: number;
  gastosMesActual: number;
  cajaFinal: number;
}

export interface ApiCajaFinalTotales {
  cajaMesPasado: number;
  ventasMesActual: number;
  aportacionesMesActual: number;
  gastosMesActual: number;
  cajaFinal: number;
}

export interface ApiCajaFinalResponse {
  fechaConsulta: string;
  mesActual: string;
  mesAnterior: string;
  cierreMesAnterior: string;
  periodoMesActual: { desde: string; hasta: string };
  sedes: ApiCajaFinalSede[];
  totales: ApiCajaFinalTotales;
}

export interface CajaFinalInforme {
  fechaConsulta: string;
  mesActual: string;
  mesAnterior: string;
  periodoMesActual: { desde: string; hasta: string };
  sede: ApiCajaFinalSede | null;
  totales: ApiCajaFinalTotales;
}

export function mapCajaFinalResponse(
  data: ApiCajaFinalResponse,
  sedeId?: string
): CajaFinalInforme {
  const sede = sedeId
    ? data.sedes.find((s) => s.sedeId === sedeId) ?? data.sedes[0] ?? null
    : data.sedes[0] ?? null;

  const totales = sede
    ? {
        cajaMesPasado: sede.cajaMesPasado,
        ventasMesActual: sede.ventasMesActual,
        aportacionesMesActual: sede.aportacionesMesActual,
        gastosMesActual: sede.gastosMesActual,
        cajaFinal: sede.cajaFinal,
      }
    : data.totales;

  return {
    fechaConsulta: data.fechaConsulta,
    mesActual: data.mesActual,
    mesAnterior: data.mesAnterior,
    periodoMesActual: data.periodoMesActual,
    sede,
    totales,
  };
}

export type ModuloCorteDiario = 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO' | 'RENTA_CANCHA';
export type OrigenCorteDiario = 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA' | 'TODOS';
export type OrigenLineaCorte = 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA' | 'OTRO';
export type TipoLineaCorte =
  | 'INGRESO'
  | 'EGRESO'
  | 'CANCELACION_INGRESO'
  | 'CANCELACION_EGRESO';

export interface ApiCorteDiarioLinea {
  id: string;
  fecha: string;
  hora: string | null;
  tipo: TipoLineaCorte;
  origen: OrigenLineaCorte;
  concepto: string;
  monto: number;
  metodoPago: 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA';
  folio: string | null;
  persona: string | null;
  detalle: string | null;
  registradoPor: string | null;
  cobradoPorId?: string | null;
  cobradoPor?: string | null;
  cancelado?: boolean;
  motivoCancelacion?: string | null;
}

export interface ApiCorteDiarioTotales {
  efectivo: number;
  transferencia: number;
  tarjeta: number;
  total: number;
  cantidad: number;
}

export interface ApiCorteDiarioResponse {
  fecha: string;
  fechaDesde?: string;
  fechaHasta?: string;
  sedeId: string;
  sedeNombre: string;
  origen: OrigenCorteDiario;
  modulos?: ModuloCorteDiario[];
  totales: ApiCorteDiarioTotales;
  totalesEgresos?: ApiCorteDiarioTotales;
  neto?: number;
  movimientos: ApiCorteDiarioLinea[];
  cancelacionesPendientes?: number;
  corteBloqueado?: boolean;
  mensajeBloqueo?: string;
}

export type CorteDiarioInforme = {
  fecha: string;
  fechaDesde: string;
  fechaHasta: string;
  sedeId: string;
  sedeNombre: string;
  origen: OrigenCorteDiario;
  modulos: ModuloCorteDiario[];
  totales: ApiCorteDiarioTotales;
  totalesEgresos: ApiCorteDiarioTotales;
  neto: number;
  movimientos: ApiCorteDiarioLinea[];
  cancelacionesPendientes: number;
  corteBloqueado: boolean;
  mensajeBloqueo?: string;
};

function mapTotalesMetodo(raw?: ApiCorteDiarioTotales | null): ApiCorteDiarioTotales {
  return {
    efectivo: Number(raw?.efectivo) || 0,
    transferencia: Number(raw?.transferencia) || 0,
    tarjeta: Number(raw?.tarjeta) || 0,
    total: Number(raw?.total) || 0,
    cantidad: Number(raw?.cantidad) || 0,
  };
}

export function mapCorteDiarioResponse(data: ApiCorteDiarioResponse): CorteDiarioInforme {
  const totales = mapTotalesMetodo(data.totales);
  const totalesEgresos = mapTotalesMetodo(data.totalesEgresos);
  const neto =
    data.neto != null
      ? Number(data.neto) || 0
      : Math.round((totales.total - totalesEgresos.total) * 100) / 100;

  const fechaDesde = data.fechaDesde ?? data.fecha;
  const fechaHasta = data.fechaHasta ?? data.fecha;

  return {
    fecha: data.fecha,
    fechaDesde,
    fechaHasta,
    sedeId: data.sedeId,
    sedeNombre: data.sedeNombre,
    origen: data.origen,
    modulos: Array.isArray(data.modulos) && data.modulos.length
      ? data.modulos
      : data.origen === 'ACADEMIA'
        ? ['ACADEMIA']
        : data.origen === 'CURSO_VERANO'
          ? ['CURSO_VERANO']
          : data.origen === 'TORNEO'
            ? ['TORNEO']
            : data.origen === 'RENTA_CANCHA'
              ? ['RENTA_CANCHA']
              : ['ACADEMIA', 'CURSO_VERANO'],
    totales,
    totalesEgresos,
    neto,
    movimientos: (data.movimientos || []).map((m) => {
      const tipoRaw = String(m.tipo || '').toUpperCase();
      const tipo: TipoLineaCorte =
        tipoRaw === 'EGRESO'
          ? 'EGRESO'
          : tipoRaw === 'CANCELACION_INGRESO'
            ? 'CANCELACION_INGRESO'
            : tipoRaw === 'CANCELACION_EGRESO'
              ? 'CANCELACION_EGRESO'
              : 'INGRESO';
      return {
        ...m,
        tipo,
        monto: Number(m.monto) || 0,
        cancelado: Boolean(m.cancelado) || tipo.startsWith('CANCELACION_'),
        motivoCancelacion: m.motivoCancelacion != null ? String(m.motivoCancelacion) : null,
      };
    }),
    cancelacionesPendientes: Number(data.cancelacionesPendientes) || 0,
    corteBloqueado: Boolean(data.corteBloqueado),
    ...(data.mensajeBloqueo ? { mensajeBloqueo: String(data.mensajeBloqueo) } : {}),
  };
}
