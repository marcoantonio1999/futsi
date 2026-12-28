import type {
  ConceptoPago,
  ConceptoPagoCursoVerano,
  OrigenNotaPago,
  Prisma,
} from '@prisma/client';
import db from '../config/database.js';
import { httpError } from '../utils/httpError.js';
import {
  codigoSedeParaFolio,
  construirFolioSiguiente,
  prefijoFolioPorSede,
} from '../utils/folio-secuencia.js';
import { money } from '../utils/money.js';
import { anioCalendarioCdmx } from '../utils/zona-horaria.js';

export const grupoCobroInclude = {
  tipoDescuento: { select: { id: true, codigo: true, descripcion: true } },
  pagosCursoVerano: {
    select: {
      id: true,
      monto: true,
      montoDescuento: true,
      numeroAbono: true,
      fechaPago: true,
      notaPago: { select: { id: true, folio: true } },
    },
    orderBy: { numeroAbono: 'asc' as const },
  },
  pagosAcademia: {
    select: {
      id: true,
      monto: true,
      montoDescuento: true,
      numeroAbono: true,
      fechaPago: true,
      notaPago: { select: { id: true, folio: true } },
    },
    orderBy: { numeroAbono: 'asc' as const },
  },
  pagosTorneo: {
    select: {
      id: true,
      monto: true,
      montoDescuento: true,
      numeroAbono: true,
      fecha: true,
    },
    orderBy: { numeroAbono: 'asc' as const },
  },
} satisfies Prisma.GrupoCobroInclude;

export type GrupoCobroConAbonos = Prisma.GrupoCobroGetPayload<{
  include: typeof grupoCobroInclude;
}>;

export function totalAbonosGrupoCobro(grupo: GrupoCobroConAbonos): number {
  return (
    (grupo.pagosCursoVerano ?? []).length +
    (grupo.pagosAcademia ?? []).length +
    (grupo.pagosTorneo ?? []).length
  );
}

export async function siguienteFolioGrupoCobro(
  tx: Prisma.TransactionClient,
  sedeId: string,
  fecha: Date
): Promise<string> {
  const year = anioCalendarioCdmx(fecha);
  const sede = await tx.sede.findUnique({
    where: { id: sedeId },
    select: { nombre: true },
  });
  const codigoSede = codigoSedeParaFolio(sede?.nombre, sedeId);
  const prefix = prefijoFolioPorSede({ tipo: 'GC', anio: year, codigoSede });
  const last = await tx.grupoCobro.findFirst({
    where: { sedeId, folio: { startsWith: prefix } },
    orderBy: { folio: 'desc' },
    select: { folio: true },
  });
  return construirFolioSiguiente(last?.folio, prefix);
}

export type CrearGrupoCobroParams = {
  origen: OrigenNotaPago;
  sedeId: string;
  montoBruto: number;
  montoDescuento: number;
  motivoDescuento: string | null;
  tipoDescuentoId: string | null;
  montoNeto: number;
  registradoPor: string;
  fecha: Date;
  estado?: 'PENDIENTE' | 'ABIERTO';
  descuentoEnAdeudos?: boolean;
  conceptoTexto?: string | null;
  inscripcionId?: string | null;
  cursoVeranoId?: string | null;
  concepto?: ConceptoPagoCursoVerano | null;
  semana?: string | null;
  cantidad?: number;
  fechaInicio?: Date | null;
  alumnoId?: string | null;
  mesAplicado?: string | null;
  conceptoAcademia?: ConceptoPago | null;
  equipoTorneoId?: string | null;
  clienteRentaCanchaId?: string | null;
};

