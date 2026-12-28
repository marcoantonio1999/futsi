import { AccionCatalogo, EntidadCatalogo, type Prisma } from '@prisma/client';
import db from '../config/database.js';
import {
  listarBajasPorReferencia,
  registrarBajaCatalogo,
} from './registro-baja-catalogo.service.js';
import type {
  ActualizarHorariosInput,
  HorarioSlotInput,
} from '../schema/horario-entrenamiento.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { validarRangoHorario, fusionarHorariosPorDia } from '../utils/horario-entrenamiento.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';

const horarioSelect = {
  id: true,
  sedeId: true,
  grupoId: true,
  diaSemana: true,
  horaInicio: true,
  horaFin: true,
  activo: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.HorarioEntrenamientoSelect;

type HorarioDb = Prisma.HorarioEntrenamientoGetPayload<{ select: typeof horarioSelect }>;

function formatHorario(h: HorarioDb) {
  return {
    id: h.id,
    sedeId: h.sedeId,
    grupoId: h.grupoId,
    diaSemana: h.diaSemana,
    horaInicio: h.horaInicio,
    horaFin: h.horaFin,
    activo: h.activo,
    createdAt: h.createdAt.toISOString(),
    updatedAt: h.updatedAt.toISOString(),
  };
}

function validarSlots(slots: HorarioSlotInput[]) {
  const dias = new Set<string>();
  for (const slot of slots) {
    if (dias.has(slot.diaSemana)) {
      throw httpError(`Día duplicado en horarios: ${slot.diaSemana}.`, 400);
    }
    dias.add(slot.diaSemana);
    validarRangoHorario(slot.horaInicio, slot.horaFin);
  }
}

export class HorariosEntrenamientoService {
  async listarPorSede(sedeId: string, user: AuthUser) {
    assertSedeAccess(user, sedeId);
    const sede = await db.sede.findUnique({ where: { id: sedeId }, select: { id: true, nombre: true } });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    const horarios = await db.horarioEntrenamiento.findMany({
      where: { sedeId, activo: true },
      select: horarioSelect,
      orderBy: { diaSemana: 'asc' },
    });

    return {
      sedeId: sede.id,
      sedeNombre: sede.nombre,
      grupoId: null,
      horarios: horarios.map(formatHorario),
      bajasRecientes: await listarBajasPorReferencia(
        EntidadCatalogo.HORARIO_ENTRENAMIENTO,
        sede.id
      ),
    };
  }

  async listarPorGrupo(grupoId: string, user: AuthUser) {
    const grupo = await db.grupo.findUnique({
      where: { id: grupoId },
      select: { id: true, nombre: true, sedeId: true, sede: { select: { nombre: true } } },
    });
    if (!grupo) throw httpError('Grupo no encontrado.', 404);
    assertSedeAccess(user, grupo.sedeId);

    const [horariosGrupo, horariosSede] = await Promise.all([
      db.horarioEntrenamiento.findMany({
        where: { grupoId, activo: true },
        select: horarioSelect,
        orderBy: { diaSemana: 'asc' },
      }),
      db.horarioEntrenamiento.findMany({
        where: { sedeId: grupo.sedeId, activo: true },
        select: horarioSelect,
        orderBy: { diaSemana: 'asc' },
      }),
    ]);

    const { horarios: efectivos, usaHorarioGrupo } = fusionarHorariosPorDia(
      horariosGrupo,
      horariosSede
    );

    return {
      sedeId: grupo.sedeId,
      sedeNombre: grupo.sede.nombre,
      grupoId: grupo.id,
      grupoNombre: grupo.nombre,
      /** Horarios propios del grupo (vacío = hereda sede). */
      horarios: horariosGrupo.map(formatHorario),
      /** Horarios que aplican al pase de lista (grupo sobrescribe sede por día). */
      horariosEfectivos: efectivos.map((h) => ({
        diaSemana: h.diaSemana,
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
        origen: h.grupoId ? 'grupo' : 'sede',
      })),
      usaHorarioGrupo,
      heredaDeSede: horariosGrupo.length === 0,
      bajasRecientes: await listarBajasPorReferencia(
        EntidadCatalogo.HORARIO_ENTRENAMIENTO,
        grupo.id
      ),
    };
  }

  private async reemplazarHorarios(
    tx: Prisma.TransactionClient,
    where: { sedeId: string } | { grupoId: string },
    slots: HorarioSlotInput[]
  ) {
    const filtro = 'sedeId' in where ? { sedeId: where.sedeId } : { grupoId: where.grupoId };
    const existentes = await tx.horarioEntrenamiento.findMany({
      where: filtro,
      select: horarioSelect,
    });
    const porDia = new Map(existentes.map((h) => [h.diaSemana, h]));
    const diasNuevos = new Set(slots.map((slot) => slot.diaSemana));

    const horarios = [];
    for (const slot of slots) {
      const previo = porDia.get(slot.diaSemana);
      if (previo) {
        const actualizado = await tx.horarioEntrenamiento.update({
          where: { id: previo.id },
          data: {
            horaInicio: slot.horaInicio,
            horaFin: slot.horaFin,
            activo: true,
          },
          select: horarioSelect,
        });
        horarios.push(formatHorario(actualizado));
      } else {
        const creado = await tx.horarioEntrenamiento.create({
          data: {
            ...where,
            diaSemana: slot.diaSemana,
            horaInicio: slot.horaInicio,
            horaFin: slot.horaFin,
            activo: true,
          },
          select: horarioSelect,
        });
        horarios.push(formatHorario(creado));
      }
    }

    const desactivados = [];
    for (const previo of existentes) {
      if (!previo.activo || diasNuevos.has(previo.diaSemana)) continue;
      await tx.horarioEntrenamiento.update({
        where: { id: previo.id },
        data: { activo: false },
      });
      desactivados.push(previo);
    }

    return { horarios, desactivados };
  }

  async actualizarSede(sedeId: string, data: ActualizarHorariosInput, user: AuthUser) {
    assertSedeAccess(user, sedeId);
    const sede = await db.sede.findUnique({ where: { id: sedeId }, select: { id: true, nombre: true } });
    if (!sede) throw httpError('Sede no encontrada.', 404);

    validarSlots(data.horarios);

    const result = await db.$transaction(async (tx) => {
      const sedeHorarios = await this.reemplazarHorarios(tx, { sedeId }, data.horarios);

      let gruposSincronizados = 0;
      if (data.sincronizarGrupos !== false) {
        const grupos = await tx.grupo.findMany({
          where: { sedeId, activo: true },
          select: { id: true },
        });
        for (const g of grupos) {
          await this.reemplazarHorarios(tx, { grupoId: g.id }, data.horarios);
          gruposSincronizados += 1;
        }
      }

      return { ...sedeHorarios, gruposSincronizados };
    });

    for (const quitado of result.desactivados) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.HORARIO_ENTRENAMIENTO,
        entidadId: quitado.id,
        accion: AccionCatalogo.BAJA,
        nombre: `${quitado.diaSemana} ${String(quitado.horaInicio).slice(0, 5)}–${String(quitado.horaFin).slice(0, 5)}`,
        referenciaId: sede.id,
        realizadoPor: user.id,
      });
    }

    return {
      sedeId: sede.id,
      sedeNombre: sede.nombre,
      grupoId: null,
      horarios: result.horarios,
      gruposSincronizados: result.gruposSincronizados,
      bajasRecientes: await listarBajasPorReferencia(
        EntidadCatalogo.HORARIO_ENTRENAMIENTO,
        sede.id
      ),
    };
  }

  async actualizarGrupo(grupoId: string, data: ActualizarHorariosInput, user: AuthUser) {
    const grupo = await db.grupo.findUnique({
      where: { id: grupoId },
      select: { id: true, nombre: true, sedeId: true, sede: { select: { nombre: true } } },
    });
    if (!grupo) throw httpError('Grupo no encontrado.', 404);
    assertSedeAccess(user, grupo.sedeId);

    validarSlots(data.horarios);
    const resultado = await db.$transaction(async (tx) =>
      this.reemplazarHorarios(tx, { grupoId }, data.horarios)
    );
    const horarios = resultado.horarios;

    for (const quitado of resultado.desactivados) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.HORARIO_ENTRENAMIENTO,
        entidadId: quitado.id,
        accion: AccionCatalogo.BAJA,
        nombre: `${quitado.diaSemana} ${String(quitado.horaInicio).slice(0, 5)}–${String(quitado.horaFin).slice(0, 5)} · ${grupo.nombre}`,
        referenciaId: grupo.id,
        realizadoPor: user.id,
      });
    }

    return {
      sedeId: grupo.sedeId,
      sedeNombre: grupo.sede.nombre,
      grupoId: grupo.id,
      grupoNombre: grupo.nombre,
      horarios,
      bajasRecientes: await listarBajasPorReferencia(
        EntidadCatalogo.HORARIO_ENTRENAMIENTO,
        grupo.id
      ),
    };
  }
}
