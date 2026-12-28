import { Prisma } from '@prisma/client';
import db from '../config/database.js';
import { CODIGOS_INPUT_CURSO_VERANO } from '../constants/curso-verano-inputs.js';
import type {
  EstadoResultadosCursoVeranoQuery,
  ResumenFinancieroCursoQuery,
} from '../schema/curso-verano.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { asegurarInputsPredefinidosCurso } from '../utils/curso-verano-inputs-seed.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess, resolveSedeIdFilter, resolverSedeObligatoria } from '../utils/sedeAccess.js';
import { rangoSemanaIso, semanaIsoDeFecha } from '../utils/semana-iso.js';

const round2 = (n: number) => Math.round(n * 100) / 100;

const CODIGOS_CANTIDAD = new Set<string>([
  CODIGOS_INPUT_CURSO_VERANO.inscritosSemanal,
  CODIGOS_INPUT_CURSO_VERANO.inscritosDiario,
  CODIGOS_INPUT_CURSO_VERANO.inscripcionesSemana,
]);

export type LineaIngresoSemanal = {
  concepto: string;
  cantidad: number | null;
  ticketPromedio: number | null;
  total: number;
};

export class CursoVeranoEstadoResultadosService {
  private async resolverCurso(user: AuthUser, query: EstadoResultadosCursoVeranoQuery) {
    const sedeId = query.sedeId ? resolverSedeObligatoria(user, query.sedeId) : undefined;

    if (query.cursoVeranoId) {
      const curso = await db.cursoVerano.findUnique({
        where: { id: query.cursoVeranoId },
        select: { id: true, nombre: true, sedeId: true, activo: true },
      });
      if (!curso) throw httpError('Curso de verano no encontrado.', 404);
      assertSedeAccess(user, curso.sedeId);
      if (sedeId && curso.sedeId !== sedeId) {
        throw httpError('El curso no pertenece a la sede indicada.', 400);
      }
      return curso;
    }

    if (sedeId) {
      const curso = await db.cursoVerano.findFirst({
        where: { sedeId, activo: true },
        orderBy: { createdAt: 'desc' },
        select: { id: true, nombre: true, sedeId: true, activo: true },
      });
      if (!curso) throw httpError('No hay curso de verano activo en la sede.', 404);
      return curso;
    }

    throw httpError('Indica cursoVeranoId o sedeId.', 400);
  }

  async calcularEsperado(user: AuthUser, query: EstadoResultadosCursoVeranoQuery) {
    const curso = await this.resolverCurso(user, query);
    const semana = query.semana ?? semanaIsoDeFecha(new Date());

    await asegurarInputsPredefinidosCurso(db, curso.id);

    const [inputs, outputs] = await Promise.all([
      db.inputCursoVerano.findMany({
        where: { cursoVeranoId: curso.id, activo: true },
        select: { codigo: true, descripcion: true, valor: true, tipoValor: true },
      }),
      db.outputCursoVerano.findMany({
        where: { cursoVeranoId: curso.id, activo: true },
        select: { id: true, descripcion: true, valor: true, tipoValor: true },
        orderBy: { descripcion: 'asc' },
      }),
    ]);

    const v = (codigo: string) => Number(inputs.find((i) => i.codigo === codigo)?.valor ?? 0);

    const lineasIngreso: LineaIngresoSemanal[] = [];

    const agregarPar = (concepto: string, codCantidad: string, codTicket: string) => {
      const cantidad = v(codCantidad);
      const ticket = v(codTicket);
      lineasIngreso.push({
        concepto,
        cantidad,
        ticketPromedio: ticket,
        total: round2(cantidad * ticket),
      });
    };

    agregarPar(
      'Cuota semanal (inscritos × ticket)',
      CODIGOS_INPUT_CURSO_VERANO.inscritosSemanal,
      CODIGOS_INPUT_CURSO_VERANO.ticketSemanal
    );
    agregarPar(
      'Cuota diaria (inscritos × ticket)',
      CODIGOS_INPUT_CURSO_VERANO.inscritosDiario,
      CODIGOS_INPUT_CURSO_VERANO.ticketDiario
    );
    agregarPar(
      'Inscripciones (cantidad × precio)',
      CODIGOS_INPUT_CURSO_VERANO.inscripcionesSemana,
      CODIGOS_INPUT_CURSO_VERANO.precioInscripcion
    );

    const cantidadesPorVariable = new Map<string, { variable: string; total: number }>();
    const agregarCantidad = (descripcion: string, valor: number) => {
      const clave = descripcion.trim().toLowerCase();
      const prev = cantidadesPorVariable.get(clave);
      if (prev) prev.total = round2(prev.total + valor);
      else cantidadesPorVariable.set(clave, { variable: descripcion.trim(), total: round2(valor) });
    };

    for (const input of inputs) {
      if (input.codigo && CODIGOS_CANTIDAD.has(input.codigo)) continue;
      if (input.codigo) continue;
      const valor = Number(input.valor);
      if (input.tipoValor === 'MONETARIO') {
        lineasIngreso.push({
          concepto: input.descripcion,
          cantidad: null,
          ticketPromedio: null,
          total: round2(valor),
        });
      } else {
        agregarCantidad(input.descripcion, valor);
      }
    }

    const lineasEgreso = outputs
      .filter((o) => o.tipoValor === 'MONETARIO')
      .map((o) => ({
        id: o.id,
        descripcion: o.descripcion,
        valor: round2(Number(o.valor)),
      }));

    for (const o of outputs) {
      if (o.tipoValor === 'CANTIDAD') agregarCantidad(o.descripcion, Number(o.valor));
    }

    const totalIngresos = round2(lineasIngreso.reduce((a, l) => a + l.total, 0));
    const totalEgresos = round2(lineasEgreso.reduce((a, l) => a + l.valor, 0));
    const utilidadEsperada = round2(totalIngresos - totalEgresos);

    return {
      sedeId: curso.sedeId,
      cursoVeranoId: curso.id,
      cursoNombre: curso.nombre,
      semana,
      periodo: 'SEMANAL',
      ingresos: { lineas: lineasIngreso, total: totalIngresos },
      egresos: { lineas: lineasEgreso, total: totalEgresos },
      utilidadEsperada,
      margenUtilidad: totalIngresos > 0 ? round2((utilidadEsperada / totalIngresos) * 100) : null,
      cantidades: [...cantidadesPorVariable.values()].sort((a, b) => a.variable.localeCompare(b.variable)),
    };
  }