async function crearGrupoCobroBaseEnTx(
  tx: Prisma.TransactionClient,
  params: CrearGrupoCobroParams
): Promise<GrupoCobroConAbonos> {
  const folio = await siguienteFolioGrupoCobro(tx, params.sedeId, params.fecha);
  return tx.grupoCobro.create({
    data: {
      folio,
      origen: params.origen,
      sedeId: params.sedeId,
      inscripcionCursoVeranoId: params.inscripcionId ?? null,
      cursoVeranoId: params.cursoVeranoId ?? null,
      alumnoId: params.alumnoId ?? null,
      mesAplicado: params.mesAplicado ?? null,
      conceptoAcademia: params.conceptoAcademia ?? null,
      equipoTorneoId: params.equipoTorneoId ?? null,
      clienteRentaCanchaId: params.clienteRentaCanchaId ?? null,
      concepto: params.concepto ?? null,
      conceptoTexto: params.conceptoTexto ?? null,
      semana: params.semana ?? null,
      cantidad: params.cantidad ?? 1,
      fechaInicio: params.fechaInicio ?? null,
      montoBruto: params.montoBruto,
      montoDescuento: params.montoDescuento,
      motivoDescuento: params.motivoDescuento,
      tipoDescuentoId: params.tipoDescuentoId,
      montoNeto: params.montoNeto,
      montoPagado: 0,
      descuentoEnAdeudos: params.descuentoEnAdeudos ?? false,
      estado: params.estado ?? 'ABIERTO',
      registradoPor: params.registradoPor,
    },
    include: grupoCobroInclude,
  });
}

/** Deuda persistida sin pago (paso 1 del flujo de caja). */
export async function crearDeudaPendienteEnTx(
  tx: Prisma.TransactionClient,
  params: Omit<CrearGrupoCobroParams, 'estado'>
) {
  return crearGrupoCobroBaseEnTx(tx, { ...params, estado: 'PENDIENTE' });
}

export async function crearGrupoCobroEnTx(
  tx: Prisma.TransactionClient,
  params: {
    inscripcionId: string;
    cursoVeranoId: string;
    sedeId: string;
    concepto: ConceptoPagoCursoVerano;
    semana: string | null;
    cantidad: number;
    fechaInicio: Date | null;
    montoBruto: number;
    montoDescuento: number;
    motivoDescuento: string | null;
    tipoDescuentoId: string | null;
    montoNeto: number;
    registradoPor: string;
    fecha: Date;
    descuentoEnAdeudos?: boolean;
  }
): Promise<GrupoCobroConAbonos> {
  return crearGrupoCobroBaseEnTx(tx, {
    origen: 'CURSO_VERANO',
    sedeId: params.sedeId,
    inscripcionId: params.inscripcionId,
    cursoVeranoId: params.cursoVeranoId,
    concepto: params.concepto,
    semana: params.semana,
    cantidad: params.cantidad,
    fechaInicio: params.fechaInicio,
    montoBruto: params.montoBruto,
    montoDescuento: params.montoDescuento,
    motivoDescuento: params.motivoDescuento,
    tipoDescuentoId: params.tipoDescuentoId,
    montoNeto: params.montoNeto,
    registradoPor: params.registradoPor,
    fecha: params.fecha,
    descuentoEnAdeudos: params.descuentoEnAdeudos ?? false,
    estado: 'ABIERTO',
  });
}

export async function aplicarDescuentoGrupoEnTx(
  tx: Prisma.TransactionClient,
  grupoId: string,
  params: {
    montoDescuento: number;
    motivoDescuento?: string | null;
    tipoDescuentoId?: string | null;
  }
) {
  const grupo = await tx.grupoCobro.findUnique({ where: { id: grupoId } });
  if (!grupo) throw httpError('Deuda de cobro no encontrada.', 404);
  if (grupo.estado === 'CUBIERTO' || grupo.estado === 'CANCELADO') {
    throw httpError('La deuda ya está cerrada o cancelada.', 400);
  }
  if (money(grupo.montoPagado) > 0.009) {
    throw httpError('No se puede modificar el descuento después del primer abono.', 400);
  }

  const montoBruto = money(grupo.montoBruto);
  const montoDescuento = Math.min(money(params.montoDescuento), montoBruto);
  const montoNeto = money(montoBruto - montoDescuento);

  return tx.grupoCobro.update({
    where: { id: grupoId },
    data: {
      montoDescuento,
      montoNeto,
      motivoDescuento: params.motivoDescuento ?? grupo.motivoDescuento,
      tipoDescuentoId: params.tipoDescuentoId ?? grupo.tipoDescuentoId,
    },
    include: grupoCobroInclude,
  });
}

const ESTADOS_COBRABLES = new Set(['PENDIENTE', 'ABIERTO']);

