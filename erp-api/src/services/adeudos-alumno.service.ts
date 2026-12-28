import type { Prisma } from '@prisma/client';
import db from '../config/database.js';
import { requiereSedeAsignada, Rol, tieneAccesoMultiSede } from '../constants/roles.js';
import type {
  AdeudosMensualesQuery,
  DeudoresAcademiaQuery,
  JustificarAdeudoInput,
} from '../schema/adeudos-alumno.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import {
  calcularAdeudosAlumno,
  isoMes,
  labelMes,
  mesAnterior,
  mesDesdeCobrableAlta,
  type ResumenAdeudosCalculado,
} from '../utils/adeudos-alumno.js';
import { httpError } from '../utils/httpError.js';
import { obtenerTarifaMensualSede } from '../utils/tarifa-mensual-sede.js';
import {
  aplicarAjusteMesHasta,
  resolverAjusteBajaPorAlumnos,
} from './ajuste-baja-adeudo.service.js';
import {
  cargarTemporadaAcademiaActiva,
  maxMes,
  metaTemporadaRespuesta,
  minMes,
  resolverRangoMesesAcademia,
  topeAnticiposAcademia,
} from '../utils/temporada-academia-rango.js';
import {
  cargarMovimientosAdeudoAlumno,
  cargarMovimientosAdeudoPorAlumnos,
  adeudoMensualNeto,
  sincronizarEstatusAdeudoAlumno,
} from './adeudos-sync.service.js';
import {
  asegurarJustificacionVigente,
} from '../utils/justificacion-alumno.js';
import {
  aplicarJustificacionAlumnoEnTx,
  esTipoJustificacionCobro,
} from './verificacion-descuento.service.js';

function esConceptoLigaLocal(label: string): boolean {
  const t = label.trim().toLowerCase();
  return t === 'liga local' || t === 'liga' || t.startsWith('liga ');
}

const MESES_MAX_DEFAULT = 24;
/** Sin temporada ni `meses` en query → lookback máximo. */
const DEUDORES_MESES_MAX = 36;

export class AdeudosAlumnoService {
  private async obtenerAlumnoConAcceso(alumnoId: string, user: AuthUser) {
    const alumno = await db.alumno.findUnique({
      where: { id: alumnoId },
      select: {
        id: true,
        createdAt: true,
        activo: true,
        fechaDesactivacion: true,
        estatusPago: true,
        justificacion: true,
        justificacionVigenteMes: true,
        grupoId: true,
        grupo: { select: { sedeId: true, tarifaMensual: true } },
      },
    });

    if (!alumno) throw httpError('Alumno no encontrado.', 404);

    if (requiereSedeAsignada(user.rol)) {
      if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
      if (user.sedeId !== alumno.grupo.sedeId) {
        throw httpError('No puedes consultar adeudos de alumnos de otra sede.', 403);
      }
    } else if (!tieneAccesoMultiSede(user.rol)) {
      throw httpError('No tienes permisos para consultar adeudos.', 403);
    }

    return alumno;
  }

  private async resolverTarifaMensual(
    alumno: { grupo: { sedeId: string; tarifaMensual: { toString(): string } } },
    query: AdeudosMensualesQuery
  ): Promise<number> {
    if (query.tarifaMensual !== undefined) return query.tarifaMensual;
    const tarifa = await obtenerTarifaMensualSede(
      alumno.grupo.sedeId,
      Number(alumno.grupo.tarifaMensual)
    );
    if (!tarifa || tarifa <= 0) {
      throw httpError('El grupo no tiene tarifa mensual configurada.', 400);
    }
    return tarifa;
  }

