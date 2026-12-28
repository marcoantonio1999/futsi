import { AccionCatalogo, EntidadCatalogo, type Prisma } from '@prisma/client';
import db from '../config/database.js';
import { adjuntarBaja, registrarBajaCatalogo } from './registro-baja-catalogo.service.js';
import type { AuthUser } from '../types/auth.types.js';
import { HORARIOS_ENTRENAMIENTO_DEFECTO } from '../constants/horarios-defecto.js';
import { httpError } from '../utils/httpError.js';
import { crearHorariosDefecto } from '../utils/horario-entrenamiento.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';
import { sincronizarPreciosEnInputs } from '../utils/curso-verano-inputs-seed.js';

const sedeSelect = {
  id: true,
  nombre: true,
  direccion: true,
  activo: true,
  fechaActivacion: true,
  fechaDesactivacion: true,
  precioInscripcionCv: true,
  precioSemanalCv: true,
  precioDiarioCv: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { grupos: true, usuarios: true } },
} satisfies Prisma.SedeSelect;

type CreateSedeInput = {
  nombre: string;
  direccion?: string | undefined;
  activo?: boolean | undefined;
  precioInscripcionCv?: number | undefined;
  precioSemanalCv?: number | undefined;
  precioDiarioCv?: number | undefined;
};
type UpdateSedeInput = Partial<CreateSedeInput>;

function datosCambioActivo(activo: boolean, ahora = new Date()): Prisma.SedeUpdateInput {
  return activo
    ? { activo: true, fechaActivacion: ahora, fechaDesactivacion: null }
    : { activo: false, fechaDesactivacion: ahora };
}

function moneyOpt(n: number | undefined): number | undefined {
  if (n === undefined) return undefined;
  return Math.round(Number(n) * 100) / 100;
}

export class SedesService {
  async listar(filters: { activo?: boolean | undefined; incluirInactivas?: boolean } = {}) {
    const where: Prisma.SedeWhereInput = {};
    if (filters.incluirInactivas) {
      // Sin filtro de activo: catálogo completo.
    } else if (filters.activo !== undefined) {
      where.activo = filters.activo;
    } else {
      where.activo = true;
    }

    return adjuntarBaja(
      EntidadCatalogo.SEDE,
      await db.sede.findMany({
        where,
        select: sedeSelect,
        orderBy: { nombre: 'asc' },
      })
    );
  }

  async obtenerPorId(id: string) {
    const sede = await db.sede.findUnique({ where: { id }, select: sedeSelect });
    if (!sede) throw httpError('Sede no encontrada.', 404);
    return sede;
  }

  async crear(data: CreateSedeInput, _user: AuthUser) {
    const activo = data.activo ?? true;
    const ahora = new Date();

    return db.$transaction(async (tx) => {
      const sede = await tx.sede.create({
        data: {
          nombre: data.nombre,
          direccion: data.direccion ?? null,
          activo,
          fechaActivacion: activo ? ahora : null,
          fechaDesactivacion: activo ? null : ahora,
          ...(data.precioInscripcionCv !== undefined
            ? { precioInscripcionCv: data.precioInscripcionCv }
            : {}),
          ...(data.precioSemanalCv !== undefined ? { precioSemanalCv: data.precioSemanalCv } : {}),
          ...(data.precioDiarioCv !== undefined ? { precioDiarioCv: data.precioDiarioCv } : {}),
        },
        select: sedeSelect,
      });

      await crearHorariosDefecto(tx, { sedeId: sede.id }, HORARIOS_ENTRENAMIENTO_DEFECTO);
      return sede;
    });
  }

  async actualizar(id: string, data: UpdateSedeInput, user: AuthUser) {
    const sede = await this.obtenerPorId(id);
    assertSedeAccess(user, id);

    const updateData: Prisma.SedeUpdateInput = {};
    if (data.nombre !== undefined) updateData.nombre = data.nombre;
    if (data.direccion !== undefined) updateData.direccion = data.direccion;
    if (data.activo !== undefined && data.activo !== sede.activo) {
      Object.assign(updateData, datosCambioActivo(data.activo));
    }
    const pi = moneyOpt(data.precioInscripcionCv);
    const ps = moneyOpt(data.precioSemanalCv);
    const pd = moneyOpt(data.precioDiarioCv);
    if (pi !== undefined) updateData.precioInscripcionCv = pi;
    if (ps !== undefined) updateData.precioSemanalCv = ps;
    if (pd !== undefined) updateData.precioDiarioCv = pd;

    const actualizada = await db.sede.update({ where: { id }, data: updateData, select: sedeSelect });

    // Espejo en el único curso de verano de la sede (si existe).
    if (pi !== undefined || ps !== undefined || pd !== undefined) {
      const curso = await db.cursoVerano.findUnique({ where: { sedeId: id }, select: { id: true } });
      if (curso) {
        const cursoUpdate: Prisma.CursoVeranoUpdateInput = {};
        if (pi !== undefined) cursoUpdate.precioInscripcion = pi;
        if (ps !== undefined) cursoUpdate.precioSemanal = ps;
        if (pd !== undefined) cursoUpdate.precioDiario = pd;
        const cursoRow = await db.cursoVerano.update({
          where: { id: curso.id },
          data: cursoUpdate,
          select: {
            id: true,
            precioInscripcion: true,
            precioSemanal: true,
            precioDiario: true,
          },
        });
        await sincronizarPreciosEnInputs(db, curso.id, {
          precioInscripcion: Number(cursoRow.precioInscripcion),
          precioSemanal: Number(cursoRow.precioSemanal),
          precioDiario: Number(cursoRow.precioDiario),
        });
      }
    }

    if (data.activo === false && sede.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.SEDE,
        entidadId: id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizada.nombre,
        realizadoPor: user.id,
      });
    }

    return actualizada;
  }

  async setActivo(
    id: string,
    activo: boolean,
    user: AuthUser,
    accion: AccionCatalogo = AccionCatalogo.BAJA
  ) {
    const sede = await this.obtenerPorId(id);
    assertSedeAccess(user, id);

    if (sede.activo === activo) return sede;

    const actualizada = await db.sede.update({
      where: { id },
      data: datosCambioActivo(activo),
      select: sedeSelect,
    });
    if (activo) return { ...actualizada, bajaRegistro: null };
    const bajaRegistro = await registrarBajaCatalogo({
      entidad: EntidadCatalogo.SEDE,
      entidadId: id,
      accion,
      nombre: actualizada.nombre,
      realizadoPor: user.id,
    });
    return { ...actualizada, bajaRegistro };
  }

  async eliminar(id: string, user: AuthUser) {
    return this.setActivo(id, false, user, AccionCatalogo.BAJA);
  }
}

