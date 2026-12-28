import { ModoDescuento, Prisma } from '@prisma/client';
import db from '../config/database.js';
import type {
  AdeudosInscripcionQuery,
  CreatePagoCursoInput,
  DeudoresCursoVeranoQuery,
  ListPagosCursoQuery,
} from '../schema/curso-verano.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import {
  calcularAdeudosCursoVerano,
  adeudoNetoCursoVerano,
  estatusPagoDesdeAdeudosCursoVerano,
  inferirCantidadCuota,
  mapPagosCursoVeranoRows,
  type AdeudosCursoVerano,
} from '../utils/curso-verano-adeudos.js';
import { isoMes, mesAnterior } from '../utils/adeudos-alumno.js';
import { CLAVE_INGRESO_CURSO_VERANO } from '../constants/curso-verano-pagos.js';
import { httpError } from '../utils/httpError.js';
import { conciliadoDesdeMetodo } from '../utils/metodo-pago.js';
import { money } from '../utils/money.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';
import { rangoSemanaIso, semanaIsoDeFecha } from '../utils/semana-iso.js';
import {
  crearNotaDesdePagoCursoVerano,
  construirConceptoDetalleNota,
  resolverPagadorNota,
  serializarNotaPago,
} from './nota-pago.service.js';
import {
  crearGrupoCobroEnTx,
  obtenerGrupoCobroAbierto,
  registrarAbonoGrupoEnTx,
  serializarGrupoCobro,
  type GrupoCobroConAbonos,
} from './grupo-cobro.service.js';
import {
  formatFechaHoraCdmx,
  isoLocalCdmx,
  normalizarFechaPagoRegistro,
} from '../utils/zona-horaria.js';

type CursoBasico = {
  id: string;
  nombre: string;
  sedeId: string;
  precioInscripcion: Prisma.Decimal;
  precioSemanal: Prisma.Decimal;
  precioDiario: Prisma.Decimal;
};

type InscripcionBasica = {
  id: string;
  nombre: string;
  apellido: string;
  alumnoId: string | null;
  padreTutor: string | null;
  modalidadAsistencia: 'SEMANAL' | 'DIARIO';
  estatusPago: string;
};

type DescuentoPagoCurso = {
  montoDescuento: number;
  motivoDescuento: string | null;
  tipoDescuentoId: string | null;
};

const ETIQUETAS_CONCEPTO: Record<CreatePagoCursoInput['concepto'], string> = {
  INSCRIPCION: 'Inscripción',
  SEMANAL: 'Cuota semanal',
  DIARIO: 'Cuota diaria',
  OTRO: 'Otro cobro',
};

const DEUDORES_CV_MESES_DEFAULT = 6;
const DEUDORES_CV_MESES_MAX = 6;

export type CobroConDescuento = {
  concepto: CreatePagoCursoInput['concepto'];
  etiqueta: string;
  deuda: number;
  descuento: number;
  pagoFinal: number;
  montoBruto: number;
  motivoDescuento: string | null;
  tipoDescuentoId: string | null;
  disponible: boolean;
  soloDescuento?: boolean;
};

export class CursoVeranoPagosService {
  private async getCurso(cursoId: string, user: AuthUser): Promise<CursoBasico> {
    const curso = await db.cursoVerano.findUnique({
      where: { id: cursoId },
      select: {
        id: true,
        nombre: true,
        sedeId: true,
        precioInscripcion: true,
        precioSemanal: true,
        precioDiario: true,
      },
    });
    if (!curso) throw httpError('Curso de verano no encontrado.', 404);
    assertSedeAccess(user, curso.sedeId);
    return curso;
  }

