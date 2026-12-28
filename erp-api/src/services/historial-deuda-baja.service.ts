import { Prisma, Rol } from '@prisma/client';
import db from '../config/database.js';
import { requiereSedeAsignada, tieneAccesoMultiSede } from '../constants/roles.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { AdeudosAlumnoService } from './adeudos-alumno.service.js';

const adeudosAlumnoService = new AdeudosAlumnoService();

export type MesDeudaBaja = {
  mes: string;
  mesLabel: string;
  montoExigible: number;
  montoPagado: number;
  montoAdeudado: number;
  estado: string;
};

function puedeConsultar(user: AuthUser) {
  return (
    user.rol === Rol.ADMIN ||
    user.rol === Rol.COORDINADOR ||
    user.rol === Rol.GERENTE_ZONA
  );
}

function assertPuedeConsultar(user: AuthUser) {
  if (!puedeConsultar(user)) {
    throw httpError(
      'Solo un administrador o coordinador puede consultar el historial de deuda de baja.',
      403
    );
  }
}

function asMeses(value: Prisma.JsonValue): MesDeudaBaja[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    const mes = typeof row.mes === 'string' ? row.mes : '';
    if (!mes) return [];
    return [
      {
        mes,
        mesLabel: typeof row.mesLabel === 'string' ? row.mesLabel : mes,
        montoExigible: Number(row.montoExigible) || 0,
        montoPagado: Number(row.montoPagado) || 0,
        montoAdeudado: Number(row.montoAdeudado) || 0,
        estado: typeof row.estado === 'string' ? row.estado : 'adeudo',
      },
    ];
  });
}

