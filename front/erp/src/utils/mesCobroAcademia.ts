/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Reglas de mes a cobrar en academia (alta / cobro dirigido).
 * Desde el día 25 (CDMX), un alumno nuevo se cobra al mes siguiente.
 */

/** Día del mes (inclusive) a partir del cual el alta cobra el mes siguiente. */
export const DIA_ALTA_COBRO_MES_SIGUIENTE = 25;

export function mesSiguienteCobro(mes: string): string {
  const [y, m] = mes.split('-').map(Number) as [number, number];
  if (m >= 12) return `${y + 1}-01`;
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

/** Lista inclusiva de meses ISO `YYYY-MM` entre dos cotas (máx. 36). */
export function listarMesesDesdeHasta(mesDesde: string, mesHasta: string): string[] {
  if (!mesDesde || !mesHasta || mesDesde > mesHasta) return [];
  const out: string[] = [];
  let mes = mesDesde.slice(0, 7);
  const hasta = mesHasta.slice(0, 7);
  for (let i = 0; i < 36 && mes <= hasta; i += 1) {
    out.push(mes);
    mes = mesSiguienteCobro(mes);
  }
  return out;
}

/** Fecha local YYYY-MM-DD (zona del navegador). */
export function hoyLocalISO(date = new Date()): string {
  const tz = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - tz).toISOString().slice(0, 10);
}

export function isoMesLocal(date = new Date()): string {
  return hoyLocalISO(date).slice(0, 7);
}

/** Meses posteriores al mes calendario actual = anticipo (no adeudo). */
export function esMesAnticipoAcademia(mes: string, mesActual = isoMesLocal()): boolean {
  return Boolean(mes) && mes > mesActual;
}

export function conceptoCoberturaMesAcademia(opts: {
  mes: string;
  completo: boolean;
  labelMes: (mes: string) => string;
  mesActual?: string;
}): { concepto: string; anticipo: boolean } {
  const anticipo = esMesAnticipoAcademia(opts.mes, opts.mesActual ?? isoMesLocal());
  if (anticipo) {
    return {
      anticipo: true,
      concepto: opts.completo
        ? `Anticipo ${opts.labelMes(opts.mes)}`
        : `Anticipo ${opts.labelMes(opts.mes)} · parcial`,
    };
  }
  return {
    anticipo: false,
    concepto: opts.completo
      ? `Mensualidad ${opts.labelMes(opts.mes)}`
      : `Abono ${opts.labelMes(opts.mes)}`,
  };
}

export function esFinDeMesParaAlta(
  date = new Date(),
  diaCorte = DIA_ALTA_COBRO_MES_SIGUIENTE
): boolean {
  return Number(hoyLocalISO(date).slice(8, 10)) >= diaCorte;
}

/** Mes que debe cobrarse por defecto al registrar un alumno nuevo. */
export function mesCobroDefaultNuevoAlumno(date = new Date()): string {
  const actual = isoMesLocal(date);
  return esFinDeMesParaAlta(date) ? mesSiguienteCobro(actual) : actual;
}

export type LineaCoberturaMensualidad = {
  mes: string;
  montoNecesario: number;
  montoAplicado: number;
  completo: boolean;
};

export type PreviewCoberturaMensualidades = {
  lineas: LineaCoberturaMensualidad[];
  /** Meses cubiertos al 100 %. */
  mesesCompletos: number;
  /** Hay abono parcial al último mes listado. */
  tieneParcial: boolean;
  sobrante: number;
  /** Crédito total considerado (efectivo + descuento). */
  credito: number;
};

/**
 * Reparte un pago grande en mensualidades sucesivas (cascada).
 * Ej.: tarifa 2300, pago 10000 → 4 meses completos + $800 hacia el 5.º.
 */
