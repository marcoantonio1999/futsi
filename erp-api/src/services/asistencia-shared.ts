import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { asistioToEstado } from '../utils/asistencia-estado.js';
import { endOfDay, startOfDay } from '../utils/dateRange.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';

export const registroSelect = {
  id: true,
  asistio: true,
  timestamp: true,
  alumnoId: true,
  alumno: {
    select: { id: true, nombre: true, apellido: true, fotoUrl: true, estatusPago: true },
  },
} satisfies Prisma.RegistroAsistenciaSelect;

export const alumnoAsistenciaSelect = {
  id: true,
  nombre: true,
  apellido: true,
  fotoUrl: true,
  estatusPago: true,
} satisfies Prisma.AlumnoSelect;

export const claseSelect = {
  id: true,
  grupoId: true,
  fecha: true,
  bloqueada: true,
  tipoPase: true,
  claseReferenciaId: true,
  createdAt: true,
  grupo: { select: { id: true, nombre: true, sedeId: true } },
} satisfies Prisma.ClaseSelect;

export type ComparacionAsistencia = {
  totalJugadores: number;
  coincidencias: number;
  tieneDiferencias: boolean;
  diferencias: {
    jugadorId: string;
    nombre: string;
    fotoUrl: string | null;
    estadoPaseLista: string | null;
    estadoChequeo: string | null;
    coincide: boolean;
  }[];
};

export async function getGrupoConAcceso(grupoId: string, user: AuthUser) {
  const grupo = await db.grupo.findFirst({
    where: { id: grupoId, activo: true },
    select: { id: true, sedeId: true, nombre: true },
  });
  if (!grupo) throw httpError('Grupo no encontrado o inactivo.', 404);
  assertSedeAccess(user, grupo.sedeId);
  return grupo;
}

export async function findClasePorGrupoYFecha(
  grupoId: string,
  fecha: Date,
  tipoPase: 'PASE_LISTA' | 'CHEQUEO' = 'PASE_LISTA'
) {
  return db.clase.findFirst({
    where: {
      grupoId,
      tipoPase,
      fecha: { gte: startOfDay(fecha), lte: endOfDay(fecha) },
    },
    select: claseSelect,
  });
}

export async function listarJugadoresGrupo(grupoId: string) {
  return db.alumno.findMany({
    where: { grupoId, estatusPago: { not: 'INACTIVO' } },
    select: alumnoAsistenciaSelect,
    orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
  });
}

export function mapJugadorAsistencia(
  alumno: Prisma.AlumnoGetPayload<{ select: typeof alumnoAsistenciaSelect }>,
  estado: string | null = null
) {
  return {
    jugadorId: alumno.id,
    nombre: `${alumno.nombre} ${alumno.apellido}`.trim(),
    fotoUrl: alumno.fotoUrl,
    estatusPago: alumno.estatusPago,
    estado,
  };
}

export async function validarJugadoresDelGrupo(grupoId: string, jugadorIds: string[]) {
  const alumnos = await db.alumno.findMany({
    where: { id: { in: jugadorIds }, grupoId },
    select: { id: true },
  });

  if (alumnos.length !== jugadorIds.length) {
    const encontrados = new Set(alumnos.map((a) => a.id));
    const faltantes = jugadorIds.filter((id) => !encontrados.has(id));
    throw httpError(
      `Jugadores no pertenecen al grupo o no existen: ${faltantes.join(', ')}`,
      400
    );
  }
}

export async function resolveCreadoPorLabel(usuarioId: string): Promise<string> {
  const usuario = await db.usuario.findUnique({
    where: { id: usuarioId },
    select: { nombre: true },
  });
  return usuario?.nombre ?? 'Usuario del sistema';
}

export function buildComparacion(
  registrosPase: Prisma.RegistroAsistenciaGetPayload<{ select: typeof registroSelect }>[],
  registrosChequeo: Prisma.RegistroAsistenciaGetPayload<{ select: typeof registroSelect }>[],
  jugadoresGrupo: Prisma.AlumnoGetPayload<{ select: typeof alumnoAsistenciaSelect }>[]
): ComparacionAsistencia {
  const pasePorJugador = new Map(
    registrosPase.map((r) => [r.alumnoId, asistioToEstado(r.asistio)])
  );
  const chequeoPorJugador = new Map(
    registrosChequeo.map((r) => [r.alumnoId, asistioToEstado(r.asistio)])
  );

  const diferencias: ComparacionAsistencia['diferencias'] = [];
  let coincidencias = 0;

  for (const alumno of jugadoresGrupo) {
    const estadoPaseLista = pasePorJugador.get(alumno.id) ?? null;
    const estadoChequeo = chequeoPorJugador.get(alumno.id) ?? null;
    const coincide =
      estadoPaseLista !== null &&
      estadoChequeo !== null &&
      estadoPaseLista === estadoChequeo;

    if (coincide) coincidencias += 1;

    diferencias.push({
      jugadorId: alumno.id,
      nombre: `${alumno.nombre} ${alumno.apellido}`.trim(),
      fotoUrl: alumno.fotoUrl,
      estadoPaseLista,
      estadoChequeo,
      coincide,
    });
  }

  const soloDiferencias = diferencias.filter((d) => !d.coincide);

  return {
    totalJugadores: jugadoresGrupo.length,
    coincidencias,
    tieneDiferencias: soloDiferencias.length > 0,
    diferencias: soloDiferencias,
  };
}

export { asistioToEstado, estadoToAsistio } from '../utils/asistencia-estado.js';
