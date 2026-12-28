import { z } from 'zod';
import {
  TIPOS_MOVIMIENTO,
  esCategoriaValida,
  type TipoMovimientoFrontend,
} from '../constants/movimientos-categorias.js';

export const ListMovimientosQuerySchema = z
  .object({
    jugadorId: z.string().min(1).optional(),
    grupoId: z.string().min(1).optional(),
    sedeId: z.string().min(1).optional(),
    tipo: z.enum(TIPOS_MOVIMIENTO).optional(),
    fechaDesde: z.coerce.date().optional(),
    fechaHasta: z.coerce.date().optional(),
  })
  .refine(
    (data) =>
      data.jugadorId !== undefined ||
      data.grupoId !== undefined ||
      data.sedeId !== undefined,
    { message: 'Debes enviar jugadorId, grupoId o sedeId como filtro', path: ['sedeId'] }
  );

export const PostMovimientoSchema = z
  .object({
    tipo: z.enum(TIPOS_MOVIMIENTO, {
      message:
        'Tipo inválido (ingreso, egreso, descuento, pago, mensualidad, nomina, gasto, aportacion, retiro, otro)',
    }),
    categoria: z.string().min(1).optional(),
    concepto: z.string().min(1, { message: 'El concepto es obligatorio' }),
    monto: z.number().positive({ message: 'El monto debe ser mayor a 0' }),
    fecha: z.coerce.date({ message: 'Fecha inválida (use YYYY-MM-DD o YYYY-MM-DDTHH:mm:ss)' }),
    sedeId: z.string().min(1).optional(),
    grupoId: z.string().min(1).optional(),
    jugadorId: z.string().min(1).optional(),
    clave: z.string().optional(),
    nombre: z.string().optional(),
    recibo: z.string().optional(),
    responsable: z.string().optional(),
    registradoPor: z.string().min(1).optional(),
    metodoPago: z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA']).optional(),
    /** Descuento aplicado junto al cobro (monto del movimiento = efectivo neto recibido). */
    montoDescuento: z.number().nonnegative().optional(),
    motivoDescuento: z.string().trim().max(255).optional(),
    /**
     * Llave de un solo uso (admin/coordinador) para aprobar descuento por inscripción tardía.
     * Obligatoria si hay descuento y el cobro es en día ≥ 20 (o se marca requiereAutorizacionDescuento).
     */
    claveAutorizacion: z.string().trim().min(8).max(64).optional(),
    /** Forzar exigencia de llave aunque el día del mes no sea ≥ 20. */
    requiereAutorizacionDescuento: z.boolean().optional(),
    /**
     * Mes de adeudo a cubrir (YYYY-MM). Si se omite, el pago entra a la bolsa
     * y se reparte en cascada según el monto (meses más antiguos primero).
     */
    mesAplicado: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'mesAplicado debe ser YYYY-MM' })
      .optional()
      .nullable(),
    /** Cobro contra deuda persistida (GrupoCobro / deudas-cobro). */
    grupoCobroId: z.string().uuid().optional(),
    /** Módulo del comprobante (egresos academia / torneos / curso de verano). */
    origen: z.enum(['ACADEMIA', 'TORNEO', 'CURSO_VERANO']).optional(),
    /** Justificación del descuento aplicado por el cajero. */
    tipoJustificacion: z.enum(['PERMISO', 'LESION', 'INGRESO_TARDIO']).optional(),
    comentariosJustificacion: z.string().trim().max(500).optional(),
    /**
     * Detalle libre para la nota (p. ej. «Semana 2026-W45 (…)» en nómina coaches).
     * Se concatena al conceptoDetalle del comprobante de egreso.
     */
    conceptoDetalle: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    const requiereJugador = ['descuento', 'pago', 'mensualidad', 'inscripcion'].includes(data.tipo);
    const requiereSede = ['egreso', 'gasto', 'nomina', 'aportacion', 'retiro'].includes(data.tipo);

    if (requiereJugador && (!data.jugadorId || !data.grupoId)) {
      ctx.addIssue({
        code: 'custom',
        message: 'jugadorId y grupoId son obligatorios para movimientos de jugador',
        path: ['jugadorId'],
      });
    }

    if (requiereSede && !data.sedeId && !data.grupoId && !data.jugadorId) {
      ctx.addIssue({
        code: 'custom',
        message: 'sedeId es obligatorio para egresos, nómina, gastos, aportaciones y retiros',
        path: ['sedeId'],
      });
    }

    if (data.categoria && !esCategoriaValida(data.tipo, data.categoria)) {
      ctx.addIssue({
        code: 'custom',
        message: `Categoría "${data.categoria}" no válida para tipo "${data.tipo}"`,
        path: ['categoria'],
      });
    }

    const tiposConDescuentoEnCobro = ['pago', 'mensualidad', 'inscripcion', 'ingreso'];
    if (
      tiposConDescuentoEnCobro.includes(data.tipo) &&
      (data.montoDescuento ?? 0) > 0 &&
      (!data.motivoDescuento || data.motivoDescuento.trim() === '')
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Si aplicas descuento en el cobro, el motivo es obligatorio',
        path: ['motivoDescuento'],
      });
    }

    if (data.tipo === 'descuento' && (data.montoDescuento !== undefined || data.motivoDescuento)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Para tipo descuento usa concepto como motivo y monto como importe del descuento',
        path: ['montoDescuento'],
      });
    }
  });

export type TipoMovimiento = TipoMovimientoFrontend;

export function mapConceptoEnum(texto: string): 'MENSUALIDAD' | 'INSCRIPCION' | 'UNIFORME' | 'SANCION' | 'OTRO' {
  const plano = texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  if (
    plano.includes('mensualidad') ||
    plano === 'otro concepto de pago' ||
    plano.startsWith('otro concepto de pago ') ||
    /^(abono|anticipo|mensualidades)\b/.test(plano)
  ) {
    return 'MENSUALIDAD';
  }
  const normalizado = texto.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
  if (normalizado.includes('INSCRIPCION')) return 'INSCRIPCION';
  if (normalizado.includes('UNIFORME')) return 'UNIFORME';
  if (normalizado.includes('SANCION')) return 'SANCION';
  return 'OTRO';
}