  async obtenerAdeudosMensuales(
    alumnoId: string,
    user: AuthUser,
    query: AdeudosMensualesQuery,
    options: { sincronizarEstatus?: boolean } = {}
  ): Promise<ResumenAdeudosCalculado> {
    const alumno = await this.obtenerAlumnoConAcceso(alumnoId, user);
    const vig = await asegurarJustificacionVigente(alumnoId);
    const tarifaMensual = await this.resolverTarifaMensual(alumno, query);
    const mesHastaQuery = query.mesHasta ?? isoMes(new Date());
    const mesesMax = query.mesesMaximos ?? MESES_MAX_DEFAULT;
    const temporada = await cargarTemporadaAcademiaActiva();
    const mesDesdeCreacion = mesDesdeCobrableAlta(alumno.createdAt);

    const rango = resolverRangoMesesAcademia({
      mesDesdeAlta: mesDesdeCreacion,
      mesHastaRef: mesHastaQuery,
      temporada,
      mesesMaximos: mesesMax,
    });
    let { mesDesde, mesHasta } = rango;
    const ajustes = await resolverAjusteBajaPorAlumnos(
      [
        {
          id: alumno.id,
          activo: alumno.activo,
          fechaDesactivacion: alumno.fechaDesactivacion,
        },
      ],
      mesHasta
    );
    const ajusteAplicado = aplicarAjusteMesHasta(
      mesHasta,
      mesDesde,
      ajustes.get(alumno.id) ?? { mesHasta, mesesSinCargo: [] }
    );
    mesHasta = ajusteAplicado.mesHasta;
    const mesesSinCargo = ajusteAplicado.mesesSinCargo;

    // Alta a fin de mes: el primer mes cobrable puede ser el siguiente.
    if (!temporada && mesDesde > mesHastaQuery) {
      mesHasta = mesDesde;
    }

    const [movimientos, justificaciones, justificacionesPago] = await Promise.all([
      cargarMovimientosAdeudoAlumno(alumnoId),
      db.justificacionAdeudoAlumno.findMany({
        where: { alumnoId },
        include: { usuario: { select: { id: true, nombre: true, email: true, rol: true } } },
        orderBy: { mes: 'desc' },
      }),
      db.justificacionPago.findMany({
        where: { alumnoId },
        include: { usuario: { select: { id: true, nombre: true } } },
      }),
    ]);

    // Incluir meses futuros con pago dirigido (anticipos) dentro de la temporada.
    const topeFuturo = topeAnticiposAcademia(mesHastaQuery, temporada);
    for (const mov of movimientos) {
      const m = typeof mov.mesAplicado === 'string' ? mov.mesAplicado.trim() : '';
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m > mesHasta && m <= topeFuturo) {
        if (!temporada || m >= temporada.mesDesde) {
          mesHasta = m;
        }
      }
    }

    const resumen = calcularAdeudosAlumno({
      movimientos,
      tarifaMensual,
      mesDesde,
      mesHasta,
      mesActual: mesHastaQuery,
      mesHastaAnticipos: topeAnticiposAcademia(mesHastaQuery, temporada),
      mesesSinCargo,
      justificaciones: justificaciones.map((j) => ({
        mes: j.mes,
        razon: j.razon,
        justificadoPor: j.usuario.nombre,
        justificadoPorId: j.usuario.id,
        justificadoPorEmail: j.usuario.email,
        justificadoPorRol: j.usuario.rol,
        justificadoEn: j.createdAt,
      })),
      descuentosJustificacionPago: justificacionesPago.map((j) => ({
        mes: j.mes,
        monto: Number(j.monto),
      })),
      justificacionesPagoDetalle: justificacionesPago.map((j) => ({
        mes: j.mes,
        tipo: j.tipo,
        comentarios: j.comentarios,
        porcentajeDescuento: j.porcentajeDescuento,
        monto: Number(j.monto),
        justificadoPor: j.usuario.nombre,
        justificadoEn: j.createdAt,
      })),
    });

    if (options.sincronizarEstatus !== false) {
      await sincronizarEstatusAdeudoAlumno(alumnoId);
    }

