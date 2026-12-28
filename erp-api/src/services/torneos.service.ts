import { AccionCatalogo, EntidadCatalogo, type Prisma } from '@prisma/client';
import db from '../config/database.js';
import { adjuntarBaja, registrarBajaCatalogo } from './registro-baja-catalogo.service.js';
import { Rol, requiereSedeAsignada, tieneAccesoMultiSede } from '../constants/roles.js';
import type {
  AsignarAlumnoEquipoInput,
  AsignarJugadorEquipoInput,
  CreateEquipoTorneoInput,
  CreateJugadorMayorInput,
  CreatePartidoTorneoInput,
  CreatePagoTorneoEquipoInput,
  CreateIngresoTorneoInput,
  CreateIngresoTorneoLibreInput,
  CreateTorneoInput,
  CreatePartidoProgramadoInput,
  DeudoresTorneoQuery,
  ListPartidosProgramadosQuery,
  OtrosIngresosTorneoQuery,
  UpdateAlumnoEquipoInput,
  UpdateEquipoTorneoInput,
  UpdateJugadorEquipoInput,
  UpdateTorneoInput,
} from '../schema/torneo.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { isoMes, mesAnterior } from '../utils/adeudos-alumno.js';
import { httpError } from '../utils/httpError.js';
import { conciliadoDesdeMetodo } from '../utils/metodo-pago.js';
import { money } from '../utils/money.js';
import {
  formatFechaCdmx,
  formatFechaHoraCdmx,
  isoLocalCdmx,
  normalizarFechaPagoRegistro,
  partesFechaHoraCdmx,
} from '../utils/zona-horaria.js';
import {
  crearNotaDesdePagoTorneo,
  notaPagoResumenSelect,
  serializarNotaPago,
  serializarNotaPagoResumen,
} from './nota-pago.service.js';
import {
  crearDeudaPendienteEnTx,
  abonoTorneoSemanalConAnticipoEnTx,
  aplicarDescuentoGrupoEnTx,
  cancelarDeudasPendientesSupersedidasEnTx,
  obtenerGrupoCobroActivo,
  registrarAbonoGrupoEnTx,
} from './grupo-cobro.service.js';
import { esAltaTardiaTorneoCompleto } from '../utils/inscripcion-tardia.js';
import { ClavesAutorizacionService } from './claves-autorizacion.service.js';
import { Permiso } from '../constants/permisos.js';
import {
  eliminarMovimientoSiExiste,
  eliminarNotaAsociadaAPago,
} from './pago-cancelacion-cascade.js';
import {
  anclaTorneoSemanal,
  calcularAdeudosTorneoSemanal,
  calcularAdeudosTorneoPorPartidos,
  etiquetaAdeudoSemana,
} from '../utils/torneo-semanal-adeudos.js';

const DEUDORES_TORNEO_MESES_DEFAULT = 6;
const DEUDORES_TORNEO_MESES_MAX = 6;

function primerDiaMesSiguiente(mes: string): Date {
  const [y, m] = mes.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 1));
}

export type ResultadoBusquedaTorneo = {
  id: string;
  tipo: 'equipo' | 'jugador';
  equipoId: string;
  jugadorMayorId?: string;
  etiqueta: string;
  nombreEquipo: string;
  nombreTorneo: string;
  nombreRepresentante: string;
  jugadorNombre?: string;
};

type PagoHistorico = {
  id: string;
  monto: number;
  montoDescuento: number;
  /** Fecha/hora local CDMX: YYYY-MM-DDTHH:mm:ss */
  fecha: string;
  fechaTexto: string;
  folio: string | null;
  metodoPago: string;
  concepto: string | null;
  notaPago?: ReturnType<typeof serializarNotaPagoResumen>;
  createdAt?: string;
};

/**
 * Clave/categoría de ingreso para los pagos de torneo, según su tipo de pago.
 * Permite que ventas-admin los clasifique en las secciones de torneos.
 */
function claveCategoriaTorneo(tipoPago: string): { clave: string; categoria: string } {
  return tipoPago === 'TORNEO_COMPLETO'
    ? { clave: 'TIN', categoria: 'TORNEOS_NACIONALES' }
    : { clave: 'LIG', categoria: 'LIGA_LOCAL' };
}

function nombreCompleto(nombre: string, apellido: string): string {
  return `${nombre} ${apellido}`.trim();
}

function etiquetaEquipo(equipo: {
  nombre: string;
  representanteNombre: string;
  torneo: { nombre: string };
}): string {
  return `${equipo.nombre}, ${equipo.torneo.nombre}, Representante: ${equipo.representanteNombre}`;
}

function etiquetaJugador(jugador: { nombre: string; apellido: string }, equipo: {
  nombre: string;
  torneo: { nombre: string };
}): string {
  return `${nombreCompleto(jugador.nombre, jugador.apellido)}, Equipo ${equipo.nombre}, ${equipo.torneo.nombre}`;
}

export class TorneosService {
  private assertAccesoSede(user: AuthUser, sedeId: string | null | undefined): void {
    if (tieneAccesoMultiSede(user.rol)) return;
    if (requiereSedeAsignada(user.rol)) {
      if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
      if (sedeId && sedeId !== user.sedeId) {
        throw httpError('No tienes acceso a torneos de otra sede.', 403);
      }
      return;
    }
    throw httpError('No tienes permisos para torneos.', 403);
  }

  private filtroSede(user: AuthUser, sedeId?: string): Prisma.TorneoWhereInput {
    const where: Prisma.TorneoWhereInput = {};
    if (requiereSedeAsignada(user.rol)) {
      if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
      where.sedeId = user.sedeId;
    } else if (sedeId) {
      where.sedeId = sedeId;
    }
    return where;
  }

  private async getEquipoConAcceso(
    equipoId: string,
    user: AuthUser,
    opts: { permitirInactivo?: boolean } = {}
  ) {
    const equipo = await db.equipoTorneo.findUnique({
      where: { id: equipoId },
      include: {
        torneo: {
          select: {
            id: true,
            nombre: true,
            tipoPago: true,
            tipoCompeticion: true,
            sedeId: true,
            montoInscripcion: true,
            montoPartido: true,
            fechaInicio: true,
          },
        },
      },
    });
    if (!equipo || (!opts.permitirInactivo && !equipo.activo)) {
      throw httpError('Equipo de torneo no encontrado.', 404);
    }
    this.assertAccesoSede(user, equipo.torneo.sedeId);
    return equipo;
  }