export function previewCoberturaMensualidades(params: {
  credito: number;
  tarifa: number;
  mesInicio: string;
  /** Pendiente por mes (si no hay fila, se usa `tarifa`). */
  necesidades?: ReadonlyArray<{ mes: string; monto: number }>;
  maxMeses?: number;
  /** No repartir más allá de este mes (fin de temporada). */
  mesHastaMax?: string;
}): PreviewCoberturaMensualidades {
  const credito = Math.max(0, Math.round(params.credito * 100) / 100);
  const tarifa = Math.max(0, params.tarifa);
  const maxMeses = Math.min(36, Math.max(1, params.maxMeses ?? 18));
  const mesHastaMax = params.mesHastaMax?.slice(0, 7) || null;
  const needByMes = new Map(
    (params.necesidades ?? [])
      .filter((n) => n.mes && n.monto > 0)
      .map((n) => [n.mes, Math.round(n.monto * 100) / 100] as const)
  );

  const lineas: LineaCoberturaMensualidad[] = [];
  let restante = credito;
  let mes = params.mesInicio;

  if (credito <= 0 || (tarifa <= 0 && needByMes.size === 0)) {
    return {
      lineas,
      mesesCompletos: 0,
      tieneParcial: false,
      sobrante: credito,
      credito,
    };
  }

  if (mesHastaMax && mes > mesHastaMax) {
    return {
      lineas,
      mesesCompletos: 0,
      tieneParcial: false,
      sobrante: credito,
      credito,
    };
  }

  for (let i = 0; i < maxMeses && restante > 0.009; i += 1) {
    if (mesHastaMax && mes > mesHastaMax) break;
    const necesario =
      needByMes.get(mes) ??
      (tarifa > 0 ? tarifa : 0);
    if (necesario <= 0.009) {
      mes = mesSiguienteCobro(mes);
      continue;
    }
    const aplicado = Math.min(restante, necesario);
    const completo = aplicado >= necesario - 0.009;
    lineas.push({
      mes,
      montoNecesario: necesario,
      montoAplicado: Math.round(aplicado * 100) / 100,
      completo,
    });
    restante = Math.round((restante - aplicado) * 100) / 100;
    mes = mesSiguienteCobro(mes);
  }

  const mesesCompletos = lineas.filter((l) => l.completo).length;
  const tieneParcial = lineas.some((l) => !l.completo && l.montoAplicado > 0.009);

  return {
    lineas,
    mesesCompletos,
    tieneParcial,
    sobrante: Math.max(0, restante),
    credito,
  };
}

/** Texto corto para cajero: «1 mes + 3 adelantados + $800 a favor…». */
export function textoResumenCoberturaMensualidades(
  preview: PreviewCoberturaMensualidades,
  labelMes: (mes: string) => string,
  formatMonto: (n: number) => string
): string | null {
  if (preview.credito <= 0 || preview.lineas.length === 0) return null;

  const { lineas, mesesCompletos, tieneParcial } = preview;
  const primero = lineas[0]!;
  const completos = lineas.filter((l) => l.completo);
  const parcial = lineas.find((l) => !l.completo && l.montoAplicado > 0.009);

  if (mesesCompletos === 0 && parcial) {
    return `Abono de ${formatMonto(parcial.montoAplicado)} a ${labelMes(parcial.mes)} (de ${formatMonto(parcial.montoNecesario)}).`;
  }

  const adelantados = Math.max(0, mesesCompletos - 1);
  let base: string;
  if (mesesCompletos === 1 && !tieneParcial) {
    base = `Cubre ${labelMes(primero.mes)} completo`;
  } else if (mesesCompletos === 1 && tieneParcial && parcial) {
    base = `Cubre ${labelMes(primero.mes)} y adelanta ${formatMonto(parcial.montoAplicado)} de ${labelMes(parcial.mes)}`;
  } else if (adelantados > 0) {
    const desde = completos[1]!;
    const hasta = completos[completos.length - 1]!;
    const rangoAdelanto =
      desde.mes === hasta.mes
        ? labelMes(desde.mes)
        : `${labelMes(desde.mes)}–${labelMes(hasta.mes)}`;
    base = `Cubre ${labelMes(primero.mes)} y adelanta ${adelantados} mes${adelantados === 1 ? '' : 'es'} (${rangoAdelanto})`;
    if (parcial) {
      base += `, más ${formatMonto(parcial.montoAplicado)} a favor de ${labelMes(parcial.mes)}`;
    }
  } else {
    base = `Cubre ${mesesCompletos} mensualidad${mesesCompletos === 1 ? '' : 'es'}`;
  }

  if (preview.sobrante > 0.009) {
    base += ` (queda ${formatMonto(preview.sobrante)} sin mes asignado en el horizonte)`;
  }

  return `${base}.`;
}

