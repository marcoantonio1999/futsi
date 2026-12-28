import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { asistioToEstado, estadoToAsistio } from '../utils/asistencia-estado.js';
import { httpError } from '../utils/httpError.js';
import {
  assertEdicionPaseListaPermitida,
  evaluarVentanaEdicion,
  obtenerHorariosEfectivosGrupo,
} from '../utils/horario-entrenamiento.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';
import {
  claseSelect,
  findClasePorGrupoYFecha,
  getGrupoConAcceso,
  listarJugadoresGrupo,
  mapJugadorAsistencia,
  registroSelect,
  resolveCreadoPorLabel,
  validarJugadoresDelGrupo,
} from './asistencia-shared.js';

export class AsistenciaCrudService {
  private async ventanaParaGrupo(grupoId: string, fecha: Date, bloqueada: boolean) {
    const horarios = await obtenerHorariosEfectivosGrupo(grupoId);
    const usaHorarioGrupo = horarios.some((h) => h.grupoId === grupoId);

    return evaluarVentanaEdicion(horarios, fecha, bloqueada, new Date(), usaHorarioGrupo);
  }

  async listarPorGrupoYFecha(grupoId: string, fecha: Date, user: AuthUser) {
    await getGrupoConAcceso(grupoId, user);

    const jugadoresGrupo = await listarJugadoresGrupo(grupoId);
    const clase = await findClasePorGrupoYFecha(grupoId, fecha, 'PASE_LISTA');
    const ventana = await this.ventanaParaGrupo(grupoId, fecha, clase?.bloqueada ?? false);

    if (!clase) {
      return {
        tipoPase: 'PASE_LISTA' as const,
        clase: null,
        registros: [],
        jugadores: jugadoresGrupo.map((a) => this.mapJugadorAsistencia(a)),
        ventana,
      };
    }

    const registros = await db.registroAsistencia.findMany({
      where: { claseId: clase.id },
      select: registroSelect,
      orderBy: { alumno: { apellido: 'asc' } },
    });

    const estadosPorJugador = new Map(
      registros.map((r) => [r.alumnoId, asistioToEstado(r.asistio)])
    );

    return {
      tipoPase: 'PASE_LISTA' as const,
      clase,
      registros,
      jugadores: jugadoresGrupo.map((a) =>
        this.mapJugadorAsistencia(a, estadosPorJugador.get(a.id) ?? null)
      ),
      ventana,
    };
  }

  async listarHistorialPorGrupo(grupoId: string, mes: string, user: AuthUser) {
    await getGrupoConAcceso(grupoId, user);

    const [yearStr, monthStr] = mes.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    if (!year || !month || month < 1 || month > 12) {
      throw httpError('Mes inválido (use YYYY-MM).', 400);
    }
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

    const clases = await db.clase.findMany({
      where: {
        grupoId,
        tipoPase: 'PASE_LISTA',
        fecha: { gte: start, lte: end },
      },
      select: claseSelect,
      orderBy: { fecha: 'asc' },
    });

    const items = await Promise.all(
      clases.map(async (clase) => {
        const registros = await db.registroAsistencia.findMany({
          where: { claseId: clase.id },
          select: registroSelect,
        });
        return {
          id: clase.id,
          tipoPase: clase.tipoPase,
          fecha: clase.fecha.toISOString().slice(0, 10),
          bloqueado: clase.bloqueada,
          jugadores: registros.map((r) => ({
            jugadorId: r.alumnoId,
            estado: asistioToEstado(r.asistio),
          })),
        };
      })
    );

    return items;
  }

  async obtenerPorId(claseId: string, user: AuthUser) {
    const clase = await db.clase.findUnique({
      where: { id: claseId },
      select: claseSelect,
    });
    if (!clase) throw httpError('Sesión de asistencia no encontrada.', 404);

    assertSedeAccess(user, clase.grupo.sedeId);

    const registros = await db.registroAsistencia.findMany({
      where: { claseId },
      select: registroSelect,
      orderBy: { alumno: { apellido: 'asc' } },
    });

    const jugadoresGrupo = await listarJugadoresGrupo(clase.grupoId);
    const estadosPorJugador = new Map(
      registros.map((r) => [r.alumnoId, asistioToEstado(r.asistio)])
    );
    const ventana = await this.ventanaParaGrupo(clase.grupoId, clase.fecha, clase.bloqueada);

    return {
      tipoPase: clase.tipoPase,
      clase,
      registros,
      jugadores: jugadoresGrupo.map((a) =>
        this.mapJugadorAsistencia(a, estadosPorJugador.get(a.id) ?? null)
      ),
      ventana,
    };
  }

  private mapJugadorAsistencia = mapJugadorAsistencia;

