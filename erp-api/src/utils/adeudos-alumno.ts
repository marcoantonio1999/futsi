/** Cálculo de adeudos mensuales por alumno (mensualidades no cubiertas). */

export type MovimientoAdeudo = {
  fecha: Date | string;
  tipo: string;
  monto: number;
  /**
   * Mes de adeudo dirigido (YYYY-MM). Si viene, el monto se aplica primero a
   * ese mes; el excedente (solo mensualidad) va a la bolsa en cascada.
   */
  mesAplicado?: string | null;
  /** Concepto del pago (Pago.concepto) o inferido del movimiento. */
  conceptoPago?: ConceptoPagoAdeudo | null;
  /** Texto libre del movimiento (fallback). */
  conceptoTexto?: string | null;
};

export type ConceptoPagoAdeudo =
  | 'MENSUALIDAD'
  | 'INSCRIPCION'
  | 'UNIFORME'
  | 'SANCION'
  | 'OTRO';

export type JustificacionAdeudoRow = {
  mes: string;
  razon: string;
  justificadoPor: string;
  justificadoPorId?: string;
  justificadoPorEmail?: string;
  justificadoPorRol?: string;
  justificadoEn: Date | string;
};

export type AdeudoMensualCalculado = {
  mes: string;
  mesLabel: string;
  montoAPagar: number;
  montoPagado: number;
  montoAdeudado: number;
  montoExigible: number;
  estado: 'pagado' | 'adeudo' | 'justificado' | 'parcial';
  justificacion?: {
    razon: string;
    justificadoPor: string;
    justificadoPorId?: string;
    justificadoPorEmail?: string;
    justificadoPorRol?: string;
    justificadoEn: string;
  };
  /** Descuento de JustificacionPago (comentarios y monto), aunque no sea 100%. */
  justificacionDescuento?: {
    tipo: string;
    comentarios: string;
    porcentajeDescuento: number;
    monto: number;
    justificadoPor: string;
    justificadoEn: string;
  };
};

export type ResumenAdeudosCalculado = {
  tarifaMensual: number;
  meses: AdeudoMensualCalculado[];
  totalAdeudoPendiente: number;
  totalMesesConAdeudo: number;
  mesDesde: string;
  mesHasta: string;
  /** Crédito mensual sin mes asignado (anticipo / excedente en cascada). */
  saldoAFavor: number;
  /** Pagos aplicados a meses posteriores al mes de referencia. */
  anticipos: Array<{
    mes: string;
    mesLabel: string;
    monto: number;
    completo: boolean;
  }>;
  /** Temporada activa que acota el calendario (si existe). */
  temporada?: {
    id: string;
    nombre: string;
    fechaInicio: string;
    fechaFin: string;
    mesDesde: string;
    mesHasta: string;
  } | null;
  /** Justificación operativa del alumno en el mes actual (habilita “Justificar pago”). */
  justificacionAlumno?: 'NO_APLICA' | 'PERMISO' | 'LESION' | 'INGRESO_TARDIO';
};