export type LineaCoberturaPago = {
  id: string;
  label: string;
  montoNecesario: number;
  montoAplicado: number;
  completo: boolean;
  tipo: 'concepto' | 'mensualidad' | 'anticipo';
};

export type PreviewCoberturaPago = {
  lineas: LineaCoberturaPago[];
  sobrante: number;
  credito: number;
};

/**
 * Cobertura del cobro academia.
 * Con `priorizarMes`: primero ese mes; el excedente va a otros meses y luego conceptos.
 * Sin él: conceptos abiertos primero, luego mensualidades (legado).
 */
export function previewCoberturaPagoAlumno(params: {
  credito: number;
  conceptos?: ReadonlyArray<{ id: string; label: string; monto: number }>;
  tarifa: number;
  mesInicio: string;
  necesidades?: ReadonlyArray<{ mes: string; monto: number }>;
  mesHastaMax?: string;
  labelMes: (mes: string) => string;
  mesActual?: string;
  /** Si false, no inventa meses futuros tras liquidar el adeudo. */
  permitirAnticipo?: boolean;
  /** Mes a cubrir primero (elegido o actual). El excedente sí se reparte. */
  priorizarMes?: string;
}): PreviewCoberturaPago {
  const credito = Math.max(0, Math.round(params.credito * 100) / 100);
  const mesActual = params.mesActual ?? isoMesLocal();
  const permitirAnticipo = params.permitirAnticipo !== false;
  const lineas: LineaCoberturaPago[] = [];
  let restante = credito;
  const mesPrioritario =
    typeof params.priorizarMes === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.priorizarMes)
      ? params.priorizarMes
      : null;

  const aplicarConceptos = () => {
    for (const c of params.conceptos ?? []) {
      if (restante <= 0.009) break;
      const necesario = Math.max(0, Math.round(Number(c.monto) * 100) / 100);
      if (necesario <= 0.009) continue;
      const aplicado = Math.min(restante, necesario);
      lineas.push({
        id: c.id,
        label: c.label.trim() || 'Concepto',
        montoNecesario: necesario,
        montoAplicado: Math.round(aplicado * 100) / 100,
        completo: aplicado >= necesario - 0.009,
        tipo: 'concepto',
      });
      restante = Math.round((restante - aplicado) * 100) / 100;
    }
  };

  const aplicarMensualidades = (mesInicio: string, necesidades: ReadonlyArray<{ mes: string; monto: number }> | undefined) => {
    if (
      restante <= 0.009 ||
      !(params.tarifa > 0 || (necesidades?.length ?? 0) > 0)
    ) {
      return;
    }
    const previewMes = previewCoberturaMensualidades({
      credito: restante,
      tarifa: permitirAnticipo ? params.tarifa : 0,
      mesInicio,
      necesidades,
      ...(params.mesHastaMax ? { mesHastaMax: params.mesHastaMax } : {}),
    });
    for (const pl of previewMes.lineas) {
      const anticipo = esMesAnticipoAcademia(pl.mes, mesActual);
      lineas.push({
        id: pl.mes,
        label: params.labelMes(pl.mes),
        montoNecesario: pl.montoNecesario,
        montoAplicado: pl.montoAplicado,
        completo: pl.completo,
        tipo: anticipo ? 'anticipo' : 'mensualidad',
      });
    }
    restante = previewMes.sobrante;
  };

  if (mesPrioritario) {
    const needPrior =
      params.necesidades?.find((n) => n.mes === mesPrioritario)?.monto ??
      (params.tarifa > 0 ? params.tarifa : 0);
    if (needPrior > 0.009 && restante > 0.009) {
      const aplicado = Math.min(restante, needPrior);
      const anticipo = esMesAnticipoAcademia(mesPrioritario, mesActual);
      lineas.push({
        id: mesPrioritario,
        label: params.labelMes(mesPrioritario),
        montoNecesario: needPrior,
        montoAplicado: Math.round(aplicado * 100) / 100,
        completo: aplicado >= needPrior - 0.009,
        tipo: anticipo ? 'anticipo' : 'mensualidad',
      });
      restante = Math.round((restante - aplicado) * 100) / 100;
    }
    if (restante > 0.009) {
      const restoNecesidades = [...(params.necesidades ?? [])]
        .filter((n) => n.mes !== mesPrioritario && n.monto > 0.009)
        .sort((a, b) => a.mes.localeCompare(b.mes));
      for (const n of restoNecesidades) {
        if (restante <= 0.009) break;
        const aplicado = Math.min(restante, n.monto);
        const anticipo = esMesAnticipoAcademia(n.mes, mesActual);
        lineas.push({
          id: n.mes,
          label: params.labelMes(n.mes),
          montoNecesario: n.monto,
          montoAplicado: Math.round(aplicado * 100) / 100,
          completo: aplicado >= n.monto - 0.009,
          tipo: anticipo ? 'anticipo' : 'mensualidad',
        });
        restante = Math.round((restante - aplicado) * 100) / 100;
      }
      aplicarConceptos();
      if (permitirAnticipo && restante > 0.009 && params.tarifa > 0) {
        aplicarMensualidades(mesSiguienteCobro(mesPrioritario), []);
      }
    }
  } else {
    aplicarConceptos();
    const conceptosPendientes = (params.conceptos ?? []).some((c) => {
      const need = Math.max(0, Number(c.monto) || 0);
      if (need <= 0.009) return false;
      const cubierto = lineas
        .filter((l) => l.id === c.id)
        .reduce((s, l) => s + l.montoAplicado, 0);
      return cubierto < need - 0.009;
    });
    if (!conceptosPendientes) {
      aplicarMensualidades(params.mesInicio, params.necesidades);
    }
  }

  return {
    lineas,
    sobrante: Math.max(0, restante),
    credito,
  };
}