export async function obtenerGrupoCobroActivo(
  tx: Prisma.TransactionClient,
  grupoCobroId: string
): Promise<GrupoCobroConAbonos> {
  const grupo = await tx.grupoCobro.findUnique({
    where: { id: grupoCobroId },
    include: grupoCobroInclude,
  });

  if (!grupo) throw httpError('Grupo de cobro no encontrado.', 404);
  if (!ESTADOS_COBRABLES.has(grupo.estado)) {
    throw httpError('El grupo de cobro ya está cerrado o cancelado.', 400);
  }
  return grupo;
}

export async function obtenerGrupoCobroAbierto(
  tx: Prisma.TransactionClient,
  grupoCobroId: string,
  inscripcionId: string
): Promise<GrupoCobroConAbonos> {
  const grupo = await obtenerGrupoCobroActivo(tx, grupoCobroId);
  if (grupo.inscripcionCursoVeranoId !== inscripcionId) {
    throw httpError('El grupo de cobro no pertenece a esta inscripción.', 400);
  }
  return grupo;
}

/**
 * Torneo (SEMANAL o COMPLETO): el excedente no se abona al GrupoCobro.
 * Solo se abona hasta el pendiente del cargo; el resto queda en
 * PagoTorneoEquipo / movimiento y la hoja lo trata como saldo a favor / adelanto.
 */
export async function abonoTorneoSemanalConAnticipoEnTx(
  tx: Prisma.TransactionClient,
  grupo: GrupoCobroConAbonos,
  efectivo: number
): Promise<Awaited<ReturnType<typeof registrarAbonoGrupoEnTx>>> {
  const pendiente = money(money(grupo.montoNeto) - money(grupo.montoPagado));
  const abono = money(Math.min(money(efectivo), Math.max(0, pendiente)));
  if (abono <= 0.009 && money(efectivo) > 0.009 && pendiente <= 0.009) {
    // Deuda de la semana ya cubierta: el pago completo es adelanto (sin abono a grupo).
    return {
      grupo,
      numeroAbono: totalAbonosGrupoCobro(grupo) + 1,
      efectivo: 0,
      montoDescuentoEnPago: 0,
      pendienteAntes: pendiente,
      pendienteDespues: pendiente,
    };
  }
  if (abono <= 0.009) {
    return registrarAbonoGrupoEnTx(tx, grupo, money(efectivo));
  }
  return registrarAbonoGrupoEnTx(tx, grupo, abono);
}

export async function registrarAbonoGrupoEnTx(
  tx: Prisma.TransactionClient,
  grupo: GrupoCobroConAbonos,
  efectivo: number
) {
  const pendiente = money(money(grupo.montoNeto) - money(grupo.montoPagado));
  const numeroAbono = totalAbonosGrupoCobro(grupo) + 1;
  /**
   * Academia: el descuento del grupo solo reduce adeudos de mensualidad.
   * Torneo / curso de verano: el descuento de la deuda SÍ reduce el adeudo del
   * equipo/inscrito (por partido, cuota o torneo completo).
   */
  const descuentoReduceAdeudo =
    grupo.origen === 'ACADEMIA'
      ? grupo.conceptoAcademia === 'MENSUALIDAD' || grupo.mesAplicado != null
      : grupo.origen === 'TORNEO' || grupo.origen === 'CURSO_VERANO'
        ? true
        : Boolean(grupo.descuentoEnAdeudos);
  const aplicarDescuentoEnAdeudos =
    money(grupo.montoDescuento) > 0 &&
    !grupo.descuentoEnAdeudos &&
    numeroAbono === 1 &&
    descuentoReduceAdeudo;

  /** Deuda 100 % cubierta por descuento: permitir abono en $0 para volcar el bono al adeudo. */
  const soloDescuentoCubierto =
    pendiente <= 0.009 &&
    money(grupo.montoPagado) <= 0.009 &&
    money(grupo.montoNeto) <= 0.009 &&
    aplicarDescuentoEnAdeudos;

  if (pendiente <= 0 && !soloDescuentoCubierto) {
    throw httpError('El grupo de cobro ya está cubierto.', 400);
  }
  if (efectivo <= 0 && !soloDescuentoCubierto) {
    throw httpError('El monto del abono debe ser mayor a cero.', 400);
  }
  if (!soloDescuentoCubierto && efectivo > money(pendiente + 0.01)) {
    throw httpError(`El abono excede lo pendiente del cobro ($${pendiente}).`, 400);
  }

  const efectivoAplicado = soloDescuentoCubierto ? 0 : efectivo;
  const nuevoPagado = money(money(grupo.montoPagado) + efectivoAplicado);
  const cubierto =
    soloDescuentoCubierto || nuevoPagado >= money(money(grupo.montoNeto) - 0.01);
  const nuevoEstado = cubierto ? 'CUBIERTO' : 'ABIERTO';

  const actualizado = await tx.grupoCobro.update({
    where: { id: grupo.id },
    data: {
      montoPagado: nuevoPagado,
      estado: nuevoEstado,
      ...(aplicarDescuentoEnAdeudos ? { descuentoEnAdeudos: true } : {}),
    },
    include: grupoCobroInclude,
  });

  return {
    grupo: actualizado,
    numeroAbono,
    efectivo: efectivoAplicado,
    montoDescuentoEnPago: aplicarDescuentoEnAdeudos ? money(grupo.montoDescuento) : 0,
    pendienteAntes: pendiente,
    pendienteDespues: money(money(grupo.montoNeto) - nuevoPagado),
  };
}