const MESES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export function isoMes(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function labelMes(mes: string): string {
  const [y, m] = mes.split('-');
  const idx = Number(m) - 1;
  return `${MESES_ES[idx] ?? mes} ${y}`;
}

export function iterMeses(desde: string, hasta: string): string[] {
  const [y0, m0] = desde.split('-').map(Number) as [number, number];
  const [y1, m1] = hasta.split('-').map(Number) as [number, number];
  const out: string[] = [];
  let y = y0;
  let m = m0;
  while (y < y1 || (y === y1 && m <= m1)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function mesAnterior(mes: string, cantidad = 1): string {
  const [y, m] = mes.split('-').map(Number) as [number, number];
  let ny = y;
  let nm = m - cantidad;
  while (nm < 1) {
    nm += 12;
    ny -= 1;
  }
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

export function mesSiguiente(mes: string, cantidad = 1): string {
  const [y, m] = mes.split('-').map(Number) as [number, number];
  let ny = y;
  let nm = m + cantidad;
  while (nm > 12) {
    nm -= 12;
    ny += 1;
  }
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

/** Día (CDMX) desde el cual un alta cobra el mes siguiente. */
export const DIA_ALTA_COBRO_MES_SIGUIENTE = 25;

function fechaPartesMexico(date: Date): { mes: string; dia: number } {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return { mes: iso.slice(0, 7), dia: Number(iso.slice(8, 10)) };
}

/**
 * Primer mes cobrable según fecha de alta.
 * Del día 25 en adelante (CDMX) → mes siguiente.
 */
export function mesDesdeCobrableAlta(
  createdAt: Date,
  diaCorte = DIA_ALTA_COBRO_MES_SIGUIENTE
): string {
  const { mes, dia } = fechaPartesMexico(createdAt);
  return dia >= diaCorte ? mesSiguiente(mes) : mes;
}

function fechaIso(value: Date | string): string {
  if (typeof value === 'string') return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function esPago(tipo: string): boolean {
  const t = tipo.toLowerCase();
  return t === 'pago' || t === 'ingreso' || t === 'mensualidad' || t === 'inscripcion';
}

function esDescuento(tipo: string): boolean {
  return tipo.toLowerCase() === 'descuento';
}

const MESES_NOMBRE: Record<string, string> = {
  enero: '01',
  febrero: '02',
  marzo: '03',
  abril: '04',
  mayo: '05',
  junio: '06',
  julio: '07',
  agosto: '08',
  septiembre: '09',
  octubre: '10',
  noviembre: '11',
  diciembre: '12',
};

function textoConceptoPlano(texto: string | null | undefined): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
}

/** Mes nombrado en el concepto («Abono Octubre 2026» → 2026-10). */
export function mesDesdeTextoConcepto(texto: string | null | undefined): string | null {
  const plano = textoConceptoPlano(texto);
  const match = plano.match(
    /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(20\d{2})\b/
  );
  const nombre = match?.[1];
  const year = match?.[2];
  if (!nombre || !year) return null;
  const mm = MESES_NOMBRE[nombre];
  return mm ? `${year}-${mm}` : null;
}

function esConceptoMensualidadLibre(texto: string): boolean {
  if (texto === 'otro concepto de pago' || texto.startsWith('otro concepto de pago ')) return true;
  return /^(abono|mensualidad|anticipo|mensualidades)\b/.test(texto);
}

/** Tarifas operativas / etiquetas de cobro mensual registradas como OTRO. */
function esConceptoMensualidadOperativa(texto: string): boolean {
  if (!texto) return false;
  if (texto.includes('medio electronico socio')) return true;
  if (texto.includes('cat 2021') || /\bcat\s*2021\b/.test(texto)) return true;
  if (texto.includes('menores cat')) return true;
  return Object.prototype.hasOwnProperty.call(MESES_NOMBRE, texto);
}

function mesDesdeNombreMesSolo(
  texto: string | null | undefined,
  fecha: Date | string
): string | null {
  const plano = textoConceptoPlano(texto);
  const mm = MESES_NOMBRE[plano];
  if (!mm) return null;
  const year = fechaIso(fecha).slice(0, 4);
  return `${year}-${mm}`;
}

/**
 * Abonos y «Otro concepto de pago» son mensualidad.
 * Si el texto nombra un mes y el pago no trae mesAplicado, se dirige a ese mes.
 */
export function normalizarMovimientoParaAdeudo(mov: MovimientoAdeudo): MovimientoAdeudo {
  const plano = textoConceptoPlano(mov.conceptoTexto);
  const libre = esConceptoMensualidadLibre(plano);
  const operativa = esConceptoMensualidadOperativa(plano);
  if (!libre && !operativa) return mov;

  const mesInferido =
    mesDesdeTextoConcepto(mov.conceptoTexto) ||
    (operativa ? mesDesdeNombreMesSolo(mov.conceptoTexto, mov.fecha) : null);
  const mesActual = mov.mesAplicado?.trim();
  const mesAplicado =
    mesActual && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesActual) ? mesActual : mesInferido;

  return {
    ...mov,
    conceptoPago: 'MENSUALIDAD',
    ...(mesAplicado ? { mesAplicado } : { mesAplicado: null }),
  };
}

export function normalizarConceptoPagoTexto(texto: string): ConceptoPagoAdeudo {
  const plano = textoConceptoPlano(texto);
  if (
    esConceptoMensualidadLibre(plano) ||
    esConceptoMensualidadOperativa(plano) ||
    plano.includes('mensualidad')
  ) {
    return 'MENSUALIDAD';
  }
  const normalizado = texto.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
  if (normalizado.includes('INSCRIPCION')) return 'INSCRIPCION';
  if (normalizado.includes('UNIFORME')) return 'UNIFORME';
  if (normalizado.includes('SANCION')) return 'SANCION';
  return 'OTRO';
}

function resolverConceptoPago(mov: MovimientoAdeudo): ConceptoPagoAdeudo | null {
  if (mov.conceptoPago) return mov.conceptoPago;
  const t = mov.tipo.toLowerCase();
  if (t === 'mensualidad') return 'MENSUALIDAD';
  if (t === 'inscripcion') return 'INSCRIPCION';
  if (mov.conceptoTexto?.trim()) return normalizarConceptoPagoTexto(mov.conceptoTexto);
  return null;
}

/** Solo mensualidades sin mes explícito entran a la bolsa de cascada. */
export function pagoEntraBolsaMensualidad(mov: MovimientoAdeudo): boolean {
  const mes = mov.mesAplicado?.trim();
  if (mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return false;
  return resolverConceptoPago(mov) === 'MENSUALIDAD';
}

function mesDirigidoValido(mov: MovimientoAdeudo): string | null {
  const mes = mov.mesAplicado?.trim();
  if (mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return mes;
  return null;
}

/**
 * Descuentos de tarifa operativa (Cat 2021/22, Hermanos, Pago efectivo, etc.):
 * se consideran recurrentes y bajan la obligación de los meses siguientes.
 */
export function esDescuentoCategoriaRecurrente(
  conceptoTexto: string | null | undefined,
  monto: number,
  tarifaMensual: number
): boolean {
  if (!(monto > 0.009) || !(tarifaMensual > 0.009)) return false;
  const c = (conceptoTexto || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  if (
    /cat\s*2021|cat\s*2022|hermanos|pago efectivo|bimestre/.test(c)
  ) {
    return true;
  }
  // Neto operativo conocido: descuento ≈ tarifa − neto.
  const netosOperativos = [1950, 2750, 2550];
  return netosOperativos.some((neto) => Math.abs(tarifaMensual - neto - monto) <= 0.02);
}

export function resumenMovimientosMesRaw(
  movimientos: MovimientoAdeudo[],
  mes: string
): { totalPagos: number; totalDescuentos: number } {
  let totalPagos = 0;
  let totalDescuentos = 0;
  for (const mov of movimientos) {
    if (esDescuento(mov.tipo)) {
      const mesDir =
        typeof mov.mesAplicado === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(mov.mesAplicado.trim())
          ? mov.mesAplicado.trim()
          : fechaIso(mov.fecha).slice(0, 7);
      if (mesDir !== mes) continue;
      totalDescuentos += Number(mov.monto);
      continue;
    }
    const f = fechaIso(mov.fecha);
    if (!f.startsWith(mes)) continue;
    if (esPago(mov.tipo)) totalPagos += Number(mov.monto);
  }
  return { totalPagos, totalDescuentos };
}

export function calcularAdeudosAlumno(params: {
  movimientos: MovimientoAdeudo[];
  tarifaMensual: number;
  mesDesde: string;
  mesHasta: string;
  justificaciones?: JustificacionAdeudoRow[];
  /** Descuentos por JustificacionPago (monto ya calculado). */
  descuentosJustificacionPago?: Array<{ mes: string; monto: number }>;
  /** Detalle para mostrar comentarios y descuento en cada mes. */
  justificacionesPagoDetalle?: Array<{
    mes: string;
    tipo: string;
    comentarios: string;
    porcentajeDescuento: number;
    monto: number;
    justificadoPor: string;
    justificadoEn: Date | string;
  }>;
  /** Mes de referencia (YYYY-MM). Por defecto el mes UTC actual. */
  mesActual?: string;
  /**
   * Tope para volcar excedente como anticipo de meses futuros (fin de temporada).
   * Si no se indica, se permiten hasta 12 meses adelante del mesActual.
   */
  mesHastaAnticipos?: string;
  /** Meses dentro de una baja: no generan mensualidad. La deuda anterior sigue. */
  mesesSinCargo?: string[];
}): ResumenAdeudosCalculado {
  const movimientos = params.movimientos.map(normalizarMovimientoParaAdeudo);
  const { tarifaMensual, mesDesde, mesHasta, justificaciones = [] } = params;
  const mesActual = params.mesActual ?? isoMes(new Date());
  const justMap = new Map(justificaciones.map((j) => [j.mes, j]));
  const justPagoMap = new Map(
    (params.justificacionesPagoDetalle ?? []).map((j) => [j.mes, j])
  );
  const mesesIter = iterMeses(mesDesde, mesHasta);
  const mesesSet = new Set(mesesIter);
  const sinCargo = new Set(params.mesesSinCargo ?? []);

  // 1) Pagos dirigidos (mesAplicado) vs bolsa en cascada (solo mensualidad sin mes).
  // 2) DESCUENTO por mesAplicado o fecha reduce la obligación del mes; exceso → bolsa.
  // 3) Uniforme, inscripción u otros conceptos sin mes NO afectan adeudo mensual.
  // 4) Descuentos de categoría (Cat/Hermanos/…) bajan la tarifa también en meses siguientes.
  let bolsaCascada = 0;
  /** Anticipos con mesAplicado fuera del rango calculado (p. ej. mes futuro). */
  let anticipoFueraRango = 0;
  const creditoDirigido = new Map<string, number>();
  const descuentoPorMes = new Map<string, number>();
  for (const d of params.descuentosJustificacionPago ?? []) {
    if (!(d.monto > 0) || !mesesSet.has(d.mes)) continue;
    descuentoPorMes.set(d.mes, (descuentoPorMes.get(d.mes) ?? 0) + d.monto);
  }
  let descuentoRecurrente = 0;
  let mesInicioDescuentoRecurrente: string | null = null;

  for (const mov of movimientos) {
    const monto = Number(mov.monto);
    if (!(monto > 0)) continue;

    if (esDescuento(mov.tipo)) {
      const mesDirigido =
        typeof mov.mesAplicado === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(mov.mesAplicado.trim())
          ? mov.mesAplicado.trim()
          : fechaIso(mov.fecha).slice(0, 7);
      if (!mesesSet.has(mesDirigido)) continue;
      descuentoPorMes.set(mesDirigido, (descuentoPorMes.get(mesDirigido) ?? 0) + monto);
      if (esDescuentoCategoriaRecurrente(mov.conceptoTexto, monto, tarifaMensual)) {
        const capped = Math.min(monto, tarifaMensual);
        if (capped >= descuentoRecurrente - 0.009) {
          descuentoRecurrente = capped;
          // Descuentos de categoría (Pago efectivo, Hermanos, Cat…) son tarifa
          // vigente: aplican en todo el rango calculado, no solo desde el mes
          // en que se registró el cobro (evita huecos de $ en meses previos).
          mesInicioDescuentoRecurrente = mesDesde;
        }
      }
      continue;
    }

    if (!esPago(mov.tipo)) continue;

    const mesDirigido = mesDirigidoValido(mov);

    if (mesDirigido) {
      if (!mesesSet.has(mesDirigido)) {
        anticipoFueraRango += monto;
        continue;
      }
      creditoDirigido.set(mesDirigido, (creditoDirigido.get(mesDirigido) ?? 0) + monto);
      continue;
    }

    if (!pagoEntraBolsaMensualidad(mov)) continue;

    const mesMov = fechaIso(mov.fecha).slice(0, 7);
    if (!mesesSet.has(mesMov)) continue;
    bolsaCascada += monto;
  }

  let restante = bolsaCascada + anticipoFueraRango;

  type PrepMes = {
    mes: string;
    montoAPagar: number;
    just: JustificacionAdeudoRow | undefined;
    pagadoDirigido: number;
  };

  const prep: PrepMes[] = mesesIter.map((mes) => {
    if (sinCargo.has(mes)) {
      const dirigido = creditoDirigido.get(mes) ?? 0;
      if (dirigido > 0) restante += dirigido;
      return { mes, montoAPagar: 0, just: undefined, pagadoDirigido: 0 };
    }
    let totalDescuentos = descuentoPorMes.get(mes) ?? 0;
    if (
      descuentoRecurrente > 0.009 &&
      mesInicioDescuentoRecurrente &&
      mes >= mesInicioDescuentoRecurrente
    ) {
      totalDescuentos = Math.max(totalDescuentos, descuentoRecurrente);
    }
    const descAlMes = Math.min(Math.max(0, totalDescuentos), tarifaMensual);
    const descExceso = Math.max(0, totalDescuentos - tarifaMensual);
    if (descExceso > 0) {
      restante += descExceso;
    }

    const montoAPagar = Math.max(0, tarifaMensual - descAlMes);
    const just = justMap.get(mes);
    let pagadoDirigido = 0;

    if (!just) {
      const dirigido = creditoDirigido.get(mes) ?? 0;
      pagadoDirigido = Math.min(dirigido, montoAPagar);
      const excesoDirigido = Math.max(0, dirigido - pagadoDirigido);
      if (excesoDirigido > 0) restante += excesoDirigido;
    }

    return { mes, montoAPagar, just, pagadoDirigido };
  });

  const meses = prep.map((p) => {
    const { mes, montoAPagar, just, pagadoDirigido } = p;

    // Los meses justificados no exigen pago ni consumen la bolsa.
    let montoPagado = just ? 0 : pagadoDirigido;
    if (!just) {
      const falta = Math.max(0, montoAPagar - montoPagado);
      const deCascada = Math.min(restante, falta);
      montoPagado += deCascada;
      restante -= deCascada;
    }

    const montoAdeudado = just ? 0 : Math.max(0, montoAPagar - montoPagado);

    let estado: AdeudoMensualCalculado['estado'] = 'pagado';
    if (just) {
      estado = 'justificado';
    } else if (montoAdeudado > 0 && montoPagado > 0) {
      estado = 'parcial';
    } else if (montoAdeudado > 0) {
      estado = 'adeudo';
    }

    const montoExigible = just ? 0 : montoAdeudado;

    const row: AdeudoMensualCalculado = {
      mes,
      mesLabel: labelMes(mes),
      montoAPagar,
      montoPagado,
      montoAdeudado,
      montoExigible,
      estado,
    };

    if (just) {
      row.justificacion = {
        razon: just.razon,
        justificadoPor: just.justificadoPor,
        justificadoEn: fechaIso(just.justificadoEn),
      };
      if (just.justificadoPorId) row.justificacion.justificadoPorId = just.justificadoPorId;
      if (just.justificadoPorEmail) row.justificacion.justificadoPorEmail = just.justificadoPorEmail;
      if (just.justificadoPorRol) row.justificacion.justificadoPorRol = just.justificadoPorRol;
    }

    const det = justPagoMap.get(mes);
    if (det && det.comentarios.trim()) {
      row.justificacionDescuento = {
        tipo: det.tipo,
        comentarios: det.comentarios,
        porcentajeDescuento: det.porcentajeDescuento,
        monto: Math.round(det.monto * 100) / 100,
        justificadoPor: det.justificadoPor,
        justificadoEn: fechaIso(det.justificadoEn),
      };
      if (!row.justificacion) {
        row.justificacion = {
          razon: det.comentarios,
          justificadoPor: det.justificadoPor,
          justificadoEn: fechaIso(det.justificadoEn),
        };
      }
    }

    return row;
  });

  // Pago mensual casi completo (tarifa operativa / neto de categoría): el
  // remanente frente a la tarifa de sede no debe dejar al alumno como deudor.
  for (const row of meses) {
    if (row.estado === 'justificado' || row.estado === 'pagado') continue;
    if (!(row.montoPagado >= 1500) || !(row.montoExigible > 0.009)) continue;
    const tope = Math.max(tarifaMensual, row.montoAPagar) * 0.26;
    if (row.montoExigible > tope + 0.009) continue;
    row.montoPagado = Math.round((row.montoPagado + row.montoExigible) * 100) / 100;
    row.montoAdeudado = 0;
    row.montoExigible = 0;
    row.estado = 'pagado';
  }

  // Excedente tras cubrir deudas del rango: abonar meses siguientes (anticipo),
  // no dejarlo como saldo a favor genérico si hay tarifa.
  const topeAnticipos =
    params.mesHastaAnticipos &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mesHastaAnticipos.trim())
      ? params.mesHastaAnticipos.trim()
      : mesSiguiente(mesActual, 12);
  if (restante > 0.009 && tarifaMensual > 0.009) {
    let cursor = mesSiguiente(mesHasta > mesActual ? mesHasta : mesActual);
    let guard = 0;
    while (restante > 0.009 && cursor <= topeAnticipos && guard < 18) {
      guard += 1;
      if (sinCargo.has(cursor)) {
        cursor = mesSiguiente(cursor);
        continue;
      }
      let totalDescuentos = descuentoPorMes.get(cursor) ?? 0;
      if (
        descuentoRecurrente > 0.009 &&
        mesInicioDescuentoRecurrente &&
        cursor >= mesInicioDescuentoRecurrente
      ) {
        totalDescuentos = Math.max(totalDescuentos, descuentoRecurrente);
      }
      const descAlMes = Math.min(Math.max(0, totalDescuentos), tarifaMensual);
      const montoAPagar = Math.max(0, tarifaMensual - descAlMes);
      if (montoAPagar <= 0.009) {
        cursor = mesSiguiente(cursor);
        continue;
      }
      const aplicado = Math.min(restante, montoAPagar);
      const completo = aplicado >= montoAPagar - 0.009;
      meses.push({
        mes: cursor,
        mesLabel: labelMes(cursor),
        montoAPagar,
        montoPagado: Math.round(aplicado * 100) / 100,
        montoAdeudado: Math.max(0, Math.round((montoAPagar - aplicado) * 100) / 100),
        montoExigible: Math.max(0, Math.round((montoAPagar - aplicado) * 100) / 100),
        estado: completo ? 'pagado' : 'parcial',
      });
      restante = Math.round((restante - aplicado) * 100) / 100;
      cursor = mesSiguiente(cursor);
    }
  }

  const pendientes = meses.filter((m) => m.montoExigible > 0);
  const anticipos = meses
    .filter(
      (m) =>
        m.mes > mesActual &&
        m.montoPagado > 0.009 &&
        m.estado !== 'justificado'
    )
    .map((m) => ({
      mes: m.mes,
      mesLabel: `Anticipo ${m.mesLabel}`,
      monto: Math.round(m.montoPagado * 100) / 100,
      completo: m.estado === 'pagado',
    }));

  const mesHastaEfectivo =
    meses.length > 0 ? meses.reduce((max, m) => (m.mes > max ? m.mes : max), mesHasta) : mesHasta;

  return {
    tarifaMensual,
    meses,
    totalAdeudoPendiente: pendientes.reduce((acc, m) => acc + m.montoExigible, 0),
    totalMesesConAdeudo: pendientes.length,
    mesDesde,
    mesHasta: mesHastaEfectivo,
    /** Solo lo que no pudo asignarse a ningún mes (sin tarifa o fuera de temporada). */
    saldoAFavor: Math.max(0, Math.round(restante * 100) / 100),
    anticipos,
  };
}
