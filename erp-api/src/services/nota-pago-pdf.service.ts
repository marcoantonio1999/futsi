/**
 * Comprobantes PDF en formato etiquetera (ticket térmico ~80 mm).
 */
import PDFDocument from 'pdfkit';
import { serializarNotaPago } from './nota-pago.service.js';
import { formatFechaHoraCdmx } from '../utils/zona-horaria.js';
import { formatMoneyMx } from '../utils/money.js';
import {
  esNotaEgresoNominaCoaches,
  etiquetaSemanaNominaDesdeNota,
} from '../utils/nota-nomina-coaches.js';
import {
  debeMostrarContraparteNota,
  etiquetaContraparteNota,
  resolverNombreContraparteNota,
  tituloComprobanteNota,
} from '../utils/nota-pago-display.js';

type NotaPagoSerializada = ReturnType<typeof serializarNotaPago>;
type PdfDoc = InstanceType<typeof PDFDocument>;

/** Ancho de papel etiquetera / térmica 80 mm. */
const ANCHO_MM = 80;
const ALTO_MM = 297;
const ANCHO_PT = (ANCHO_MM / 25.4) * 72;
const ALTO_PT = (ALTO_MM / 25.4) * 72;
const MARGEN = 10;
const CONTENIDO_W = ANCHO_PT - MARGEN * 2;

const ETIQUETAS_METODO: Record<string, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  TARJETA: 'Tarjeta',
};

const ETIQUETAS_ORIGEN: Record<string, string> = {
  ACADEMIA: 'Academia',
  CURSO_VERANO: 'Curso de verano',
  TORNEO: 'Torneo',
};

const LEYENDA_COMPROBANTE =
  'Comprobante interno FutSi Technology. No es factura fiscal.';

const LEYENDA_EGRESO =
  'Comprobante de egreso interno FutSi Technology. No es factura fiscal.';

function lineaGuion(doc: PdfDoc, y: number): number {
  doc
    .strokeColor('#000000')
    .lineWidth(0.5)
    .moveTo(MARGEN, y)
    .lineTo(ANCHO_PT - MARGEN, y)
    .dash(2, { space: 2 })
    .stroke()
    .undash();
  return y + 8;
}

function textoCentrado(
  doc: PdfDoc,
  texto: string,
  y: number,
  opts: { size?: number; bold?: boolean } = {}
): number {
  const size = opts.size ?? 9;
  doc
    .font(opts.bold ? 'Helvetica-Bold' : 'Helvetica')
    .fontSize(size)
    .fillColor('#000000')
    .text(texto, MARGEN, y, { width: CONTENIDO_W, align: 'center' });
  return doc.y + 2;
}

function filaEtiqueta(
  doc: PdfDoc,
  etiqueta: string,
  valor: string,
  y: number
): number {
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#000000').text(etiqueta, MARGEN, y, {
    width: CONTENIDO_W,
  });
  doc.font('Helvetica').fontSize(9).text(valor, MARGEN, doc.y, {
    width: CONTENIDO_W,
  });
  return doc.y + 4;
}

function filaMonto(doc: PdfDoc, etiqueta: string, monto: string, y: number, bold = false): number {
  const font = bold ? 'Helvetica-Bold' : 'Helvetica';
  const size = bold ? 11 : 9;
  doc.font(font).fontSize(size).fillColor('#000000');
  doc.text(etiqueta, MARGEN, y, { width: CONTENIDO_W * 0.55, continued: false });
  const yEtiqueta = y;
  doc.text(monto, MARGEN + CONTENIDO_W * 0.45, yEtiqueta, {
    width: CONTENIDO_W * 0.55,
    align: 'right',
  });
  return Math.max(doc.y, yEtiqueta + size + 4) + 2;
}

