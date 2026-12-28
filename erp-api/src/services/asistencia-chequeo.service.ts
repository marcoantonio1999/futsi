import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { asistioToEstado, estadoToAsistio } from '../utils/asistencia-estado.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';
import { ComentariosService } from './comentarios.service.js';
import {
  findClasePorGrupoYFecha,
  getGrupoConAcceso,
  listarJugadoresGrupo,
  mapJugadorAsistencia,
  registroSelect,
  resolveCreadoPorLabel,
  validarJugadoresDelGrupo,
  buildComparacion,
  claseSelect,
  type ComparacionAsistencia,
} from './asistencia-shared.js';

const auditoriaSelect = {
  id: true,
  creadoPor: true,
  fechaLog: true,
  usuario: { select: { id: true, nombre: true, email: true } },
} satisfies Prisma.AsistenciaSelect;

export class AsistenciaChequeoService {
  private comentariosService = new ComentariosService();

  async obtenerChequeo(grupoId: string, fecha: Date, user: AuthUser) {
    await getGrupoConAcceso(grupoId, user);

    const paseLista = await findClasePorGrupoYFecha(grupoId, fecha, 'PASE_LISTA');
    if (!paseLista) {
      throw httpError(
        'No existe pase de lista para este grupo en la fecha indicada. Registre el pase antes del chequeo.',
        404
      );
    }

    const chequeo = await findClasePorGrupoYFecha(grupoId, fecha, 'CHEQUEO');
    const jugadoresGrupo = await listarJugadoresGrupo(grupoId);

    const [registrosPase, registrosChequeo, auditoriaPase, auditoriaChequeo] = await Promise.all([
      db.registroAsistencia.findMany({
        where: { claseId: paseLista.id },
        select: registroSelect,
        orderBy: { alumno: { apellido: 'asc' } },
      }),
      chequeo
        ? db.registroAsistencia.findMany({
            where: { claseId: chequeo.id },
            select: registroSelect,
            orderBy: { alumno: { apellido: 'asc' } },
          })
        : Promise.resolve([]),
      db.asistencia.findFirst({
        where: { claseId: paseLista.id },
        select: auditoriaSelect,
        orderBy: { fechaLog: 'desc' },
      }),
      chequeo
        ? db.asistencia.findFirst({
            where: { claseId: chequeo.id },
            select: auditoriaSelect,
            orderBy: { fechaLog: 'desc' },
          })
        : Promise.resolve(null),
    ]);

    const estadosPase = new Map(
      registrosPase.map((r) => [r.alumnoId, asistioToEstado(r.asistio)])
    );
    const estadosChequeo = new Map(
      registrosChequeo.map((r) => [r.alumnoId, asistioToEstado(r.asistio)])
    );

    const comparacion = buildComparacion(registrosPase, registrosChequeo, jugadoresGrupo);

    const comentarios = chequeo
      ? await this.comentariosService.listarPorClase(chequeo.id)
      : [];

    return {
      tipoPase: 'CHEQUEO' as const,
      grupoId,
      fecha: fecha.toISOString().slice(0, 10),
      paseLista: {
        claseId: paseLista.id,
        bloqueado: paseLista.bloqueada,
        realizadoPor: auditoriaPase
          ? {
              id: auditoriaPase.usuario.id,
              nombre: auditoriaPase.usuario.nombre,
              email: auditoriaPase.usuario.email,
              fecha: auditoriaPase.fechaLog.toISOString(),
            }
          : null,
        jugadores: jugadoresGrupo.map((a) =>
          mapJugadorAsistencia(a, estadosPase.get(a.id) ?? null)
        ),
      },
      chequeo: chequeo
        ? {
            claseId: chequeo.id,
            bloqueado: chequeo.bloqueada,
            realizadoPor: auditoriaChequeo
              ? {
                  id: auditoriaChequeo.usuario.id,
                  nombre: auditoriaChequeo.usuario.nombre,
                  email: auditoriaChequeo.usuario.email,
                  fecha: auditoriaChequeo.fechaLog.toISOString(),
                }
              : null,
            jugadores: jugadoresGrupo.map((a) =>
              mapJugadorAsistencia(a, estadosChequeo.get(a.id) ?? null)
            ),
          }
        : null,
      comparacion: chequeo ? comparacion : null,
      comentarios,
      jugadores: jugadoresGrupo.map((a) =>
        mapJugadorAsistencia(a, estadosChequeo.get(a.id) ?? estadosPase.get(a.id) ?? null)
      ),
    };
  }