function mapAbonosGrupo(grupo: GrupoCobroConAbonos) {
  const cv = (grupo.pagosCursoVerano ?? []).map((p) => ({
    id: p.id,
    origen: 'CURSO_VERANO' as const,
    numeroAbono: p.numeroAbono,
    monto: money(p.monto),
    montoDescuento: money(p.montoDescuento),
    fechaPago: p.fechaPago.toISOString(),
    notaPago: p.notaPago,
  }));
  const aca = (grupo.pagosAcademia ?? []).map((p) => ({
    id: p.id,
    origen: 'ACADEMIA' as const,
    numeroAbono: p.numeroAbono,
    monto: money(p.monto),
    montoDescuento: money(p.montoDescuento),
    fechaPago: p.fechaPago.toISOString(),
    notaPago: p.notaPago,
  }));
  const tor = (grupo.pagosTorneo ?? []).map((p) => ({
    id: p.id,
    origen: 'TORNEO' as const,
    numeroAbono: p.numeroAbono,
    monto: money(p.monto),
    montoDescuento: money(p.montoDescuento),
    fechaPago: p.fecha.toISOString(),
    notaPago: null,
  }));
  return [...cv, ...aca, ...tor].sort(
    (a, b) => (a.numeroAbono ?? 0) - (b.numeroAbono ?? 0)
  );
}

export function serializarGrupoCobro(grupo: GrupoCobroConAbonos, abonoActual?: number) {
  const montoBruto = money(grupo.montoBruto);
  const montoDescuento = money(grupo.montoDescuento);
  const montoNeto = money(grupo.montoNeto);
  const montoPagado = money(grupo.montoPagado);
  const montoPendiente = money(Math.max(0, montoNeto - montoPagado));
  const totalAbonos = totalAbonosGrupoCobro(grupo);
  const abonos = mapAbonosGrupo(grupo);

  return {
    id: grupo.id,
    folio: grupo.folio,
    origen: grupo.origen,
    sedeId: grupo.sedeId,
    alumnoId: grupo.alumnoId,
    mesAplicado: grupo.mesAplicado,
    conceptoAcademia: grupo.conceptoAcademia,
    inscripcionCursoVeranoId: grupo.inscripcionCursoVeranoId,
    cursoVeranoId: grupo.cursoVeranoId,
    equipoTorneoId: grupo.equipoTorneoId,
    concepto: grupo.concepto,
    conceptoTexto: grupo.conceptoTexto,
    semana: grupo.semana,
    cantidad: grupo.cantidad,
    fechaInicio: grupo.fechaInicio ? grupo.fechaInicio.toISOString().slice(0, 10) : null,
    montoBruto,
    montoDescuento,
    motivoDescuento: grupo.motivoDescuento,
    tipoDescuento: grupo.tipoDescuento,
    montoNeto,
    montoPagado,
    montoPendiente,
    pendiente: montoPendiente,
    estado: grupo.estado,
    esParcial: montoPagado < montoNeto - 0.01 || totalAbonos > 1,
    totalAbonos,
    ...(abonoActual !== undefined ? { abonoActual } : {}),
    abonos,
  };
}