function dibujarNotaEnPagina(doc: PdfDoc, nota: NotaPagoSerializada): void {
  const esEgreso = nota.tipoComprobante === 'EGRESO';
  const montoDescuento = Number(nota.montoDescuento ?? 0);
  const tieneDescuento = !esEgreso && (nota.tieneDescuento === true || montoDescuento > 0);
  const titulo = tituloComprobanteNota(esEgreso, 'pdf');
  const contraparte = resolverNombreContraparteNota(nota);
  const fechaPagoTexto = nota.fechaPagoTexto ?? formatFechaHoraCdmx(nota.fechaPago);
  const emisionTexto = nota.createdAtTexto ?? formatFechaHoraCdmx(nota.createdAt);
  const motivoDescuento = nota.motivoDescuento;
  const grupo = nota.grupoCobro;
  const esAbonoGrupo = Boolean(grupo);
  const montoAbono = nota.montoAbono ?? nota.montoNeto;

  let y = MARGEN;

  y = textoCentrado(doc, 'B-POWER', y, { size: 12, bold: true });
  y = textoCentrado(doc, titulo.toUpperCase(), y, { size: 9, bold: true });
  y = textoCentrado(doc, 'Ticket · etiquetera 80 mm', y, { size: 7 });
  y += 2;
  y = lineaGuion(doc, y);

  y = textoCentrado(doc, nota.folio, y, { size: 10, bold: true });
  y = textoCentrado(doc, fechaPagoTexto, y, { size: 8 });
  y = lineaGuion(doc, y);

  y = filaEtiqueta(doc, 'Sede', nota.sede.nombre, y);
  y = filaEtiqueta(doc, 'Origen', ETIQUETAS_ORIGEN[nota.origen] ?? nota.origen, y);

  if (debeMostrarContraparteNota(nota)) {
    y = filaEtiqueta(doc, etiquetaContraparteNota(esEgreso), contraparte, y);
  }

  if (nota.alumno) {
    const etiqueta = (nota.alumno as { desdeInscripcionCursoVerano?: boolean })
      .desdeInscripcionCursoVerano
      ? 'Participante'
      : 'Alumno';
    y = filaEtiqueta(doc, etiqueta, nota.alumno.nombre, y);
    const numeroCliente = nota.alumno.numeroCliente?.trim();
    if (numeroCliente) y = filaEtiqueta(doc, 'No. cliente', numeroCliente, y);
  } else if (nota.inscripcion) {
    y = filaEtiqueta(doc, 'Participante', nota.inscripcion.nombre, y);
    const numeroCliente = nota.inscripcion.numeroCliente?.trim();
    if (numeroCliente) y = filaEtiqueta(doc, 'No. cliente', numeroCliente, y);
  }

  const cursoNombre = nota.cursoVeranoNombre ?? nota.cursoVerano?.nombre;
  if (cursoNombre) {
    y = filaEtiqueta(doc, 'Curso', cursoNombre, y);
  }

  y = lineaGuion(doc, y);
  y = filaEtiqueta(doc, 'Concepto', nota.concepto, y);

  const esNominaCoach = esNotaEgresoNominaCoaches({
    tipoComprobante: nota.tipoComprobante,
    concepto: nota.concepto,
    conceptoDetalle: nota.conceptoDetalle,
  });
  const semanaNomina = esNominaCoach
    ? etiquetaSemanaNominaDesdeNota(nota.conceptoDetalle, nota.fechaPago)
    : null;
  if (semanaNomina) {
    y = filaEtiqueta(doc, 'Semana pagada', semanaNomina, y);
  }

  if (nota.conceptoDetalle) {
    const detalleSinSemana = nota.conceptoDetalle
      .replace(/\s*·?\s*Semana\s+\d{4}-W\d{2}(?:\s*\([^)]+\))?/gi, '')
      .replace(/^\s*·\s*|\s*·\s*$/g, '')
      .trim();
    if (detalleSinSemana) {
      doc.font('Helvetica').fontSize(7).fillColor('#333333').text(detalleSinSemana, MARGEN, y, {
        width: CONTENIDO_W,
      });
      y = doc.y + 4;
    }
  }

  y = lineaGuion(doc, y);

  if (esEgreso) {
    y = filaMonto(doc, 'TOTAL EGRESO', formatMoneyMx(nota.montoNeto), y, true);
  } else if (esAbonoGrupo && grupo) {
    doc.font('Helvetica').fontSize(7).fillColor('#333333').text(`Grupo ${grupo.folio}`, MARGEN, y, {
      width: CONTENIDO_W,
    });
    y = doc.y + 2;
    if (nota.numeroAbono) {
      doc
        .font('Helvetica')
        .fontSize(7)
        .text(`Abono ${nota.numeroAbono} de ${grupo.totalAbonos}`, MARGEN, y, {
          width: CONTENIDO_W,
        });
      y = doc.y + 4;
    }
    y = filaMonto(doc, 'Subtotal cobro', formatMoneyMx(grupo.montoBruto), y);
    if (tieneDescuento) {
      y = filaMonto(
        doc,
        motivoDescuento ? `Desc. (${motivoDescuento})` : 'Descuento',
        `- ${formatMoneyMx(grupo.montoDescuento)}`,
        y
      );
    }
    y = filaMonto(doc, 'Total cobro', formatMoneyMx(grupo.montoNeto), y);
    y = filaMonto(doc, 'ESTE ABONO', formatMoneyMx(montoAbono), y, true);
    doc
      .font('Helvetica')
      .fontSize(7)
      .fillColor('#333333')
      .text(
        `Acum: ${formatMoneyMx(grupo.montoPagado)} · Pend: ${formatMoneyMx(grupo.montoPendiente)}`,
        MARGEN,
        y,
        { width: CONTENIDO_W }
      );
    y = doc.y + 4;
  } else if (tieneDescuento) {
    y = filaMonto(doc, 'Subtotal', formatMoneyMx(nota.montoBruto), y);
    y = filaMonto(
      doc,
      motivoDescuento ? `Desc. (${motivoDescuento})` : 'Descuento',
      `- ${formatMoneyMx(montoDescuento)}`,
      y
    );
    y = filaMonto(doc, 'TOTAL', formatMoneyMx(nota.montoNeto), y, true);
  } else {
    y = filaMonto(doc, 'TOTAL', formatMoneyMx(nota.montoNeto), y, true);
  }

  y = lineaGuion(doc, y);
  y = filaEtiqueta(doc, 'Método', ETIQUETAS_METODO[nota.metodoPago] ?? nota.metodoPago, y);
  y = filaEtiqueta(doc, 'Registró', nota.registradoPor.nombre, y);
  y = filaEtiqueta(doc, 'Emisión', emisionTexto, y);
  y = lineaGuion(doc, y);

  if (esNominaCoach) {
    y = textoCentrado(doc, 'RECIBÍ DE CONFORMIDAD', y, { size: 8, bold: true });
    y += 22;
    doc
      .strokeColor('#000000')
      .lineWidth(0.7)
      .moveTo(MARGEN + 8, y)
      .lineTo(ANCHO_PT - MARGEN - 8, y)
      .stroke();
    y += 4;
    y = textoCentrado(doc, 'Nombre y firma del coach', y, { size: 6 });
    y = lineaGuion(doc, y);
  }

  const leyenda = esEgreso ? LEYENDA_EGRESO : LEYENDA_COMPROBANTE;
  doc.font('Helvetica').fontSize(6).fillColor('#444444').text(leyenda, MARGEN, y, {
    width: CONTENIDO_W,
    align: 'center',
  });
}

