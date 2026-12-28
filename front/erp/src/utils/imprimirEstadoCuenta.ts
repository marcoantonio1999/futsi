/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Estado de cuenta imprimible en etiquetera 80 mm (alumno academia / equipo torneo).
 */

import { formatMonto, getLocalTodayISO } from '../constants/pagos';
import { labelEstatusPago } from './pagosAlumno';
import type { DeudaCobro } from '../api/deudaCobroMappers';
import type { FilaHistorialPago } from '../components/HistorialPagosTabla';
import type { HojaEquipoTorneo } from '../types';
import {
  formatFechaPago,
  labelMetodoPago,
} from './historialPagosDisplay';
import {
  mesesAdeudoAlumno,
  listarAnticiposMesesAcademia,
  type ResumenAdeudosAlumno,
} from './adeudosAlumno';
import { formatHoraISO } from './fecha';
import { buildDesgloseAdeudoTorneo, listarAdelantosSemanasTorneo } from './torneoTicket';

export interface EstadoCuentaSeccion {
  titulo: string;
  lineas: string[];
  /** Deja un espacio en blanco antes de esta sección (p. ej. historial). */
  espacioAntes?: boolean;
}

export interface EstadoCuentaPrintInput {
  titulo: string;
  subtitulo?: string;
  meta: string[];
  totales: Array<{ label: string; valor: string; destacado?: boolean }>;
  secciones: EstadoCuentaSeccion[];
}

function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function lineaTicket(izq: string, der: string, clase = ''): string {
  return `<div class="linea${clase ? ` ${clase}` : ''}"><span class="concepto">${izq}</span><span class="monto">${der}</span></div>`;
}

function bloqueSeccion(sec: EstadoCuentaSeccion): string {
  if (sec.lineas.length === 0) return '';
  const spacer = sec.espacioAntes
    ? '<div class="spacer-historial" aria-hidden="true"></div>'
    : '';
  return `${spacer}<div class="seccion-titulo">${esc(sec.titulo)}</div>${sec.lineas.join('')}`;
}

const ESTILOS_ETIQUETERA = `
  @page { size: 80mm auto; margin: 3mm; }
  * { box-sizing: border-box; }
  body {
    font-family: ui-monospace, "Courier New", monospace;
    color: #000;
    margin: 0 auto;
    padding: 4mm;
    width: 72mm;
    font-size: 11px;
    line-height: 1.25;
  }
  .center { text-align: center; }
  .brand { font-size: 14px; font-weight: 800; letter-spacing: .04em; }
  .titulo { font-size: 11px; font-weight: 700; margin-top: 2px; }
  .subtitulo { font-size: 11px; font-weight: 700; margin: 4px 0; word-break: break-word; }
  .sep { border: none; border-top: 1px dashed #000; margin: 6px 0; }
  .meta { font-size: 10px; margin-bottom: 2px; }
  .meta div { margin-bottom: 3px; }
  .seccion-titulo { font-size: 9px; font-weight: 800; text-transform: uppercase; margin: 6px 0 4px; }
  .spacer-historial { height: 8mm; margin: 2px 0; }
  .linea { display: flex; justify-content: space-between; gap: 6px; margin: 3px 0; }
  .concepto { flex: 1; word-break: break-word; }
  .monto { font-weight: 700; white-space: nowrap; text-align: right; }
  .total { font-size: 12px; font-weight: 800; }
  .destacado { color: #7f1d1d; }
  .saldo-favor { color: #065f46; }
  .pagado { color: #065f46; }
  .pago-fecha { font-size: 10px; font-weight: 800; margin-top: 5px; }
  .pago-detalle { font-size: 9px; color: #333; margin: 1px 0 4px 0; padding-left: 2px; }
  .muted { font-size: 9px; color: #555; text-align: center; margin-top: 8px; }
  @media print { body { width: 72mm; padding: 0; } }
`;