/**
 * Reutiliza una deuda ABIERTO/PENDIENTE del mismo concepto en lugar de crear otra.
 * Si el bruto nuevo es mayor, amplía la deuda (suma al total).
 */
export async function reutilizarDeudaAcademiaExistenteEnTx(
  tx: Prisma.TransactionClient,
  params: {
    alumnoId: string;
    conceptoAcademia?: string | null;
    conceptoTexto?: string | null;
    montoBruto: number;
    montoDescuento: number;
    montoNeto: number;
    motivoDescuento?: string | null;
    tipoDescuentoId?: string | null;
  }
): Promise<GrupoCobroConAbonos | null> {
  const or: Prisma.GrupoCobroWhereInput[] = [];
  if (params.conceptoAcademia) {
    or.push({ conceptoAcademia: params.conceptoAcademia as never });
  }
  const conceptoTexto = (params.conceptoTexto ?? '').trim();
  if (conceptoTexto) {
    or.push({ conceptoTexto: { equals: conceptoTexto, mode: 'insensitive' } });
  }
  if (or.length === 0) return null;

  const existente = await tx.grupoCobro.findFirst({
    where: {
      origen: 'ACADEMIA',
      alumnoId: params.alumnoId,
      estado: { in: ['PENDIENTE', 'ABIERTO'] },
      OR: or,
    },
    orderBy: { createdAt: 'desc' },
    include: grupoCobroInclude,
  });
  if (!existente) return null;

  const pagado = money(existente.montoPagado);
  const pendiente = money(existente.montoNeto) - pagado;
  if (pendiente <= 0.009) return null;

  const brutoActual = money(existente.montoBruto);
  const brutoNuevo = money(params.montoBruto);
  const descActual = money(existente.montoDescuento);
  const descNuevo = money(params.montoDescuento);

  const actualizarMontos = async (data: {
    montoBruto: number;
    montoDescuento: number;
    montoNeto: number;
  }) =>
    tx.grupoCobro.update({
      where: { id: existente.id },
      data: {
        ...data,
        motivoDescuento: params.motivoDescuento ?? existente.motivoDescuento,
        tipoDescuentoId: params.tipoDescuentoId ?? existente.tipoDescuentoId,
      },
      include: grupoCobroInclude,
    });

  if (brutoNuevo > brutoActual + 0.009) {
    return actualizarMontos({
      montoBruto: brutoNuevo,
      montoDescuento: pagado > 0.009 ? descActual : descNuevo,
      montoNeto:
        pagado > 0.009
          ? money(brutoNuevo - descActual)
          : money(params.montoNeto),
    });
  }

  if (
    pagado <= 0.009 &&
    (Math.abs(brutoActual - brutoNuevo) > 0.009 ||
      Math.abs(descActual - descNuevo) > 0.009)
  ) {
    return actualizarMontos({
      montoBruto: brutoNuevo,
      montoDescuento: descNuevo,
      montoNeto: money(params.montoNeto),
    });
  }

  return existente;
}

/**
 * Cancela deudas PENDIENTE sin abonos del mismo alumno/concepto
 * (p. ej. se guardó Uniformes, no se cobró, y luego se guardó otra).
 */