  private formatRespuestaFrontend(
    clase: Prisma.ClaseGetPayload<{ select: typeof claseSelect }>,
    registros: Prisma.RegistroAsistenciaGetPayload<{ select: typeof registroSelect }>[],
    creadoPorLabel: string
  ) {
    return {
      tipoPase: clase.tipoPase,
      grupoId: clase.grupoId,
      fecha: clase.fecha.toISOString().slice(0, 10),
      creadoPor: creadoPorLabel,
      bloqueado: clase.bloqueada,
      claseId: clase.id,
      jugadores: registros.map((r) => ({
        jugadorId: r.alumnoId,
        estado: asistioToEstado(r.asistio),
        nombre: `${r.alumno.nombre} ${r.alumno.apellido}`.trim(),
        fotoUrl: r.alumno.fotoUrl,
      })),
    };
  }

  async crearDesdeFrontend(
    input: {
      grupoId: string;
      fecha: Date;
      jugadores: { jugadorId: string; estado: string }[];
      bloqueado: boolean;
      creadoPorLabel?: string | undefined;
    },
    user: AuthUser
  ) {
    await getGrupoConAcceso(input.grupoId, user);

    const existente = await findClasePorGrupoYFecha(input.grupoId, input.fecha, 'PASE_LISTA');
    if (existente) {
      return this.actualizarPaseListaExistente(existente, input, user);
    }

    await assertEdicionPaseListaPermitida(input.grupoId, input.fecha, false, 'crear');

    const jugadorIds = input.jugadores.map((j) => j.jugadorId);
    await validarJugadoresDelGrupo(input.grupoId, jugadorIds);

    const creadoPorLabel =
      input.creadoPorLabel ?? (await resolveCreadoPorLabel(user.id));

    return db.$transaction(async (tx) => {
      const clase = await tx.clase.create({
        data: {
          grupoId: input.grupoId,
          fecha: input.fecha,
          bloqueada: input.bloqueado,
          tipoPase: 'PASE_LISTA',
        },
        select: claseSelect,
      });

      await tx.asistencia.create({
        data: {
          claseId: clase.id,
          creadoPor: user.id,
        },
      });

      await tx.registroAsistencia.createMany({
        data: input.jugadores.map((j) => ({
          claseId: clase.id,
          alumnoId: j.jugadorId,
          asistio: estadoToAsistio(j.estado),
        })),
      });

      const registros = await tx.registroAsistencia.findMany({
        where: { claseId: clase.id },
        select: registroSelect,
        orderBy: { alumno: { apellido: 'asc' } },
      });

      return {
        ...this.formatRespuestaFrontend(clase, registros, creadoPorLabel),
        creado: true as const,
      };
    });
  }

  /**
   * Re-guarda un pase ya existente (tras desbloquear): actualiza estados y bloqueo.
   * El front reutiliza POST /asistencia con el mismo body de alta.
   */
  private async actualizarPaseListaExistente(
    existente: Prisma.ClaseGetPayload<{ select: typeof claseSelect }>,
    input: {
      grupoId: string;
      fecha: Date;
      jugadores: { jugadorId: string; estado: string }[];
      bloqueado: boolean;
      creadoPorLabel?: string | undefined;
    },
    user: AuthUser
  ) {
    if (existente.bloqueada) {
      throw httpError(
        'El pase de lista está bloqueado. Desbloquéelo durante el horario de entrenamiento para editarlo y guardar.',
        403
      );
    }

    await assertEdicionPaseListaPermitida(
      existente.grupoId,
      existente.fecha,
      false,
      'editar'
    );

    const jugadorIds = input.jugadores.map((j) => j.jugadorId);
    await validarJugadoresDelGrupo(existente.grupoId, jugadorIds);

    const creadoPorLabel =
      input.creadoPorLabel ?? (await resolveCreadoPorLabel(user.id));

    return db.$transaction(async (tx) => {
      const clase = await tx.clase.update({
        where: { id: existente.id },
        data: { bloqueada: input.bloqueado },
        select: claseSelect,
      });

      await tx.asistencia.create({
        data: {
          claseId: clase.id,
          creadoPor: user.id,
        },
      });

      const existentes = await tx.registroAsistencia.findMany({
        where: { claseId: clase.id },
        select: { id: true, alumnoId: true },
      });
      const porAlumno = new Map(existentes.map((r) => [r.alumnoId, r.id]));
      const vistos = new Set<string>();

      for (const j of input.jugadores) {
        vistos.add(j.jugadorId);
        const asistio = estadoToAsistio(j.estado);
        const registroId = porAlumno.get(j.jugadorId);
        if (registroId) {
          await tx.registroAsistencia.update({
            where: { id: registroId },
            data: { asistio },
          });
        } else {
          await tx.registroAsistencia.create({
            data: {
              claseId: clase.id,
              alumnoId: j.jugadorId,
              asistio,
            },
          });
        }
      }

      // Quita registros de jugadores que ya no vienen en el guardado.
      const aEliminar = existentes.filter((r) => !vistos.has(r.alumnoId)).map((r) => r.id);
      if (aEliminar.length > 0) {
        await tx.registroAsistencia.deleteMany({ where: { id: { in: aEliminar } } });
      }

      const registros = await tx.registroAsistencia.findMany({
        where: { claseId: clase.id },
        select: registroSelect,
        orderBy: { alumno: { apellido: 'asc' } },
      });

      return {
        ...this.formatRespuestaFrontend(clase, registros, creadoPorLabel),
        creado: false as const,
      };
    });
  }