  async resumenReal(user: AuthUser, query: ResumenFinancieroCursoQuery) {
    const sedeFilter = resolveSedeIdFilter(user, query.sedeId);

    let desde = query.desde;
    let hasta = query.hasta;
    let semana = query.semana;
    if (semana) {
      const rango = rangoSemanaIso(semana);
      desde = rango.desde;
      hasta = rango.hasta;
      semana = rango.semana;
    }

    const whereMov: Prisma.MovimientoFinancieroWhereInput = {
      cursoVeranoId: { not: null },
      ...(query.cursoVeranoId ? { cursoVeranoId: query.cursoVeranoId } : {}),
      ...(sedeFilter ? { sedeId: sedeFilter } : {}),
      ...(desde || hasta
        ? {
            fecha: {
              ...(desde ? { gte: desde } : {}),
              ...(hasta ? { lte: hasta } : {}),
            },
          }
        : {}),
    };

    if (query.cursoVeranoId) {
      const curso = await db.cursoVerano.findUnique({
        where: { id: query.cursoVeranoId },
        select: { sedeId: true },
      });
      if (!curso) throw httpError('Curso no encontrado.', 404);
      assertSedeAccess(user, curso.sedeId);
    }

    const movimientos = await db.movimientoFinanciero.findMany({
      where: whereMov,
      select: {
        id: true,
        tipo: true,
        monto: true,
        cursoVeranoId: true,
        sedeId: true,
        cursoVerano: { select: { id: true, nombre: true } },
      },
    });

    let ingresos = 0;
    let egresos = 0;
    const porCurso = new Map<
      string,
      { cursoVeranoId: string; nombre: string; ingresos: number; egresos: number }
    >();

    for (const m of movimientos) {
      if (!m.cursoVeranoId || !m.cursoVerano) continue;
      const entry = porCurso.get(m.cursoVeranoId) ?? {
        cursoVeranoId: m.cursoVeranoId,
        nombre: m.cursoVerano.nombre,
        ingresos: 0,
        egresos: 0,
      };
      const val = Number(m.monto);
      if (m.tipo === 'INGRESO') {
        ingresos += val;
        entry.ingresos += val;
      } else if (['EGRESO', 'GASTO', 'NOMINA', 'RETIRO'].includes(m.tipo)) {
        egresos += val;
        entry.egresos += val;
      }
      porCurso.set(m.cursoVeranoId, entry);
    }

    const pagosWhere: Prisma.PagoCursoVeranoWhereInput = {
      ...(query.cursoVeranoId ? { cursoVeranoId: query.cursoVeranoId } : {}),
      ...(desde || hasta
        ? {
            fechaPago: {
              ...(desde ? { gte: desde } : {}),
              ...(hasta ? { lte: hasta } : {}),
            },
          }
        : semana
          ? { semana }
          : {}),
    };

    const pagos = await db.pagoCursoVerano.findMany({
      where: pagosWhere,
      select: {
        concepto: true,
        monto: true,
        montoDescuento: true,
        cursoVeranoId: true,
      },
    });

    const pagosPorConcepto = new Map<string, number>();
    let totalDescuentos = 0;
    for (const p of pagos) {
      pagosPorConcepto.set(p.concepto, (pagosPorConcepto.get(p.concepto) ?? 0) + Number(p.monto));
      totalDescuentos += Number(p.montoDescuento);
    }

    return {
      sedeId: sedeFilter ?? null,
      cursoVeranoId: query.cursoVeranoId ?? null,
      semana: semana ?? null,
      periodo: 'SEMANAL',
      real: {
        ingresos: round2(ingresos),
        egresos: round2(egresos),
        neto: round2(ingresos - egresos),
      },
      pagos: {
        total: round2(pagos.reduce((a, p) => a + Number(p.monto), 0)),
        totalDescuentos: round2(totalDescuentos),
        porConcepto: [...pagosPorConcepto.entries()].map(([concepto, total]) => ({ concepto, total: round2(total) })),
      },
      cursos: [...porCurso.values()].map((c) => ({
        ...c,
        ingresos: round2(c.ingresos),
        egresos: round2(c.egresos),
        neto: round2(c.ingresos - c.egresos),
      })),
    };
  }
}
