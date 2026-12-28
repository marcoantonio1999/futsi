/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ApiService } from '../api';
import type { NotaPago } from '../api/notasPagoMappers';
import {
  esFolioNotaUnificada,
  etiquetaDescuentoNota,
  etiquetaTipoJustificacionCobro,
} from '../api/notasPagoMappers';
import { formatMonto } from '../constants/pagos';
import {
  clasificarLineasTicket,
  montoCobradoEnNota,
  montoLineaTicket,
  type LineaNotaPago,
} from './cobroMultiple';
import { prepararNotaParaTicket } from './notaPagoTicket';
import { labelMesAdeudo } from './adeudosAlumno';
import { etiquetaEstadoPartidoTorneo } from './torneoTicket';
import { dateASemanaISO, etiquetaSemana } from './semanaISO';

/** Ticket de egreso de nómina coaches (clave COA / concepto Nomina…). */
export function esTicketNominaCoaches(nota: NotaPago): boolean {
  if (nota.tipoComprobante !== 'EGRESO') return false;
  const detalle =
    [nota.conceptoDetalle, ...(nota.lineas?.map((l) => l.detalle) ?? [])]
      .filter(Boolean)
      .join(' · ') || '';
  if (/clave\s+coa\b/i.test(detalle)) return true;
  if (nota.lineas?.some((l) => /^n[oó]mina\b/i.test(l.concepto.trim()))) return true;
  return /^n[oó]mina\b/i.test((nota.concepto ?? '').trim());
}

/** Semana pagada impresa en el ticket (detalle guardado o semana ISO de la fecha). */
export function etiquetaSemanaTicketNomina(nota: NotaPago): string | null {
  const fuentes = [
    nota.conceptoDetalle,
    ...(nota.lineas?.map((l) => l.detalle) ?? []),
  ].filter(Boolean);
  for (const t of fuentes) {
    const m = String(t).match(/Semana\s+(\d{4}-W\d{2})(?:\s*\(([^)]+)\))?/i);
    if (m) return m[2] ? `Semana ${m[1]} (${m[2]})` : `Semana ${m[1]}`;
  }
  const fecha = (nota.fechaPago || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return `Semana ${etiquetaSemana(dateASemanaISO(new Date(`${fecha}T12:00:00`)))}`;
  }
  return null;
}

export interface RefNotaPago {
  id?: string;
  folio?: string;
  movimientoId?: string;
  /** Preferir PDF de nota unificada persistida (NPU-/NEU-). */
  notaUnificadaId?: string;
  notaUnificadaFolio?: string;
}

export function esFolioNotaComprobante(folio?: string): boolean {
  const f = folio?.trim().toUpperCase();
  return (
    !!f &&
    (f.startsWith('NP-') ||
      f.startsWith('NE-') ||
      f.startsWith('NPU-') ||
      f.startsWith('NEU-'))
  );
}

export function refNotaPagoDesdeFolio(recibo?: string): RefNotaPago | null {
  const folio = recibo?.trim();
  if (!folio) return null;
  if (esFolioNotaUnificada(folio)) {
    return { notaUnificadaFolio: folio, folio };
  }
  if (esFolioNotaComprobante(folio)) return { folio };
  return null;
}