function htmlEstadoCuentaEtiquetera(input: EstadoCuentaPrintInput): string {
  const metaHtml = input.meta
    .filter(Boolean)
    .map((m) => `<div>${esc(m)}</div>`)
    .join('');
  const totalesHtml = input.totales
    .map((t) =>
      lineaTicket(
        esc(t.label),
        esc(t.valor),
        t.destacado ? 'total destacado' : ''
      )
    )
    .join('');
  const seccionesHtml = input.secciones.map(bloqueSeccion).filter(Boolean).join('<hr class="sep" />');
  const generado = esc(new Date().toLocaleString('es-MX'));

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${esc(input.titulo)}</title>
  <style>${ESTILOS_ETIQUETERA}</style>
</head>
<body>
  <div class="center">
    <div class="brand">B-POWER</div>
    <div class="titulo">${esc(input.titulo.toUpperCase())}</div>
    <div style="font-size:9px">Ticket · etiquetera 80 mm</div>
  </div>
  <hr class="sep" />
  ${input.subtitulo ? `<div class="center subtitulo">${esc(input.subtitulo)}</div>` : ''}
  <div class="center meta">Emitido: ${generado}</div>
  ${metaHtml ? `<hr class="sep" /><div class="meta">${metaHtml}</div>` : ''}
  <hr class="sep" />
  ${totalesHtml}
  ${seccionesHtml ? `<hr class="sep" />${seccionesHtml}` : ''}
  <p class="muted">Estado de cuenta interno. No es factura fiscal.</p>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { try { window.focus(); window.print(); } catch (e) {} }, 50);
    });
  <\/script>