function crearDocumentoPdf(): { doc: PdfDoc; done: Promise<Buffer> } {
  const doc = new PDFDocument({
    size: [ANCHO_PT, ALTO_PT],
    margin: MARGEN,
    autoFirstPage: false,
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  return { doc, done };
}

export function generarNotaPagoPdf(nota: NotaPagoSerializada): Promise<Buffer> {
  const { doc, done } = crearDocumentoPdf();
  doc.addPage({ size: [ANCHO_PT, ALTO_PT], margin: MARGEN });
  dibujarNotaEnPagina(doc, nota);
  doc.end();
  return done;
}

/** Un PDF con una página por cada nota (orden recibido). */
export function generarNotasPagoPdfMultiples(notas: NotaPagoSerializada[]): Promise<Buffer> {
  if (notas.length === 0) {
    return Promise.reject(new Error('No hay notas para generar el PDF.'));
  }

  const { doc, done } = crearDocumentoPdf();
  for (const nota of notas) {
    doc.addPage({ size: [ANCHO_PT, ALTO_PT], margin: MARGEN });
    dibujarNotaEnPagina(doc, nota);
  }
  doc.end();
  return done;
}

export function nombreArchivoNotaPago(folio: string, tipoComprobante: 'PAGO' | 'EGRESO' = 'PAGO'): string {
  const prefijo = tipoComprobante === 'EGRESO' ? 'nota-egreso' : 'nota-pago';
  return `${prefijo}-${folio}.pdf`;
}

export function nombreArchivoNotasMultiples(cantidad: number): string {
  const stamp = new Date().toISOString().slice(0, 10);
  return `notas-pago-${cantidad}-${stamp}.pdf`;
}

export type NotaUnificada = {
  id?: string;
  folio?: string;
  tipoComprobante: 'PAGO' | 'EGRESO';
  origen: string;
  sede: { id: string; nombre: string };
  contraparteNombre: string | null;
  alumno: { id: string; nombre: string; numeroCliente?: string | null } | null;
  inscripcion: {
    id: string;
    nombre: string;
    alumnoId: string | null;
    numeroCliente?: string | null;
  } | null;
  cursoVeranoNombre: string | null;
  cantidad: number;
  folios: string[];
  lineas: Array<{
    id: string;
    folio: string;
    concepto: string;
    conceptoDetalle: string | null;
    fechaPago: string;
    fechaPagoTexto: string;
    metodoPago: string;
    montoBruto: number;
    montoDescuento: number;
    montoNeto: number;
    motivoDescuento: string | null;
  }>;
  totalBruto: number;
  totalDescuento: number;
  totalNeto: number;
  tieneDescuento: boolean;
  generadoEn: string;
  generadoEnTexto: string;
  registradoPor?: { id: string; nombre: string } | null;
};

/** PDF unificado en formato etiquetera. */
export function generarNotaPagoUnificadaPdf(nota: NotaUnificada): Promise<Buffer> {
  const { doc, done } = crearDocumentoPdf();
  doc.addPage({ size: [ANCHO_PT, ALTO_PT], margin: MARGEN });

  const esEgreso = nota.tipoComprobante === 'EGRESO';
  const titulo = esEgreso ? 'EGRESO UNIFICADO' : 'PAGO UNIFICADO';

  let y = MARGEN;
  y = textoCentrado(doc, 'B-POWER', y, { size: 12, bold: true });
  y = textoCentrado(doc, titulo, y, { size: 9, bold: true });
  y = textoCentrado(doc, `${nota.cantidad} concepto(s) · 80 mm`, y, { size: 7 });
  y += 2;
  y = lineaGuion(doc, y);

  y = textoCentrado(doc, nota.folio ?? 'UNIFICADA', y, { size: 10, bold: true });
  y = textoCentrado(doc, nota.generadoEnTexto, y, { size: 8 });
  y = lineaGuion(doc, y);

  y = filaEtiqueta(doc, 'Sede', nota.sede.nombre, y);
  y = filaEtiqueta(doc, 'Origen', ETIQUETAS_ORIGEN[nota.origen] ?? nota.origen, y);

  const origenAcademiaCv = nota.origen === 'ACADEMIA' || nota.origen === 'CURSO_VERANO';
  if (nota.contraparteNombre?.trim() && !(esEgreso && origenAcademiaCv)) {
    y = filaEtiqueta(doc, esEgreso ? 'Beneficiario' : 'Pagador', nota.contraparteNombre.trim(), y);
  }
  if (nota.alumno) {
    y = filaEtiqueta(doc, 'Alumno', nota.alumno.nombre, y);
    const numeroCliente = nota.alumno.numeroCliente?.trim();
    if (numeroCliente) y = filaEtiqueta(doc, 'No. cliente', numeroCliente, y);
  }
  if (nota.inscripcion && nota.origen !== 'CURSO_VERANO') {
    y = filaEtiqueta(doc, 'Participante', nota.inscripcion.nombre, y);
  }
  if (nota.cursoVeranoNombre) y = filaEtiqueta(doc, 'Curso', nota.cursoVeranoNombre, y);

  y = lineaGuion(doc, y);
  y = textoCentrado(doc, 'DESGLOSE', y, { size: 8, bold: true });
  y += 2;

  for (const linea of nota.lineas) {
    if (y > ALTO_PT - 80) {
      doc.addPage({ size: [ANCHO_PT, ALTO_PT], margin: MARGEN });
      y = MARGEN;
    }
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#000000').text(linea.folio, MARGEN, y, {
      width: CONTENIDO_W,
    });
    y = doc.y;
    doc.font('Helvetica').fontSize(8).text(linea.concepto, MARGEN, y, { width: CONTENIDO_W });
    y = doc.y + 1;
    y = filaMonto(doc, 'Neto', formatMoneyMx(linea.montoNeto), y);
    if (linea.montoDescuento > 0) {
      y = filaMonto(doc, 'Desc.', `- ${formatMoneyMx(linea.montoDescuento)}`, y);
    }
    if (linea.motivoDescuento || linea.conceptoDetalle) {
      const detalle = [linea.motivoDescuento, linea.conceptoDetalle].filter(Boolean).join(' · ');
      doc.font('Helvetica').fontSize(6).fillColor('#444444').text(detalle, MARGEN, y, {
        width: CONTENIDO_W,
      });
      y = doc.y + 4;
    }
    y = lineaGuion(doc, y);
  }

  if (nota.tieneDescuento) {
    y = filaMonto(doc, 'Subtotal', formatMoneyMx(nota.totalBruto), y);
    y = filaMonto(doc, 'Descuentos', `- ${formatMoneyMx(nota.totalDescuento)}`, y);
  }
  y = filaMonto(doc, esEgreso ? 'TOTAL EGRESO' : 'TOTAL', formatMoneyMx(nota.totalNeto), y, true);

  y = lineaGuion(doc, y);
  doc
    .font('Helvetica')
    .fontSize(6)
    .fillColor('#444444')
    .text(`Folios: ${nota.folios.join(', ')}`, MARGEN, y, { width: CONTENIDO_W });
  y = doc.y + 6;

  const esNominaUnificada =
    esEgreso &&
    nota.lineas.some((linea) =>
      esNotaEgresoNominaCoaches({
        tipoComprobante: 'EGRESO',
        concepto: linea.concepto,
        conceptoDetalle: linea.conceptoDetalle,
      })
    );
  if (esNominaUnificada) {
    const semana =
      nota.lineas
        .map((l) => etiquetaSemanaNominaDesdeNota(l.conceptoDetalle, l.fechaPago))
        .find(Boolean) ?? null;
    if (semana) {
      y = filaEtiqueta(doc, 'Semana pagada', semana, y);
    }
    y = textoCentrado(doc, 'RECIBÍ DE CONFORMIDAD', y, { size: 8, bold: true });
    y += 22;
    doc
      .strokeColor('#000000')
      .lineWidth(0.7)
      .moveTo(MARGEN + 8, y)
      .lineTo(ANCHO_PT - MARGEN - 8, y)
      .stroke();
    y += 4;
    y = textoCentrado(doc, 'Nombre y firma del coach', y, { size: 6 });
    y = lineaGuion(doc, y);
  }

  const leyenda = esEgreso ? LEYENDA_EGRESO : LEYENDA_COMPROBANTE;
  doc.font('Helvetica').fontSize(6).fillColor('#444444').text(leyenda, MARGEN, y, {
    width: CONTENIDO_W,
    align: 'center',
  });

  doc.end();
  return done;
}

export function nombreArchivoNotaUnificada(
  cantidad: number,
  tipoComprobante: 'PAGO' | 'EGRESO' = 'PAGO',
  folio?: string
): string {
  const prefijo = tipoComprobante === 'EGRESO' ? 'nota-egreso-unificada' : 'nota-pago-unificada';
  if (folio) return `${prefijo}-${folio}.pdf`;
  const stamp = new Date().toISOString().slice(0, 10);
  return `${prefijo}-${cantidad}-${stamp}.pdf`;
}