  private async getInscripcion(cursoId: string, inscripcionId: string): Promise<InscripcionBasica> {
    const inscripcion = await db.inscripcionCursoVerano.findFirst({
      where: { id: inscripcionId, cursoVeranoId: cursoId, activo: true },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        alumnoId: true,
        padreTutor: true,
        modalidadAsistencia: true,
        estatusPago: true,
      },
    });
    if (!inscripcion) throw httpError('Inscripción no encontrada en este curso.', 404);
    return inscripcion;
  }

  private precioUnitario(curso: CursoBasico, modalidad: 'SEMANAL' | 'DIARIO') {
    return modalidad === 'DIARIO' ? money(curso.precioDiario) : money(curso.precioSemanal);
  }

  private async cargarPagosInscripcion(inscripcionId: string) {
    return db.pagoCursoVerano.findMany({
      where: { inscripcionId },
      select: {
        concepto: true,
        monto: true,
        montoDescuento: true,
        semana: true,
        cantidad: true,
        fechaInicio: true,
        fechaPago: true,
      },
      orderBy: { fechaPago: 'asc' },
    });
  }

  async calcularAdeudos(
    curso: CursoBasico,
    inscripcion: InscripcionBasica,
    pagosDb: Awaited<ReturnType<typeof this.cargarPagosInscripcion>>,
    query?: AdeudosInscripcionQuery
  ): Promise<AdeudosCursoVerano> {
    const fechaRef =
      query?.fecha ??
      new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));

    return calcularAdeudosCursoVerano({
      pagos: mapPagosCursoVeranoRows(pagosDb),
      precioInscripcion: money(curso.precioInscripcion),
      precioSemanal: money(curso.precioSemanal),
      precioDiario: money(curso.precioDiario),
      modalidad: inscripcion.modalidadAsistencia,
      ...(query?.semana ? { semanaReferencia: query.semana.toUpperCase() } : {}),
      fechaReferencia: fechaRef,
    });
  }

  private async sincronizarEstatus(inscripcionId: string, adeudos: AdeudosCursoVerano, estatusActual: string) {
    const nuevo = estatusPagoDesdeAdeudosCursoVerano(adeudos);
    if (nuevo !== estatusActual) {
      await db.inscripcionCursoVerano.update({
        where: { id: inscripcionId },
        data: { estatusPago: nuevo },
      });
    }
    return nuevo;
  }

  async obtenerAdeudos(
    user: AuthUser,
    cursoId: string,
    inscripcionId: string,
    query: AdeudosInscripcionQuery
  ) {
    const curso = await this.getCurso(cursoId, user);
    const inscripcion = await this.getInscripcion(cursoId, inscripcionId);
    const pagosDb = await this.cargarPagosInscripcion(inscripcionId);
    const adeudos = await this.calcularAdeudos(curso, inscripcion, pagosDb, query);

    const quierePreview =
      query.concepto !== undefined ||
      query.tipoDescuentoId !== undefined ||
      query.montoDescuento !== undefined ||
      query.soloDescuento === true;

    let cobrosConDescuento: CobroConDescuento[] | null = null;
    let pagoConDescuento: CobroConDescuento | null = null;

    if (quierePreview) {
      cobrosConDescuento = await this.listarCobrosConDescuento(
        cursoId,
        curso,
        inscripcion,
        adeudos,
        query
      );
      pagoConDescuento =
        query.concepto !== undefined
          ? (cobrosConDescuento.find((c) => c.concepto === query.concepto) ?? cobrosConDescuento[0] ?? null)
          : (cobrosConDescuento.find((c) => c.disponible) ?? cobrosConDescuento[0] ?? null);
    }

    return {
      inscripcionId: inscripcion.id,
      nombre: `${inscripcion.nombre} ${inscripcion.apellido}`.trim(),
      modalidadAsistencia: inscripcion.modalidadAsistencia,
      estatusPago: inscripcion.estatusPago,
      adeudos,
      ...(cobrosConDescuento ? { cobrosConDescuento } : {}),
      ...(pagoConDescuento ? { pagoConDescuento } : {}),
    };
  }

  /**
   * Deudores del curso de verano por sede o curso (ventana de hasta 6 meses).
   * Fuente de verdad server-side (reemplaza cálculo N+1 del frontend).
   */
  async listarDeudores(user: AuthUser, query: DeudoresCursoVeranoQuery) {
    const mesHasta = query.mesHasta ?? isoMes(new Date());
    const meses = Math.min(query.meses ?? DEUDORES_CV_MESES_DEFAULT, DEUDORES_CV_MESES_MAX);
    const mesDesde = mesAnterior(mesHasta, meses - 1);

    assertSedeAccess(user, query.sedeId);

    const cursos = await db.cursoVerano.findMany({
      where: {
        sedeId: query.sedeId,
        activo: true,
        ...(query.cursoVeranoId ? { id: query.cursoVeranoId } : {}),
      },
      select: {
        id: true,
        nombre: true,
        precioInscripcion: true,
        precioSemanal: true,
        precioDiario: true,
        sedeId: true,
      },
      orderBy: { nombre: 'asc' },
    });

    const base = {
      mesDesde,
      mesHasta,
      meses,
      sedeId: query.sedeId,
      cursoVeranoId: query.cursoVeranoId ?? null,
      totalDeudores: 0,
      totalAdeudoPendiente: 0,
      deudores: [] as Array<Record<string, unknown>>,
    };

    if (cursos.length === 0) return base;

    const deudores: Array<Record<string, unknown>> = [];
    let totalAdeudoPendiente = 0;

    for (const curso of cursos) {
      const inscripciones = await db.inscripcionCursoVerano.findMany({
        where: { cursoVeranoId: curso.id, activo: true },
        select: {
          id: true,
          nombre: true,
          apellido: true,
          telefono: true,
          padreTutor: true,
          alumnoId: true,
          modalidadAsistencia: true,
          estatusPago: true,
        },
        orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
      });

      for (const insc of inscripciones) {
        const pagosDb = await this.cargarPagosInscripcion(insc.id);
        const adeudos = await this.calcularAdeudos(
          curso,
          {
            id: insc.id,
            nombre: insc.nombre,
            apellido: insc.apellido,
            alumnoId: insc.alumnoId,
            padreTutor: insc.padreTutor,
            modalidadAsistencia: insc.modalidadAsistencia,
            estatusPago: insc.estatusPago,
          },
          pagosDb
        );

        const adeudoNeto = adeudoNetoCursoVerano(adeudos);
        if (adeudoNeto <= 0) continue;

        const adeudoInscripcion = adeudos.inscripcion.falta;
        const adeudoCuota = adeudos.cuota.actual.falta;
        const conceptosPendientes: string[] = [];
        if (adeudoInscripcion > 0) conceptosPendientes.push('INSCRIPCION');
        if (adeudoCuota > 0) {
          conceptosPendientes.push(insc.modalidadAsistencia === 'DIARIO' ? 'DIARIO' : 'SEMANAL');
        }

        totalAdeudoPendiente += adeudoNeto;
        deudores.push({
          inscripcionId: insc.id,
          cursoVeranoId: curso.id,
          cursoNombre: curso.nombre,
          nombre: insc.nombre,
          apellido: insc.apellido,
          nombreCompleto: `${insc.nombre} ${insc.apellido}`.trim(),
          telefono: insc.telefono,
          padreTutor: insc.padreTutor,
          modalidadLabel: insc.modalidadAsistencia === 'DIARIO' ? 'Diario' : 'Semanal',
          estatusPago: insc.estatusPago,
          esAlumnoAcademia: Boolean(insc.alumnoId),
          adeudoInscripcion,
          adeudoCuota,
          totalAdeudoBruto: adeudos.totalFalta,
          saldoAFavor: adeudos.saldoAFavor,
          totalAdeudoPendiente: adeudoNeto,
          conceptosPendientes,
        });
      }
    }

    deudores.sort((a, b) =>
      String(a.nombreCompleto).localeCompare(String(b.nombreCompleto), 'es', { sensitivity: 'base' })
    );

    return {
      ...base,
      totalDeudores: deudores.length,
      totalAdeudoPendiente: money(totalAdeudoPendiente),
      deudores,
    };
  }

  /** Conceptos de cobro que aplican al inscrito (inscripción + cuota según modalidad). */
  private conceptosCobroAplicables(
    inscripcion: InscripcionBasica,
    adeudos: AdeudosCursoVerano
  ): CreatePagoCursoInput['concepto'][] {
    const conceptos: CreatePagoCursoInput['concepto'][] = [];
    if (adeudos.inscripcion.precio > 0) {
      conceptos.push('INSCRIPCION');
    }
    conceptos.push(inscripcion.modalidadAsistencia === 'DIARIO' ? 'DIARIO' : 'SEMANAL');
    return conceptos;
  }

  /**
   * OTRO sin monto explícito: prioriza inscripción pendiente, luego cuota (semanal/diaria).
   */
  private resolverConceptoEfectivo(
    data: CreatePagoCursoInput,
    inscripcion: InscripcionBasica,
    adeudos: AdeudosCursoVerano
  ): CreatePagoCursoInput['concepto'] {
    if (data.concepto !== 'OTRO') return data.concepto;
    if (data.monto !== undefined) return 'OTRO';
    if (adeudos.inscripcion.falta > 0) return 'INSCRIPCION';
    return inscripcion.modalidadAsistencia === 'DIARIO' ? 'DIARIO' : 'SEMANAL';
  }

  private cobroDisponible(
    concepto: CreatePagoCursoInput['concepto'],
    adeudos: AdeudosCursoVerano
  ): boolean {
    if (concepto === 'INSCRIPCION') return adeudos.inscripcion.falta > 0;
    if (concepto === 'SEMANAL' || concepto === 'DIARIO') {
      return adeudos.cuota.precioUnitario > 0;
    }
    return true;
  }

  async listarCobrosConDescuento(
    cursoId: string,
    curso: CursoBasico,
    inscripcion: InscripcionBasica,
    adeudos: AdeudosCursoVerano,
    query: Pick<
      AdeudosInscripcionQuery,
      'concepto' | 'tipoDescuentoId' | 'montoDescuento' | 'monto' | 'soloDescuento'
    >
  ): Promise<CobroConDescuento[]> {
    const conceptos = query.concepto
      ? [query.concepto]
      : this.conceptosCobroAplicables(inscripcion, adeudos);

    const resultados: CobroConDescuento[] = [];

    for (const concepto of conceptos) {
      try {
        const item = await this.calcularPagoConDescuento(
          cursoId,
          curso,
          inscripcion,
          adeudos,
          { ...query, concepto }
        );
        resultados.push({
          ...item,
          etiqueta: ETIQUETAS_CONCEPTO[concepto],
          disponible: this.cobroDisponible(concepto, adeudos),
          ...(query.soloDescuento ? { soloDescuento: true } : {}),
        });
      } catch {
        resultados.push({
          concepto,
          etiqueta: ETIQUETAS_CONCEPTO[concepto],
          deuda: this.obtenerDeudaPendiente(concepto, adeudos),
          descuento: 0,
          pagoFinal: 0,
          montoBruto: 0,
          motivoDescuento: null,
          tipoDescuentoId: query.tipoDescuentoId ?? null,
          disponible: false,
        });
      }
    }

    return resultados;
  }

  private obtenerDeudaPendiente(
    concepto: CreatePagoCursoInput['concepto'],
    adeudos: AdeudosCursoVerano
  ): number {
    if (concepto === 'INSCRIPCION') {
      return adeudos.inscripcion.falta;
    }
    const faltaCuota = adeudos.cuota.actual.falta;
    if (faltaCuota > 0) return faltaCuota;
    return adeudos.cuota.precioUnitario;
  }

  private hayDescuentoEnPago(data: CreatePagoCursoInput): boolean {
    return Boolean(data.tipoDescuentoId) || (data.montoDescuento ?? 0) > 0;
  }

  private async resolverMontosFinales(
    data: CreatePagoCursoInput,
    cursoId: string,
    adeudos: AdeudosCursoVerano,
    montoBrutoInicial: number
  ): Promise<{
    montoBruto: number;
    montoNeto: number;
    descuento: DescuentoPagoCurso;
    deudaPendiente: number;
  }> {
    const hayDescuento = this.hayDescuentoEnPago(data);
    const pagoLibre =
      data.concepto === 'OTRO' && data.monto !== undefined && !hayDescuento;

    if (pagoLibre) {
      const descuento = await this.calcularDescuento(cursoId, montoBrutoInicial, data);
      const montoDescuento = Math.min(descuento.montoDescuento, montoBrutoInicial);
      const montoNeto = money(montoBrutoInicial - montoDescuento);
      if (montoNeto <= 0) {
        throw httpError('El pago final debe ser mayor a cero.', 400);
      }
      return {
        montoBruto: montoBrutoInicial,
        montoNeto,
        descuento: { ...descuento, montoDescuento },
        deudaPendiente: 0,
      };
    }

    const deudaPendiente = this.obtenerDeudaPendiente(data.concepto, adeudos);
    let montoBruto = montoBrutoInicial;

    if (hayDescuento) {
      const esCuota = data.concepto === 'SEMANAL' || data.concepto === 'DIARIO';

      if (deudaPendiente <= 0 && data.concepto !== 'OTRO' && !esCuota) {
        throw httpError('No hay adeudo pendiente para aplicar el descuento.', 400);
      }

      if (data.monto === undefined) {
        // Sin monto: respetar bruto inicial (adelanto por cantidad). Inscripción → deuda.
        if (esCuota) {
          montoBruto = money(Math.max(montoBrutoInicial, deudaPendiente > 0 ? deudaPendiente : 0));
        } else {
          montoBruto = deudaPendiente > 0 ? deudaPendiente : montoBrutoInicial;
        }
      } else if (data.montoDescuento !== undefined && data.montoDescuento > 0) {
        // `monto` es neto. En cuotas puede anticipar; inscripción se limita a la deuda.
        const brutoDesdeNeto = money(data.monto + data.montoDescuento);
        if (esCuota) {
          montoBruto = money(Math.max(montoBrutoInicial, brutoDesdeNeto));
        } else if (deudaPendiente > 0) {
          montoBruto = money(Math.min(brutoDesdeNeto, deudaPendiente));
        } else {
          montoBruto = brutoDesdeNeto;
        }
      } else if (esCuota) {
        montoBruto = money(
          Math.max(montoBrutoInicial, deudaPendiente > 0 ? deudaPendiente : montoBrutoInicial)
        );
      } else if (deudaPendiente > 0) {
        montoBruto = deudaPendiente;
      }
    }

    const descuentoCalc = await this.calcularDescuento(cursoId, montoBruto, data);
    let montoDescuento = Math.min(descuentoCalc.montoDescuento, montoBruto);
    const descuento = { ...descuentoCalc, montoDescuento };
    let montoNeto = money(montoBruto - montoDescuento);

    if (hayDescuento && data.monto !== undefined && (data.montoDescuento ?? 0) <= 0) {
      // Monto enviado es el pago en efectivo (neto); reconstruir bruto con el descuento.
      montoNeto = money(data.monto);
      montoBruto = money(montoNeto + montoDescuento);
      montoDescuento = Math.min(descuentoCalc.montoDescuento, montoBruto);
      descuento.montoDescuento = montoDescuento;
      montoNeto = money(montoBruto - montoDescuento);
    }

    if (hayDescuento && data.monto !== undefined && (data.montoDescuento ?? 0) > 0) {
      // Alinear neto al efectivo enviado cuando el cliente ya mandó neto + descuento.
      const esCuota = data.concepto === 'SEMANAL' || data.concepto === 'DIARIO';
      const descSolicitado = money(data.montoDescuento ?? 0);
      const netoSolicitado = money(data.monto);
      const brutoSolicitado = money(netoSolicitado + descSolicitado);
      if (esCuota) {
        montoBruto = money(Math.max(montoBruto, brutoSolicitado));
      } else if (deudaPendiente > 0) {
        montoBruto = money(Math.min(Math.max(montoBruto, brutoSolicitado), deudaPendiente));
      } else {
        montoBruto = money(Math.max(montoBruto, brutoSolicitado));
      }
      montoDescuento = Math.min(descSolicitado, montoBruto);
      descuento.montoDescuento = montoDescuento;
      montoNeto = money(montoBruto - montoDescuento);
      // Abono parcial del cobro anticipado: el efectivo puede ser menor al neto total.
      if (netoSolicitado + 0.01 < montoNeto) {
        montoNeto = netoSolicitado;
      }
    }

    if (montoNeto <= 0) {
      throw httpError('El pago final (deuda menos descuento) debe ser mayor a cero.', 400);
    }

    return { montoBruto, montoNeto, descuento, deudaPendiente };
  }

  async calcularPagoConDescuento(
    cursoId: string,
    curso: CursoBasico,
    inscripcion: InscripcionBasica,
    adeudos: AdeudosCursoVerano,
    query: Pick<
      AdeudosInscripcionQuery,
      'concepto' | 'tipoDescuentoId' | 'montoDescuento' | 'monto' | 'soloDescuento'
    >
  ): Promise<Omit<CobroConDescuento, 'etiqueta' | 'disponible'>> {
    const conceptoBase =
      query.concepto ??
      (inscripcion.modalidadAsistencia === 'DIARIO' ? 'DIARIO' : 'SEMANAL');

    const data: CreatePagoCursoInput = {
      inscripcionId: inscripcion.id,
      concepto: conceptoBase,
      tipoDescuentoId: query.tipoDescuentoId,
      montoDescuento: query.montoDescuento,
      monto: query.monto,
      soloDescuento: query.soloDescuento ?? false,
    };

    const conceptoEfectivo = this.resolverConceptoEfectivo(data, inscripcion, adeudos);
    const dataEfectiva = { ...data, concepto: conceptoEfectivo };
    const deudaPendiente = this.obtenerDeudaPendiente(conceptoEfectivo, adeudos);

    if (deudaPendiente <= 0 && conceptoEfectivo !== 'OTRO') {
      throw httpError('No hay adeudo pendiente para este concepto.', 400);
    }

    const descuento = await this.calcularDescuento(
      cursoId,
      deudaPendiente > 0 ? deudaPendiente : 1,
      dataEfectiva
    );
    const montoDescuento = Math.min(descuento.montoDescuento, deudaPendiente || descuento.montoDescuento);

    if (montoDescuento <= 0) {
      throw httpError('El descuento debe ser mayor a cero.', 400);
    }

    if (data.soloDescuento) {
      return {
        concepto: conceptoEfectivo,
        deuda: deudaPendiente,
        descuento: montoDescuento,
        pagoFinal: 0,
        montoBruto: montoDescuento,
        motivoDescuento: descuento.motivoDescuento,
        tipoDescuentoId: descuento.tipoDescuentoId,
      };
    }

    const { montoBruto } = this.resolverMontoPago(dataEfectiva, curso, inscripcion, adeudos);
    const { montoBruto: bruto, montoNeto, descuento: descFinal, deudaPendiente: deuda } =
      await this.resolverMontosFinales(dataEfectiva, cursoId, adeudos, montoBruto);

    return {
      concepto: conceptoEfectivo,
      deuda: deuda > 0 ? deuda : bruto,
      descuento: descFinal.montoDescuento,
      pagoFinal: montoNeto,
      montoBruto: bruto,
      motivoDescuento: descFinal.motivoDescuento,
      tipoDescuentoId: descFinal.tipoDescuentoId,
    };
  }

  private async calcularDescuento(
    cursoVeranoId: string,
    montoBase: number,
    data: CreatePagoCursoInput
  ) {
    if (data.montoDescuento !== undefined) {
      return {
        montoDescuento: Math.min(data.montoDescuento, montoBase),
        motivoDescuento: data.motivoDescuento ?? null,
        tipoDescuentoId: data.tipoDescuentoId ?? null,
      };
    }

    if (!data.tipoDescuentoId) {
      return { montoDescuento: 0, motivoDescuento: null, tipoDescuentoId: null };
    }

    const config = await db.montoDescuentoCursoVerano.findUnique({
      where: {
        cursoVeranoId_tipoDescuentoId: {
          cursoVeranoId,
          tipoDescuentoId: data.tipoDescuentoId,
        },
      },
      include: { tipoDescuento: { select: { descripcion: true } } },
    });
    if (!config) throw httpError('Descuento no configurado para este curso.', 400);

    const desc =
      config.modoDescuento === ModoDescuento.PORCENTAJE
        ? money((montoBase * Number(config.monto)) / 100)
        : money(config.monto);

    return {
      montoDescuento: Math.min(desc, montoBase),
      motivoDescuento: data.motivoDescuento ?? config.tipoDescuento.descripcion,
      tipoDescuentoId: data.tipoDescuentoId,
    };
  }

  private resolverMontoPago(
    data: CreatePagoCursoInput,
    curso: CursoBasico,
    inscripcion: InscripcionBasica,
    adeudos: AdeudosCursoVerano
  ): { montoBruto: number; semana: string | null; cantidad: number; fechaInicio: Date | null } {
    const modalidad = inscripcion.modalidadAsistencia;
    const precioUnit = this.precioUnitario(curso, modalidad);
    const fechaPago = normalizarFechaPagoRegistro(data.fecha);

    if (data.concepto === 'INSCRIPCION') {
      const falta = adeudos.inscripcion.falta;
      if (falta <= 0) throw httpError('La inscripción ya está cubierta.', 400);
      const montoBruto = data.monto ?? falta;
      if (montoBruto > falta) {
        throw httpError(`El monto excede lo pendiente de inscripción ($${falta}).`, 400);
      }
      return { montoBruto, semana: null, cantidad: 1, fechaInicio: null };
    }

    // OTRO con monto explícito: pago libre. Sin monto: inferir cuota (p. ej. cobro con descuento).
    if (data.concepto === 'OTRO' && data.monto !== undefined) {
      const montoBruto = data.monto;
      if (!montoBruto || montoBruto <= 0) throw httpError('El monto debe ser mayor a cero.', 400);
      return {
        montoBruto,
        semana: data.semana?.toUpperCase() ?? semanaIsoDeFecha(fechaPago),
        cantidad: data.cantidad ?? 1,
        fechaInicio: data.fechaInicio ?? null,
      };
    }

    const conceptoCuota =
      data.concepto === 'SEMANAL' || data.concepto === 'DIARIO'
        ? data.concepto
        : modalidad === 'DIARIO'
          ? 'DIARIO'
          : 'SEMANAL';

    const conceptoEsperado = modalidad === 'DIARIO' ? 'DIARIO' : 'SEMANAL';
    if (conceptoCuota !== conceptoEsperado) {
      throw httpError(
        `La modalidad del inscrito es ${modalidad}. Usa concepto ${conceptoEsperado}.`,
        400
      );
    }

    const semana =
      data.semana?.toUpperCase() ??
      (modalidad === 'SEMANAL' ? adeudos.cuota.periodoReferencia : null);
    const fechaInicio =
      data.fechaInicio ??
      (modalidad === 'DIARIO'
        ? new Date(
            Date.UTC(fechaPago.getUTCFullYear(), fechaPago.getUTCMonth(), fechaPago.getUTCDate())
          )
        : null);

    const cantidad = inferirCantidadCuota(
      data.monto ?? precioUnit * (data.cantidad ?? 1),
      precioUnit,
      data.cantidad
    );

    let montoBruto = data.monto;
    if (montoBruto === undefined) {
      if (cantidad === 1) {
        montoBruto = adeudos.cuota.actual.falta > 0 ? adeudos.cuota.actual.falta : precioUnit;
      } else {
        montoBruto = money(precioUnit * cantidad);
      }
    }

    if (montoBruto <= 0) throw httpError('El monto debe ser mayor a cero.', 400);

    const maxCredito = money(precioUnit * cantidad);
    if (montoBruto > maxCredito) {
      throw httpError(
        `El monto excede ${cantidad} ${adeudos.cuota.unidadLabel}(s) a precio $${precioUnit} (máx. $${maxCredito}).`,
        400
      );
    }

    return { montoBruto, semana, cantidad, fechaInicio };
  }

  /** Descuento puro: reduce adeudo sin cobro en efectivo ni movimiento financiero. */
  private async registrarSoloDescuento(
    user: AuthUser,
    cursoId: string,
    data: CreatePagoCursoInput,
    curso: CursoBasico,
    inscripcion: InscripcionBasica,
    adeudosPrevios: AdeudosCursoVerano
  ) {
    const conceptoEfectivo = this.resolverConceptoEfectivo(data, inscripcion, adeudosPrevios);
    const dataEfectiva = { ...data, concepto: conceptoEfectivo, soloDescuento: true };
    const deudaPendiente = this.obtenerDeudaPendiente(conceptoEfectivo, adeudosPrevios);

    if (deudaPendiente <= 0 && conceptoEfectivo !== 'OTRO') {
      throw httpError('No hay adeudo pendiente para aplicar el descuento.', 400);
    }

    const descuento = await this.calcularDescuento(
      cursoId,
      deudaPendiente > 0 ? deudaPendiente : 1,
      dataEfectiva
    );
    const montoDescuento = Math.min(
      descuento.montoDescuento,
      deudaPendiente > 0 ? deudaPendiente : descuento.montoDescuento
    );

    if (montoDescuento <= 0) {
      throw httpError('El descuento debe ser mayor a cero.', 400);
    }

    const meta = this.resolverMontoPago(
      { ...dataEfectiva, monto: deudaPendiente > 0 ? deudaPendiente : montoDescuento },
      curso,
      inscripcion,
      adeudosPrevios
    );

    const fechaPago = normalizarFechaPagoRegistro(data.fecha);
    const semanaPago = meta.semana ?? semanaIsoDeFecha(fechaPago);
    const metodoPago = data.metodoPago ?? 'EFECTIVO';

    const montoBrutoCobro =
      deudaPendiente > 0 && conceptoEfectivo !== 'OTRO' ? deudaPendiente : meta.montoBruto;
    const montoNetoCobro = money(montoBrutoCobro - montoDescuento);

    const resultado = await db.$transaction(async (tx) => {
      const grupo = await crearGrupoCobroEnTx(tx, {
        inscripcionId: inscripcion.id,
        cursoVeranoId: cursoId,
        sedeId: curso.sedeId,
        concepto: conceptoEfectivo,
        semana: conceptoEfectivo === 'INSCRIPCION' ? null : semanaPago,
        cantidad: meta.cantidad,
        fechaInicio: meta.fechaInicio,
        montoBruto: montoBrutoCobro,
        montoDescuento,
        motivoDescuento: descuento.motivoDescuento,
        tipoDescuentoId: descuento.tipoDescuentoId,
        montoNeto: montoNetoCobro,
        registradoPor: user.id,
        fecha: fechaPago,
        descuentoEnAdeudos: true,
      });

      const pago = await tx.pagoCursoVerano.create({
        data: {
          inscripcionId: inscripcion.id,
          cursoVeranoId: cursoId,
          concepto: conceptoEfectivo,
          monto: 0,
          montoDescuento,
          motivoDescuento: descuento.motivoDescuento,
          tipoDescuentoId: descuento.tipoDescuentoId,
          semana: conceptoEfectivo === 'INSCRIPCION' ? null : semanaPago,
          cantidad: meta.cantidad,
          fechaInicio: meta.fechaInicio,
          metodoPago,
          conciliado: true,
          registradoPor: user.id,
          fechaPago,
          movimientoId: null,
          grupoCobroId: grupo.id,
          numeroAbono: 1,
        },
        include: {
          inscripcion: {
            select: { id: true, nombre: true, apellido: true, modalidadAsistencia: true },
          },
          tipoDescuento: { select: { id: true, codigo: true, descripcion: true } },
        },
      });

      const pagosActualizados = await tx.pagoCursoVerano.findMany({
        where: { inscripcionId: inscripcion.id },
        select: {
          concepto: true,
          monto: true,
          montoDescuento: true,
          semana: true,
          cantidad: true,
          fechaInicio: true,
          fechaPago: true,
        },
        orderBy: { fechaPago: 'asc' },
      });

      const adeudos = await this.calcularAdeudos(curso, inscripcion, pagosActualizados);
      const estatusPago = await this.sincronizarEstatus(
        inscripcion.id,
        adeudos,
        inscripcion.estatusPago
      );

      const pagador = resolverPagadorNota(inscripcion.padreTutor);
      const etiquetas = ETIQUETAS_CONCEPTO;
      const conceptoDetalle = construirConceptoDetalleNota({
        motivoDescuento: descuento.motivoDescuento,
        tipoDescuento: pago.tipoDescuento,
        montoDescuento,
      });

      const nota = await crearNotaDesdePagoCursoVerano(tx, {
        pagoId: pago.id,
        sedeId: curso.sedeId,
        cursoVeranoId: cursoId,
        cursoVeranoNombre: curso.nombre,
        inscripcionId: inscripcion.id,
        alumnoId: inscripcion.alumnoId,
        pagadorNombre: pagador,
        concepto: `Descuento — ${etiquetas[conceptoEfectivo] ?? 'Adeudo'}`,
        ...(conceptoDetalle !== undefined ? { conceptoDetalle } : {}),
        montoBruto: montoBrutoCobro,
        montoDescuento,
        montoNeto: 0,
        metodoPago,
        fechaPago,
        registradoPor: user.id,
        grupoCobroId: grupo.id,
        numeroAbono: 1,
      });

      return { pago, adeudos, estatusPago, nota, grupo };
    });

    const { pago, adeudos, estatusPago, nota, grupo } = resultado;

    return {
      id: pago.id,
      inscripcionId: pago.inscripcionId,
      inscripcion: pago.inscripcion,
      concepto: pago.concepto,
      conceptoLabel: ETIQUETAS_CONCEPTO[pago.concepto as CreatePagoCursoInput['concepto']] ?? pago.concepto,
      conceptoSolicitado: data.concepto !== conceptoEfectivo ? data.concepto : undefined,
      soloDescuento: true,
      esDescuento: true,
      monto: 0,
      pagoFinal: 0,
      montoBruto: montoBrutoCobro,
      deuda: deudaPendiente,
      deudaRestante: adeudos.totalFalta,
      montoDescuento,
      descuentoAplicado: montoDescuento,
      creditoAplicado: montoDescuento,
      motivoDescuento: pago.motivoDescuento,
      tipoDescuento: pago.tipoDescuento,
      semana: pago.semana,
      cantidad: pago.cantidad,
      fechaInicio: pago.fechaInicio ? pago.fechaInicio.toISOString().slice(0, 10) : null,
      metodoPago: pago.metodoPago,
      conciliado: pago.conciliado,
      fechaPago: isoLocalCdmx(pago.fechaPago),
      fechaPagoTexto: formatFechaHoraCdmx(pago.fechaPago),
      folio: nota.folio,
      movimientoId: null,
      grupoCobro: serializarGrupoCobro(grupo as GrupoCobroConAbonos),
      grupoCobroId: grupo.id,
      notaPago: serializarNotaPago(nota),
      estatusPago,
      adeudos,
    };
  }

  async registrar(user: AuthUser, cursoId: string, data: CreatePagoCursoInput) {
    const curso = await this.getCurso(cursoId, user);
    const inscripcion = await this.getInscripcion(cursoId, data.inscripcionId);
    const pagosDb = await this.cargarPagosInscripcion(data.inscripcionId);
    const adeudosPrevios = await this.calcularAdeudos(curso, inscripcion, pagosDb);

    if (data.soloDescuento) {
      return this.registrarSoloDescuento(
        user,
        cursoId,
        data,
        curso,
        inscripcion,
        adeudosPrevios
      );
    }

    const conceptoEfectivo = this.resolverConceptoEfectivo(data, inscripcion, adeudosPrevios);
    const dataEfectiva = { ...data, concepto: conceptoEfectivo };

    let { montoBruto, semana, cantidad, fechaInicio } = this.resolverMontoPago(
      dataEfectiva,
      curso,
      inscripcion,
      adeudosPrevios
    );

    const {
      montoBruto: brutoFinal,
      montoNeto,
      descuento,
      deudaPendiente,
    } = await this.resolverMontosFinales(
      dataEfectiva,
      cursoId,
      adeudosPrevios,
      montoBruto
    );
    montoBruto = brutoFinal;

    // Con descuento el cobro puede anticipar cuotas: el bruto/neto resueltos
    // ya incluyen el adelanto. No forzar el tamaño del grupo a la deuda actual.
    const montoBrutoCobro = montoBruto;
    const montoNetoCobro = money(Math.max(0, montoBrutoCobro - descuento.montoDescuento));
    const efectivoEsteAbono = data.grupoCobroId
      ? money(data.monto!)
      : money(
          data.monto !== undefined
            ? Math.min(money(data.monto), montoNetoCobro)
            : montoNetoCobro
        );
    const usarGrupo =
      descuento.montoDescuento > 0 || efectivoEsteAbono < money(montoNetoCobro - 0.01);
    const cobrarDeudaPersistida = Boolean(data.grupoCobroId);
    const crearGrupoEnCobro = usarGrupo && !cobrarDeudaPersistida;

    // Si el anticipo+descuento amplió el bruto, recalcular cantidad de cuotas.
    if (
      (conceptoEfectivo === 'SEMANAL' || conceptoEfectivo === 'DIARIO') &&
      !data.grupoCobroId
    ) {
      const precioUnit = this.precioUnitario(curso, inscripcion.modalidadAsistencia);
      cantidad = inferirCantidadCuota(montoBrutoCobro, precioUnit, data.cantidad);
    }

    const fechaPago = normalizarFechaPagoRegistro(data.fecha);
    const semanaPago = semana ?? semanaIsoDeFecha(fechaPago);

    const claveCodigo = (data.clave ?? CLAVE_INGRESO_CURSO_VERANO).toUpperCase();
    const { resolverClaveIngresoPorCodigo } = await import('../utils/claveIngresoLookup.js');
    const clave = await resolverClaveIngresoPorCodigo(claveCodigo, curso.sedeId);
    if (!clave || !clave.activo) {
      throw httpError(`La clave de ingreso "${claveCodigo}" no existe o está inactiva.`, 400);
    }

    const metodoPago = data.metodoPago ?? 'EFECTIVO';
    const conciliado = conciliadoDesdeMetodo(metodoPago);
    const nombreInscrito = `${inscripcion.nombre} ${inscripcion.apellido}`.trim();
    const pagador = resolverPagadorNota(inscripcion.padreTutor);

    const etiquetas = ETIQUETAS_CONCEPTO;

    const unidad = inscripcion.modalidadAsistencia === 'DIARIO' ? 'día(s)' : 'semana(s)';
    let detallePeriodo = '';
    if (conceptoEfectivo === 'DIARIO' && fechaInicio) {
      const fin = new Date(fechaInicio);
      fin.setUTCDate(fin.getUTCDate() + Math.max(1, cantidad) - 1);
      const fmt = (d: Date) =>
        `${d.getUTCDate()} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getUTCMonth()]}`;
      detallePeriodo =
        cantidad <= 1
          ? ` · ${fmt(fechaInicio)}`
          : ` · del ${fmt(fechaInicio)} al ${fmt(fin)}`;
    } else if (conceptoEfectivo === 'SEMANAL' && semanaPago) {
      try {
        const { desde } = rangoSemanaIso(semanaPago);
        const vie = new Date(desde);
        vie.setUTCDate(desde.getUTCDate() + 4);
        const ultima =
          cantidad > 1
            ? (() => {
                const u = new Date(desde);
                u.setUTCDate(desde.getUTCDate() + (cantidad - 1) * 7 + 4);
                return u;
              })()
            : vie;
        const fmt = (d: Date) =>
          `${d.getUTCDate()} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getUTCMonth()]}`;
        detallePeriodo =
          cantidad <= 1
            ? ` · del ${fmt(desde)} al ${fmt(vie)}`
            : ` · del ${fmt(desde)} al ${fmt(ultima)}`;      } catch {
        detallePeriodo = '';
      }
    }
    const detalleCuota =
      conceptoEfectivo === 'INSCRIPCION'
        ? ''
        : cantidad > 1
          ? ` (${cantidad} ${unidad}${detallePeriodo})`
          : montoBrutoCobro < this.precioUnitario(curso, inscripcion.modalidadAsistencia)
            ? ` (parcial${detallePeriodo})`
            : detallePeriodo
              ? ` (${detallePeriodo.replace(/^ · /, '')})`
              : '';

    const resultado = await db.$transaction(async (tx) => {
      let grupo: GrupoCobroConAbonos | null = null;
      let abonoInfo: Awaited<ReturnType<typeof registrarAbonoGrupoEnTx>> | null = null;
      let efectivo = efectivoEsteAbono;
      let montoDescuentoPago = 0;

      if (cobrarDeudaPersistida) {
        if (data.monto === undefined) {
          throw httpError('Con grupoCobroId debes enviar el monto del abono.', 400);
        }
        grupo = await obtenerGrupoCobroAbierto(tx, data.grupoCobroId!, inscripcion.id);
        abonoInfo = await registrarAbonoGrupoEnTx(tx, grupo, efectivo);
        grupo = abonoInfo.grupo;
        montoDescuentoPago = abonoInfo.montoDescuentoEnPago;
      } else if (crearGrupoEnCobro) {
        // Legacy / cobro múltiple: grupo + abono en la misma transacción.
        const grupoNuevo = await crearGrupoCobroEnTx(tx, {
          inscripcionId: inscripcion.id,
          cursoVeranoId: cursoId,
          sedeId: curso.sedeId,
          concepto: conceptoEfectivo,
          semana: conceptoEfectivo === 'INSCRIPCION' ? null : semanaPago,
          cantidad,
          fechaInicio,
          montoBruto: montoBrutoCobro,
          montoDescuento: descuento.montoDescuento,
          motivoDescuento: descuento.motivoDescuento,
          tipoDescuentoId: descuento.tipoDescuentoId,
          montoNeto: montoNetoCobro,
          registradoPor: user.id,
          fecha: fechaPago,
        });
        abonoInfo = await registrarAbonoGrupoEnTx(tx, grupoNuevo, efectivo);
        grupo = abonoInfo.grupo;
        montoDescuentoPago = abonoInfo.montoDescuentoEnPago;
      } else {
        montoDescuentoPago = descuento.montoDescuento;
      }

      const numeroAbono = abonoInfo?.numeroAbono ?? null;
      const notaMontoBruto = grupo ? money(grupo.montoBruto) : montoBruto;
      const notaMontoDescuento = grupo ? money(grupo.montoDescuento) : descuento.montoDescuento;
      const notaMontoNeto = efectivo;

      let movimientoId: string | null = null;
      if (efectivo > 0) {
        const movimiento = await tx.movimientoFinanciero.create({
          data: {
            tipo: 'INGRESO',
            categoria: clave.categoria,
            clave: clave.clave,
            concepto:
              data.conceptoMovimiento ??
              `${etiquetas[conceptoEfectivo]}${detalleCuota}${grupo ? ` · ${grupo.folio}` : ''} - ${curso.nombre} - ${nombreInscrito}`,
            nombre: nombreInscrito,
            monto: efectivo,
            fecha: fechaPago,
            metodoPago,
            conciliado,
            sedeId: curso.sedeId,
            cursoVeranoId: cursoId,
            inscripcionCursoVeranoId: inscripcion.id,
            registradoPor: user.id,
          },
        });
        movimientoId = movimiento.id;
      }

      const pago = await tx.pagoCursoVerano.create({
        data: {
          inscripcionId: inscripcion.id,
          cursoVeranoId: cursoId,
          concepto: conceptoEfectivo,
          monto: efectivo,
          montoDescuento: montoDescuentoPago,
          motivoDescuento: grupo?.motivoDescuento ?? descuento.motivoDescuento,
          tipoDescuentoId: grupo?.tipoDescuentoId ?? descuento.tipoDescuentoId,
          semana: conceptoEfectivo === 'INSCRIPCION' ? null : semanaPago,
          cantidad,
          fechaInicio,
          metodoPago,
          conciliado,
          registradoPor: user.id,
          fechaPago,
          movimientoId,
          ...(grupo
            ? { grupoCobroId: grupo.id, numeroAbono: numeroAbono ?? null }
            : {}),
        },
        include: {
          inscripcion: { select: { id: true, nombre: true, apellido: true, modalidadAsistencia: true } },
          tipoDescuento: { select: { id: true, codigo: true, descripcion: true } },
        },
      });

      const pagosActualizados = await tx.pagoCursoVerano.findMany({
        where: { inscripcionId: inscripcion.id },
        select: {
          concepto: true,
          monto: true,
          montoDescuento: true,
          semana: true,
          cantidad: true,
          fechaInicio: true,
          fechaPago: true,
        },
        orderBy: { fechaPago: 'asc' },
      });

      const adeudos = await this.calcularAdeudos(curso, inscripcion, pagosActualizados);
      const estatusPago = await this.sincronizarEstatus(inscripcion.id, adeudos, inscripcion.estatusPago);

      const detalleBase =
        conceptoEfectivo === 'INSCRIPCION'
          ? undefined
          : `${etiquetas[conceptoEfectivo]}${detalleCuota} - ${curso.nombre}`;

      const conceptoDetalle = construirConceptoDetalleNota({
        ...(detalleBase !== undefined ? { detalle: detalleBase } : {}),
        motivoDescuento: grupo?.motivoDescuento ?? descuento.motivoDescuento,
        tipoDescuento: pago.tipoDescuento,
        montoDescuento: notaMontoDescuento,
      });

      const conceptoNota =
        grupo && numeroAbono
          ? `${etiquetas[conceptoEfectivo] ?? 'Pago'} (abono ${numeroAbono})`
          : (etiquetas[conceptoEfectivo] ?? 'Pago');

      const nota = await crearNotaDesdePagoCursoVerano(tx, {
        pagoId: pago.id,
        movimientoId,
        sedeId: curso.sedeId,
        cursoVeranoId: cursoId,
        cursoVeranoNombre: curso.nombre,
        inscripcionId: inscripcion.id,
        alumnoId: inscripcion.alumnoId,
        pagadorNombre: pagador,
        concepto: conceptoNota,
        ...(conceptoDetalle !== undefined ? { conceptoDetalle } : {}),
        montoBruto: notaMontoBruto,
        montoDescuento: notaMontoDescuento,
        montoNeto: notaMontoNeto,
        metodoPago,
        fechaPago,
        registradoPor: user.id,
        ...(grupo ? { grupoCobroId: grupo.id, numeroAbono: numeroAbono ?? null } : {}),
      });

      return { pago, adeudos, estatusPago, nota, grupo };
    });

    const { pago, adeudos, estatusPago, nota, grupo } = resultado;

    return {
      id: pago.id,
      inscripcionId: pago.inscripcionId,
      inscripcion: pago.inscripcion,
      concepto: pago.concepto,
      conceptoLabel: ETIQUETAS_CONCEPTO[pago.concepto as CreatePagoCursoInput['concepto']] ?? pago.concepto,
      conceptoSolicitado: data.concepto !== conceptoEfectivo ? data.concepto : undefined,
      monto: money(pago.monto),
      pagoFinal: money(pago.monto),
      montoBruto: grupo ? money(grupo.montoBruto) : montoBruto,
      deuda: deudaPendiente > 0 ? deudaPendiente : montoBrutoCobro,
      montoDescuento: money(pago.montoDescuento),
      descuentoAplicado: grupo ? money(grupo.montoDescuento) : money(pago.montoDescuento),
      creditoAplicado: money(money(pago.monto) + money(pago.montoDescuento)),
      motivoDescuento: pago.motivoDescuento,
      tipoDescuento: pago.tipoDescuento,
      semana: pago.semana,
      cantidad: pago.cantidad,
      fechaInicio: pago.fechaInicio ? pago.fechaInicio.toISOString().slice(0, 10) : null,
      metodoPago: pago.metodoPago,
      conciliado: pago.conciliado,
      fechaPago: isoLocalCdmx(pago.fechaPago),
      fechaPagoTexto: formatFechaHoraCdmx(pago.fechaPago),
      folio: nota.folio,
      movimientoId: pago.movimientoId,
      grupoCobroId: grupo?.id ?? null,
      grupoCobro: grupo ? serializarGrupoCobro(grupo, pago.numeroAbono ?? undefined) : null,
      numeroAbono: pago.numeroAbono,
      notaPago: serializarNotaPago(nota),
      soloDescuento: false,
      esDescuento: false,
      estatusPago,
      adeudos,
    };
  }

  async listar(user: AuthUser, cursoId: string, query: ListPagosCursoQuery) {
    await this.getCurso(cursoId, user);

    const where: Prisma.PagoCursoVeranoWhereInput = { cursoVeranoId: cursoId };
    if (query.inscripcionId) where.inscripcionId = query.inscripcionId;
    if (query.concepto) where.concepto = query.concepto;
    if (query.semana) where.semana = query.semana.toUpperCase();

    if (query.desde || query.hasta || query.semana) {
      let desde = query.desde;
      let hasta = query.hasta;
      if (query.semana) {
        const rango = rangoSemanaIso(query.semana);
        desde = rango.desde;
        hasta = rango.hasta;
      }
      where.fechaPago = {
        ...(desde ? { gte: desde } : {}),
        ...(hasta ? { lte: hasta } : {}),
      };
    }

    if (query.q) {
      const term = query.q.trim();
      where.inscripcion = {
        OR: [
          { nombre: { contains: term, mode: 'insensitive' } },
          { apellido: { contains: term, mode: 'insensitive' } },
          { telefono: { contains: term, mode: 'insensitive' } },
          { padreTutor: { contains: term, mode: 'insensitive' } },
        ],
      };
    }

    const pagos = await db.pagoCursoVerano.findMany({
      where,
      include: {
        inscripcion: {
          select: { id: true, nombre: true, apellido: true, modalidadAsistencia: true },
        },
        tipoDescuento: { select: { id: true, codigo: true, descripcion: true } },
        notaPago: {
          select: {
            id: true,
            folio: true,
            tipoComprobante: true,
            fechaPago: true,
          },
        },
      },
      orderBy: [{ fechaPago: 'desc' }, { createdAt: 'desc' }],
    });

    const total = pagos.reduce((acc, p) => acc + Number(p.monto), 0);
    const totalDescuentos = pagos.reduce((acc, p) => acc + Number(p.montoDescuento), 0);

    return {
      total: money(total),
      totalDescuentos: money(totalDescuentos),
      cantidad: pagos.length,
      pagos: pagos.map((p) => {
        const bruto = money(Number(p.monto) + Number(p.montoDescuento));
        const esDescuento = money(p.monto) === 0 && money(p.montoDescuento) > 0;
        const folio = p.notaPago?.folio ?? null;
        return {
          id: p.id,
          inscripcionId: p.inscripcionId,
          inscripcion: p.inscripcion,
          concepto: p.concepto,
          conceptoLabel:
            ETIQUETAS_CONCEPTO[p.concepto as CreatePagoCursoInput['concepto']] ?? p.concepto,
          soloDescuento: esDescuento,
          esDescuento,
          monto: money(p.monto),
          pagoFinal: money(p.monto),
          montoBruto: bruto,
          deuda: bruto,
          montoDescuento: money(p.montoDescuento),
          descuentoAplicado: money(p.montoDescuento),
          creditoAplicado: bruto,
          motivoDescuento: p.motivoDescuento,
          tipoDescuento: p.tipoDescuento,
          semana: p.semana,
          cantidad: p.cantidad,
          fechaInicio: p.fechaInicio ? p.fechaInicio.toISOString().slice(0, 10) : null,
          metodoPago: p.metodoPago,
          conciliado: p.conciliado,
          fechaPago: isoLocalCdmx(p.fechaPago),
          fechaPagoTexto: formatFechaHoraCdmx(p.fechaPago),
          folio,
          movimientoId: p.movimientoId,
          grupoCobroId: p.grupoCobroId,
          numeroAbono: p.numeroAbono,
          notaPago: p.notaPago
            ? {
                id: p.notaPago.id,
                folio: p.notaPago.folio,
                tipoComprobante: p.notaPago.tipoComprobante,
                fechaPago: isoLocalCdmx(p.notaPago.fechaPago),
                fechaPagoTexto: formatFechaHoraCdmx(p.notaPago.fechaPago),
              }
            : null,
        };
      }),
    };
  }
}