  async crearChequeo(
    input: {
      grupoId: string;
      fecha: Date;
      jugadores: { jugadorId: string; estado: string }[];
      bloqueado: boolean;
    },
    user: AuthUser
  ) {
    await getGrupoConAcceso(input.grupoId, user);

    const paseLista = await findClasePorGrupoYFecha(input.grupoId, input.fecha, 'PASE_LISTA');
    if (!paseLista) {
      throw httpError(
        'Debe existir un pase de lista para este grupo y fecha antes de registrar el chequeo.',
        400
      );
    }

    const chequeoExistente = await findClasePorGrupoYFecha(input.grupoId, input.fecha, 'CHEQUEO');
    if (chequeoExistente) {
      throw httpError('Ya existe un chequeo de asistencia para este grupo en esa fecha.', 409);
    }

    const jugadorIds = input.jugadores.map((j) => j.jugadorId);
    await validarJugadoresDelGrupo(input.grupoId, jugadorIds);

    const creadoPorLabel = await resolveCreadoPorLabel(user.id);

    const resultado = await db.$transaction(async (tx) => {
      const chequeo = await tx.clase.create({
        data: {
          grupoId: input.grupoId,
          fecha: input.fecha,
          bloqueada: input.bloqueado,
          tipoPase: 'CHEQUEO',
          claseReferenciaId: paseLista.id,
        },
        select: claseSelect,
      });

      await tx.asistencia.create({
        data: {
          claseId: chequeo.id,
          creadoPor: user.id,
        },
      });

      await tx.registroAsistencia.createMany({
        data: input.jugadores.map((j) => ({
          claseId: chequeo.id,
          alumnoId: j.jugadorId,
          asistio: estadoToAsistio(j.estado),
        })),
      });

      const [registrosPase, registrosChequeo] = await Promise.all([
        tx.registroAsistencia.findMany({
          where: { claseId: paseLista.id },
          select: registroSelect,
          orderBy: { alumno: { apellido: 'asc' } },
        }),
        tx.registroAsistencia.findMany({
          where: { claseId: chequeo.id },
          select: registroSelect,
          orderBy: { alumno: { apellido: 'asc' } },
        }),
      ]);

      const jugadoresGrupo = await listarJugadoresGrupo(input.grupoId);
      const comparacion = buildComparacion(registrosPase, registrosChequeo, jugadoresGrupo);

      return {
        tipoPase: 'CHEQUEO' as const,
        grupoId: input.grupoId,
        fecha: input.fecha.toISOString().slice(0, 10),
        creadoPor: creadoPorLabel,
        bloqueado: chequeo.bloqueada,
        claseId: chequeo.id,
        paseListaClaseId: paseLista.id,
        jugadores: registrosChequeo.map((r) => ({
          jugadorId: r.alumnoId,
          estado: asistioToEstado(r.asistio),
          nombre: `${r.alumno.nombre} ${r.alumno.apellido}`.trim(),
          fotoUrl: r.alumno.fotoUrl,
        })),
        comparacion,
      };
    });

    return resultado;
  }

  async resumenMensual(
    mes: string,
    user: AuthUser,
    filters: { sedeId?: string; grupoId?: string }
  ) {
    const [yearStr, monthStr] = mes.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    if (!year || !month || month < 1 || month > 12) {
      throw httpError('Mes inválido (use YYYY-MM).', 400);
    }

    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

    const sedeId = filters.sedeId ?? user.sedeId ?? undefined;
    if (sedeId) assertSedeAccess(user, sedeId);

    const where: Prisma.ClaseWhereInput = {
      tipoPase: 'CHEQUEO',
      fecha: { gte: start, lte: end },
      ...(filters.grupoId && { grupoId: filters.grupoId }),
      ...(sedeId && { grupo: { sedeId } }),
    };

    const chequeos = await db.clase.findMany({
      where,
      select: {
        ...claseSelect,
        claseReferenciaId: true,
        Asistencia: {
          select: auditoriaSelect,
          orderBy: { fechaLog: 'desc' },
          take: 1,
        },
      },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    });

    const items = await Promise.all(
      chequeos.map(async (chequeo) => {
        const paseListaId = chequeo.claseReferenciaId;
        const [registrosChequeo, registrosPase] = await Promise.all([
          db.registroAsistencia.findMany({
            where: { claseId: chequeo.id },
            select: registroSelect,
          }),
          paseListaId
            ? db.registroAsistencia.findMany({
                where: { claseId: paseListaId },
                select: registroSelect,
              })
            : Promise.resolve([]),
        ]);

        const jugadoresGrupo = await listarJugadoresGrupo(chequeo.grupoId);
        const comparacion = buildComparacion(registrosPase, registrosChequeo, jugadoresGrupo);
        const auditoria = chequeo.Asistencia[0];

        return {
          claseId: chequeo.id,
          paseListaClaseId: paseListaId,
          grupoId: chequeo.grupoId,
          grupoNombre: chequeo.grupo.nombre,
          sedeId: chequeo.grupo.sedeId,
          fecha: chequeo.fecha.toISOString().slice(0, 10),
          realizadoPor: auditoria
            ? {
                id: auditoria.usuario.id,
                nombre: auditoria.usuario.nombre,
                email: auditoria.usuario.email,
              }
            : null,
          realizadoEn: auditoria?.fechaLog.toISOString() ?? null,
          coincidencias: comparacion.coincidencias,
          diferencias: comparacion.diferencias.length,
          tieneDiferencias: comparacion.tieneDiferencias,
        };
      })
    );

    const porUsuarioMap = new Map<string, { usuarioId: string; nombre: string; email: string; total: number }>();
    for (const item of items) {
      if (!item.realizadoPor) continue;
      const key = item.realizadoPor.id;
      const prev = porUsuarioMap.get(key);
      if (prev) prev.total += 1;
      else {
        porUsuarioMap.set(key, {
          usuarioId: item.realizadoPor.id,
          nombre: item.realizadoPor.nombre,
          email: item.realizadoPor.email,
          total: 1,
        });
      }
    }

    return {
      mes,
      sedeId: sedeId ?? null,
      grupoId: filters.grupoId ?? null,
      totalChequeos: items.length,
      chequeos: items,
      porUsuario: [...porUsuarioMap.values()].sort((a, b) => b.total - a.total),
    };
  }
}

export type { ComparacionAsistencia };