export function textoResumenCoberturaPago(
  preview: PreviewCoberturaPago,
  formatMonto: (n: number) => string
): string | null {
  if (preview.credito <= 0 || preview.lineas.length === 0) return null;

  const conceptos = preview.lineas.filter((l) => l.tipo === 'concepto');
  const meses = preview.lineas.filter((l) => l.tipo === 'mensualidad');
  const anticipos = preview.lineas.filter((l) => l.tipo === 'anticipo');
  const partes: string[] = [];

  if (conceptos.length === 1) {
    const c = conceptos[0]!;
    partes.push(
      c.completo ? c.label : `abono ${formatMonto(c.montoAplicado)} a ${c.label}`
    );
  } else if (conceptos.length > 1) {
    if (conceptos.every((c) => c.completo)) {
      partes.push(conceptos.map((c) => c.label).join(', '));
    } else {
      partes.push(
        conceptos
          .map((c) =>
            c.completo
              ? c.label
              : `abono ${formatMonto(c.montoAplicado)} a ${c.label}`
          )
          .join(', ')
      );
    }
  }

  if (meses.length === 1) {
    const m = meses[0]!;
    partes.push(
      m.completo
        ? `mensualidad ${m.label}`
        : `abono ${formatMonto(m.montoAplicado)} a ${m.label}`
    );
  } else if (meses.length > 1) {
    const a = meses[0]!;
    const b = meses[meses.length - 1]!;
    const rango = a.id === b.id ? a.label : `${a.label}–${b.label}`;
    partes.push(`mensualidades ${rango}`);
  }

  if (anticipos.length === 1) {
    partes.push(`anticipo ${anticipos[0]!.label}`);
  } else if (anticipos.length > 1) {
    const a = anticipos[0]!;
    const b = anticipos[anticipos.length - 1]!;
    partes.push(`anticipos ${a.label}–${b.label}`);
  }

  if (partes.length === 0) return null;
  const cuerpo =
    partes.length === 1
      ? partes[0]!
      : partes.length === 2
        ? `${partes[0]} y ${partes[1]}`
        : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
  let base = `Cubre ${cuerpo}`;
  if (preview.sobrante > 0.009) {
    base += ` (queda ${formatMonto(preview.sobrante)} a favor)`;
  }
  return `${base}.`;
}