export function refNotaDesdeFilaHistorial(fila: {
  id: string;
  recibo?: string;
  notaPagoId?: string;
  notaUnificadaId?: string;
  notaUnificadaFolio?: string;
}): RefNotaPago | null {
  if (fila.notaUnificadaId || fila.notaUnificadaFolio) {
    return {
      notaUnificadaId: fila.notaUnificadaId,
      notaUnificadaFolio: fila.notaUnificadaFolio,
      id: fila.notaPagoId,
      folio: fila.recibo,
    };
  }
  if (fila.notaPagoId) {
    return { id: fila.notaPagoId, folio: fila.recibo };
  }
  const desdeFolio = refNotaPagoDesdeFolio(fila.recibo);
  if (desdeFolio) return desdeFolio;
  return { movimientoId: fila.id };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Abre URL en pestaña nueva. Evita `noopener` en features: hace que open()
 *  devuelva null aunque la ventana sí abrió, y el fallback abría un 2.º PDF. */
function abrirUrlNuevaPestana(url: string): Window {
  const ventana = window.open(url, '_blank');
  if (!ventana) {
    throw new Error('Permite ventanas emergentes para ver el comprobante.');
  }
  try {
    ventana.opener = null;
  } catch {
    /* ignore */
  }
  return ventana;
}

/**
 * Pagador solo en pagos. Egresos de academia / curso de verano no muestran
 * beneficiario (el coach va en el concepto).
 */
export function contraparteNotaPago(
  nota: NotaPago
): { etiqueta: 'Pagador' | 'Beneficiario'; valor: string } | null {
  const esEgreso = nota.tipoComprobante === 'EGRESO';
  if (esEgreso) {
    if (nota.origen === 'ACADEMIA' || nota.origen === 'CURSO_VERANO') return null;
    const valor =
      nota.beneficiarioNombre?.trim() ||
      nota.contraparteNombre?.trim() ||
      '';
    return valor ? { etiqueta: 'Beneficiario', valor } : null;
  }
  const valor =
    nota.pagadorNombre?.trim() || nota.contraparteNombre?.trim() || '';
  return valor ? { etiqueta: 'Pagador', valor } : null;
}

/** Leyenda del bloque saldo a favor según origen del cobro. */
export function leyendaSaldoAFavorNota(origen?: NotaPago['origen']): string {
  if (origen === 'TORNEO') {
    return 'Adelanto de semanas futuras: al llegar cada una solo se cobra la diferencia.';
  }
  if (origen === 'CURSO_VERANO') return 'Crédito aplicable a cuotas futuras.';
  if (origen === 'ACADEMIA') {
    return 'Anticipo de meses futuros: al llegar cada uno solo se cobra la diferencia.';
  }
  return 'Anticipo aplicable a mensualidades futuras.';
}

/** Evita mostrar a la vez “falta por pagar” y “saldo a favor”. */
export function netearAdeudoYSaldoNota(nota: Pick<NotaPago, 'adeudoPendiente' | 'saldoAFavor'>): {
  adeudoPendiente: number;
  saldoAFavor: number;
} {
  const adeudo = Math.max(0, Number(nota.adeudoPendiente) || 0);
  const saldo = Math.max(0, Number(nota.saldoAFavor) || 0);
  const neto = Math.round((adeudo - saldo) * 100) / 100;
  return {
    adeudoPendiente: Math.max(0, neto),
    saldoAFavor: Math.max(0, -neto),
  };
}

/** Subtotal del ticket: deuda total vs. solo este cobro. */
function totalesDescuentoTicket(
  nota: NotaPago,
  totalCobrado: number
): {
  montoDescuentoNota: number;
  subtotalBruto: number;
  etiquetaSubtotal: string;
} {
  const montoDescuentoNota = Math.max(0, Number(nota.montoDescuento) || 0);
  if (montoDescuentoNota <= 0.009) {
    return {
      montoDescuentoNota: 0,
      subtotalBruto: totalCobrado,
      etiquetaSubtotal: 'Subtotal',
    };
  }
  const cobradoMasDesc =
    Math.round((totalCobrado + montoDescuentoNota) * 100) / 100;
  const brutoNota = Math.max(0, Number(nota.montoBruto) || 0);
  if (nota.origen === 'TORNEO') {
    return {
      montoDescuentoNota,
      subtotalBruto: Math.max(brutoNota, cobradoMasDesc),
      etiquetaSubtotal: 'Subtotal',
    };
  }
  const adeudoPend = Math.max(0, Number(nota.adeudoPendiente) || 0);
  const deudaAntesCobro =
    adeudoPend > 0.009
      ? Math.round((adeudoPend + totalCobrado + montoDescuentoNota) * 100) / 100
      : 0;
  const brutoReferencia = Math.max(brutoNota, deudaAntesCobro);
  const esDeudaTotal = brutoReferencia > cobradoMasDesc + 0.009;
  return {
    montoDescuentoNota,
    subtotalBruto: esDeudaTotal ? brutoReferencia : Math.max(brutoNota, cobradoMasDesc),
    etiquetaSubtotal: esDeudaTotal ? 'Deuda total' : 'Subtotal',
  };
}

/** Imprime en el navegador un ticket tipo etiquetera (80 mm). */
export function imprimirNotaPagoDesglose(nota: NotaPago): void {
  const esEgreso = nota.tipoComprobante === 'EGRESO';
  const esTorneo = nota.origen === 'TORNEO';
  const esNominaCoach = esTicketNominaCoaches(nota);
  const semanaNomina = esNominaCoach ? etiquetaSemanaTicketNomina(nota) : null;
  const contraparte = contraparteNotaPago(nota);
  const alumno = nota.alumno?.nombre?.trim() || '';
  const numeroCliente =
    nota.alumno?.numeroCliente?.trim() || nota.inscripcion?.numeroCliente?.trim() || '';
  const equipo =
    nota.equipoTorneoNombre?.trim() ||
    (esTorneo ? nota.beneficiarioNombre?.trim() : '') ||
    '';
  const torneo = nota.torneoNombre?.trim() || '';
  const cobradoHoy = montoCobradoEnNota(nota);
  const totalCobradoLineas =
    nota.lineas?.reduce((s, l) => s + montoLineaTicket(l), 0) ?? 0;
  const totalCobrado =
    totalCobradoLineas > 0.009 ? Math.round(totalCobradoLineas * 100) / 100 : cobradoHoy;
  const { montoDescuentoNota, subtotalBruto, etiquetaSubtotal } = totalesDescuentoTicket(
    nota,
    totalCobrado
  );
  const lineasBase: LineaNotaPago[] = nota.lineas?.length
    ? nota.lineas
    : [
        {
          concepto: nota.concepto,
          monto: nota.montoBruto || cobradoHoy,
          montoNeto: cobradoHoy,
          detalle: null,
        },
      ];
  const esAcademiaCv = nota.origen === 'ACADEMIA' || nota.origen === 'CURSO_VERANO';
  const { conceptos, excedente } = clasificarLineasTicket(lineasBase, nota.origen);
  const excedenteReal = excedente.filter(
    (l) =>
      l.esExcedente ||
      /^Anticipo(\s|$)/i.test(l.concepto.trim()) ||
      /^Adelanto\s+semana\b/i.test(l.concepto.trim())
  );
  const filasConceptos = renderFilasTicket(conceptos);
  const filasExcedente = renderFilasTicket(excedenteReal);
  const tieneDesglose =
    conceptos.length > 0 || excedenteReal.length > 0;
  const tituloDesglose = esTorneo ? 'Desglose de este cobro' : 'Desglose de conceptos';
  const adeudoTotal = esTorneo
    ? Math.max(0, Number(nota.adeudoPendiente) || 0)
    : netearAdeudoYSaldoNota(nota).adeudoPendiente;
  const saldoAFavor = esTorneo
    ? Math.max(0, Number(nota.saldoAFavor) || 0)
    : netearAdeudoYSaldoNota(nota).saldoAFavor;
  const adeudoDetalle = nota.adeudoDetalle?.filter((d) => d.monto > 0) ?? [];
  const tituloAdeudo = esTorneo ? 'Adeudo por semana' : 'Falta por pagar';
  const partidosTorneo = nota.partidosTorneoDetalle ?? [];
  const tienePartidosTorneo = esTorneo && partidosTorneo.length > 0;

  const metaExtra = [
    contraparte && !esTorneo
      ? `<div><b>${escapeHtml(contraparte.etiqueta)}</b><br/>${escapeHtml(contraparte.valor)}</div>`
      : '',
    equipo ? `<div><b>Equipo</b><br/>${escapeHtml(equipo)}</div>` : '',
    torneo ? `<div><b>Torneo</b><br/>${escapeHtml(torneo)}</div>` : '',
    alumno ? `<div><b>Alumno</b><br/>${escapeHtml(alumno)}</div>` : '',
    numeroCliente ? `<div><b>No. cliente</b><br/>${escapeHtml(numeroCliente)}</div>` : '',
    !tieneDesglose || lineasBase.length === 1
      ? `<div><b>Concepto</b><br/>${escapeHtml(nota.concepto)}</div>`
      : '',
    semanaNomina
      ? `<div><b>Semana pagada</b><br/>${escapeHtml(semanaNomina)}</div>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const bloqueFirmaNomina = esNominaCoach
    ? `<hr class="sep" />
       <div class="seccion-titulo">Recibí de conformidad</div>
       <div class="firma-box">
         <div class="firma-linea"></div>
         <div class="muted center">Nombre y firma del coach</div>
       </div>`
    : '';

  const bloqueDesglose =
    conceptos.length > 0
      ? `<div class="seccion-titulo">${escapeHtml(tituloDesglose)}</div>
      ${filasConceptos}`
      : excedenteReal.length > 0
        ? ''
        : `<div class="seccion-titulo">${escapeHtml(tituloDesglose)}</div>${renderFilasTicket(lineasBase)}`;

  const bloqueAdelantosCobro =
    !esEgreso && excedenteReal.length > 0
      ? esTorneo
        ? `<hr class="sep" />
         <div class="seccion-titulo">Adelantos (semanas futuras)</div>
         ${filasExcedente}
         <div class="linea total saldo-favor"><span>Total adelantado en este cobro</span><span>${escapeHtml(
           formatMonto(excedenteReal.reduce((s, l) => s + (Number(l.montoNeto ?? l.monto) || 0), 0))
         )}</span></div>
         <div class="muted">${escapeHtml(leyendaSaldoAFavorNota('TORNEO'))}</div>`
        : esAcademiaCv
          ? `<hr class="sep" />
         <div class="seccion-titulo">Anticipos (meses futuros)</div>
         ${filasExcedente}
         <div class="linea total saldo-favor"><span>Total anticipado en este cobro</span><span>${escapeHtml(
           formatMonto(excedenteReal.reduce((s, l) => s + (Number(l.montoNeto ?? l.monto) || 0), 0))
         )}</span></div>
         <div class="muted">${escapeHtml(leyendaSaldoAFavorNota(nota.origen))}</div>`
          : `<hr class="sep" />
           <div class="seccion-titulo">Excedente aplicado a</div>
           ${filasExcedente}`
      : '';

  const bloquePartidosTorneo =
    !esEgreso && tienePartidosTorneo
      ? `<hr class="sep" />
         <div class="seccion-titulo">Deuda por partido</div>
         ${partidosTorneo
           .map((p) => {
             const estado = etiquetaEstadoPartidoTorneo(p);
             const clase =
               p.estado === 'pagado'
                 ? 'partido-pagado'
                 : p.estado === 'parcial'
                   ? 'partido-parcial'
                   : 'partido-pendiente';
             return `<div class="linea adeudo-mes ${clase}">
               <span>${escapeHtml(p.mesLabel)}</span>
               <span>${escapeHtml(estado)}</span>
             </div>`;
           })
           .join('')}
         ${
           adeudoTotal > 0
             ? `<div class="linea total adeudo"><span>Total falta por pagar</span><span>${escapeHtml(formatMonto(adeudoTotal))}</span></div>`
             : `<div class="linea partido-pagado"><span>Estado</span><span>Al corriente</span></div>`
         }`
      : '';

  const bloqueAdeudo =
    !esEgreso && adeudoTotal > 0 && !tienePartidosTorneo
      ? `<hr class="sep" />
         <div class="seccion-titulo">${escapeHtml(tituloAdeudo)}</div>
         ${
           adeudoDetalle.length > 0
             ? adeudoDetalle
                 .map(
                   (d) =>
                     `<div class="linea adeudo-mes"><span>${escapeHtml(
                       d.mesLabel ??
                         (esTorneo ? d.mes : labelMesAdeudo(d.mes))
                     )}</span><span>${escapeHtml(formatMonto(d.monto))}</span></div>`
                 )
                 .join('')
             : ''
         }
         <div class="linea total adeudo"><span>Total adeudo</span><span>${escapeHtml(formatMonto(adeudoTotal))}</span></div>`
      : '';

  const bloqueSaldoFavor =
    !esEgreso && saldoAFavor > 0.009 && excedenteReal.length === 0
      ? `<hr class="sep" />
         <div class="seccion-titulo">${escapeHtml(
           nota.origen === 'TORNEO'
             ? 'Adelantos (semanas futuras)'
             : nota.origen === 'ACADEMIA' || nota.origen === 'CURSO_VERANO'
               ? 'Anticipos (meses futuros)'
               : 'Saldo a favor'
         )}</div>
         <div class="linea total saldo-favor"><span>${escapeHtml(
           nota.origen === 'TORNEO'
             ? 'Total adelantado'
             : nota.origen === 'ACADEMIA' || nota.origen === 'CURSO_VERANO'
               ? 'Total anticipado'
               : 'Total saldo a favor'
         )}</span><span>${escapeHtml(formatMonto(saldoAFavor))}</span></div>
         <div class="muted">${escapeHtml(leyendaSaldoAFavorNota(nota.origen))}</div>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(esEgreso ? 'Ticket egreso' : 'Ticket pago')} ${escapeHtml(nota.folio)}</title>
  <style>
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
    .folio { font-weight: 800; font-size: 12px; margin: 6px 0 2px; }
    .sep { border: none; border-top: 1px dashed #000; margin: 6px 0; }
    .meta div { margin-bottom: 4px; }
    .meta b { font-size: 9px; text-transform: uppercase; }
    .seccion-titulo { font-size: 9px; font-weight: 800; text-transform: uppercase; margin: 2px 0 4px; }
    .linea { display: flex; justify-content: space-between; gap: 6px; margin: 4px 0; }
    .concepto { flex: 1; word-break: break-word; }
    .detalle { font-size: 9px; color: #333; margin-top: 1px; }
    .monto { font-weight: 700; white-space: nowrap; }
    .totales { margin-top: 4px; }
    .totales .total { font-size: 14px; font-weight: 800; margin-top: 4px; }
    .descuento { color: #6d28d9; font-weight: 700; }
    .descuento-pendiente { color: #9a3412; font-weight: 700; }
    .adeudo { color: #7f1d1d; }
    .adeudo-mes { font-size: 10px; }
    .partido-pagado { color: #047857; }
    .partido-parcial { color: #b45309; }
    .partido-pendiente { color: #7f1d1d; }
    .saldo-favor { color: #065f46; }
    .muted { font-size: 9px; color: #555; }
    .firma-box { margin: 10px 4px 4px; }
    .firma-linea { border-bottom: 1px solid #000; height: 28px; margin-bottom: 4px; }
    .leyenda { font-size: 8px; text-align: center; margin-top: 8px; color: #333; }
    @media print {
      body { width: 72mm; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="center">
    <div class="brand">B-POWER</div>
    <div class="titulo">${esEgreso ? 'COMPROBANTE DE EGRESO' : 'COMPROBANTE DE PAGO'}</div>
    <div style="font-size:9px">Ticket · etiquetera 80 mm</div>
  </div>
  <hr class="sep" />
  <div class="center folio">${escapeHtml(nota.folio)}</div>
  <div class="center">${escapeHtml(nota.fechaPago || '')}</div>
  <hr class="sep" />
  <div class="meta">
    ${metaExtra}
    <div><b>Método</b><br/>${escapeHtml(nota.metodoPago || '')}</div>
  </div>
  <hr class="sep" />
  <div class="totales">
    ${
      montoDescuentoNota > 0
        ? `<div class="linea"><span>${escapeHtml(etiquetaSubtotal)}</span><span>${escapeHtml(formatMonto(subtotalBruto))}</span></div>
           <div class="linea ${nota.descuentoEstado === 'PENDIENTE' ? 'descuento-pendiente' : 'descuento'}"><span>${escapeHtml(etiquetaDescuentoNota(nota))}</span><span>−${escapeHtml(formatMonto(montoDescuentoNota))}</span></div>
           ${
             nota.tipoJustificacionDescuento || nota.comentariosJustificacion
               ? `<div class="muted">${escapeHtml(
                   [etiquetaTipoJustificacionCobro(nota.tipoJustificacionDescuento), nota.comentariosJustificacion]
                     .filter(Boolean)
                     .join(' · ')
                 )}</div>`
               : ''
           }`
        : ''
    }
    <div class="linea total"><span>TOTAL COBRADO</span><span>${escapeHtml(formatMonto(totalCobrado))}</span></div>
    ${
      nota.grupoCobroId && (nota.pendiente != null || nota.pagadoAcumulado != null)
        ? `<div class="muted" style="margin-top:4px">
             ${
               nota.grupoCobroFolio
                 ? `${escapeHtml(nota.grupoCobroFolio)}${nota.numeroAbono != null ? ` · Abono ${nota.numeroAbono}` : ''}<br/>`
                 : ''
             }
             ${
               nota.pagadoAcumulado != null
                 ? `Pagado acum.: ${escapeHtml(formatMonto(Number(nota.pagadoAcumulado)))}<br/>`
                 : ''
             }
             ${
               nota.pendiente != null && !esTorneo
                 ? `Falta por pagar: ${escapeHtml(formatMonto(Math.max(0, Number(nota.pendiente))))}`
                 : ''
             }
           </div>`
        : ''
    }
  </div>
  <hr class="sep" />
  ${bloqueDesglose}
  ${bloqueAdelantosCobro}
  ${bloquePartidosTorneo}
  ${bloqueAdeudo}
  ${bloqueSaldoFavor}
  ${bloqueFirmaNomina}
  <p class="leyenda">Comprobante interno FutSi Technology. No es factura fiscal.</p>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { window.print(); }, 50);
    });
  </script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    abrirUrlNuevaPestana(url);
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function renderFilasTicket(lineas: LineaNotaPago[]): string {
  return lineas
    .map((l) => {
      const neto = montoLineaTicket(l);
      const detalleRaw = String(l.detalle ?? '');
      const descMatch = detalleRaw.match(/Desc\.\s*−?\s*\$?([\d,.]+)/i);
      const descLinea = descMatch
        ? Math.max(0, Number(descMatch[1].replace(/,/g, '')) || 0)
        : 0;
      const esAdelanto =
        l.esExcedente ||
        /^Adelanto\s+semana\b/i.test(l.concepto.trim()) ||
        /^Anticipo(\s|$)/i.test(l.concepto.trim());
      const tieneDeudaRef =
        !esAdelanto && l.montoNeto != null && l.monto > neto + 0.009;
      const falta = esAdelanto
        ? null
        : l.saldoPendiente != null && l.saldoPendiente >= 0
          ? l.saldoPendiente
          : tieneDeudaRef
            ? Math.max(0, Math.round((l.monto - neto) * 100) / 100)
            : null;
      const ref = tieneDeudaRef
        ? `<div class="detalle">Deuda ${escapeHtml(formatMonto(l.monto))} − Cobrado ${escapeHtml(formatMonto(neto))} = Pend. ${escapeHtml(formatMonto(falta ?? 0))}</div>`
        : '';
      const faltaHtml =
        falta != null && falta > 0.009 && !tieneDeudaRef
          ? `<div class="detalle adeudo">Falta por pagar: ${escapeHtml(formatMonto(falta))}</div>`
          : '';
      const detalleLimpio = detalleRaw
        .replace(/\bPend\.\s*[\d,.]+/gi, '')
        .replace(/\s*·\s*·\s*/g, ' · ')
        .trim();
      const descHtml =
        descLinea > 0
          ? `<div class="detalle descuento">Desc. −${escapeHtml(formatMonto(descLinea))}</div>`
          : '';
      return `<div class="linea">
          <div class="concepto">${escapeHtml(l.concepto)}${
            detalleLimpio
              ? `<div class="detalle">${escapeHtml(
                  detalleLimpio.replace(/Desc\.\s*−?\s*\$?[\d,.]+/gi, '').replace(/\s*·\s*·\s*/g, ' · ').trim()
                )}</div>`
              : ''
          }${descHtml}${ref}${faltaHtml}</div>
          <div class="monto">${escapeHtml(formatMonto(neto))}</div>
        </div>`;
    })
    .join('');
}

export async function abrirNotaPagoPdf(ref: RefNotaPago, _inline = true): Promise<void> {
  // Solo comprobante etiquetera. No abrir el PDF «PAGO UNIFICADO» del backend.
  if (ref.notaUnificadaId) {
    const nota = await prepararNotaParaTicket(
      await ApiService.getNotaUnificada(ref.notaUnificadaId)
    );
    imprimirNotaPagoDesglose(nota);
    return;
  }
  const folioUni =
    (ref.notaUnificadaFolio && esFolioNotaUnificada(ref.notaUnificadaFolio)
      ? ref.notaUnificadaFolio
      : null) ||
    (ref.folio && esFolioNotaUnificada(ref.folio) ? ref.folio : null);
  if (folioUni) {
    const nota = await prepararNotaParaTicket(
      await ApiService.getNotaUnificadaPorFolio(folioUni)
    );
    imprimirNotaPagoDesglose(nota);
    return;
  }
  if (ref.id) {
    const nota = await prepararNotaParaTicket(await ApiService.getNotaPago(ref.id));
    imprimirNotaPagoDesglose(nota);
    return;
  }
  if (ref.folio) {
    const nota = await prepararNotaParaTicket(await ApiService.getNotaPagoPorFolio(ref.folio));
    imprimirNotaPagoDesglose(nota);
    return;
  }
  if (ref.movimientoId) {
    const list = await ApiService.listNotasPago({ movimientoId: ref.movimientoId });
    if (list[0]) {
      imprimirNotaPagoDesglose(await prepararNotaParaTicket(list[0]));
      return;
    }
  }
  throw new Error('No se pudo resolver el comprobante de la nota.');
}

/** Abre solo el comprobante etiquetera (no el PDF «PAGO UNIFICADO»). */
export async function abrirComprobanteNotaPago(nota: NotaPago): Promise<void> {
  const notaTicket = await prepararNotaParaTicket(nota);
  imprimirNotaPagoDesglose(notaTicket);
}

/** Abre el PDF de la nota de pago más reciente de un alumno o inscrito. */
export async function abrirUltimaNotaPagoPersona(opts: {
  alumnoId?: string;
  inscripcionId?: string;
  origen: 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA';
}): Promise<void> {
  const notas = await ApiService.listNotasPago({
    alumnoId: opts.alumnoId,
    inscripcionCursoVeranoId: opts.inscripcionId,
    origen: opts.origen,
    tipoComprobante: 'PAGO',
  });
  if (!notas.length) {
    throw new Error('Aún no hay comprobante para imprimir.');
  }
  const ordenadas = [...notas].sort(
    (a, b) => b.fechaPago.localeCompare(a.fechaPago) || b.folio.localeCompare(a.folio)
  );
  await abrirComprobanteNotaPago(ordenadas[0]!);
}

export function resumenNotaPago(nota: NotaPago): string {
  const contraparte = contraparteNotaPago(nota);
  const sujeto =
    nota.alumno?.nombre?.trim() ||
    (nota.origen === 'CURSO_VERANO' ? '' : nota.inscripcion?.nombre?.trim()) ||
    contraparte?.valor ||
    '';
  const partes = [
    nota.folio,
    sujeto,
    nota.concepto,
  ].filter(Boolean);
  if (nota.lineas && nota.lineas.length > 1) {
    partes.push(nota.lineas.map((l) => `${l.concepto} ${l.monto}`).join(' + '));
  }
  if (nota.grupoCobroFolio) {
    partes.push(
      nota.numeroAbono
        ? `${nota.grupoCobroFolio} abono ${nota.numeroAbono}`
        : nota.grupoCobroFolio
    );
  }
  return partes.join(' · ');
}