export async function cancelarDeudasPendientesSupersedidasEnTx(
  tx: Prisma.TransactionClient,
  params: {
    origen?: 'ACADEMIA' | 'TORNEO' | 'CURSO_VERANO';
    alumnoId?: string | null;
    equipoTorneoId?: string | null;
    inscripcionCursoVeranoId?: string | null;
    conceptoAcademia?: string | null;
    conceptoTexto?: string | null;
    /** Prefijos de conceptoTexto (p. ej. "Cuota torneo", "Abono "). */
    conceptoTextoPrefijos?: string[];
    exceptId?: string | null;
  }
): Promise<number> {
  const origen = params.origen ?? 'ACADEMIA';
  const conceptoTexto = (params.conceptoTexto ?? '').trim();
  const or: Prisma.GrupoCobroWhereInput[] = [];
  if (params.conceptoAcademia) {
    or.push({ conceptoAcademia: params.conceptoAcademia as never });
  }
  if (conceptoTexto) {
    or.push({ conceptoTexto: { equals: conceptoTexto, mode: 'insensitive' } });
  }
  for (const prefijo of params.conceptoTextoPrefijos ?? []) {
    const p = prefijo.trim();
    if (p) {
      or.push({ conceptoTexto: { startsWith: p, mode: 'insensitive' } });
    }
  }
  if (or.length === 0) return 0;

  const sujeto: Prisma.GrupoCobroWhereInput =
    origen === 'TORNEO' && params.equipoTorneoId
      ? { equipoTorneoId: params.equipoTorneoId }
      : origen === 'CURSO_VERANO' && params.inscripcionCursoVeranoId
        ? { inscripcionCursoVeranoId: params.inscripcionCursoVeranoId }
        : params.alumnoId
          ? { alumnoId: params.alumnoId }
          : {};

  if (!('alumnoId' in sujeto) && !('equipoTorneoId' in sujeto) && !('inscripcionCursoVeranoId' in sujeto)) {
    return 0;
  }

  const result = await tx.grupoCobro.updateMany({
    where: {
      origen,
      ...sujeto,
      estado: 'PENDIENTE',
      montoPagado: 0,
      ...(params.exceptId ? { id: { not: params.exceptId } } : {}),
      OR: or,
      pagosAcademia: { none: {} },
      pagosCursoVerano: { none: {} },
      pagosTorneo: { none: {} },
    },
    data: { estado: 'CANCELADO' },
  });
  return result.count;
}

/**
 * Reutiliza una deuda TORNEO abierta del equipo (evita duplicar
 * "Cuota torneo" al alta + "Abono …" al guardar).
 */
export async function reutilizarDeudaTorneoExistenteEnTx(
  tx: Prisma.TransactionClient,
  params: {
    equipoTorneoId: string;
    conceptoTexto?: string | null;
    montoBruto: number;
    montoDescuento: number;
    montoNeto: number;
    motivoDescuento?: string | null;
    tipoDescuentoId?: string | null;
  }
): Promise<GrupoCobroConAbonos | null> {
  const conceptoTexto = (params.conceptoTexto ?? '').trim();
  const esCuotaInscripcion = (t: string) => {
    const s = t.trim().toLowerCase();
    return (
      s.startsWith('cuota torneo') ||
      s.startsWith('abono ') ||
      /^pago\s+torneo/i.test(s)
    );
  };

  const whereConcepto: Prisma.GrupoCobroWhereInput | undefined = conceptoTexto
    ? esCuotaInscripcion(conceptoTexto)
      ? {
          OR: [
            { conceptoTexto: { equals: conceptoTexto, mode: 'insensitive' } },
            { conceptoTexto: { startsWith: 'Cuota torneo', mode: 'insensitive' } },
            { conceptoTexto: { startsWith: 'Abono ', mode: 'insensitive' } },
          ],
        }
      : { conceptoTexto: { equals: conceptoTexto, mode: 'insensitive' } }
    : undefined;

  const existente = await tx.grupoCobro.findFirst({
    where: {
      origen: 'TORNEO',
      equipoTorneoId: params.equipoTorneoId,
      estado: { in: ['PENDIENTE', 'ABIERTO'] },
      ...(whereConcepto ?? {}),
    },
    orderBy: { createdAt: 'desc' },
    include: grupoCobroInclude,
  });
  if (!existente) return null;

  const pagado = money(existente.montoPagado);
  const pendiente = money(existente.montoNeto) - pagado;
  if (pendiente <= 0.009 && pagado > 0.009) return null;

  const brutoActual = money(existente.montoBruto);
  const brutoNuevo = money(params.montoBruto);
  const descActual = money(existente.montoDescuento);
  const descNuevo = money(params.montoDescuento);

  const dataBase: Prisma.GrupoCobroUpdateInput = {
    ...(conceptoTexto &&
    (existente.conceptoTexto ?? '').trim().toLowerCase() !== conceptoTexto.toLowerCase()
      ? { conceptoTexto }
      : {}),
    motivoDescuento: params.motivoDescuento ?? existente.motivoDescuento,
    ...(params.tipoDescuentoId
      ? { tipoDescuento: { connect: { id: params.tipoDescuentoId } } }
      : {}),
  };

  // Sin abonos: alinear montos al pendiente real que se quiere cobrar.
  if (pagado <= 0.009) {
    return tx.grupoCobro.update({
      where: { id: existente.id },
      data: {
        ...dataBase,
        montoBruto: brutoNuevo,
        montoDescuento: descNuevo,
        montoNeto: money(params.montoNeto),
      },
      include: grupoCobroInclude,
    });
  }

  // Con abonos: solo ampliar bruto si el nuevo pendiente lo requiere.
  if (brutoNuevo > brutoActual + 0.009) {
    return tx.grupoCobro.update({
      where: { id: existente.id },
      data: {
        ...dataBase,
        montoBruto: brutoNuevo,
        montoDescuento: descActual,
        montoNeto: money(brutoNuevo - descActual),
      },
      include: grupoCobroInclude,
    });
  }

  if (Object.keys(dataBase).length > 0) {
    return tx.grupoCobro.update({
      where: { id: existente.id },
      data: dataBase,
      include: grupoCobroInclude,
    });
  }

  return existente;
}