async function adeudoAlMomento(alumnoId: string, user: AuthUser): Promise<MesDeudaBaja[]> {
  const meses: MesDeudaBaja[] = [];
  try {
    const resumen = await adeudosAlumnoService.obtenerAdeudosMensuales(
      alumnoId,
      user,
      {},
      { sincronizarEstatus: false }
    );
    for (const mes of resumen.meses) {
      if (!(mes.montoExigible > 0.009)) continue;
      meses.push({
        mes: mes.mes,
        mesLabel: mes.mesLabel,
        montoExigible: mes.montoExigible,
        montoPagado: mes.montoPagado,
        montoAdeudado: mes.montoAdeudado,
        estado: mes.estado,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (!message.includes('tarifa mensual')) throw error;
  }

  const grupos = await db.grupoCobro.findMany({
    where: {
      alumnoId,
      origen: 'ACADEMIA',
      estado: { in: ['PENDIENTE', 'ABIERTO'] },
    },
    select: {
      id: true,
      conceptoTexto: true,
      conceptoAcademia: true,
      montoNeto: true,
      montoPagado: true,
    },
  });
  for (const grupo of grupos) {
    const pendiente =
      Math.round(Math.max(0, Number(grupo.montoNeto) - Number(grupo.montoPagado)) * 100) / 100;
    if (pendiente <= 0.009) continue;
    const label =
      (grupo.conceptoTexto ?? grupo.conceptoAcademia ?? 'Otro concepto').toString().trim() ||
      'Otro concepto';
    meses.push({
      mes: `otro:${grupo.id}`,
      mesLabel: label,
      montoExigible: pendiente,
      montoPagado: Number(grupo.montoPagado),
      montoAdeudado: pendiente,
      estado: 'adeudo',
    });
  }
  return meses;
}

/** Guarda la deuda vigente al dar de baja. Devuelve null si no hay adeudo. */
export async function registrarHistorialDeudaBaja(input: {
  alumnoId: string;
  sedeId: string;
  motivo: string;
  user: AuthUser;
}) {
  const meses = await adeudoAlMomento(input.alumnoId, input.user);
  const total = Math.round(meses.reduce((acc, mes) => acc + mes.montoExigible, 0) * 100) / 100;
  if (total <= 0.009) return null;

  const creado = await db.historialDeudaBaja.create({
    data: {
      alumnoId: input.alumnoId,
      sedeId: input.sedeId,
      motivo: input.motivo,
      totalAdeudo: total,
      meses,
      creadoPor: input.user.id,
    },
    select: { id: true, totalAdeudo: true, meses: true },
  });

  return {
    id: creado.id,
    totalAdeudo: Number(creado.totalAdeudo),
    meses: asMeses(creado.meses).length,
  };
}

export async function marcarDeudaBajaReactivada(alumnoId: string, cuando: Date) {
  await db.historialDeudaBaja.updateMany({
    where: { alumnoId, reactivadoEn: null },
    data: { reactivadoEn: cuando },
  });
}

async function estadoActualPorMes(alumnoId: string, user: AuthUser) {
  const mapa = new Map<string, { estado: string; montoExigible: number }>();
  try {
    const resumen = await adeudosAlumnoService.obtenerAdeudosMensuales(
      alumnoId,
      user,
      {},
      { sincronizarEstatus: false }
    );
    for (const mes of resumen.meses) {
      mapa.set(mes.mes, { estado: mes.estado, montoExigible: mes.montoExigible });
    }
  } catch {
    return mapa;
  }
  return mapa;
}

function serializarFila(
  fila: {
    id: string;
    alumnoId: string;
    sedeId: string;
    motivo: string;
    totalAdeudo: Prisma.Decimal;
    meses: Prisma.JsonValue;
    createdAt: Date;
    reactivadoEn: Date | null;
    usuario: { id: string; nombre: string };
    alumno: { nombre: string; apellido: string; activo: boolean; grupo: { nombre: string } };
  },
  estadoActual: Map<string, { estado: string; montoExigible: number }>
) {
  const meses = asMeses(fila.meses).map((mes) => {
    const actual = estadoActual.get(mes.mes);
    return {
      ...mes,
      estadoActual: actual?.estado ?? mes.estado,
      montoExigibleActual: actual ? actual.montoExigible : mes.montoExigible,
    };
  });
  return {
    id: fila.id,
    alumnoId: fila.alumnoId,
    sedeId: fila.sedeId,
    alumno: `${fila.alumno.nombre} ${fila.alumno.apellido}`.trim(),
    grupo: fila.alumno.grupo.nombre,
    activo: fila.alumno.activo,
    motivo: fila.motivo,
    totalAdeudo: Number(fila.totalAdeudo),
    meses,
    registradoPor: fila.usuario.nombre,
    createdAt: fila.createdAt.toISOString(),
    reactivadoEn: fila.reactivadoEn?.toISOString() ?? null,
    deudaContinua: true,
  };
}

const includeFila = {
  usuario: { select: { id: true, nombre: true } },
  alumno: {
    select: {
      nombre: true,
      apellido: true,
      activo: true,
      grupo: { select: { nombre: true, sedeId: true } },
    },
  },
} satisfies Prisma.HistorialDeudaBajaInclude;

export async function listarHistorialDeudaBajaAlumno(alumnoId: string, user: AuthUser) {
  assertPuedeConsultar(user);
  const alumno = await db.alumno.findUnique({
    where: { id: alumnoId },
    select: { id: true, grupo: { select: { sedeId: true } } },
  });
  if (!alumno) throw httpError('Alumno no encontrado.', 404);
  if (requiereSedeAsignada(user.rol)) {
    if (!user.sedeId || user.sedeId !== alumno.grupo.sedeId) {
      throw httpError('No puedes consultar deudas de otra sede.', 403);
    }
  } else if (!tieneAccesoMultiSede(user.rol) && user.rol !== Rol.COORDINADOR) {
    throw httpError('No tienes permisos para consultar este historial.', 403);
  }

  const filas = await db.historialDeudaBaja.findMany({
    where: { alumnoId },
    include: includeFila,
    orderBy: { createdAt: 'desc' },
  });
  const estadoActual = await estadoActualPorMes(alumnoId, user);
  return filas.map((fila) => serializarFila(fila, estadoActual));
}

export async function listarHistorialDeudaBajaSede(sedeId: string, user: AuthUser) {
  assertPuedeConsultar(user);
  if (!sedeId) throw httpError('Indica la sede.', 400);
  if (requiereSedeAsignada(user.rol) && user.sedeId !== sedeId) {
    throw httpError('No puedes consultar deudas de otra sede.', 403);
  }

  const filas = await db.historialDeudaBaja.findMany({
    where: { sedeId },
    include: includeFila,
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  return filas.map((fila) => serializarFila(fila, new Map()));
}
