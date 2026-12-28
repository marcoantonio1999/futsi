import { requiereSedeAsignada, tieneAccesoMultiSede } from '../constants/roles.js';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';
import { httpError } from '../utils/httpError.js';
import { money } from '../utils/money.js';
import { normalizarFechaPagoRegistro } from '../utils/zona-horaria.js';
import type {
  ActualizarDescuentoDeudaInput,
  CrearDeudaCobroInput,
} from '../schema/deuda-cobro.schema.js';
import {
  aplicarDescuentoGrupoEnTx,
  cancelarDeudasPendientesSupersedidasEnTx,
  crearDeudaPendienteEnTx,
  reutilizarDeudaAcademiaExistenteEnTx,
  reutilizarDeudaTorneoExistenteEnTx,
  serializarGrupoCobro,
} from './grupo-cobro.service.js';
import { obtenerAdeudoMensualNetoAlumno } from './adeudos-sync.service.js';
import { obtenerAdeudoNetoInscripcionCursoVerano } from './curso-verano-pagos.service.js';
import { obtenerAdeudoNetoEquipoTorneo } from './torneos.service.js';

export class DeudaCobroService {
  private async resolverSedeListado(
    user: AuthUser,
    filters: {
      alumnoId?: string;
      inscripcionId?: string;
      equipoTorneoId?: string;
    }
  ): Promise<string> {
    if (filters.alumnoId) {
      const alumno = await db.alumno.findUnique({
        where: { id: filters.alumnoId },
        select: { grupo: { select: { sedeId: true } } },
      });
      if (alumno?.grupo.sedeId) {
        assertSedeAccess(user, alumno.grupo.sedeId);
        return alumno.grupo.sedeId;
      }
    }

    if (filters.inscripcionId) {
      const insc = await db.inscripcionCursoVerano.findUnique({
        where: { id: filters.inscripcionId },
        select: { cursoVerano: { select: { sedeId: true } } },
      });
      if (insc?.cursoVerano.sedeId) {
        assertSedeAccess(user, insc.cursoVerano.sedeId);
        return insc.cursoVerano.sedeId;
      }
    }

    if (filters.equipoTorneoId) {
      const equipo = await db.equipoTorneo.findUnique({
        where: { id: filters.equipoTorneoId },
        select: { torneo: { select: { sedeId: true } } },
      });
      if (equipo?.torneo.sedeId) {
        assertSedeAccess(user, equipo.torneo.sedeId);
        return equipo.torneo.sedeId;
      }
    }

    if (user.sedeId) return user.sedeId;

    if (requiereSedeAsignada(user.rol) || !tieneAccesoMultiSede(user.rol)) {
      throw httpError('Usuario sin sede asignada.', 400);
    }

    throw httpError('Indica alumnoId, inscripcionId o equipoTorneoId para listar deudas.', 400);
  }

  private async resolverSedeId(user: AuthUser, sedeId?: string): Promise<string> {
    const id = sedeId ?? user.sedeId;
    if (!id) throw httpError('Indica la sede.', 400);
    assertSedeAccess(user, id);
    return id;
  }