</body>
</html>`;
}

/** Abre el estado de cuenta en etiquetera 80 mm e imprime. */
export function imprimirEstadoCuentaHtml(
  input: EstadoCuentaPrintInput,
  onBloqueoPopup?: () => void
): void {
  const html = htmlEstadoCuentaEtiquetera(input);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }, 180000);
    return;
  }
  URL.revokeObjectURL(url);

  const fallback = window.open('', '_blank');
  if (!fallback) {
    onBloqueoPopup?.();
    return;
  }
  fallback.document.open();
  fallback.document.write(html);
  fallback.document.close();
}

function etiquetaFechaPago(fila: FilaHistorialPago): string {
  const fecha = formatFechaPago(fila.fecha || '');
  const hora = fila.hora ? formatHoraISO(fila.hora) : '';
  if (fecha && hora && hora !== '—') return `${fecha} ${hora}`;
  return fecha || '—';
}

function bloqueHistorialPagos(
  filas: FilaHistorialPago[] | null | undefined,
  opts?: { titulo?: string; espacioAntes?: boolean; vacioSiVacio?: boolean }
): EstadoCuentaSeccion | null {
  const titulo = opts?.titulo ?? 'Historial de pagos';
  const espacioAntes = opts?.espacioAntes !== false;
  const ordenadas = [...(filas ?? [])].sort(
    (a, b) =>
      (b.fecha || '').localeCompare(a.fecha || '') ||
      (b.hora || '').localeCompare(a.hora || '') ||
      (b.id || '').localeCompare(a.id || '')
  );

  if (ordenadas.length === 0) {
    if (opts?.vacioSiVacio) return null;
    return {
      titulo,
      espacioAntes,
      lineas: ['<div class="muted">Sin pagos registrados.</div>'],
    };
  }

  const total = Math.round(
    ordenadas.reduce((s, f) => s + (Number(f.monto) || 0), 0) * 100
  ) / 100;

  const lineas = ordenadas.flatMap((f) => {
    const desc =
      f.descuento && f.descuento.monto > 0
        ? ` · Desc. −${formatMonto(f.descuento.monto)}`
        : '';
    const folio = f.notaUnificadaFolio || f.recibo || '';
    const partes: string[] = [
      `<div class="pago-fecha">Fecha de pago: ${esc(etiquetaFechaPago(f))}</div>`,
      `<div class="pago-detalle">${esc(f.concepto || '—')}</div>`,
      lineaTicket(
        esc(labelMetodoPago(f.metodoPago) || '—'),
        esc(formatMonto(f.monto)) + esc(desc)
      ),
    ];
    if (folio) {
      partes.push(
        `<div class="pago-detalle">Folio: ${esc(folio)}</div>`
      );
    }
    return partes;
  });

  if (opts?.titulo && ordenadas.length > 1) {
    lineas.push(
      lineaTicket(esc(`Total ${titulo.toLowerCase()}`), esc(formatMonto(total)), 'total saldo-favor')
    );
  }

  return { titulo, espacioAntes, lineas };
}

export interface EstadoCuentaAlumnoOpts {
  nombreAlumno: string;
  grupoNombre?: string;
  sedeNombre?: string;
  estatusPago?: string;
  resumen: ResumenAdeudosAlumno | null;
  historial: FilaHistorialPago[];
  deudasGrupo?: DeudaCobro[];
  onBloqueoPopup?: () => void;
}

export function imprimirEstadoCuentaAlumno(opts: EstadoCuentaAlumnoOpts): void {
  try {
    const meses = mesesAdeudoAlumno(opts.resumen);
    const deudas = (opts.deudasGrupo ?? []).filter((d) => d.pendiente > 0.009);
    const adeudoGrupo = Math.round(
      deudas.reduce((s, d) => s + Math.max(0, d.pendiente), 0) * 100
    ) / 100;
    const adeudoMensual = Math.max(0, opts.resumen?.totalAdeudoPendiente ?? 0);
    const deudaTotal = Math.round((adeudoMensual + adeudoGrupo) * 100) / 100;
    const mesActual = getLocalTodayISO().slice(0, 7);
    const anticipos = listarAnticiposMesesAcademia(opts.resumen, mesActual);
    const saldoSinMes = Math.max(0, Number(opts.resumen?.saldoAFavor) || 0);

    const mesesConPago = meses.filter(
      (m) =>
        m.montoPagado > 0.009 &&
        m.estado !== 'justificado' &&
        m.mes <= mesActual
    );
    const mesesJustificados = meses.filter(
      (m) => m.estado === 'justificado' || Boolean(m.justificacionDescuento)
    );
    const mesesFaltantes = meses.filter((m) => m.montoExigible > 0.009);

    const totalPagadoMeses = Math.round(
      mesesConPago.reduce((s, m) => s + m.montoPagado, 0) * 100
    ) / 100;
    const totalAnticipado =
      Math.round(
        (anticipos.reduce((s, a) => s + a.monto, 0) + saldoSinMes) * 100
      ) / 100;
    const totalPagado =
      Math.round((totalPagadoMeses + totalAnticipado) * 100) / 100;

    const secciones: EstadoCuentaSeccion[] = [];

    const lineasPagado: string[] = [];
    for (const m of mesesConPago) {
      lineasPagado.push(
        lineaTicket(
          esc(
            `${m.mesLabel || m.mes}${
              m.estado === 'parcial' ? ' · parcial' : ' · pagado'
            }`
          ),
          esc(formatMonto(m.montoPagado)),
          'pagado'
        )
      );
    }
    for (const m of mesesJustificados) {
      const desc = m.justificacionDescuento;
      const etiqueta = desc
        ? `${m.mesLabel || m.mes} · justificación −${formatMonto(desc.monto)}`
        : `${m.mesLabel || m.mes} · justificado`;
      lineasPagado.push(
        lineaTicket(esc(etiqueta), esc(formatMonto(desc?.monto ?? 0)), 'pagado')
      );
    }
    for (const a of anticipos) {
      lineasPagado.push(
        lineaTicket(
          esc(`${a.mesLabel}${a.completo === false ? ' · parcial' : ''}`),
          esc(formatMonto(a.monto)),
          'pagado'
        )
      );
    }
    if (saldoSinMes > 0.009) {
      lineasPagado.push(
        lineaTicket(esc('Anticipo sin mes asignado'), esc(formatMonto(saldoSinMes)), 'pagado')
      );
    }
    if (lineasPagado.length > 0) {
      secciones.push({
        titulo: 'Pagado',
        lineas: [
          lineaTicket(esc('Total pagado'), esc(formatMonto(totalPagado)), 'total saldo-favor'),
          ...lineasPagado,
        ],
      });
    } else {
      secciones.push({
        titulo: 'Pagado',
        lineas: [lineaTicket(esc('Sin pagos registrados'), esc(formatMonto(0)))],
      });
    }

    const lineasFalta: string[] = [];
    for (const m of mesesFaltantes) {
      lineasFalta.push(
        lineaTicket(
          esc(
            `${m.mesLabel || m.mes}${
              m.estado === 'parcial' ? ' · resta' : ' · adeudo'
            }`
          ),
          esc(formatMonto(m.montoExigible)),
          'destacado'
        )
      );
    }
    for (const d of deudas) {
      lineasFalta.push(
        lineaTicket(
          esc(d.conceptoTexto ?? d.concepto ?? 'Concepto'),
          esc(formatMonto(d.pendiente)),
          'destacado'
        )
      );
    }
    if (lineasFalta.length > 0) {
      lineasFalta.push(
        lineaTicket(esc('Total faltante'), esc(formatMonto(deudaTotal)), 'total destacado')
      );
      secciones.push({ titulo: 'Faltante', lineas: lineasFalta });
    } else {
      secciones.push({
        titulo: 'Faltante',
        lineas: [lineaTicket(esc('Al corriente'), esc(formatMonto(0)), 'saldo-favor')],
      });
    }

    if ((opts.historial ?? []).length > 0) {
      const hist = bloqueHistorialPagos(opts.historial);
      if (hist) secciones.push(hist);
    }

    imprimirEstadoCuentaHtml(
      {
        titulo: 'Estado de cuenta — Academia',
        subtitulo: opts.nombreAlumno,
        meta: [
          opts.grupoNombre ? `Grupo: ${opts.grupoNombre}` : '',
          opts.sedeNombre ? `Sede: ${opts.sedeNombre}` : '',
          opts.estatusPago ? `Estatus: ${labelEstatusPago(opts.estatusPago)}` : '',
          opts.resumen
            ? `Periodo ${opts.resumen.mesDesde} → ${opts.resumen.mesHasta}`
            : '',
        ].filter(Boolean),
        totales: [
          { label: 'Total pagado', valor: formatMonto(totalPagado) },
          {
            label: 'Total faltante',
            valor: formatMonto(deudaTotal),
            destacado: deudaTotal > 0.009,
          },
        ],
        secciones,
      },
      opts.onBloqueoPopup
    );
  } catch (err) {
    console.error(err);
    opts.onBloqueoPopup?.();
  }
}

export interface EstadoCuentaEquipoTorneoOpts {
  hoja: HojaEquipoTorneo;
  historial: FilaHistorialPago[];
  deudasGrupo?: DeudaCobro[];
  sedeNombre?: string;
  /** Otros ingresos REG ligados al equipo (no afectan cuota). */
  historialRegistros?: FilaHistorialPago[];
  /** Otros ingresos SAN ligados al equipo (no afectan cuota). */
  historialSanciones?: FilaHistorialPago[];
  /** Permisos / LIG / otros ingresos no-cuota. */
  historialOtros?: FilaHistorialPago[];
  onBloqueoPopup?: () => void;
}

export function imprimirEstadoCuentaEquipoTorneo(opts: EstadoCuentaEquipoTorneoOpts): void {
  try {
    const { hoja } = opts;
    const res = hoja.resumenFinanciero;
    const esSemanal = res.tipoPago === 'SEMANAL';
    const desglose = buildDesgloseAdeudoTorneo(hoja, opts.deudasGrupo ?? []);
    const deudaTotal = desglose.adeudoPendiente;
    const secciones: EstadoCuentaSeccion[] = [];
    const registros = opts.historialRegistros ?? [];
    const sanciones = opts.historialSanciones ?? [];
    const otros = opts.historialOtros ?? [];
    const totalRegistros =
      Math.round(registros.reduce((s, f) => s + (Number(f.monto) || 0), 0) * 100) / 100;
    const totalSanciones =
      Math.round(sanciones.reduce((s, f) => s + (Number(f.monto) || 0), 0) * 100) / 100;
    const totalOtros =
      Math.round(otros.reduce((s, f) => s + (Number(f.monto) || 0), 0) * 100) / 100;

    const lineasPagado: string[] = [];
    const lineasFalta: string[] = [];

    if (esSemanal && (res.semanas?.length ?? 0) > 0) {
      const semanaActual = res.semanaActual ?? 1;
      const vencidas = res.semanas.filter((s) => s.numero <= semanaActual);
      for (const s of vencidas) {
        if (s.pagado > 0.009) {
          lineasPagado.push(
            lineaTicket(
              esc(
                s.falta > 0.009
                  ? `Semana ${s.numero} · parcial`
                  : `Semana ${s.numero} · cubierta`
              ),
              esc(formatMonto(s.pagado)),
              'pagado'
            )
          );
        }
        if (s.falta > 0.009) {
          lineasFalta.push(
            lineaTicket(
              esc(`Adeudo semana ${s.numero}`),
              esc(formatMonto(s.falta)),
              'destacado'
            )
          );
        }
      }
    } else if (res.tipoPago === 'TORNEO_COMPLETO') {
      if (res.montoPagado > 0.009) {
        lineasPagado.push(
          lineaTicket(esc('Abonos al torneo'), esc(formatMonto(res.montoPagado)), 'pagado')
        );
      }
      for (const d of desglose.adeudoDetalle) {
        lineasFalta.push(
          lineaTicket(
            esc(d.mesLabel ?? d.mes ?? 'Adeudo'),
            esc(formatMonto(d.monto)),
            'destacado'
          )
        );
      }
    } else {
      for (const d of desglose.adeudoDetalle) {
        lineasFalta.push(
          lineaTicket(
            esc(d.mesLabel ?? d.mes ?? 'Adeudo'),
            esc(formatMonto(d.monto)),
            'destacado'
          )
        );
      }
    }

    const adelantos =
      esSemanal && res.tipoPago === 'SEMANAL' ? listarAdelantosSemanasTorneo(res) : [];
    for (const a of adelantos) {
      lineasPagado.push(
        lineaTicket(
          esc(`${a.etiqueta}${a.completo === false ? ' · parcial' : ''}`),
          esc(formatMonto(a.monto)),
          'pagado'
        )
      );
    }
    if (adelantos.length === 0 && esSemanal && desglose.saldoAFavor > 0.009) {
      lineasPagado.push(
        lineaTicket(
          esc('Adelantos semanas futuras'),
          esc(formatMonto(desglose.saldoAFavor)),
          'pagado'
        )
      );
    }

    const totalPagadoSeccion = Math.round(
      (esSemanal
        ? (res.semanas ?? [])
            .filter((s) => s.numero <= (res.semanaActual ?? 1))
            .reduce((s, x) => s + x.pagado, 0) +
          adelantos.reduce((s, a) => s + a.monto, 0) +
          (adelantos.length === 0 ? desglose.saldoAFavor : 0)
        : res.montoPagado) * 100
    ) / 100;

    if (lineasPagado.length > 0) {
      secciones.push({
        titulo: 'Pagado',
        lineas: [
          lineaTicket(
            esc('Total pagado'),
            esc(formatMonto(totalPagadoSeccion > 0.009 ? totalPagadoSeccion : res.montoPagado)),
            'total saldo-favor'
          ),
          ...lineasPagado,
        ],
      });
    } else {
      secciones.push({
        titulo: 'Pagado',
        lineas: [lineaTicket(esc('Sin pagos registrados'), esc(formatMonto(0)))],
      });
    }

    if (lineasFalta.length > 0) {
      lineasFalta.push(
        lineaTicket(esc('Total faltante'), esc(formatMonto(deudaTotal)), 'total destacado')
      );
      secciones.push({ titulo: 'Faltante', lineas: lineasFalta });
    } else {
      secciones.push({
        titulo: 'Faltante',
        lineas: [lineaTicket(esc('Al corriente'), esc(formatMonto(0)), 'saldo-favor')],
      });
    }

    // Registros y sanciones: secciones propias, separadas de la cuota del torneo.
    const secRegistros = bloqueHistorialPagos(registros, {
      titulo: 'Registros',
      espacioAntes: true,
      vacioSiVacio: true,
    });
    if (secRegistros) secciones.push(secRegistros);

    const secSanciones = bloqueHistorialPagos(sanciones, {
      titulo: 'Sanciones',
      espacioAntes: true,
      vacioSiVacio: true,
    });
    if (secSanciones) secciones.push(secSanciones);

    const secOtros = bloqueHistorialPagos(otros, {
      titulo: 'Permisos y otros',
      espacioAntes: true,
      vacioSiVacio: true,
    });
    if (secOtros) secciones.push(secOtros);

    if ((opts.historial ?? []).length > 0) {
      const histCuota = bloqueHistorialPagos(opts.historial, {
        titulo: 'Historial de cuotas',
        espacioAntes: true,
      });
      if (histCuota) secciones.push(histCuota);
    }

    const cuotaRef = esSemanal
      ? res.montoCuota || hoja.torneo.montoPartido || 0
      : res.montoTotalAPagar;
    const semanaLabel =
      esSemanal && res.semanaActual != null ? ` · semana ${res.semanaActual}` : '';

    const totales = [
      { label: 'Total pagado (cuota)', valor: formatMonto(res.montoPagado) },
      {
        label: 'Total faltante (cuota)',
        valor: formatMonto(deudaTotal),
        destacado: deudaTotal > 0.009,
      },
    ];
    if (totalRegistros > 0.009) {
      totales.push({ label: 'Registros pagados', valor: formatMonto(totalRegistros) });
    }
    if (totalSanciones > 0.009) {
      totales.push({ label: 'Sanciones pagadas', valor: formatMonto(totalSanciones) });
    }
    if (totalOtros > 0.009) {
      totales.push({ label: 'Permisos y otros', valor: formatMonto(totalOtros) });
    }

    imprimirEstadoCuentaHtml(
      {
        titulo: 'Estado de cuenta — Torneo',
        subtitulo: `${hoja.nombreEquipo} · ${hoja.torneo.nombre}`,
        meta: [
          `Representante: ${hoja.nombreRepresentante}`,
          hoja.representanteTelefono ? `Tel: ${hoja.representanteTelefono}` : '',
          esSemanal ? `Pago semanal${semanaLabel}` : 'Torneo completo',
          opts.sedeNombre ? `Sede: ${opts.sedeNombre}` : '',
          cuotaRef > 0
            ? `${esSemanal ? 'Cuota por semana' : 'Cuota torneo'}: ${formatMonto(cuotaRef)}`
            : '',
        ].filter(Boolean),
        totales,
        secciones,
      },
      opts.onBloqueoPopup
    );
  } catch (err) {
    console.error(err);
    opts.onBloqueoPopup?.();
  }
}

/** Texto fecha + hora para mostrar en tablas de historial. */
export function textoFechaPagoHistorial(fila: Pick<FilaHistorialPago, 'fecha' | 'hora'>): string {
  return etiquetaFechaPago(fila as FilaHistorialPago);
}

export interface EstadoCuentaOtrosIngresosTorneoOpts {
  sedeNombre?: string;
  /** Ingresos sin equipo (otros ingresos de sede). */
  historial: FilaHistorialPago[];
  onBloqueoPopup?: () => void;
}

/**
 * Estado de cuenta 80 mm para otros ingresos de torneo no ligados a equipo.
 */
export function imprimirEstadoCuentaOtrosIngresosTorneo(
  opts: EstadoCuentaOtrosIngresosTorneoOpts
): void {
  try {
    const filas = opts.historial ?? [];
    const totalPagado =
      Math.round(filas.reduce((s, f) => s + (Number(f.monto) || 0), 0) * 100) / 100;

    const porConcepto = new Map<string, number>();
    for (const f of filas) {
      const key = (f.concepto || 'Ingreso').trim() || 'Ingreso';
      porConcepto.set(key, Math.round(((porConcepto.get(key) ?? 0) + (Number(f.monto) || 0)) * 100) / 100);
    }

    const lineasResumen = [...porConcepto.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([concepto, monto]) =>
        lineaTicket(esc(concepto), esc(formatMonto(monto)), 'pagado')
      );

    const secciones: EstadoCuentaSeccion[] = [
      {
        titulo: 'Ingresos registrados',
        lineas:
          lineasResumen.length > 0
            ? [
                lineaTicket(
                  esc('Total pagado'),
                  esc(formatMonto(totalPagado)),
                  'total saldo-favor'
                ),
                ...lineasResumen,
              ]
            : [lineaTicket(esc('Sin ingresos registrados'), esc(formatMonto(0)))],
      },
    ];

    if (filas.length > 0) {
      const hist = bloqueHistorialPagos(filas);
      if (hist) secciones.push(hist);
    }

    imprimirEstadoCuentaHtml(
      {
        titulo: 'Estado de cuenta — Otros ingresos',
        subtitulo: 'Torneo · sin equipo',
        meta: [
          opts.sedeNombre ? `Sede: ${opts.sedeNombre}` : '',
          `Movimientos: ${filas.length}`,
        ].filter(Boolean),
        totales: [
          { label: 'Total pagado', valor: formatMonto(totalPagado) },
          { label: 'Total faltante', valor: formatMonto(0) },
        ],
        secciones,
      },
      opts.onBloqueoPopup
    );
  } catch (err) {
    console.error(err);
    opts.onBloqueoPopup?.();
  }
}

export interface EstadoCuentaRentaCanchaOpts {
  nombreCliente: string;
  sedeNombre?: string;
  telefono?: string | null;
  totalAdeudo: number;
  saldoAFavor: number;
  montoPagado: number;
  montoDescuentos?: number;
  deudas: Array<{
    conceptoTexto?: string | null;
    montoPendiente: number;
    montoNeto?: number;
    montoPagado?: number;
  }>;
  historial: FilaHistorialPago[];
  onBloqueoPopup?: () => void;
}

/** Estado de cuenta 80 mm para cliente de renta de canchas. */
export function imprimirEstadoCuentaRentaCancha(opts: EstadoCuentaRentaCanchaOpts): void {
  try {
    const filas = opts.historial ?? [];
    const totalPagado = Math.round((Number(opts.montoPagado) || 0) * 100) / 100;
    const totalAdeudo = Math.round((Number(opts.totalAdeudo) || 0) * 100) / 100;
    const saldoAFavor = Math.round((Number(opts.saldoAFavor) || 0) * 100) / 100;
    const descuentos = Math.round((Number(opts.montoDescuentos) || 0) * 100) / 100;

    const secciones: EstadoCuentaSeccion[] = [];

    const lineasPagado: string[] = [
      lineaTicket(esc('Total cobrado'), esc(formatMonto(totalPagado)), 'pagado'),
    ];
    if (descuentos > 0.009) {
      lineasPagado.push(
        lineaTicket(esc('Descuentos'), esc(formatMonto(descuentos)), 'pagado')
      );
    }
    if (saldoAFavor > 0.009) {
      lineasPagado.push(
        lineaTicket(esc('Saldo a favor'), esc(formatMonto(saldoAFavor)), 'saldo-favor')
      );
    }
    secciones.push({ titulo: 'Pagado', lineas: lineasPagado });

    const deudasAbiertas = (opts.deudas ?? []).filter((d) => (Number(d.montoPendiente) || 0) > 0.009);
    if (deudasAbiertas.length > 0) {
      secciones.push({
        titulo: 'Adeudo pendiente',
        lineas: [
          ...deudasAbiertas.map((d) =>
            lineaTicket(
              esc((d.conceptoTexto || 'Cargo renta').trim() || 'Cargo renta'),
              esc(formatMonto(d.montoPendiente)),
              'destacado'
            )
          ),
          lineaTicket(esc('Total adeudo'), esc(formatMonto(totalAdeudo)), 'total destacado'),
        ],
      });
    } else {
      secciones.push({
        titulo: 'Adeudo pendiente',
        lineas: [lineaTicket(esc('Sin adeudo'), esc(formatMonto(0)))],
      });
    }

    if (filas.length > 0) {
      const hist = bloqueHistorialPagos(filas);
      if (hist) secciones.push(hist);
    }

    imprimirEstadoCuentaHtml(
      {
        titulo: 'Estado de cuenta — Renta de canchas',
        subtitulo: opts.nombreCliente,
        meta: [
          opts.sedeNombre ? `Sede: ${opts.sedeNombre}` : '',
          opts.telefono ? `Tel: ${opts.telefono}` : '',
          `Pagos: ${filas.length}`,
        ].filter(Boolean),
        totales: [
          { label: 'Total pagado', valor: formatMonto(totalPagado) },
          {
            label: 'Saldo a favor',
            valor: formatMonto(saldoAFavor),
          },
          {
            label: 'Total faltante',
            valor: formatMonto(totalAdeudo),
            destacado: totalAdeudo > 0.009,
          },
        ],
        secciones,
      },
      opts.onBloqueoPopup
    );
  } catch (err) {
    console.error(err);
    opts.onBloqueoPopup?.();
  }
}