/**
 * Tras cancelar un abono: recalcula montoPagado desde los pagos restantes.
 * Sin abonos → CANCELADO (no debe aparecer en resumen/ticket).
 */
export async function reconciliarGrupoCobroTrasCancelarAbono(
  tx: Prisma.TransactionClient,
  grupoCobroId: string | null | undefined
): Promise<void> {
  if (!grupoCobroId) return;

  const grupo = await tx.grupoCobro.findUnique({
    where: { id: grupoCobroId },
    include: {
      pagosAcademia: { select: { monto: true } },
      pagosCursoVerano: { select: { monto: true } },
      pagosTorneo: { select: { monto: true } },
      pagosRentaCancha: {
        select: { monto: true, montoDesdeSaldo: true, montoExcedente: true },
      },
    },
  });
  if (!grupo) return;
  if (grupo.estado === 'CANCELADO') return;

  const totalAbonosRenta = grupo.pagosRentaCancha.reduce(
    (s, p) => s + money(p.monto) + money(p.montoDesdeSaldo) - money(p.montoExcedente),
    0
  );
  const totalAbonos =
    grupo.pagosAcademia.reduce((s, p) => s + money(p.monto), 0) +
    grupo.pagosCursoVerano.reduce((s, p) => s + money(p.monto), 0) +
    grupo.pagosTorneo.reduce((s, p) => s + money(p.monto), 0) +
    totalAbonosRenta;
  const montoPagado = money(totalAbonos);
  const montoNeto = money(grupo.montoNeto);
  const sinAbonos =
    grupo.pagosAcademia.length +
      grupo.pagosCursoVerano.length +
      grupo.pagosTorneo.length +
      grupo.pagosRentaCancha.length ===
    0;

  let estado: 'PENDIENTE' | 'ABIERTO' | 'CUBIERTO' | 'CANCELADO';
  if (sinAbonos) {
    // Pago(s) cancelados: la deuda queda cancelada (no reaparece en resumen).
    estado = 'CANCELADO';
  } else if (montoPagado >= money(montoNeto - 0.01)) {
    estado = 'CUBIERTO';
  } else if (montoPagado > 0.009) {
    estado = 'ABIERTO';
  } else {
    estado = 'PENDIENTE';
  }

  await tx.grupoCobro.update({
    where: { id: grupoCobroId },
    data: {
      montoPagado,
      estado,
    },
  });
}

export class GrupoCobroService {
  async obtenerPorId(userSedeCheck: (sedeId: string) => void, grupoId: string) {
    const grupo = await db.grupoCobro.findUnique({
      where: { id: grupoId },
      include: grupoCobroInclude,
    });
    if (!grupo) throw httpError('Grupo de cobro no encontrado.', 404);
    userSedeCheck(grupo.sedeId);
    return serializarGrupoCobro(grupo);
  }
}