/** Adeudo neto de una inscripción (totalFalta − saldoAFavor). */
export async function obtenerAdeudoNetoInscripcionCursoVerano(
  inscripcionId: string
): Promise<number> {
  const inscripcion = await db.inscripcionCursoVerano.findUnique({
    where: { id: inscripcionId },
    select: {
      modalidadAsistencia: true,
      cursoVerano: {
        select: {
          precioInscripcion: true,
          precioSemanal: true,
          precioDiario: true,
        },
      },
    },
  });
  if (!inscripcion) return 0;

  const pagosDb = await db.pagoCursoVerano.findMany({
    where: { inscripcionId },
    select: {
      concepto: true,
      monto: true,
      montoDescuento: true,
      semana: true,
      cantidad: true,
      fechaInicio: true,
      fechaPago: true,
    },
    orderBy: { fechaPago: 'asc' },
  });

  const adeudos = calcularAdeudosCursoVerano({
    pagos: mapPagosCursoVeranoRows(pagosDb),
    precioInscripcion: money(inscripcion.cursoVerano.precioInscripcion),
    precioSemanal: money(inscripcion.cursoVerano.precioSemanal),
    precioDiario: money(inscripcion.cursoVerano.precioDiario),
    modalidad: inscripcion.modalidadAsistencia,
  });

  return adeudoNetoCursoVerano(adeudos);
}