/** Concepto sugerido cuando el pago cubre conceptos + meses. */
export function conceptoSugeridoCoberturaPago(preview: PreviewCoberturaPago): string | null {
  if (preview.lineas.length < 2 && !(preview.lineas[0] && !preview.lineas[0].completo)) {
    return null;
  }
  const conceptos = preview.lineas.filter((l) => l.tipo === 'concepto');
  const meses = preview.lineas.filter((l) => l.tipo === 'mensualidad');
  const anticipos = preview.lineas.filter((l) => l.tipo === 'anticipo');
  const partes: string[] = [];

  if (conceptos.length === 1) {
    partes.push(conceptos[0]!.label);
  } else if (conceptos.length > 1) {
    partes.push(conceptos.map((c) => c.label).join(' + '));
  }

  if (meses.length === 1) {
    const m = meses[0]!;
    partes.push(m.completo ? `Mensualidad ${m.label}` : `Abono ${m.label}`);
  } else if (meses.length > 1) {
    const a = meses[0]!;
    const b = meses[meses.length - 1]!;
    const rango = a.id === b.id ? a.label : `${a.label}–${b.label}`;
    partes.push(`Mensualidades ${rango}`);
  }

  if (anticipos.length === 1) {
    partes.push(`anticipo ${anticipos[0]!.label}`);
  } else if (anticipos.length > 1) {
    const a = anticipos[0]!;
    const b = anticipos[anticipos.length - 1]!;
    const rango = a.id === b.id ? a.label : `${a.label}–${b.label}`;
    partes.push(`anticipos ${rango}`);
  }

  if (partes.length === 0) return null;
  return partes.join(' + ');
}

/** Concepto sugerido cuando el pago cubre varios meses. */
export function conceptoSugeridoCoberturaMensualidades(
  preview: PreviewCoberturaMensualidades,
  labelMesCorto: (mes: string) => string,
  mesActual = isoMesLocal()
): string | null {
  if (preview.lineas.length < 2 && !(preview.lineas[0] && !preview.lineas[0].completo)) {
    return null;
  }
  const adeudadas = preview.lineas.filter((l) => !esMesAnticipoAcademia(l.mes, mesActual));
  const anticipos = preview.lineas.filter((l) => esMesAnticipoAcademia(l.mes, mesActual));
  const partes: string[] = [];

  if (adeudadas.length === 1) {
    const a = adeudadas[0]!;
    partes.push(
      a.completo
        ? `Mensualidad ${labelMesCorto(a.mes)}`
        : `Abono ${labelMesCorto(a.mes)}`
    );
  } else if (adeudadas.length > 1) {
    const a = adeudadas[0]!;
    const b = adeudadas[adeudadas.length - 1]!;
    const rango =
      a.mes === b.mes
        ? labelMesCorto(a.mes)
        : `${labelMesCorto(a.mes)}–${labelMesCorto(b.mes)}`;
    partes.push(`Mensualidades ${rango}`);
  }

  if (anticipos.length === 1) {
    partes.push(`anticipo ${labelMesCorto(anticipos[0]!.mes)}`);
  } else if (anticipos.length > 1) {
    const a = anticipos[0]!;
    const b = anticipos[anticipos.length - 1]!;
    const rango =
      a.mes === b.mes
        ? labelMesCorto(a.mes)
        : `${labelMesCorto(a.mes)}–${labelMesCorto(b.mes)}`;
    partes.push(`anticipos ${rango}`);
  }

  if (partes.length === 0) return null;
  return partes.join(' + ');
}