  async crear(
    input: {
      grupoId: string;
      fecha: Date;
      registros: { alumnoId: string; asistio: boolean }[];
      bloqueado?: boolean | undefined;
    },
    user: AuthUser
  ) {
    return this.crearDesdeFrontend(
      {
        grupoId: input.grupoId,
        fecha: input.fecha,
        bloqueado: input.bloqueado ?? false,
        jugadores: input.registros.map((r) => ({
          jugadorId: r.alumnoId,
          estado: asistioToEstado(r.asistio),
        })),
      },
      user
    );
  }

  async actualizarRegistro(
    claseId: string,
    registroId: string,
    asistio: boolean,
    user: AuthUser
  ) {
    const clase = await db.clase.findUnique({
      where: { id: claseId },
      select: { ...claseSelect, bloqueada: true },
    });
    if (!clase) throw httpError('Sesión de asistencia no encontrada.', 404);

    assertSedeAccess(user, clase.grupo.sedeId);

    if (clase.tipoPase === 'CHEQUEO') {
      throw httpError('Use el endpoint de chequeo para modificar esta sesión.', 400);
    }

    await assertEdicionPaseListaPermitida(
      clase.grupoId,
      clase.fecha,
      clase.bloqueada,
      'editar'
    );

    const registro = await db.registroAsistencia.findFirst({
      where: { id: registroId, claseId },
      select: registroSelect,
    });
    if (!registro) throw httpError('Registro de asistencia no encontrado.', 404);

    return db.registroAsistencia.update({
      where: { id: registroId },
      data: { asistio },
      select: registroSelect,
    });
  }

  async cambiarBloqueo(claseId: string, bloqueado: boolean, user: AuthUser) {
    const clase = await db.clase.findUnique({
      where: { id: claseId },
      select: { ...claseSelect, bloqueada: true },
    });
    if (!clase) throw httpError('Sesión de asistencia no encontrada.', 404);

    assertSedeAccess(user, clase.grupo.sedeId);

    if (clase.tipoPase !== 'PASE_LISTA') {
      throw httpError('Solo aplica al pase de lista.', 400);
    }

    if (clase.bloqueada === bloqueado) {
      const ventana = await this.ventanaParaGrupo(clase.grupoId, clase.fecha, clase.bloqueada);
      return {
        claseId: clase.id,
        bloqueado: clase.bloqueada,
        ventana,
      };
    }

    if (bloqueado) {
      await assertEdicionPaseListaPermitida(clase.grupoId, clase.fecha, false, 'editar');
    } else {
      await assertEdicionPaseListaPermitida(clase.grupoId, clase.fecha, true, 'desbloquear');
    }

    const actualizada = await db.clase.update({
      where: { id: claseId },
      data: { bloqueada: bloqueado },
      select: claseSelect,
    });

    const ventana = await this.ventanaParaGrupo(
      actualizada.grupoId,
      actualizada.fecha,
      actualizada.bloqueada
    );

    return {
      claseId: actualizada.id,
      bloqueado: actualizada.bloqueada,
      ventana,
    };
  }

  async eliminar(claseId: string, user: AuthUser) {
    const clase = await db.clase.findUnique({
      where: { id: claseId },
      select: {
        id: true,
        bloqueada: true,
        tipoPase: true,
        grupoId: true,
        fecha: true,
        grupo: { select: { sedeId: true } },
      },
    });
    if (!clase) throw httpError('Sesión de asistencia no encontrada.', 404);

    assertSedeAccess(user, clase.grupo.sedeId);

    if (clase.tipoPase === 'PASE_LISTA') {
      await assertEdicionPaseListaPermitida(clase.grupoId, clase.fecha, clase.bloqueada, 'eliminar');
    } else if (clase.bloqueada) {
      throw httpError('La asistencia está bloqueada y no puede eliminarse.', 403);
    }

    await db.$transaction(async (tx) => {
      if (clase.tipoPase === 'PASE_LISTA') {
        const chequeos = await tx.clase.findMany({
          where: { claseReferenciaId: claseId, tipoPase: 'CHEQUEO' },
          select: { id: true },
        });
        for (const c of chequeos) {
          await tx.asistencia.deleteMany({ where: { claseId: c.id } });
          await tx.registroAsistencia.deleteMany({ where: { claseId: c.id } });
        }
        await tx.clase.deleteMany({ where: { claseReferenciaId: claseId, tipoPase: 'CHEQUEO' } });
      }
      await tx.asistencia.deleteMany({ where: { claseId } });
      await tx.registroAsistencia.deleteMany({ where: { claseId } });
      await tx.clase.delete({ where: { id: claseId } });
    });

    return { id: claseId, eliminado: true };
  }
}