  async crear(user: AuthUser, input: CrearDeudaCobroInput) {
    const sedeId = await this.resolverSedeId(user, input.sedeId);
    const montoBruto = money(input.montoBruto);
    const montoDescuento = money(Math.min(input.montoDescuento ?? 0, montoBruto));
    const montoNeto = money(montoBruto - montoDescuento);
    const fecha = normalizarFechaPagoRegistro(input.fecha ?? new Date());

    if (input.origen === 'ACADEMIA') {
      const alumno = await db.alumno.findUnique({
        where: { id: input.alumnoId! },
        select: { id: true, grupo: { select: { sedeId: true } } },
      });
      if (!alumno) throw httpError('Alumno no encontrado.', 404);
      if (alumno.grupo.sedeId !== sedeId) {
        throw httpError('El alumno no pertenece a la sede indicada.', 400);
      }
    }

    if (input.origen === 'CURSO_VERANO') {
      const insc = await db.inscripcionCursoVerano.findFirst({
        where: {
          id: input.inscripcionId!,
          cursoVeranoId: input.cursoVeranoId!,
        },
        select: { id: true, cursoVerano: { select: { sedeId: true } } },
      });
      if (!insc) throw httpError('Inscripción no encontrada.', 404);
      if (insc.cursoVerano.sedeId !== sedeId) {
        throw httpError('La inscripción no pertenece a la sede indicada.', 400);
      }
    }

    if (input.origen === 'TORNEO') {
      const equipo = await db.equipoTorneo.findUnique({
        where: { id: input.equipoTorneoId! },
        select: { id: true, torneo: { select: { sedeId: true } } },
      });
      if (!equipo) throw httpError('Equipo no encontrado.', 404);
      if (!equipo.torneo.sedeId || equipo.torneo.sedeId !== sedeId) {
        throw httpError('El equipo no pertenece a la sede indicada.', 400);
      }
    }

    const grupo = await db.$transaction(async (tx) => {
      if (input.origen === 'ACADEMIA' && input.alumnoId) {
        const reutilizada = await reutilizarDeudaAcademiaExistenteEnTx(tx, {
          alumnoId: input.alumnoId,
          conceptoAcademia: input.conceptoAcademia ?? null,
          conceptoTexto: input.conceptoTexto,
          montoBruto,
          montoDescuento,
          montoNeto,
          motivoDescuento: input.motivoDescuento ?? null,
          tipoDescuentoId: input.tipoDescuentoId ?? null,
        });
        if (reutilizada) return reutilizada;

        await cancelarDeudasPendientesSupersedidasEnTx(tx, {
          origen: 'ACADEMIA',
          alumnoId: input.alumnoId,
          conceptoAcademia: input.conceptoAcademia ?? null,
          conceptoTexto: input.conceptoTexto,
        });
      }

      if (input.origen === 'TORNEO' && input.equipoTorneoId) {
        const reutilizada = await reutilizarDeudaTorneoExistenteEnTx(tx, {
          equipoTorneoId: input.equipoTorneoId,
          conceptoTexto: input.conceptoTexto,
          montoBruto,
          montoDescuento,
          montoNeto,
          motivoDescuento: input.motivoDescuento ?? null,
          tipoDescuentoId: input.tipoDescuentoId ?? null,
        });
        if (reutilizada) {
          await cancelarDeudasPendientesSupersedidasEnTx(tx, {
            origen: 'TORNEO',
            equipoTorneoId: input.equipoTorneoId,
            exceptId: reutilizada.id,
            conceptoTexto: input.conceptoTexto,
            conceptoTextoPrefijos: ['Cuota torneo', 'Abono '],
          });
          return reutilizada;
        }

        const ct = (input.conceptoTexto ?? '').trim();
        const esCuotaInscripcion =
          /^cuota\s*torneo/i.test(ct) ||
          /^abono\s/i.test(ct) ||
          /^pago\s+torneo/i.test(ct);
        await cancelarDeudasPendientesSupersedidasEnTx(tx, {
          origen: 'TORNEO',
          equipoTorneoId: input.equipoTorneoId,
          ...(ct ? { conceptoTexto: ct } : {}),
          ...(esCuotaInscripcion
            ? { conceptoTextoPrefijos: ['Cuota torneo', 'Abono '] }
            : {}),
        });
      }

      if (input.origen === 'CURSO_VERANO' && input.inscripcionId) {
        await cancelarDeudasPendientesSupersedidasEnTx(tx, {
          origen: 'CURSO_VERANO',
          inscripcionCursoVeranoId: input.inscripcionId,
          conceptoTexto: input.conceptoTexto,
        });
      }

      return crearDeudaPendienteEnTx(tx, {
        origen: input.origen,
        sedeId,
        montoBruto,
        montoDescuento,
        motivoDescuento: input.motivoDescuento ?? null,
        tipoDescuentoId: input.tipoDescuentoId ?? null,
        montoNeto,
        registradoPor: user.id,
        fecha,
        conceptoTexto: input.conceptoTexto,
        alumnoId: input.alumnoId ?? null,
        mesAplicado: input.mesAplicado ?? null,
        conceptoAcademia: input.conceptoAcademia ?? null,
        inscripcionId: input.inscripcionId ?? null,
        cursoVeranoId: input.cursoVeranoId ?? null,
        concepto: input.conceptoCursoVerano ?? null,
        semana: input.semana ?? null,
        cantidad: input.cantidad ?? 1,
        fechaInicio: input.fechaInicio ?? null,
        equipoTorneoId: input.equipoTorneoId ?? null,
      });
    });

    return serializarGrupoCobro(grupo);
  }