    return {
      ...resumen,
      temporada: metaTemporadaRespuesta(temporada),
      justificacionAlumno: vig.justificacion,
    };
  }

  async listarJustificaciones(alumnoId: string, user: AuthUser) {
    await this.obtenerAlumnoConAcceso(alumnoId, user);

    const filas = await db.justificacionAdeudoAlumno.findMany({
      where: { alumnoId },
      include: {
        usuario: { select: { id: true, nombre: true, email: true, rol: true } },
      },
      orderBy: { mes: 'desc' },
    });

    return filas.map((j) => ({
      id: j.id,
      mes: j.mes,
      razon: j.razon,
      justificadoPor: {
        id: j.usuario.id,
        nombre: j.usuario.nombre,
        email: j.usuario.email,
        rol: j.usuario.rol,
      },
      justificadoEn: j.createdAt.toISOString(),
    }));
  }

  async justificarAdeudo(
    alumnoId: string,
    user: AuthUser,
    input: JustificarAdeudoInput,
    query: AdeudosMensualesQuery
  ): Promise<ResumenAdeudosCalculado> {
    if (
      user.rol !== Rol.ADMIN &&
      user.rol !== Rol.COORDINADOR &&
      user.rol !== Rol.GERENTE_ZONA
    ) {
      throw httpError('Solo coordinadores, gerentes de zona o administradores pueden justificar adeudos.', 403);
    }

    await this.obtenerAlumnoConAcceso(alumnoId, user);
    const tipoEnviado = esTipoJustificacionCobro(input.tipo) ? input.tipo : null;
    const vig = await asegurarJustificacionVigente(alumnoId);
    const tipoAplicar =
      tipoEnviado ??
      (vig.justificacion === 'PERMISO' || vig.justificacion === 'LESION'
        ? vig.justificacion
        : null);
    if (!tipoAplicar) {
      throw httpError(
        'Selecciona si la justificación es permiso, lesión o ingreso tardío.',
        400
      );
    }

    const comentarios = (input.comentarios ?? input.razon ?? '').trim();
    if (comentarios.length < 3) {
      throw httpError('Indica comentarios de la justificación.', 400);
    }

    const existentePago = await db.justificacionPago.findUnique({
      where: { alumnoId_mes: { alumnoId, mes: input.mes } },
    });
    if (existentePago) {
      throw httpError(`Ya existe una justificación de pago para el mes ${input.mes}.`, 409);
    }

    // Calcular adeudo del mes sin aplicar aún esta justificación.
    const previo = await this.obtenerAdeudosMensuales(alumnoId, user, query, {
      sincronizarEstatus: false,
    });
    const mesRow = previo.meses.find((m) => m.mes === input.mes);
    if (!mesRow) {
      throw httpError(`El mes ${input.mes} no está en el periodo de adeudos.`, 400);
    }
    if (mesRow.estado === 'justificado') {
      throw httpError(`El mes ${input.mes} ya está justificado.`, 409);
    }
    const baseMonto = mesRow.montoExigible > 0 ? mesRow.montoExigible : mesRow.montoAdeudado;
    if (!(baseMonto > 0)) {
      throw httpError(`El mes ${input.mes} no tiene adeudo para justificar.`, 400);
    }

    const modo =
      input.modo ??
      (input.montoDescuento != null && input.porcentajeDescuento == null ? 'MONTO' : 'PORCENTAJE');
    let porcentaje: number;
    let montoDescuento: number;
    if (modo === 'MONTO') {
      const pedido = Math.round(Number(input.montoDescuento) * 100) / 100;
      if (!(pedido > 0)) {
        throw httpError('Indica el valor a descontar.', 400);
      }
      if (pedido > baseMonto + 0.009) {
        throw httpError(
          `El valor a descontar no puede superar el adeudo del mes ($${baseMonto.toFixed(2)}).`,
          400
        );
      }
      montoDescuento = Math.min(pedido, Math.round(baseMonto * 100) / 100);
      porcentaje =
        montoDescuento >= baseMonto - 0.009
          ? 100
          : Math.max(1, Math.min(99, Math.round((montoDescuento / baseMonto) * 100)));
    } else {
      if (input.porcentajeDescuento == null) {
        throw httpError('Indica el porcentaje de descuento (1 a 100).', 400);
      }
      porcentaje = input.porcentajeDescuento;
      montoDescuento =
        porcentaje >= 100
          ? Math.round(baseMonto * 100) / 100
          : Math.round(((baseMonto * porcentaje) / 100) * 100) / 100;
    }

    await db.$transaction(async (tx) => {
      await aplicarJustificacionAlumnoEnTx(tx, alumnoId, tipoAplicar);
      await tx.justificacionPago.create({
        data: {
          alumnoId,
          mes: input.mes,
          tipo: tipoAplicar,
          comentarios,
          porcentajeDescuento: porcentaje,
          monto: montoDescuento,
          justificadoPor: user.id,
        },
      });

      // Cubre el mes completo: además marca el mes como justificado.
      if (porcentaje >= 100 || montoDescuento >= baseMonto - 0.009) {
        const existente = await tx.justificacionAdeudoAlumno.findUnique({
          where: { alumnoId_mes: { alumnoId, mes: input.mes } },
        });
        if (!existente) {
          await tx.justificacionAdeudoAlumno.create({
            data: {
              alumnoId,
              mes: input.mes,
              razon: comentarios,
              justificadoPor: user.id,
            },
          });
        }
      }
    });

    return this.obtenerAdeudosMensuales(alumnoId, user, query);
  }

  /**
   * Lista los alumnos de academia con adeudo pendiente, por sede completa o por grupo.
   * Por defecto acota a la temporada activa (inicio–fin). Sin temporada, historial desde el alta.
   * `meses` acota opcionalmente la ventana (máx. 36) dentro de ese rango.
   */
  async listarDeudores(user: AuthUser, query: DeudoresAcademiaQuery) {
    const where = await this.buildDeudoresWhere(user, query);
    const filtroMesAdeudo = query.mesAdeudo?.trim() || null;
    const soloLiga = query.soloLiga === true;

    const temporada = await cargarTemporadaAcademiaActiva();
    const mesHastaRef = filtroMesAdeudo ?? query.mesHasta ?? isoMes(new Date());
    let mesHasta = temporada
      ? minMes(mesHastaRef, temporada.mesHasta)
      : mesHastaRef;
    const mesesFiltro =
      filtroMesAdeudo != null
        ? 1
        : query.meses != null
          ? Math.min(Math.max(1, query.meses), DEUDORES_MESES_MAX)
          : null;
    let mesDesdeVentana =
      filtroMesAdeudo != null
        ? filtroMesAdeudo
        : mesesFiltro != null
          ? mesAnterior(mesHasta, mesesFiltro - 1)
          : temporada?.mesDesde ?? null;
    if (temporada && mesDesdeVentana != null) {
      mesDesdeVentana = maxMes(mesDesdeVentana, temporada.mesDesde);
    }
    if (filtroMesAdeudo) {
      mesHasta = temporada ? minMes(filtroMesAdeudo, temporada.mesHasta) : filtroMesAdeudo;
      mesDesdeVentana = temporada
        ? maxMes(filtroMesAdeudo, temporada.mesDesde)
        : filtroMesAdeudo;
    }

    const alumnos = await db.alumno.findMany({
      where,
      select: {
        id: true,
        nombre: true,
        apellido: true,
        telefono: true,
        createdAt: true,
        activo: true,
        fechaDesactivacion: true,
        estatusPago: true,
        ligaLocalPerdonada: true,
        grupoId: true,
        grupo: { select: { id: true, nombre: true, sedeId: true, tarifaMensual: true } },
      },
      orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
    });

    const mesDesdeGlobal =
      mesDesdeVentana ??
      (alumnos.length > 0
        ? alumnos.reduce((min, a) => {
            const m = mesDesdeCobrableAlta(a.createdAt);
            return m < min ? m : min;
          }, mesHasta)
        : mesHasta);
    const mesDesdeGlobalClamped =
      temporada != null ? maxMes(mesDesdeGlobal, temporada.mesDesde) : mesDesdeGlobal;

    const base = {
      mesDesde: mesDesdeGlobalClamped,
      mesHasta,
      meses: mesesFiltro ?? 0,
      sedeId: query.sedeId ?? (requiereSedeAsignada(user.rol) ? user.sedeId ?? null : null),
      grupoId: query.grupoId ?? null,
      temporada: metaTemporadaRespuesta(temporada),
      totalDeudores: 0,
      totalAdeudoPendiente: 0,
      deudores: [] as Array<Record<string, unknown>>,
    };

    if (alumnos.length === 0) return base;

    const tarifaPorSede = new Map<string, number>();
    const resolverTarifaDeudor = async (alumno: (typeof alumnos)[number]): Promise<number> => {
      const sedeAlumno = alumno.grupo.sedeId;
      const cached = tarifaPorSede.get(sedeAlumno);
      if (cached != null && cached > 0) return cached;
      const tarifa = await obtenerTarifaMensualSede(
        sedeAlumno,
        Number(alumno.grupo.tarifaMensual)
      );
      if (tarifa > 0) tarifaPorSede.set(sedeAlumno, tarifa);
      return tarifa;
    };

    const alumnoIds = alumnos.map((a) => a.id);
    const ajustesBaja = await resolverAjusteBajaPorAlumnos(
      alumnos.map((a) => ({
        id: a.id,
        activo: a.activo,
        fechaDesactivacion: a.fechaDesactivacion,
      })),
      mesHasta
    );

    const [movPorAlumno, justificaciones, justificacionesPago, gruposAbiertos] = await Promise.all([
      cargarMovimientosAdeudoPorAlumnos(alumnoIds),
      db.justificacionAdeudoAlumno.findMany({
        where: {
          alumnoId: { in: alumnoIds },
          ...(mesDesdeVentana ? { mes: { gte: mesDesdeVentana, lte: mesHasta } } : {}),
        },
        include: { usuario: { select: { id: true, nombre: true } } },
      }),
      // Misma fuente que GET .../adeudos-mensuales: descuentos parciales por mes.
      db.justificacionPago.findMany({
        where: {
          alumnoId: { in: alumnoIds },
          ...(mesDesdeVentana ? { mes: { gte: mesDesdeVentana, lte: mesHasta } } : {}),
        },
        select: { alumnoId: true, mes: true, monto: true },
      }),
      db.grupoCobro.findMany({
        where: {
          alumnoId: { in: alumnoIds },
          origen: 'ACADEMIA',
          estado: { in: ['PENDIENTE', 'ABIERTO'] },
        },
        select: {
          alumnoId: true,
          montoNeto: true,
          montoPagado: true,
          conceptoTexto: true,
          conceptoAcademia: true,
        },
      }),
    ]);

    const justPorAlumno = new Map<string, typeof justificaciones>();
    for (const j of justificaciones) {
      const arr = justPorAlumno.get(j.alumnoId) ?? [];
      arr.push(j);
      justPorAlumno.set(j.alumnoId, arr);
    }

    const justPagoPorAlumno = new Map<string, Array<{ mes: string; monto: number }>>();
    for (const j of justificacionesPago) {
      const arr = justPagoPorAlumno.get(j.alumnoId) ?? [];
      arr.push({ mes: j.mes, monto: Number(j.monto) });
      justPagoPorAlumno.set(j.alumnoId, arr);
    }

    const perdonLigaPorAlumno = new Map(
      alumnos.map((a) => [a.id, a.ligaLocalPerdonada === true] as const)
    );

    const pendienteGrupoPorAlumno = new Map<string, number>();
    const conceptosGrupoPorAlumno = new Map<string, Array<{ label: string; monto: number }>>();
    for (const g of gruposAbiertos) {
      if (!g.alumnoId) continue;
      const pendiente = Math.round(
        Math.max(0, Number(g.montoNeto) - Number(g.montoPagado)) * 100
      ) / 100;
      if (pendiente <= 0.009) continue;
      const label =
        (g.conceptoTexto ?? g.conceptoAcademia ?? 'Otro concepto').toString().trim() ||
        'Otro concepto';
      // Liga Local perdonada: no cuenta como deuda en deudores (alineado con ficha/cobro).
      if (perdonLigaPorAlumno.get(g.alumnoId) && esConceptoLigaLocal(label)) continue;
      pendienteGrupoPorAlumno.set(
        g.alumnoId,
        Math.round(((pendienteGrupoPorAlumno.get(g.alumnoId) ?? 0) + pendiente) * 100) / 100
      );
      const arr = conceptosGrupoPorAlumno.get(g.alumnoId) ?? [];
      arr.push({ label, monto: pendiente });
      conceptosGrupoPorAlumno.set(g.alumnoId, arr);
    }

    const deudores: Array<Record<string, unknown>> = [];
    let totalAdeudoPendiente = 0;

    for (const alumno of alumnos) {
      const tarifa = await resolverTarifaDeudor(alumno);
      const mesCreacion = mesDesdeCobrableAlta(alumno.createdAt);
      let mesDesde =
        mesDesdeVentana != null
          ? mesCreacion > mesDesdeVentana
            ? mesCreacion
            : mesDesdeVentana
          : mesCreacion;
      if (temporada) mesDesde = maxMes(mesDesde, temporada.mesDesde);

      let adeudoMensual = 0;
      let resumen: ResumenAdeudosCalculado | null = null;
      const ajusteAlumno = aplicarAjusteMesHasta(
        mesHasta,
        mesDesde,
        ajustesBaja.get(alumno.id) ?? { mesHasta, mesesSinCargo: [] }
      );
      if (tarifa > 0 && mesDesde <= ajusteAlumno.mesHasta) {
        resumen = calcularAdeudosAlumno({
          movimientos: movPorAlumno.get(alumno.id) ?? [],
          tarifaMensual: tarifa,
          mesDesde,
          mesHasta: ajusteAlumno.mesHasta,
          mesActual: mesHastaRef,
          mesHastaAnticipos: topeAnticiposAcademia(mesHastaRef, temporada),
          mesesSinCargo: ajusteAlumno.mesesSinCargo,
          justificaciones: (justPorAlumno.get(alumno.id) ?? []).map((j) => ({
            mes: j.mes,
            razon: j.razon,
            justificadoPor: j.usuario.nombre,
            justificadoPorId: j.usuario.id,
            justificadoEn: j.createdAt,
          })),
          descuentosJustificacionPago: justPagoPorAlumno.get(alumno.id) ?? [],
        });
        adeudoMensual = adeudoMensualNeto(resumen);
      }

      const conceptosGrupo = conceptosGrupoPorAlumno.get(alumno.id) ?? [];
      const conceptosLiga = conceptosGrupo.filter((c) => esConceptoLigaLocal(c.label));
      const adeudoLiga = Math.round(
        conceptosLiga.reduce((s, c) => s + c.monto, 0) * 100
      ) / 100;
      const adeudoGrupo = pendienteGrupoPorAlumno.get(alumno.id) ?? 0;

      if (soloLiga) {
        if (adeudoLiga <= 0.009) continue;
        totalAdeudoPendiente += adeudoLiga;
        deudores.push({
          alumnoId: alumno.id,
          nombre: alumno.nombre,
          apellido: alumno.apellido,
          nombreCompleto: `${alumno.nombre} ${alumno.apellido}`.trim(),
          telefono: alumno.telefono,
          activo: alumno.activo !== false && alumno.estatusPago !== 'INACTIVO',
          estatusPago: alumno.estatusPago,
          grupo: { id: alumno.grupo.id, nombre: alumno.grupo.nombre, sedeId: alumno.grupo.sedeId },
          tarifaMensual: tarifa,
          totalAdeudoPendiente: adeudoLiga,
          adeudoMensual: 0,
          adeudoOtrosConceptos: adeudoLiga,
          saldoAFavor: resumen?.saldoAFavor ?? 0,
          totalAdeudoBruto: adeudoLiga,
          totalMesesConAdeudo: 0,
          mesesAdeudo: conceptosLiga.map((c) => ({
            mes: `grupo:${c.label}`,
            mesLabel: c.label,
            montoExigible: c.monto,
          })),
          filtro: 'liga',
        });
        continue;
      }

      if (filtroMesAdeudo) {
        const mesRow = resumen?.meses.find(
          (m) => m.mes === filtroMesAdeudo && m.montoExigible > 0.009
        );
        if (!mesRow) continue;
        totalAdeudoPendiente += mesRow.montoExigible;
        deudores.push({
          alumnoId: alumno.id,
          nombre: alumno.nombre,
          apellido: alumno.apellido,
          nombreCompleto: `${alumno.nombre} ${alumno.apellido}`.trim(),
          telefono: alumno.telefono,
          activo: alumno.activo !== false && alumno.estatusPago !== 'INACTIVO',
          estatusPago: alumno.estatusPago,
          grupo: { id: alumno.grupo.id, nombre: alumno.grupo.nombre, sedeId: alumno.grupo.sedeId },
          tarifaMensual: tarifa,
          totalAdeudoPendiente: mesRow.montoExigible,
          adeudoMensual: mesRow.montoExigible,
          adeudoOtrosConceptos: 0,
          saldoAFavor: resumen?.saldoAFavor ?? 0,
          totalAdeudoBruto: mesRow.montoExigible,
          totalMesesConAdeudo: 1,
          mesesAdeudo: [
            {
              mes: mesRow.mes,
              mesLabel: labelMes(mesRow.mes),
              montoExigible: mesRow.montoExigible,
            },
          ],
          filtro: 'mes',
          mesAdeudo: filtroMesAdeudo,
        });
        continue;
      }

      const adeudoNeto = Math.round((adeudoMensual + adeudoGrupo) * 100) / 100;
      if (adeudoNeto <= 0.009) continue;

      totalAdeudoPendiente += adeudoNeto;
      const mesesAdeudo =
        resumen?.meses
          .filter((m) => m.montoExigible > 0)
          .map((m) => ({ mes: m.mes, mesLabel: labelMes(m.mes), montoExigible: m.montoExigible })) ??
        [];
      for (const c of conceptosGrupo) {
        mesesAdeudo.push({
          mes: `grupo:${c.label}`,
          mesLabel: c.label,
          montoExigible: c.monto,
        });
      }

      deudores.push({
        alumnoId: alumno.id,
        nombre: alumno.nombre,
        apellido: alumno.apellido,
        nombreCompleto: `${alumno.nombre} ${alumno.apellido}`.trim(),
        telefono: alumno.telefono,
        activo: alumno.activo !== false && alumno.estatusPago !== 'INACTIVO',
        estatusPago: alumno.estatusPago,
        grupo: { id: alumno.grupo.id, nombre: alumno.grupo.nombre, sedeId: alumno.grupo.sedeId },
        tarifaMensual: tarifa,
        totalAdeudoPendiente: adeudoNeto,
        adeudoMensual,
        adeudoOtrosConceptos: adeudoGrupo,
        saldoAFavor: resumen?.saldoAFavor ?? 0,
        totalAdeudoBruto: Math.round(
          ((resumen?.totalAdeudoPendiente ?? 0) + adeudoGrupo) * 100
        ) / 100,
        totalMesesConAdeudo: resumen?.totalMesesConAdeudo ?? 0,
        mesesAdeudo,
      });
    }

    deudores.sort(
      (a, b) => (b.totalAdeudoPendiente as number) - (a.totalAdeudoPendiente as number)
    );

    return {
      ...base,
      ...(filtroMesAdeudo ? { mesAdeudo: filtroMesAdeudo } : {}),
      ...(soloLiga ? { soloLiga: true } : {}),
      totalDeudores: deudores.length,
      totalAdeudoPendiente: Math.round(totalAdeudoPendiente * 100) / 100,
      deudores,
    };
  }

  private async buildDeudoresWhere(
    user: AuthUser,
    query: DeudoresAcademiaQuery
  ): Promise<Prisma.AlumnoWhereInput> {
    // Incluye activos e inactivos que aún tengan adeudo; el listado se separa después.
    const where: Prisma.AlumnoWhereInput = {};

    if (query.grupoId) {
      const grupo = await db.grupo.findUnique({
        where: { id: query.grupoId },
        select: { sedeId: true },
      });
      if (!grupo) throw httpError('Grupo no encontrado.', 404);

      if (requiereSedeAsignada(user.rol)) {
        if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
        if (user.sedeId !== grupo.sedeId) {
          throw httpError('No puedes consultar deudores de otra sede.', 403);
        }
      } else if (!tieneAccesoMultiSede(user.rol)) {
        throw httpError('No tienes permisos para consultar deudores.', 403);
      }

      where.grupoId = query.grupoId;
      return where;
    }

    if (requiereSedeAsignada(user.rol)) {
      if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
      if (query.sedeId && query.sedeId !== user.sedeId) {
        throw httpError('No puedes consultar deudores de otra sede.', 403);
      }
      where.grupo = { sedeId: user.sedeId };
      return where;
    }

    if (!tieneAccesoMultiSede(user.rol)) {
      throw httpError('No tienes permisos para consultar deudores.', 403);
    }

    if (query.sedeId) where.grupo = { sedeId: query.sedeId };
    return where;
  }
}