  async buscar(
    user: AuthUser,
    q: string,
    limit = 15,
    sedeId?: string
  ): Promise<ResultadoBusquedaTorneo[]> {
    const termino = q.trim();
    if (termino.length < 1) return [];

    const stop = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'en']);
    const tokens = termino
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && !stop.has(t));
    const tokensBusqueda = tokens.length > 0 ? tokens : [termino.toLowerCase()];

    const sedeFilter = this.filtroSede(user, sedeId);
    const resultados: ResultadoBusquedaTorneo[] = [];
    const vistos = new Set<string>();
    /** Cap alto: no truncar por nombre antes de rankear (homónimos deben salir todos). */
    const fetchCap = Math.min(200, Math.max(limit * 8, 40));

    const orEquipo: Prisma.EquipoTorneoWhereInput[] = [];
    for (const t of tokensBusqueda) {
      orEquipo.push(
        { nombre: { contains: t, mode: 'insensitive' } },
        { representanteNombre: { contains: t, mode: 'insensitive' } },
        { torneo: { nombre: { contains: t, mode: 'insensitive' } } }
      );
    }
    // Frase completa también (p. ej. nombres con espacios).
    if (termino.length > 1) {
      orEquipo.push(
        { nombre: { contains: termino, mode: 'insensitive' } },
        { representanteNombre: { contains: termino, mode: 'insensitive' } }
      );
    }

    const equipos = await db.equipoTorneo.findMany({
      where: {
        activo: true,
        torneo: { activo: true, ...sedeFilter },
        OR: orEquipo,
      },
      include: { torneo: { select: { nombre: true } } },
      take: fetchCap,
      orderBy: [{ nombre: 'asc' }],
    });

    const scoreEquipo = (eq: {
      nombre: string;
      representanteNombre: string;
      torneo: { nombre: string };
    }): number => {
      const nombre = eq.nombre.toLowerCase();
      const rep = (eq.representanteNombre || '').toLowerCase();
      const torneo = eq.torneo.nombre.toLowerCase();
      const hay = `${nombre} ${rep} ${torneo}`;
      let score = 0;
      const allTokens = tokensBusqueda.every((t) => hay.includes(t));
      if (allTokens) score += 100;
      for (const t of tokensBusqueda) {
        if (nombre === t) score += 50;
        else if (nombre.startsWith(t)) score += 30;
        else if (nombre.includes(t)) score += 20;
        if (rep.includes(t)) score += 15;
        if (torneo.includes(t)) score += 5;
      }
      return score;
    };

    const equiposRanked = [...equipos].sort((a, b) => {
      const diff = scoreEquipo(b) - scoreEquipo(a);
      if (diff !== 0) return diff;
      // Homónimos: desempate por representante, luego torneo, luego id.
      const byRep = a.representanteNombre.localeCompare(b.representanteNombre, 'es');
      if (byRep !== 0) return byRep;
      const byTorneo = a.torneo.nombre.localeCompare(b.torneo.nombre, 'es');
      if (byTorneo !== 0) return byTorneo;
      return a.id.localeCompare(b.id);
    });

    for (const eq of equiposRanked) {
      const key = `equipo:${eq.id}`;
      if (vistos.has(key)) continue;
      vistos.add(key);
      resultados.push({
        id: key,
        tipo: 'equipo',
        equipoId: eq.id,
        etiqueta: etiquetaEquipo(eq),
        nombreEquipo: eq.nombre,
        nombreTorneo: eq.torneo.nombre,
        nombreRepresentante: eq.representanteNombre,
      });
    }

    const orJugador: Prisma.JugadorMayorWhereInput[] = [];
    for (const t of tokensBusqueda) {
      orJugador.push(
        { nombre: { contains: t, mode: 'insensitive' } },
        { apellido: { contains: t, mode: 'insensitive' } }
      );
    }

    const jugadoresEquipo = await db.jugadorMayorEquipo.findMany({
      where: {
        activo: true,
        equipoTorneo: {
          activo: true,
          torneo: { activo: true, ...sedeFilter },
        },
        jugadorMayor: {
          activo: true,
          OR: orJugador,
        },
      },
      include: {
        jugadorMayor: { select: { id: true, nombre: true, apellido: true } },
        equipoTorneo: {
          include: { torneo: { select: { nombre: true } } },
        },
      },
      take: fetchCap,
    });

    for (const rel of jugadoresEquipo) {
      const key = `jugador:${rel.jugadorMayorId}:${rel.equipoTorneoId}`;
      if (vistos.has(key)) continue;
      vistos.add(key);
      resultados.push({
        id: key,
        tipo: 'jugador',
        equipoId: rel.equipoTorneoId,
        jugadorMayorId: rel.jugadorMayorId,
        etiqueta: etiquetaJugador(rel.jugadorMayor, rel.equipoTorneo),
        nombreEquipo: rel.equipoTorneo.nombre,
        nombreTorneo: rel.equipoTorneo.torneo.nombre,
        nombreRepresentante: rel.equipoTorneo.representanteNombre,
        jugadorNombre: nombreCompleto(rel.jugadorMayor.nombre, rel.jugadorMayor.apellido),
      });
    }

    // Mantener ranking de equipos; jugadores al final ordenados por etiqueta.
    const soloEquipos = resultados.filter((r) => r.tipo === 'equipo');
    const soloJugadores = resultados
      .filter((r) => r.tipo === 'jugador')
      .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));

    return [...soloEquipos, ...soloJugadores].slice(0, limit);
  }

  async obtenerHojaEquipo(equipoId: string, user: AuthUser) {
    const equipo = await this.getEquipoConAcceso(equipoId, user);

    const [jugadores, partidos, partidosProgramados, pagos] = await Promise.all([
      db.jugadorMayorEquipo.findMany({
        where: { equipoTorneoId: equipoId, activo: true },
        include: { jugadorMayor: true },
        orderBy: [{ jugadorMayor: { apellido: 'asc' } }, { jugadorMayor: { nombre: 'asc' } }],
      }),
      db.partidoTorneoEquipo.findMany({
        where: { equipoTorneoId: equipoId, jugado: true },
        orderBy: { fecha: 'asc' },
      }),
      db.partidoProgramado.findMany({
        where: {
          estado: { not: 'CANCELADO' },
          OR: [{ equipoLocalId: equipoId }, { equipoVisitanteId: equipoId }],
        },
        include: {
          equipoLocal: { select: { id: true, nombre: true } },
          equipoVisitante: { select: { id: true, nombre: true } },
        },
        orderBy: { fechaHora: 'asc' },
      }),
      db.pagoTorneoEquipo.findMany({
        where: { equipoTorneoId: equipoId },
        include: {
          movimiento: {
            select: {
              id: true,
              recibo: true,
              notaPago: { select: notaPagoResumenSelect },
            },
          },
        },
        orderBy: { fecha: 'asc' },
      }),
    ]);

    const pagosHistorico: PagoHistorico[] = pagos.map((p) => {
      const nota = p.movimiento?.notaPago
        ? serializarNotaPagoResumen(p.movimiento.notaPago)
        : null;
      return {
        id: p.id,
        monto: money(p.monto),
        montoDescuento: money(p.montoDescuento),
        fecha: isoLocalCdmx(p.fecha),
        fechaTexto: formatFechaHoraCdmx(p.fecha),
        folio: nota?.folio ?? p.movimiento?.recibo ?? null,
        metodoPago: p.metodoPago,
        concepto: p.concepto,
        ...(nota ? { notaPago: nota } : {}),
        createdAt: p.createdAt.toISOString(),
      };
    });

    const montoPagado = money(pagos.reduce((s, p) => s + Number(p.monto), 0));
    const montoDescuentos = money(pagos.reduce((s, p) => s + Number(p.montoDescuento), 0));
    // El descuento aplicado también cubre el adeudo, igual que un pago.
    const montoCubierto = money(montoPagado + montoDescuentos);
    const tipoPago = equipo.torneo.tipoPago;

    let resumenFinanciero: Record<string, unknown>;

    if (tipoPago === 'TORNEO_COMPLETO') {
      const montoTotal = money(equipo.montoTotalPactado ?? equipo.torneo.montoInscripcion);
      const montoAdeudado = Math.max(0, money(montoTotal - montoCubierto));
      resumenFinanciero = {
        tipoPago: 'TORNEO_COMPLETO',
        montoTotalAPagar: montoTotal,
        pagosRealizados: pagosHistorico,
        montoPagado,
        montoDescuentos,
        montoAdeudado,
        montoCuota: montoTotal,
        saldoAFavor: Math.max(0, money(montoCubierto - montoTotal)),
      };
    } else {
      const montoCuota = money(equipo.torneo.montoPartido ?? 0);
      const pagosRows = pagos.map((p) => ({
        monto: Number(p.monto),
        montoDescuento: Number(p.montoDescuento),
        fecha: p.fecha,
      }));

      // Adeudo por enfrentamientos programados (fuente de verdad para SEMANAL).
      const partidosAdeudoInput = partidosProgramados.map((p) => {
        const esLocal = p.equipoLocalId === equipoId;
        const rival = esLocal ? p.equipoVisitante.nombre : p.equipoLocal.nombre;
        return {
          id: p.id,
          fecha: p.fechaHora,
          rivalNombre: rival,
          monto: money(p.montoCuota),
        };
      });
      const adeudosPart = calcularAdeudosTorneoPorPartidos({
        cuota: montoCuota,
        partidos: partidosAdeudoInput,
        pagos: pagosRows,
      });

      // Compat: mapear partidos → “semanas” para chips/desglose existente en front.
      const semanasCompat = adeudosPart.partidos.map((p) => ({
        numero: p.numero,
        fechaInicio: p.fechaInicio,
        fechaFin: p.fechaFin,
        esperado: p.esperado,
        pagado: p.pagado,
        falta: p.falta,
        cubierto: p.cubierto,
        adelantado: p.adelantado,
        etiqueta: p.etiqueta,
        partidoId: p.partidoId,
        rivalNombre: p.rivalNombre,
      }));

      resumenFinanciero = {
        tipoPago: 'SEMANAL',
        modoAdeudo: 'PARTIDOS',
        montoPartidosHastaLaFecha: adeudosPart.montoExigible,
        partidos: [
          ...partidosProgramados.map((p) => {
            const esLocal = p.equipoLocalId === equipoId;
            const rival = esLocal ? p.equipoVisitante.nombre : p.equipoLocal.nombre;
            const adeudo = adeudosPart.partidos.find((a) => a.partidoId === p.id);
            return {
              id: p.id,
              fecha: isoLocalCdmx(p.fechaHora),
              fechaHora: p.fechaHora.toISOString(),
              rival,
              monto: money(p.montoCuota),
              estado: p.estado,
              grupoCobroId: esLocal ? p.grupoCobroLocalId : p.grupoCobroVisitanteId,
              falta: adeudo?.falta ?? money(p.montoCuota),
              pagado: adeudo?.pagado ?? 0,
              cubierto: adeudo?.cubierto ?? false,
            };
          }),
          // Legacy log (sin adeudo) — solo informativo si aún existen.
          ...partidos.map((p) => ({
            id: p.id,
            fecha: p.fecha.toISOString().slice(0, 10),
            rival: p.rival,
            monto: money(p.monto),
            legacy: true,
          })),
        ],
        pagosRealizados: pagosHistorico,
        montoPagado,
        montoDescuentos,
        montoAdeudado: adeudosPart.montoAdeudado,
        montoCuota,
        saldoAFavor: adeudosPart.saldoAFavor,
        semanaActual: adeudosPart.partidos.filter((p) => !p.cubierto).length
          ? adeudosPart.adeudos[0]?.numero ?? 1
          : Math.max(1, adeudosPart.partidos.length),
        adeudoSemanaActual: adeudosPart.adeudoPartidoActual,
        anclaSemana: partidosProgramados[0]
          ? isoLocalCdmx(partidosProgramados[0].fechaHora)
          : null,
        semanas: semanasCompat,
        adelantos: adeudosPart.adelantos.map((a) => ({
          numero: a.numero,
          etiqueta: a.etiqueta,
          monto: a.pagado,
          fechaInicio: a.fechaInicio,
          fechaFin: a.fechaFin,
          completo: a.cubierto,
        })),
      };
    }

    return {
      equipoId: equipo.id,
      nombreEquipo: equipo.nombre,
      nombreRepresentante: equipo.representanteNombre,
      representanteTelefono: equipo.representanteTelefono,
      representanteEmail: equipo.representanteEmail,
      torneo: {
        id: equipo.torneo.id,
        nombre: equipo.torneo.nombre,
        tipoPago: equipo.torneo.tipoPago,
        fechaInicio:
          equipo.torneo.fechaInicio != null
            ? equipo.torneo.fechaInicio.toISOString().slice(0, 10)
            : null,
        montoPartido: equipo.torneo.montoPartido != null ? money(equipo.torneo.montoPartido) : null,
        montoInscripcion:
          equipo.torneo.montoInscripcion != null ? money(equipo.torneo.montoInscripcion) : null,
      },
      resumenFinanciero,
      jugadores: jugadores.map((j) => ({
        id: j.jugadorMayor.id,
        nombre: j.jugadorMayor.nombre,
        apellido: j.jugadorMayor.apellido,
        nombreCompleto: nombreCompleto(j.jugadorMayor.nombre, j.jugadorMayor.apellido),
        numeroCamiseta: j.numeroCamiseta,
      })),
    };
  }

  async listarTorneos(user: AuthUser, filters: { sedeId?: string; activo?: boolean } = {}) {
    const where = this.filtroSede(user, filters.sedeId);
    if (filters.activo !== undefined) where.activo = filters.activo;

    return adjuntarBaja(
      EntidadCatalogo.TORNEO,
      await db.torneo.findMany({
        where,
        include: {
          sede: { select: { id: true, nombre: true } },
          _count: { select: { equipos: true } },
        },
        orderBy: { nombre: 'asc' },
      })
    );
  }

  async obtenerTorneo(id: string, user: AuthUser, incluirInactivos = false) {
    const torneo = await db.torneo.findUnique({
      where: { id },
      include: {
        sede: { select: { id: true, nombre: true } },
        equipos: {
          ...(incluirInactivos ? {} : { where: { activo: true } }),
          orderBy: { nombre: 'asc' },
        },
      },
    });
    if (!torneo) throw httpError('Torneo no encontrado.', 404);
    this.assertAccesoSede(user, torneo.sedeId);
    const equipos = await adjuntarBaja(EntidadCatalogo.EQUIPO_TORNEO, torneo.equipos);
    const marcados = await adjuntarBaja(EntidadCatalogo.TORNEO, [torneo]);
    const conBaja = marcados[0] ?? torneo;
    return { ...conBaja, equipos };
  }

  assertPuedeAdministrarTorneo(user: AuthUser) {
    if (user.rol === Rol.CAJERO) {
      throw httpError(
        'El rol cajero no puede crear ni editar torneos; solo registrar equipos.',
        403
      );
    }
  }

  async crearTorneo(data: CreateTorneoInput, user: AuthUser) {
    this.assertPuedeAdministrarTorneo(user);
    if (data.tipoPago === 'SEMANAL' && !data.montoPartido) {
      throw httpError('montoPartido es obligatorio para torneos con pago semanal.', 400);
    }
    if (data.sedeId) this.assertAccesoSede(user, data.sedeId);
    else if (user.sedeId) data.sedeId = user.sedeId;

    return db.torneo.create({
      data: {
        nombre: data.nombre,
        descripcion: data.descripcion ?? null,
        tipoPago: data.tipoPago,
        tipoCompeticion: data.tipoCompeticion ?? 'TORNEO',
        montoInscripcion: data.montoInscripcion,
        montoPartido: data.montoPartido ?? null,
        fechaInicio: data.fechaInicio ?? null,
        fechaFin: data.fechaFin ?? null,
        sedeId: data.sedeId ?? null,
        activo: data.activo ?? true,
      },
      include: { sede: { select: { id: true, nombre: true } } },
    });
  }

  async actualizarTorneo(id: string, data: UpdateTorneoInput, user: AuthUser) {
    this.assertPuedeAdministrarTorneo(user);
    const torneo = await this.obtenerTorneo(id, user);
    if (data.sedeId) this.assertAccesoSede(user, data.sedeId);

    const actualizado = await db.torneo.update({
      where: { id: torneo.id },
      data: {
        ...(data.nombre !== undefined && { nombre: data.nombre }),
        ...(data.descripcion !== undefined && { descripcion: data.descripcion }),
        ...(data.tipoPago !== undefined && { tipoPago: data.tipoPago }),
        ...(data.tipoCompeticion !== undefined && { tipoCompeticion: data.tipoCompeticion }),
        ...(data.montoInscripcion !== undefined && { montoInscripcion: data.montoInscripcion }),
        ...(data.montoPartido !== undefined && { montoPartido: data.montoPartido }),
        ...(data.fechaInicio !== undefined && { fechaInicio: data.fechaInicio }),
        ...(data.fechaFin !== undefined && { fechaFin: data.fechaFin }),
        ...(data.sedeId !== undefined && { sedeId: data.sedeId }),
        ...(data.activo !== undefined && { activo: data.activo }),
      },
      include: { sede: { select: { id: true, nombre: true } } },
    });
    if (data.activo === false && torneo.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.TORNEO,
        entidadId: torneo.id,
        accion: AccionCatalogo.BAJA,
        nombre: actualizado.nombre,
        realizadoPor: user.id,
      });
    }
    return actualizado;
  }

  async crearEquipo(torneoId: string, data: CreateEquipoTorneoInput, user: AuthUser) {
    const torneo = await this.obtenerTorneo(torneoId, user);

    const activo = data.activo ?? true;
    const ahora = new Date();
    const esCompleto = torneo.tipoPago === 'TORNEO_COMPLETO';
    const montoPactado = esCompleto
      ? money(data.montoTotalPactado ?? torneo.montoInscripcion)
      : data.montoTotalPactado != null
        ? money(data.montoTotalPactado)
        : null;

    /** Deuda inicial al alta: cuota del torneo completo o primera cuota semanal. */
    const montoDeudaInicial = esCompleto
      ? money(montoPactado ?? 0)
      : money(torneo.montoPartido ?? 0);

    return db.$transaction(async (tx) => {
      const equipo = await tx.equipoTorneo.create({
        data: {
          torneoId,
          nombre: data.nombre,
          representanteNombre: data.representanteNombre,
          representanteTelefono: data.representanteTelefono ?? null,
          representanteEmail: data.representanteEmail ?? null,
          montoTotalPactado: montoPactado,
          activo,
          fechaActivacion: activo ? ahora : null,
          fechaDesactivacion: activo ? null : ahora,
        },
        include: { torneo: { select: { id: true, nombre: true, tipoPago: true } } },
      });

      if (activo && montoDeudaInicial > 0.009 && torneo.sedeId) {
        await crearDeudaPendienteEnTx(tx, {
          origen: 'TORNEO',
          sedeId: torneo.sedeId,
          equipoTorneoId: equipo.id,
          montoBruto: montoDeudaInicial,
          montoDescuento: 0,
          motivoDescuento: null,
          tipoDescuentoId: null,
          montoNeto: montoDeudaInicial,
          registradoPor: user.id,
          fecha: ahora,
          conceptoTexto: esCompleto
            ? `Cuota torneo ${torneo.nombre}`
            : etiquetaAdeudoSemana(1),
          ...(!esCompleto
            ? { semana: '1', cantidad: 1, fechaInicio: ahora }
            : {}),
        });
      }

      return equipo;
    });
  }

  async actualizarEquipo(equipoId: string, data: UpdateEquipoTorneoInput, user: AuthUser) {
    const equipo = await this.getEquipoConAcceso(equipoId, user, { permitirInactivo: true });

    // Permite relacionar el equipo a otro torneo (validando acceso al torneo destino).
    if (data.torneoId !== undefined) {
      await this.obtenerTorneo(data.torneoId, user);
    }

    const ahora = new Date();
    const cambioActivo =
      data.activo !== undefined && data.activo !== equipo.activo
        ? data.activo
          ? { activo: true, fechaActivacion: ahora, fechaDesactivacion: null }
          : { activo: false, fechaDesactivacion: ahora }
        : {};

    const actualizado = await db.equipoTorneo.update({
      where: { id: equipoId },
      data: {
        ...(data.torneoId !== undefined && { torneoId: data.torneoId }),
        ...(data.nombre !== undefined && { nombre: data.nombre }),
        ...(data.representanteNombre !== undefined && { representanteNombre: data.representanteNombre }),
        ...(data.representanteTelefono !== undefined && { representanteTelefono: data.representanteTelefono }),
        ...(data.representanteEmail !== undefined && { representanteEmail: data.representanteEmail }),
        ...(data.montoTotalPactado !== undefined && { montoTotalPactado: data.montoTotalPactado }),
        ...(data.campeon !== undefined && { campeon: data.campeon }),
        ...(data.posicionFinal !== undefined && { posicionFinal: data.posicionFinal }),
        ...cambioActivo,
      },
      include: { torneo: { select: { id: true, nombre: true, tipoPago: true } } },
    });
    if (data.activo === false && equipo.activo) {
      await registrarBajaCatalogo({
        entidad: EntidadCatalogo.EQUIPO_TORNEO,
        entidadId: equipoId,
        accion: AccionCatalogo.BAJA,
        nombre: actualizado.nombre,
        realizadoPor: user.id,
      });
    }
    return actualizado;
  }

  async obtenerEquipo(equipoId: string, user: AuthUser) {
    const equipo = await this.getEquipoConAcceso(equipoId, user);

    const [jugadoresMayores, alumnos] = await Promise.all([
      db.jugadorMayorEquipo.findMany({
        where: { equipoTorneoId: equipoId, activo: true },
        include: { jugadorMayor: true },
        orderBy: [{ jugadorMayor: { apellido: 'asc' } }, { jugadorMayor: { nombre: 'asc' } }],
      }),
      db.alumnoEquipo.findMany({
        where: { equipoTorneoId: equipoId, activo: true },
        include: {
          alumno: {
            select: {
              id: true,
              nombre: true,
              apellido: true,
              fotoUrl: true,
              grupoId: true,
              grupo: { select: { id: true, nombre: true, sedeId: true } },
            },
          },
        },
        orderBy: [{ alumno: { apellido: 'asc' } }, { alumno: { nombre: 'asc' } }],
      }),
    ]);

    return {
      id: equipo.id,
      nombre: equipo.nombre,
      representanteNombre: equipo.representanteNombre,
      representanteTelefono: equipo.representanteTelefono,
      representanteEmail: equipo.representanteEmail,
      montoTotalPactado: money(equipo.montoTotalPactado),
      campeon: equipo.campeon,
      posicionFinal: equipo.posicionFinal,
      activo: equipo.activo,
      torneo: {
        id: equipo.torneo.id,
        nombre: equipo.torneo.nombre,
        tipoPago: equipo.torneo.tipoPago,
        tipoCompeticion: equipo.torneo.tipoCompeticion,
        sedeId: equipo.torneo.sedeId,
      },
      jugadoresMayores: jugadoresMayores.map((j) => ({
        jugadorMayorId: j.jugadorMayorId,
        nombre: j.jugadorMayor.nombre,
        apellido: j.jugadorMayor.apellido,
        nombreCompleto: nombreCompleto(j.jugadorMayor.nombre, j.jugadorMayor.apellido),
        numeroCamiseta: j.numeroCamiseta,
      })),
      alumnos: alumnos.map((a) => ({
        alumnoId: a.alumnoId,
        nombre: a.alumno.nombre,
        apellido: a.alumno.apellido,
        nombreCompleto: nombreCompleto(a.alumno.nombre, a.alumno.apellido),
        fotoUrl: a.alumno.fotoUrl,
        grupo: a.alumno.grupo,
        numeroCamiseta: a.numeroCamiseta,
      })),
    };
  }

  async setActivoEquipo(
    equipoId: string,
    activo: boolean,
    user: AuthUser,
    accion: AccionCatalogo = AccionCatalogo.BAJA
  ) {
    const equipo = await this.getEquipoConAcceso(equipoId, user, { permitirInactivo: true });

    if (equipo.activo === activo) {
      return db.equipoTorneo.findUniqueOrThrow({
        where: { id: equipoId },
        include: { torneo: { select: { id: true, nombre: true, tipoPago: true } } },
      });
    }

    const ahora = new Date();

    if (!activo) {
      // Al inactivar, también se desactivan membresías (igual que eliminar).
      await db.$transaction([
        db.jugadorMayorEquipo.updateMany({
          where: { equipoTorneoId: equipoId },
          data: { activo: false },
        }),
        db.alumnoEquipo.updateMany({
          where: { equipoTorneoId: equipoId },
          data: { activo: false },
        }),
        db.equipoTorneo.update({
          where: { id: equipoId },
          data: { activo: false, fechaDesactivacion: ahora },
        }),
      ]);
    } else {
      await db.equipoTorneo.update({
        where: { id: equipoId },
        data: { activo: true, fechaActivacion: ahora, fechaDesactivacion: null },
      });
    }

    const actualizado = await db.equipoTorneo.findUniqueOrThrow({
      where: { id: equipoId },
      include: { torneo: { select: { id: true, nombre: true, tipoPago: true } } },
    });
    if (activo) return { ...actualizado, bajaRegistro: null };
    const bajaRegistro = await registrarBajaCatalogo({
      entidad: EntidadCatalogo.EQUIPO_TORNEO,
      entidadId: equipoId,
      accion,
      nombre: actualizado.nombre,
      realizadoPor: user.id,
    });
    return { ...actualizado, bajaRegistro };
  }

  async eliminarEquipo(equipoId: string, user: AuthUser) {
    const equipo = await this.setActivoEquipo(equipoId, false, user, AccionCatalogo.BAJA);
    return { equipoId: equipo.id, eliminado: true };
  }

  async listarJugadoresMayores(user: AuthUser, q?: string) {
    const where: Prisma.JugadorMayorWhereInput = { activo: true };
    if (q?.trim()) {
      const termino = q.trim();
      where.OR = [
        { nombre: { contains: termino, mode: 'insensitive' } },
        { apellido: { contains: termino, mode: 'insensitive' } },
      ];
    }

    return db.jugadorMayor.findMany({
      where,
      orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
      take: 50,
    });
  }

  async crearJugadorMayor(data: CreateJugadorMayorInput, _user: AuthUser) {
    return db.jugadorMayor.create({
      data: {
        nombre: data.nombre,
        apellido: data.apellido,
        telefono: data.telefono ?? null,
        email: data.email ?? null,
        activo: data.activo ?? true,
      },
    });
  }

  async asignarJugadorEquipo(equipoId: string, data: AsignarJugadorEquipoInput, user: AuthUser) {
    await this.getEquipoConAcceso(equipoId, user);

    let jugadorId = data.jugadorMayorId;

    if (!jugadorId) {
      const creado = await this.crearJugadorMayor(
        {
          nombre: data.nombre!,
          apellido: data.apellido!,
          telefono: data.telefono,
          email: data.email,
        },
        user
      );
      jugadorId = creado.id;
    }

    return db.jugadorMayorEquipo.upsert({
      where: {
        jugadorMayorId_equipoTorneoId: { jugadorMayorId: jugadorId, equipoTorneoId: equipoId },
      },
      update: {
        activo: true,
        ...(data.numeroCamiseta !== undefined && { numeroCamiseta: data.numeroCamiseta }),
      },
      create: {
        jugadorMayorId: jugadorId,
        equipoTorneoId: equipoId,
        numeroCamiseta: data.numeroCamiseta ?? null,
      },
      include: { jugadorMayor: true },
    });
  }

  async listarJugadoresEquipo(equipoId: string, user: AuthUser) {
    await this.getEquipoConAcceso(equipoId, user);

    return db.jugadorMayorEquipo.findMany({
      where: { equipoTorneoId: equipoId, activo: true },
      include: { jugadorMayor: true },
      orderBy: [
        { jugadorMayor: { apellido: 'asc' } },
        { jugadorMayor: { nombre: 'asc' } },
      ],
    });
  }

  private async getRelacionJugadorEquipo(equipoId: string, jugadorMayorId: string) {
    const relacion = await db.jugadorMayorEquipo.findUnique({
      where: {
        jugadorMayorId_equipoTorneoId: { jugadorMayorId, equipoTorneoId: equipoId },
      },
    });
    if (!relacion) {
      throw httpError('El jugador no pertenece a este equipo.', 404);
    }
    return relacion;
  }

  async actualizarJugadorEquipo(
    equipoId: string,
    jugadorMayorId: string,
    data: UpdateJugadorEquipoInput,
    user: AuthUser
  ) {
    await this.getEquipoConAcceso(equipoId, user);
    await this.getRelacionJugadorEquipo(equipoId, jugadorMayorId);

    const datosRelacion: Prisma.JugadorMayorEquipoUpdateInput = {};
    if (data.numeroCamiseta !== undefined) datosRelacion.numeroCamiseta = data.numeroCamiseta;
    if (data.activo !== undefined) datosRelacion.activo = data.activo;

    const datosJugador: Prisma.JugadorMayorUpdateInput = {};
    if (data.nombre !== undefined) datosJugador.nombre = data.nombre;
    if (data.apellido !== undefined) datosJugador.apellido = data.apellido;
    if (data.telefono !== undefined) datosJugador.telefono = data.telefono;
    if (data.email !== undefined) datosJugador.email = data.email;

    if (Object.keys(datosJugador).length > 0) {
      await db.jugadorMayor.update({ where: { id: jugadorMayorId }, data: datosJugador });
    }

    return db.jugadorMayorEquipo.update({
      where: {
        jugadorMayorId_equipoTorneoId: { jugadorMayorId, equipoTorneoId: equipoId },
      },
      data: datosRelacion,
      include: { jugadorMayor: true },
    });
  }

  async quitarJugadorEquipo(equipoId: string, jugadorMayorId: string, user: AuthUser) {
    await this.getEquipoConAcceso(equipoId, user);
    await this.getRelacionJugadorEquipo(equipoId, jugadorMayorId);

    await db.jugadorMayorEquipo.delete({
      where: {
        jugadorMayorId_equipoTorneoId: { jugadorMayorId, equipoTorneoId: equipoId },
      },
    });

    return { equipoId, jugadorMayorId, eliminado: true };
  }

  async listarAlumnosEquipo(equipoId: string, user: AuthUser) {
    await this.getEquipoConAcceso(equipoId, user);

    return db.alumnoEquipo.findMany({
      where: { equipoTorneoId: equipoId, activo: true },
      include: {
        alumno: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            fotoUrl: true,
            grupoId: true,
            grupo: { select: { id: true, nombre: true, sedeId: true } },
          },
        },
      },
      orderBy: [{ alumno: { apellido: 'asc' } }, { alumno: { nombre: 'asc' } }],
    });
  }

  private async getAlumnoConAcceso(alumnoId: string, user: AuthUser) {
    const alumno = await db.alumno.findUnique({
      where: { id: alumnoId },
      select: { id: true, grupo: { select: { sedeId: true } } },
    });
    if (!alumno) throw httpError('Alumno no encontrado.', 404);
    this.assertAccesoSede(user, alumno.grupo.sedeId);
    return alumno;
  }

  async asignarAlumnoEquipo(equipoId: string, data: AsignarAlumnoEquipoInput, user: AuthUser) {
    await this.getEquipoConAcceso(equipoId, user);
    await this.getAlumnoConAcceso(data.alumnoId, user);

    return db.alumnoEquipo.upsert({
      where: {
        alumnoId_equipoTorneoId: { alumnoId: data.alumnoId, equipoTorneoId: equipoId },
      },
      update: {
        activo: true,
        ...(data.numeroCamiseta !== undefined && { numeroCamiseta: data.numeroCamiseta }),
      },
      create: {
        alumnoId: data.alumnoId,
        equipoTorneoId: equipoId,
        numeroCamiseta: data.numeroCamiseta ?? null,
      },
      include: {
        alumno: { select: { id: true, nombre: true, apellido: true, fotoUrl: true } },
      },
    });
  }

  private async getRelacionAlumnoEquipo(equipoId: string, alumnoId: string) {
    const relacion = await db.alumnoEquipo.findUnique({
      where: {
        alumnoId_equipoTorneoId: { alumnoId, equipoTorneoId: equipoId },
      },
    });
    if (!relacion) {
      throw httpError('El alumno no pertenece a este equipo.', 404);
    }
    return relacion;
  }

  async actualizarAlumnoEquipo(
    equipoId: string,
    alumnoId: string,
    data: UpdateAlumnoEquipoInput,
    user: AuthUser
  ) {
    await this.getEquipoConAcceso(equipoId, user);
    await this.getRelacionAlumnoEquipo(equipoId, alumnoId);

    const datosRelacion: Prisma.AlumnoEquipoUpdateInput = {};
    if (data.numeroCamiseta !== undefined) datosRelacion.numeroCamiseta = data.numeroCamiseta;
    if (data.activo !== undefined) datosRelacion.activo = data.activo;

    return db.alumnoEquipo.update({
      where: {
        alumnoId_equipoTorneoId: { alumnoId, equipoTorneoId: equipoId },
      },
      data: datosRelacion,
      include: {
        alumno: { select: { id: true, nombre: true, apellido: true, fotoUrl: true } },
      },
    });
  }

  async quitarAlumnoEquipo(equipoId: string, alumnoId: string, user: AuthUser) {
    await this.getEquipoConAcceso(equipoId, user);
    await this.getRelacionAlumnoEquipo(equipoId, alumnoId);

    await db.alumnoEquipo.delete({
      where: {
        alumnoId_equipoTorneoId: { alumnoId, equipoTorneoId: equipoId },
      },
    });

    return { equipoId, alumnoId, eliminado: true };
  }

  /**
   * Deudores de torneos: por torneo completo, por un equipo o de todos los torneos.
   * La ventana de evaluación es `[mesHasta - (meses-1), mesHasta]` (máximo 6 meses):
   * se consideran los partidos jugados y los pagos con fecha dentro de ese rango.
   */
  async listarDeudores(user: AuthUser, query: DeudoresTorneoQuery) {
    const mesHasta = query.mesHasta ?? isoMes(new Date());
    const meses = Math.min(query.meses ?? DEUDORES_TORNEO_MESES_DEFAULT, DEUDORES_TORNEO_MESES_MAX);
    const mesDesde = mesAnterior(mesHasta, meses - 1);
    // El adeudo se evalúa como saldo acumulado hasta `mesHasta` (igual que la hoja
    // del equipo): todo lo exigible menos todos los pagos, sin importar en qué mes
    // se haya pagado. Así, pagar la deuda acumulada siempre la cubre.
    const fechaLt = primerDiaMesSiguiente(mesHasta);

    const where: Prisma.EquipoTorneoWhereInput = {
      activo: true,
      torneo: { activo: true, ...this.filtroSede(user, query.sedeId) },
    };

    if (query.equipoId) {
      // Valida acceso explícito al equipo indicado.
      await this.getEquipoConAcceso(query.equipoId, user);
      where.id = query.equipoId;
    } else if (query.torneoId) {
      // Valida acceso explícito al torneo indicado.
      await this.obtenerTorneo(query.torneoId, user);
      where.torneoId = query.torneoId;
    }

    const equipos = await db.equipoTorneo.findMany({
      where,
      include: {
        torneo: {
          select: {
            id: true,
            nombre: true,
            tipoPago: true,
            montoInscripcion: true,
            montoPartido: true,
            fechaInicio: true,
          },
        },
      },
      orderBy: [{ nombre: 'asc' }],
    });

    const base = {
      mesDesde,
      mesHasta,
      meses,
      torneoId: query.torneoId ?? null,
      equipoId: query.equipoId ?? null,
      totalDeudores: 0,
      totalAdeudoPendiente: 0,
      deudores: [] as Array<Record<string, unknown>>,
    };

    if (equipos.length === 0) return base;

    const equipoIds = equipos.map((e) => e.id);

    const [pagos, gruposAbiertos, partidosProgramados] = await Promise.all([
      db.pagoTorneoEquipo.findMany({
        where: {
          equipoTorneoId: { in: equipoIds },
          fecha: { lt: fechaLt },
        },
        select: { equipoTorneoId: true, monto: true, montoDescuento: true, fecha: true },
      }),
      db.grupoCobro.findMany({
        where: {
          equipoTorneoId: { in: equipoIds },
          origen: 'TORNEO',
          estado: { in: ['PENDIENTE', 'ABIERTO'] },
        },
        select: {
          equipoTorneoId: true,
          montoNeto: true,
          montoPagado: true,
        },
      }),
      db.partidoProgramado.findMany({
        where: {
          estado: { not: 'CANCELADO' },
          OR: [
            { equipoLocalId: { in: equipoIds } },
            { equipoVisitanteId: { in: equipoIds } },
          ],
        },
        select: {
          id: true,
          fechaHora: true,
          montoCuota: true,
          equipoLocalId: true,
          equipoVisitanteId: true,
          equipoLocal: { select: { nombre: true } },
          equipoVisitante: { select: { nombre: true } },
        },
        orderBy: { fechaHora: 'asc' },
      }),
    ]);

    const pagosRowsPorEquipo = new Map<
      string,
      Array<{ monto: number; montoDescuento: number; fecha: Date }>
    >();
    const pagosPorEquipo = new Map<string, number>();
    for (const p of pagos) {
      const row = {
        monto: Number(p.monto),
        montoDescuento: Number(p.montoDescuento),
        fecha: p.fecha,
      };
      const list = pagosRowsPorEquipo.get(p.equipoTorneoId) ?? [];
      list.push(row);
      pagosRowsPorEquipo.set(p.equipoTorneoId, list);
      pagosPorEquipo.set(
        p.equipoTorneoId,
        (pagosPorEquipo.get(p.equipoTorneoId) ?? 0) + row.monto + row.montoDescuento
      );
    }

    const grupoPendientePorEquipo = new Map<string, number>();
    for (const g of gruposAbiertos) {
      if (!g.equipoTorneoId) continue;
      const pend = Math.max(0, money(Number(g.montoNeto) - Number(g.montoPagado)));
      if (pend <= 0.009) continue;
      grupoPendientePorEquipo.set(
        g.equipoTorneoId,
        money((grupoPendientePorEquipo.get(g.equipoTorneoId) ?? 0) + pend)
      );
    }

    const deudores: Array<Record<string, unknown>> = [];
    let totalAdeudoPendiente = 0;

    for (const equipo of equipos) {
      const esTorneoCompleto = equipo.torneo.tipoPago === 'TORNEO_COMPLETO';
      const pagado = money(pagosPorEquipo.get(equipo.id) ?? 0);
      const adeudoGrupo = money(grupoPendientePorEquipo.get(equipo.id) ?? 0);

      let montoExigible: number;
      let adeudoHoja: number;
      let saldoAFavor: number;

      if (esTorneoCompleto) {
        montoExigible = money(equipo.montoTotalPactado ?? equipo.torneo.montoInscripcion);
        adeudoHoja = Math.max(0, money(montoExigible - pagado));
        saldoAFavor = Math.max(0, money(pagado - montoExigible));
      } else {
        const partidosEquipo = partidosProgramados
          .filter((p) => p.equipoLocalId === equipo.id || p.equipoVisitanteId === equipo.id)
          .map((p) => {
            const esLocal = p.equipoLocalId === equipo.id;
            return {
              id: p.id,
              fecha: p.fechaHora,
              rivalNombre: esLocal ? p.equipoVisitante.nombre : p.equipoLocal.nombre,
              monto: money(p.montoCuota),
            };
          });
        const adeudosPart = calcularAdeudosTorneoPorPartidos({
          cuota: money(equipo.torneo.montoPartido ?? 0),
          partidos: partidosEquipo,
          pagos: pagosRowsPorEquipo.get(equipo.id) ?? [],
        });
        montoExigible = adeudosPart.montoExigible;
        adeudoHoja = adeudosPart.montoAdeudado;
        saldoAFavor = adeudosPart.saldoAFavor;
      }

      const montoAdeudado =
        adeudoHoja > 0.009
          ? adeudoHoja
          : Math.max(0, money(adeudoGrupo - saldoAFavor));
      if (montoAdeudado <= 0) continue;

      totalAdeudoPendiente += montoAdeudado;
      deudores.push({
        equipoId: equipo.id,
        nombreEquipo: equipo.nombre,
        representanteNombre: equipo.representanteNombre,
        representanteTelefono: equipo.representanteTelefono,
        torneo: {
          id: equipo.torneo.id,
          nombre: equipo.torneo.nombre,
          tipoPago: equipo.torneo.tipoPago,
        },
        montoExigible: Math.max(montoExigible, money(adeudoGrupo + pagado)),
        montoPagado: pagado,
        montoAdeudado,
        saldoAFavor,
        totalAdeudoBruto: montoAdeudado,
      });
    }

    deudores.sort((a, b) => (b.montoAdeudado as number) - (a.montoAdeudado as number));

    return {
      ...base,
      totalDeudores: deudores.length,
      totalAdeudoPendiente: money(totalAdeudoPendiente),
      deudores,
    };
  }

  async registrarPago(equipoId: string, data: CreatePagoTorneoEquipoInput, user: AuthUser) {
    const equipo = await this.getEquipoConAcceso(equipoId, user);

    const metodoPago = data.metodoPago ?? 'EFECTIVO';
    const conciliado = conciliadoDesdeMetodo(metodoPago);
    let montoDescuento = money(data.montoDescuento ?? 0);
    const sedeId = equipo.torneo.sedeId;
    const { clave, categoria } = claveCategoriaTorneo(equipo.torneo.tipoPago);
    const etiquetaEquipoTorneo = `${equipo.nombre} - ${equipo.torneo.nombre}`;
    const fecha = normalizarFechaPagoRegistro(data.fecha);

    const exigeLlaveDescuento =
      montoDescuento > 0.009 &&
      esAltaTardiaTorneoCompleto(equipo.torneo.fechaInicio, equipo.torneo.tipoPago);
    const puedeGenerarLlaves = (user.permisos ?? []).includes(Permiso.CLAVES_GENERAR);

    return db.$transaction(async (tx) => {
      if (exigeLlaveDescuento && !puedeGenerarLlaves) {
        const claveAuth = (data.claveAutorizacion ?? '').trim();
        if (!claveAuth) {
          throw httpError(
            'Se requiere una llave de autorización del administrador o coordinador para aplicar el descuento por alta tardía al torneo.',
            403
          );
        }
        await new ClavesAutorizacionService().verificarYConsumir(
          tx,
          claveAuth,
          user.id,
          'DESCUENTO_COBRO'
        );
      } else if (exigeLlaveDescuento && (data.claveAutorizacion ?? '').trim()) {
        await new ClavesAutorizacionService().verificarYConsumir(
          tx,
          (data.claveAutorizacion ?? '').trim(),
          user.id,
          'DESCUENTO_COBRO'
        );
      }

      let abonoGrupo: Awaited<ReturnType<typeof registrarAbonoGrupoEnTx>> | null = null;
      let grupoDeuda: Awaited<ReturnType<typeof obtenerGrupoCobroActivo>> | null = null;

      if (data.grupoCobroId) {
        grupoDeuda = await obtenerGrupoCobroActivo(tx, data.grupoCobroId);
        if (grupoDeuda.origen !== 'TORNEO') {
          throw httpError('La deuda no corresponde a torneo.', 400);
        }
        if (grupoDeuda.equipoTorneoId !== equipoId) {
          throw httpError('La deuda no pertenece a este equipo.', 400);
        }
        // Aplicar descuento del pago al GrupoCobro ANTES del abono para que
        // montoNeto/pendiente reflejen el bono (evita deuda fantasma del descuento).
        if (
          montoDescuento > 0.009 &&
          Math.abs(montoDescuento - money(grupoDeuda.montoDescuento)) > 0.009 &&
          money(grupoDeuda.montoPagado) <= 0.009
        ) {
          grupoDeuda = await aplicarDescuentoGrupoEnTx(tx, grupoDeuda.id, {
            montoDescuento,
            motivoDescuento: data.motivoDescuento ?? grupoDeuda.motivoDescuento,
          });
        }
        // SEMANAL y TORNEO_COMPLETO: abonar solo lo pendiente del cargo;
        // el sobrante del pago (p. ej. 1000 vs 650) queda como anticipo / saldo a favor.
        abonoGrupo = await abonoTorneoSemanalConAnticipoEnTx(
          tx,
          grupoDeuda,
          money(data.monto)
        );
        grupoDeuda = abonoGrupo.grupo;
        montoDescuento = Math.max(montoDescuento, abonoGrupo.montoDescuentoEnPago);
      }

      // Ingreso en el ledger financiero (solo si hay efectivo y el torneo tiene sede).
      let movimientoId: string | null = null;
      if (sedeId && data.monto > 0) {
        const ingreso = await tx.movimientoFinanciero.create({
          data: {
            tipo: 'INGRESO',
            categoria,
            clave,
            concepto: data.concepto ?? `Pago torneo: ${etiquetaEquipoTorneo}`,
            nombre: equipo.representanteNombre,
            monto: data.monto,
            fecha,
            metodoPago,
            conciliado,
            sedeId,
            equipoTorneoId: equipoId,
            registradoPor: user.id,
          },
          select: { id: true, recibo: true, fecha: true },
        });
        movimientoId = ingreso.id;
      }

      // Descuento como movimiento informativo (no se cuenta como ingreso).
      if (sedeId && montoDescuento > 0) {
        await tx.movimientoFinanciero.create({
          data: {
            tipo: 'DESCUENTO',
            categoria: 'BECAS',
            clave,
            concepto: data.motivoDescuento ?? grupoDeuda?.motivoDescuento ?? `Descuento torneo: ${etiquetaEquipoTorneo}`,
            nombre: equipo.representanteNombre,
            monto: montoDescuento,
            fecha,
            metodoPago,
            conciliado,
            sedeId,
            equipoTorneoId: equipoId,
            registradoPor: user.id,
          },
        });
      }

      const pago = await tx.pagoTorneoEquipo.create({
        data: {
          equipoTorneoId: equipoId,
          monto: data.monto,
          montoDescuento,
          motivoDescuento: data.motivoDescuento ?? null,
          fecha,
          metodoPago,
          concepto: data.concepto ?? null,
          registradoPor: user.id,
          movimientoId,
          ...(grupoDeuda?.id
            ? { grupoCobroId: grupoDeuda.id, numeroAbono: abonoGrupo?.numeroAbono ?? null }
            : {}),
        },
      });

      let notaPago = null;
      const sedeNota = sedeId ?? user.sedeId ?? null;
      if (sedeNota) {
        const montoNeto = money(pago.monto);
        const motivoDesc = data.motivoDescuento?.trim() || grupoDeuda?.motivoDescuento?.trim();
        const conceptoDetalle = motivoDesc ? `Descuento: ${motivoDesc}` : undefined;
        // Ticket: bruto = lo cobrado en este movimiento (neto + descuento aplicado).
        // El adeudo restante se recalcula al imprimir desde la hoja del equipo.
        const montoBrutoNota = money(montoNeto + montoDescuento);
        const nota = await crearNotaDesdePagoTorneo(tx, {
          movimientoId,
          sedeId: sedeNota,
          pagadorNombre: equipo.representanteNombre?.trim() || equipo.nombre,
          concepto:
            grupoDeuda?.conceptoTexto?.trim() ||
            data.concepto?.trim() ||
            `Pago torneo: ${etiquetaEquipoTorneo}`,
          ...(conceptoDetalle ? { conceptoDetalle } : {}),
          montoBruto: montoBrutoNota,
          montoDescuento,
          montoNeto,
          metodoPago,
          fechaPago: fecha,
          registradoPor: user.id,
          ...(grupoDeuda?.id
            ? { grupoCobroId: grupoDeuda.id, numeroAbono: abonoGrupo?.numeroAbono ?? null }
            : {}),
        });
        notaPago = serializarNotaPago(nota);
      }

      // TORNEO_COMPLETO: evita deudas duplicadas abiertas ("Cuota torneo" + "Abono")
      // que inflaban el pendiente en UI/ticket tras un abono parcial.
      if (equipo.torneo.tipoPago === 'TORNEO_COMPLETO') {
        await cancelarDeudasPendientesSupersedidasEnTx(tx, {
          origen: 'TORNEO',
          equipoTorneoId: equipoId,
          exceptId: grupoDeuda?.id ?? null,
          conceptoTextoPrefijos: ['Cuota torneo', 'Abono '],
        });
      }

      return {
        ...pago,
        fecha: isoLocalCdmx(pago.fecha),
        fechaTexto: formatFechaHoraCdmx(pago.fecha),
        folio: notaPago?.folio ?? null,
        monto: money(pago.monto),
        montoDescuento: money(pago.montoDescuento),
        ...(notaPago ? { notaPago } : {}),
      };
    });
  }

  /**
   * Registra un ingreso de torneo distinto a la mensualidad/cuota del equipo
   * (inscripción, uniformes, registros, sanciones, eventos, etc.).
   *
   * A diferencia de `registrarPago`, NO crea un `PagoTorneoEquipo`, por lo que
   * no reduce el adeudo del equipo: únicamente genera un INGRESO en el ledger
   * financiero, clasificado por la clave de ingreso indicada.
   */
  /**
   * Registra un ingreso de torneo distinto a la mensualidad/cuota.
   * Puede ligarse a un equipo o solo a la sede (sin reducir adeudo).
   */
  async registrarIngreso(
    equipoId: string | null | undefined,
    data: CreateIngresoTorneoInput & { sedeId?: string },
    user: AuthUser
  ) {
    let sedeId: string | null | undefined;
    let equipoNombre: string | null = null;
    let torneoNombre: string | null = null;
    let representante: string | null = null;
    let equipoIdResuelto: string | null = null;

    if (equipoId) {
      const equipo = await this.getEquipoConAcceso(equipoId, user);
      sedeId = equipo.torneo.sedeId;
      equipoNombre = equipo.nombre;
      torneoNombre = equipo.torneo.nombre;
      representante = equipo.representanteNombre;
      equipoIdResuelto = equipo.id;
    } else {
      sedeId = data.sedeId ?? user.sedeId ?? null;
      if (!sedeId) {
        throw httpError('Indica la sede para registrar el ingreso sin equipo.', 400);
      }
      this.assertAccesoSede(user, sedeId);
    }

    if (!sedeId) {
      throw httpError(
        'El torneo no tiene una sede asignada; no es posible registrar el ingreso.',
        400
      );
    }

    const { resolverClaveIngresoPorCodigo } = await import('../utils/claveIngresoLookup.js');
    const clave = await resolverClaveIngresoPorCodigo(data.clave, sedeId);
    if (!clave || !clave.activo) {
      throw httpError(`La clave de ingreso "${data.clave}" no existe o está inactiva.`, 400);
    }
    if (clave.clave === 'REN' || clave.categoria === 'RENTA_CANCHA') {
      throw httpError(
        'La renta de cancha se registra en el módulo Renta de canchas, no en otros ingresos.',
        400
      );
    }

    const metodoPago = data.metodoPago ?? 'EFECTIVO';
    const conciliado = conciliadoDesdeMetodo(metodoPago);
    const etiquetaContexto = equipoNombre
      ? `${equipoNombre}${torneoNombre ? ` - ${torneoNombre}` : ''}`
      : 'sede';
    const fecha = normalizarFechaPagoRegistro(data.fecha);
    const montoNeto = money(data.monto);
    const conceptoTexto =
      data.concepto?.trim() || `${clave.descripcion} torneo: ${etiquetaContexto}`;
    const pagadorNombre =
      data.nombre?.trim() || representante?.trim() || equipoNombre || 'Pagador torneo';

    return db.$transaction(async (tx) => {
      const movimiento = await tx.movimientoFinanciero.create({
        data: {
          tipo: 'INGRESO',
          categoria: clave.categoria,
          clave: clave.clave,
          concepto: conceptoTexto,
          nombre: pagadorNombre,
          monto: montoNeto,
          fecha,
          metodoPago,
          conciliado,
          sedeId,
          ...(equipoIdResuelto ? { equipoTorneoId: equipoIdResuelto } : {}),
          registradoPor: user.id,
        },
      });

      const nota = await crearNotaDesdePagoTorneo(tx, {
        movimientoId: movimiento.id,
        sedeId,
        pagadorNombre,
        concepto: conceptoTexto,
        montoBruto: montoNeto,
        montoDescuento: 0,
        montoNeto,
        metodoPago,
        fechaPago: fecha,
        registradoPor: user.id,
      });
      const notaPago = serializarNotaPago(nota);

      return {
        ...movimiento,
        monto: money(movimiento.monto),
        fecha: isoLocalCdmx(movimiento.fecha),
        fechaTexto: formatFechaHoraCdmx(movimiento.fecha),
        folio: notaPago.folio ?? movimiento.recibo,
        notaPago,
      };
    });
  }

  /** Atajo tipado para ingreso libre (sede ± equipo). */
  async registrarIngresoLibre(data: CreateIngresoTorneoLibreInput, user: AuthUser) {
    const { equipoId, sedeId, ...resto } = data;
    return this.registrarIngreso(equipoId ?? null, { ...resto, ...(sedeId ? { sedeId } : {}) }, user);
  }

  /**
   * Historial de "otros ingresos" de torneo (distintos a la mensualidad/cuota),
   * filtrable por equipo o por torneo, con rango de fechas opcional.
   */
  async listarOtrosIngresos(user: AuthUser, filtros: OtrosIngresosTorneoQuery) {
    let sedeIdFiltro: string | null | undefined;

    if (filtros.equipoId) {
      const equipo = await this.getEquipoConAcceso(filtros.equipoId, user);
      sedeIdFiltro = equipo.torneo.sedeId;
    } else if (filtros.torneoId) {
      const torneo = await db.torneo.findUnique({
        where: { id: filtros.torneoId },
        select: { id: true, sedeId: true },
      });
      if (!torneo) throw httpError('Torneo no encontrado.', 404);
      this.assertAccesoSede(user, torneo.sedeId);
      sedeIdFiltro = torneo.sedeId;
    } else if (filtros.sedeId) {
      this.assertAccesoSede(user, filtros.sedeId);
      sedeIdFiltro = filtros.sedeId;
    } else if (requiereSedeAsignada(user.rol)) {
      if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
      sedeIdFiltro = user.sedeId;
    }

    // Incluye ingresos ligados a equipo y los solo de sede (origen TORNEO).
    // Excluye cuotas/mensualidades (PagoTorneoEquipo) y renta de canchas (REN).
    const where: Prisma.MovimientoFinancieroWhereInput = {
      tipo: 'INGRESO',
      pagoTorneoVinculado: null,
      clienteRentaCanchaId: null,
      NOT: [
        { clave: 'REN' },
        { categoria: 'RENTA_CANCHA' },
        { notaPago: { origen: 'RENTA_CANCHA' } },
      ],
      ...(sedeIdFiltro ? { sedeId: sedeIdFiltro } : {}),
    };

    if (filtros.equipoId) {
      where.equipoTorneoId = filtros.equipoId;
    } else if (filtros.torneoId) {
      where.OR = [
        { equipoTorneo: { torneoId: filtros.torneoId } },
        {
          equipoTorneoId: null,
          notaPago: { origen: 'TORNEO' },
        },
      ];
    } else {
      // Por sede (o global): solo movimientos de torneo.
      where.OR = [
        { equipoTorneoId: { not: null } },
        { notaPago: { origen: 'TORNEO' } },
      ];
    }

    if (filtros.desde || filtros.hasta) {
      where.fecha = {
        ...(filtros.desde && { gte: filtros.desde }),
        ...(filtros.hasta && { lte: filtros.hasta }),
      };
    }

    const movimientos = await db.movimientoFinanciero.findMany({
      where,
      select: {
        id: true,
        clave: true,
        categoria: true,
        concepto: true,
        nombre: true,
        monto: true,
        fecha: true,
        metodoPago: true,
        recibo: true,
        conciliado: true,
        createdAt: true,
        equipoTorneoId: true,
        equipoTorneo: {
          select: {
            id: true,
            nombre: true,
            torneo: { select: { id: true, nombre: true } },
          },
        },
        notaPago: { select: notaPagoResumenSelect },
      },
      orderBy: { fecha: 'desc' },
    });

    const ingresos = movimientos.map((m) => {
      const nota = m.notaPago ? serializarNotaPagoResumen(m.notaPago) : null;
      return {
        id: m.id,
        clave: m.clave,
        categoria: m.categoria,
        concepto: m.concepto,
        nombre: m.nombre,
        monto: money(m.monto),
        fecha: isoLocalCdmx(m.fecha),
        fechaTexto: formatFechaHoraCdmx(m.fecha),
        folio: nota?.folio ?? m.recibo,
        recibo: m.recibo,
        metodoPago: m.metodoPago,
        conciliado: m.conciliado,
        createdAt: m.createdAt.toISOString(),
        equipoId: m.equipoTorneoId,
        equipoNombre: m.equipoTorneo?.nombre ?? null,
        torneoId: m.equipoTorneo?.torneo.id ?? null,
        torneoNombre: m.equipoTorneo?.torneo.nombre ?? null,
        ...(nota ? { notaPago: nota } : {}),
      };
    });

    const total = money(ingresos.reduce((acc, i) => acc + (i.monto as number), 0));

    return {
      total,
      totalIngresos: ingresos.length,
      ingresos,
    };
  }

  async registrarPartido(equipoId: string, data: CreatePartidoTorneoInput, user: AuthUser) {
    const equipo = await this.getEquipoConAcceso(equipoId, user);
    if (equipo.torneo.tipoPago !== 'SEMANAL') {
      throw httpError('Solo los torneos semanales registran partidos individuales.', 400);
    }

    const monto = data.monto ?? money(equipo.torneo.montoPartido);

    return db.partidoTorneoEquipo.create({
      data: {
        equipoTorneoId: equipoId,
        fecha: data.fecha,
        rival: data.rival ?? null,
        monto,
        jugado: data.jugado ?? true,
      },
    });
  }

  private serializarPartidoProgramado(p: {
    id: string;
    torneoId: string;
    equipoLocalId: string;
    equipoVisitanteId: string;
    fechaHora: Date;
    estado: string;
    montoCuota: Prisma.Decimal | number;
    grupoCobroLocalId: string | null;
    grupoCobroVisitanteId: string | null;
    createdAt: Date;
    updatedAt: Date;
    torneo?: { id: string; nombre: string; tipoPago: string; sedeId: string | null };
    equipoLocal?: { id: string; nombre: string };
    equipoVisitante?: { id: string; nombre: string };
  }) {
    return {
      id: p.id,
      torneoId: p.torneoId,
      torneoNombre: p.torneo?.nombre ?? null,
      equipoLocalId: p.equipoLocalId,
      equipoLocalNombre: p.equipoLocal?.nombre ?? null,
      equipoVisitanteId: p.equipoVisitanteId,
      equipoVisitanteNombre: p.equipoVisitante?.nombre ?? null,
      fechaHora: p.fechaHora.toISOString(),
      fecha: isoLocalCdmx(p.fechaHora),
      fechaTexto: formatFechaHoraCdmx(p.fechaHora),
      estado: p.estado,
      montoCuota: money(p.montoCuota),
      grupoCobroLocalId: p.grupoCobroLocalId,
      grupoCobroVisitanteId: p.grupoCobroVisitanteId,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  /** Equipos activos de torneos SEMANAL (para dropdowns de enfrentamientos). */
  async listarEquiposSemanales(
    user: AuthUser,
    filtros: { sedeId?: string; torneoId?: string } = {}
  ) {
    let sedeId = filtros.sedeId;
    if (filtros.torneoId) {
      const torneo = await db.torneo.findUnique({
        where: { id: filtros.torneoId },
        select: { id: true, sedeId: true, tipoPago: true, nombre: true },
      });
      if (!torneo) throw httpError('Torneo no encontrado.', 404);
      if (torneo.tipoPago !== 'SEMANAL') {
        throw httpError('Solo torneos por semana/partido.', 400);
      }
      this.assertAccesoSede(user, torneo.sedeId);
      sedeId = torneo.sedeId ?? sedeId;
    } else if (sedeId) {
      this.assertAccesoSede(user, sedeId);
    } else if (requiereSedeAsignada(user.rol)) {
      if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
      sedeId = user.sedeId;
    }

    const equipos = await db.equipoTorneo.findMany({
      where: {
        activo: true,
        torneo: {
          tipoPago: 'SEMANAL',
          activo: true,
          ...(filtros.torneoId ? { id: filtros.torneoId } : {}),
          ...(sedeId ? { sedeId } : {}),
        },
      },
      select: {
        id: true,
        nombre: true,
        representanteNombre: true,
        torneo: {
          select: {
            id: true,
            nombre: true,
            montoPartido: true,
            sedeId: true,
          },
        },
      },
      orderBy: [{ torneo: { nombre: 'asc' } }, { nombre: 'asc' }],
    });

    return equipos.map((e) => ({
      id: e.id,
      nombre: e.nombre,
      representanteNombre: e.representanteNombre,
      torneoId: e.torneo.id,
      torneoNombre: e.torneo.nombre,
      sedeId: e.torneo.sedeId,
      montoPartido: e.torneo.montoPartido != null ? money(e.torneo.montoPartido) : 0,
    }));
  }

  async listarPartidosProgramados(user: AuthUser, filtros: ListPartidosProgramadosQuery) {
    let sedeId = filtros.sedeId;
    if (filtros.torneoId) {
      const torneo = await db.torneo.findUnique({
        where: { id: filtros.torneoId },
        select: { sedeId: true, tipoPago: true },
      });
      if (!torneo) throw httpError('Torneo no encontrado.', 404);
      this.assertAccesoSede(user, torneo.sedeId);
      sedeId = torneo.sedeId ?? sedeId;
    } else if (sedeId) {
      this.assertAccesoSede(user, sedeId);
    } else if (requiereSedeAsignada(user.rol)) {
      if (!user.sedeId) throw httpError('El usuario no tiene una sede asignada.', 403);
      sedeId = user.sedeId;
    }

    const partidos = await db.partidoProgramado.findMany({
      where: {
        ...(filtros.incluirCancelados ? {} : { estado: { not: 'CANCELADO' } }),
        ...(filtros.torneoId ? { torneoId: filtros.torneoId } : {}),
        ...(sedeId ? { torneo: { sedeId } } : {}),
      },
      include: {
        torneo: { select: { id: true, nombre: true, tipoPago: true, sedeId: true } },
        equipoLocal: { select: { id: true, nombre: true } },
        equipoVisitante: { select: { id: true, nombre: true } },
      },
      orderBy: [{ fechaHora: 'asc' }, { createdAt: 'asc' }],
    });

    return partidos.map((p) => this.serializarPartidoProgramado(p));
  }

  async crearPartidoProgramado(data: CreatePartidoProgramadoInput, user: AuthUser) {
    const [torneo, local, visitante] = await Promise.all([
      db.torneo.findUnique({
        where: { id: data.torneoId },
        select: {
          id: true,
          nombre: true,
          tipoPago: true,
          sedeId: true,
          montoPartido: true,
          activo: true,
        },
      }),
      db.equipoTorneo.findUnique({
        where: { id: data.equipoLocalId },
        select: {
          id: true,
          nombre: true,
          activo: true,
          torneoId: true,
          torneo: { select: { tipoPago: true, sedeId: true } },
        },
      }),
      db.equipoTorneo.findUnique({
        where: { id: data.equipoVisitanteId },
        select: {
          id: true,
          nombre: true,
          activo: true,
          torneoId: true,
          torneo: { select: { tipoPago: true, sedeId: true } },
        },
      }),
    ]);

    if (!torneo) throw httpError('Torneo no encontrado.', 404);
    if (!torneo.activo) throw httpError('El torneo no está activo.', 400);
    if (torneo.tipoPago !== 'SEMANAL') {
      throw httpError('Solo se programan partidos en torneos por semana/partido.', 400);
    }
    if (!torneo.sedeId) {
      throw httpError('El torneo no tiene sede asignada; no se puede cargar la deuda.', 400);
    }
    this.assertAccesoSede(user, torneo.sedeId);

    if (!local || !visitante) throw httpError('Equipo no encontrado.', 404);
    if (!local.activo || !visitante.activo) {
      throw httpError('Ambos equipos deben estar activos.', 400);
    }
    if (local.torneoId !== torneo.id || visitante.torneoId !== torneo.id) {
      throw httpError('Ambos equipos deben pertenecer al torneo seleccionado.', 400);
    }
    if (local.torneo.tipoPago !== 'SEMANAL' || visitante.torneo.tipoPago !== 'SEMANAL') {
      throw httpError('Solo equipos de torneo por semana/partido.', 400);
    }

    const montoCuota = money(torneo.montoPartido ?? 0);
    if (montoCuota <= 0) {
      throw httpError('El torneo no tiene monto por partido configurado.', 400);
    }

    const fechaIso = isoLocalCdmx(data.fechaHora);
    const horaTexto = formatFechaHoraCdmx(data.fechaHora);

    return db.$transaction(async (tx) => {
      const deudaLocal = await crearDeudaPendienteEnTx(tx, {
        origen: 'TORNEO',
        sedeId: torneo.sedeId!,
        equipoTorneoId: local.id,
        montoBruto: montoCuota,
        montoDescuento: 0,
        motivoDescuento: null,
        tipoDescuentoId: null,
        montoNeto: montoCuota,
        registradoPor: user.id,
        fecha: data.fechaHora,
        fechaInicio: data.fechaHora,
        conceptoTexto: `Partido vs ${visitante.nombre} · ${horaTexto}`,
      });
      const deudaVisitante = await crearDeudaPendienteEnTx(tx, {
        origen: 'TORNEO',
        sedeId: torneo.sedeId!,
        equipoTorneoId: visitante.id,
        montoBruto: montoCuota,
        montoDescuento: 0,
        motivoDescuento: null,
        tipoDescuentoId: null,
        montoNeto: montoCuota,
        registradoPor: user.id,
        fecha: data.fechaHora,
        fechaInicio: data.fechaHora,
        conceptoTexto: `Partido vs ${local.nombre} · ${horaTexto}`,
      });

      const partido = await tx.partidoProgramado.create({
        data: {
          torneoId: torneo.id,
          equipoLocalId: local.id,
          equipoVisitanteId: visitante.id,
          fechaHora: data.fechaHora,
          estado: 'PROGRAMADO',
          montoCuota,
          grupoCobroLocalId: deudaLocal.id,
          grupoCobroVisitanteId: deudaVisitante.id,
          registradoPor: user.id,
        },
        include: {
          torneo: { select: { id: true, nombre: true, tipoPago: true, sedeId: true } },
          equipoLocal: { select: { id: true, nombre: true } },
          equipoVisitante: { select: { id: true, nombre: true } },
        },
      });

      return {
        ...this.serializarPartidoProgramado(partido),
        fecha: fechaIso,
        deudas: {
          local: { id: deudaLocal.id, folio: deudaLocal.folio },
          visitante: { id: deudaVisitante.id, folio: deudaVisitante.folio },
        },
      };
    });
  }

  /**
   * Cancela el partido y elimina (CANCELADO) la deuda de ambos equipos
   * si aún no hay pagos aplicados a esos grupos.
   * Si tras cancelar un equipo queda sin partidos activos, se eliminan
   * todos sus pagos y deudas de torneo (modo cobro por enfrentamiento).
   */
  async cancelarPartidoProgramado(partidoId: string, user: AuthUser) {
    const partido = await db.partidoProgramado.findUnique({
      where: { id: partidoId },
      include: {
        torneo: { select: { id: true, nombre: true, tipoPago: true, sedeId: true } },
        equipoLocal: { select: { id: true, nombre: true } },
        equipoVisitante: { select: { id: true, nombre: true } },
      },
    });
    if (!partido) throw httpError('Partido no encontrado.', 404);
    this.assertAccesoSede(user, partido.torneo.sedeId);
    if (partido.estado === 'CANCELADO') {
      throw httpError('El partido ya está cancelado.', 400);
    }
    // No cancelar partidos cuya fecha/hora ya pasó (CDMX).
    const fechaPartido = partesFechaHoraCdmx(partido.fechaHora).fecha;
    const fechaHoy = partesFechaHoraCdmx(new Date()).fecha;
    if (fechaPartido < fechaHoy) {
      throw httpError(
        `No se puede cancelar: la fecha del partido (${formatFechaCdmx(partido.fechaHora)}) ya pasó.`,
        400
      );
    }

    const grupoIds = [partido.grupoCobroLocalId, partido.grupoCobroVisitanteId].filter(
      (id): id is string => Boolean(id)
    );

    const [restantesLocal, restantesVisitante] = await Promise.all([
      db.partidoProgramado.count({
        where: {
          id: { not: partidoId },
          estado: { not: 'CANCELADO' },
          OR: [
            { equipoLocalId: partido.equipoLocalId },
            { equipoVisitanteId: partido.equipoLocalId },
          ],
        },
      }),
      db.partidoProgramado.count({
        where: {
          id: { not: partidoId },
          estado: { not: 'CANCELADO' },
          OR: [
            { equipoLocalId: partido.equipoVisitanteId },
            { equipoVisitanteId: partido.equipoVisitanteId },
          ],
        },
      }),
    ]);
    const limpiaLocalTrasCancelar = restantesLocal === 0;
    const limpiaVisitanteTrasCancelar = restantesVisitante === 0;

    const serializado = await db.$transaction(async (tx) => {
      if (grupoIds.length) {
        const grupos = await tx.grupoCobro.findMany({
          where: { id: { in: grupoIds } },
          select: {
            id: true,
            folio: true,
            estado: true,
            montoPagado: true,
            equipoTorneoId: true,
          },
        });
        for (const g of grupos) {
          const equipoQuedaraSinPartidos =
            (g.equipoTorneoId === partido.equipoLocalId && limpiaLocalTrasCancelar) ||
            (g.equipoTorneoId === partido.equipoVisitanteId && limpiaVisitanteTrasCancelar);
          // Si el equipo queda sin partidos, se limpia todo después; no bloquear.
          if (!equipoQuedaraSinPartidos && money(g.montoPagado) > 0.009) {
            throw httpError(
              `No se puede cancelar: la deuda ${g.folio} ya tiene pagos aplicados. Cancela o ajusta esos pagos primero.`,
              409
            );
          }
          if (!equipoQuedaraSinPartidos && g.estado === 'CUBIERTO') {
            throw httpError(
              `No se puede cancelar: la deuda ${g.folio} ya está cubierta.`,
              409
            );
          }
        }
        await tx.grupoCobro.updateMany({
          where: { id: { in: grupoIds } },
          data: { estado: 'CANCELADO', montoPagado: 0 },
        });
      }

      const actualizado = await tx.partidoProgramado.update({
        where: { id: partidoId },
        data: { estado: 'CANCELADO' },
        include: {
          torneo: { select: { id: true, nombre: true, tipoPago: true, sedeId: true } },
          equipoLocal: { select: { id: true, nombre: true } },
          equipoVisitante: { select: { id: true, nombre: true } },
        },
      });

      return this.serializarPartidoProgramado(actualizado);
    });

    await Promise.all([
      limpiaLocalTrasCancelar
        ? this.limpiarFinanzasSiEquipoSemanalSinPartidos(partido.equipoLocalId)
        : Promise.resolve(null),
      limpiaVisitanteTrasCancelar
        ? this.limpiarFinanzasSiEquipoSemanalSinPartidos(partido.equipoVisitanteId)
        : Promise.resolve(null),
    ]);

    return serializado;
  }

  /**
   * Si el equipo SEMANAL no tiene partidos programados activos, elimina
   * pagos (y movimientos/notas) y cancela deudas TORNEO.
   */
  async limpiarFinanzasSiEquipoSemanalSinPartidos(equipoId: string): Promise<{
    limpio: boolean;
    pagosEliminados: number;
    deudasCanceladas: number;
  }> {
    const equipo = await db.equipoTorneo.findUnique({
      where: { id: equipoId },
      select: {
        id: true,
        nombre: true,
        torneo: { select: { tipoPago: true, nombre: true } },
      },
    });
    if (!equipo || equipo.torneo.tipoPago !== 'SEMANAL') {
      return { limpio: false, pagosEliminados: 0, deudasCanceladas: 0 };
    }

    const partidosActivos = await db.partidoProgramado.count({
      where: {
        estado: { not: 'CANCELADO' },
        OR: [{ equipoLocalId: equipoId }, { equipoVisitanteId: equipoId }],
      },
    });
    if (partidosActivos > 0) {
      return { limpio: false, pagosEliminados: 0, deudasCanceladas: 0 };
    }

    const pagos = await db.pagoTorneoEquipo.findMany({
      where: { equipoTorneoId: equipoId },
      select: {
        id: true,
        montoDescuento: true,
        fecha: true,
        movimientoId: true,
      },
    });

    for (const pago of pagos) {
      await db.$transaction(async (tx) => {
        await eliminarNotaAsociadaAPago(tx, { movimientoId: pago.movimientoId });
        await eliminarMovimientoSiExiste(tx, pago.movimientoId);
        const desc = money(pago.montoDescuento);
        if (desc > 0.009) {
          await tx.movimientoFinanciero.deleteMany({
            where: {
              tipo: 'DESCUENTO',
              equipoTorneoId: equipoId,
              fecha: pago.fecha,
              monto: desc,
            },
          });
        }
        await tx.pagoTorneoEquipo.delete({ where: { id: pago.id } });
      });
    }

    const grupos = await db.grupoCobro.updateMany({
      where: {
        equipoTorneoId: equipoId,
        origen: 'TORNEO',
        estado: { in: ['PENDIENTE', 'ABIERTO', 'CUBIERTO'] },
      },
      data: { estado: 'CANCELADO', montoPagado: 0 },
    });

    return {
      limpio: true,
      pagosEliminados: pagos.length,
      deudasCanceladas: grupos.count,
    };
  }
}

/** Adeudo acumulado del equipo (exigible − cubierto), misma lógica que la hoja. */
export async function obtenerAdeudoNetoEquipoTorneo(equipoId: string): Promise<number> {
  const equipo = await db.equipoTorneo.findUnique({
    where: { id: equipoId },
    select: {
      montoTotalPactado: true,
      createdAt: true,
      fechaActivacion: true,
      torneo: {
        select: {
          tipoPago: true,
          montoInscripcion: true,
          montoPartido: true,
          fechaInicio: true,
        },
      },
    },
  });
  if (!equipo) return 0;

  const pagos = await db.pagoTorneoEquipo.findMany({
    where: { equipoTorneoId: equipoId },
    select: { monto: true, montoDescuento: true, fecha: true },
  });

  if (equipo.torneo.tipoPago === 'TORNEO_COMPLETO') {
    const pagado = money(
      pagos.reduce((s, p) => s + Number(p.monto) + Number(p.montoDescuento), 0)
    );
    const montoExigible = money(equipo.montoTotalPactado ?? equipo.torneo.montoInscripcion);
    return Math.max(0, money(montoExigible - pagado));
  }

  const partidosProgramados = await db.partidoProgramado.findMany({
    where: {
      estado: { not: 'CANCELADO' },
      OR: [{ equipoLocalId: equipoId }, { equipoVisitanteId: equipoId }],
    },
    include: {
      equipoLocal: { select: { nombre: true } },
      equipoVisitante: { select: { nombre: true } },
    },
    orderBy: { fechaHora: 'asc' },
  });

  return calcularAdeudosTorneoPorPartidos({
    cuota: money(equipo.torneo.montoPartido ?? 0),
    partidos: partidosProgramados.map((p) => {
      const esLocal = p.equipoLocalId === equipoId;
      return {
        id: p.id,
        fecha: p.fechaHora,
        rivalNombre: esLocal ? p.equipoVisitante.nombre : p.equipoLocal.nombre,
        monto: money(p.montoCuota),
      };
    }),
    pagos: pagos.map((p) => ({
      monto: Number(p.monto),
      montoDescuento: Number(p.montoDescuento),
      fecha: p.fecha,
    })),
  }).montoAdeudado;
}