  async actualizarDescuento(
    user: AuthUser,
    deudaId: string,
    input: ActualizarDescuentoDeudaInput
  ) {
    const existente = await db.grupoCobro.findUnique({
      where: { id: deudaId },
      select: { sedeId: true, montoBruto: true },
    });
    if (!existente) throw httpError('Deuda de cobro no encontrada.', 404);
    assertSedeAccess(user, existente.sedeId);

    const montoDescuento = Math.min(money(input.montoDescuento), money(existente.montoBruto));

    const grupo = await db.$transaction(async (tx) =>
      aplicarDescuentoGrupoEnTx(tx, deudaId, {
        montoDescuento,
        motivoDescuento: input.motivoDescuento ?? null,
        tipoDescuentoId: input.tipoDescuentoId ?? null,
      })
    );

    return serializarGrupoCobro(grupo);
  }

  async obtener(user: AuthUser, deudaId: string) {
    const grupo = await db.grupoCobro.findUnique({
      where: { id: deudaId },
      include: {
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
          orderBy: { numeroAbono: 'asc' },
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
          orderBy: { numeroAbono: 'asc' },
        },
        pagosTorneo: {
          select: {
            id: true,
            monto: true,
            montoDescuento: true,
            numeroAbono: true,
            fecha: true,
          },
          orderBy: { numeroAbono: 'asc' },
        },
      },
    });
    if (!grupo) throw httpError('Deuda de cobro no encontrada.', 404);
    assertSedeAccess(user, grupo.sedeId);
    return serializarGrupoCobro(grupo);
  }

  async listar(
    user: AuthUser,
    filters: {
      origen?: CrearDeudaCobroInput['origen'];
      alumnoId?: string;
      inscripcionId?: string;
      equipoTorneoId?: string;
      estado?: 'PENDIENTE' | 'ABIERTO' | 'CUBIERTO' | 'CANCELADO';
    }
  ) {
    const sedeId = await this.resolverSedeListado(user, filters);

    const grupos = await db.grupoCobro.findMany({
      where: {
        ...(filters.alumnoId
          ? { alumnoId: filters.alumnoId }
          : filters.inscripcionId
            ? { inscripcionCursoVeranoId: filters.inscripcionId }
            : filters.equipoTorneoId
              ? { equipoTorneoId: filters.equipoTorneoId }
              : { sedeId }),
        ...(filters.origen ? { origen: filters.origen } : {}),
        ...(filters.estado
          ? { estado: filters.estado }
          : { estado: { in: ['PENDIENTE', 'ABIERTO'] } }),
      },
      include: {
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
          orderBy: { numeroAbono: 'asc' },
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
          orderBy: { numeroAbono: 'asc' },
        },
        pagosTorneo: {
          select: {
            id: true,
            monto: true,
            montoDescuento: true,
            numeroAbono: true,
            fecha: true,
          },
          orderBy: { numeroAbono: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const rows = grupos.map((g) => serializarGrupoCobro(g));
    if (filters.estado) return rows;

    const adeudoNetoPorAlumno = new Map<string, number>();
    const adeudoNetoPorEquipo = new Map<string, number>();
    const adeudoNetoPorInscripcion = new Map<string, number>();

    const mismoSujetoGrupo = (
      a: (typeof grupos)[number],
      b: (typeof grupos)[number]
    ): boolean => {
      if (a.alumnoId && b.alumnoId === a.alumnoId) return true;
      if (a.equipoTorneoId && b.equipoTorneoId === a.equipoTorneoId) return true;
      if (a.inscripcionCursoVeranoId && b.inscripcionCursoVeranoId === a.inscripcionCursoVeranoId) {
        return true;
      }
      return false;
    };

    const mismoConceptoGrupo = (
      g: (typeof grupos)[number],
      otra: (typeof grupos)[number]
    ): boolean =>
      Boolean(
        (g.conceptoAcademia && otra.conceptoAcademia === g.conceptoAcademia) ||
          ((g.conceptoTexto ?? '').trim().toLowerCase() !== '' &&
            (otra.conceptoTexto ?? '').trim().toLowerCase() ===
              (g.conceptoTexto ?? '').trim().toLowerCase())
      );

    // Sanea huérfanos / deudas PENDIENTE abandonadas al crear otra del mismo concepto.
    const vivos = [];
    for (const g of grupos) {
      const sinAbonos =
        (g.pagosAcademia?.length ?? 0) +
          (g.pagosCursoVerano?.length ?? 0) +
          (g.pagosTorneo?.length ?? 0) ===
        0;

      // ABIERTO sin pagos → cancelado (pago anulado sin reconciliar).
      if (g.estado === 'ABIERTO' && sinAbonos) {
        await db.grupoCobro.update({
          where: { id: g.id },
          data: { estado: 'CANCELADO', montoPagado: 0 },
        });
        continue;
      }

      // PENDIENTE sin pagos supersedida por otra deuda más nueva del mismo concepto.
      if (g.estado === 'PENDIENTE' && sinAbonos) {
        const hayMasNueva = grupos.some(
          (otra) =>
            otra.id !== g.id &&
            mismoSujetoGrupo(g, otra) &&
            otra.createdAt > g.createdAt &&
            (otra.estado === 'PENDIENTE' || otra.estado === 'ABIERTO') &&
            mismoConceptoGrupo(g, otra)
        );
        if (hayMasNueva) {
          await db.grupoCobro.update({
            where: { id: g.id },
            data: { estado: 'CANCELADO' },
          });
          continue;
        }

        // PENDIENTE fantasma: sujeto ya al corriente según adeudos reales.
        if (g.origen === 'ACADEMIA' && g.alumnoId && g.conceptoAcademia === 'MENSUALIDAD') {
          let neto = adeudoNetoPorAlumno.get(g.alumnoId);
          if (neto == null) {
            neto = await obtenerAdeudoMensualNetoAlumno(g.alumnoId);
            adeudoNetoPorAlumno.set(g.alumnoId, neto);
          }
          if (neto <= 0) {
            await db.grupoCobro.update({
              where: { id: g.id },
              data: { estado: 'CANCELADO' },
            });
            continue;
          }
        }

        if (g.origen === 'TORNEO' && g.equipoTorneoId) {
          const concepto = String(g.conceptoTexto || '').trim();
          // No cancelar cargos intencionales de adelanto/anticipo aunque el equipo esté al corriente.
          const esAdelantoIntencional = /^(Adelanto|Anticipo)\b/i.test(concepto);
          if (!esAdelantoIntencional) {
            let neto = adeudoNetoPorEquipo.get(g.equipoTorneoId);
            if (neto == null) {
              neto = await obtenerAdeudoNetoEquipoTorneo(g.equipoTorneoId);
              adeudoNetoPorEquipo.set(g.equipoTorneoId, neto);
            }
            if (neto <= 0) {
              await db.grupoCobro.update({
                where: { id: g.id },
                data: { estado: 'CANCELADO' },
              });
              continue;
            }
          }
        }

        if (g.origen === 'CURSO_VERANO' && g.inscripcionCursoVeranoId) {
          let neto = adeudoNetoPorInscripcion.get(g.inscripcionCursoVeranoId);
          if (neto == null) {
            neto = await obtenerAdeudoNetoInscripcionCursoVerano(g.inscripcionCursoVeranoId);
            adeudoNetoPorInscripcion.set(g.inscripcionCursoVeranoId, neto);
          }
          if (neto <= 0) {
            await db.grupoCobro.update({
              where: { id: g.id },
              data: { estado: 'CANCELADO' },
            });
            continue;
          }
        }
      }

      const serializado = serializarGrupoCobro(g);
      if (
        serializado.estado !== 'CANCELADO' &&
        serializado.estado !== 'CUBIERTO' &&
        serializado.pendiente > 0.009
      ) {
        vivos.push(serializado);
      }
    }
    return vivos;
  }
}
