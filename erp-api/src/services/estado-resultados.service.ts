import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { assertSedeAccess, resolverSedeObligatoria } from '../utils/sedeAccess.js';

/**
 * Estado de resultados esperados.
 *
 * Combina los inputs (impulsores de ingreso) con los outputs (egresos).
 *
 * Reglas de cuantificación:
 *   - Solo los valores MONETARIOS se suman a los totales de ingresos/egresos.
 *   - Los inputs predefinidos se agrupan en pares cantidad × ticket promedio
 *     (el resultado es monetario):
 *       · Academia:            ALUMNOS_ACTIVOS      × TICKET_PROMEDIO_ALUMNOS
 *       · Torneo completo:     TORNEO_COMPLETO      × TICKET_PROMEDIO_TORNEO_COMPLETO
 *       · Torneo pago semanal: TORNEO_PAGO_SEMANAL  × TICKET_PROMEDIO_PAGO_SEMANAL
 *   - Los inputs/outputs MONETARIOS adicionales se suman directo.
 *   - Las CANTIDADES no se mezclan con el dinero: se agrupan y suman aparte,
 *     únicamente entre cantidades de la misma variable (misma descripción).
 */

const CODIGOS = {
  alumnosActivos: 'ALUMNOS_ACTIVOS',
  ticketAlumnos: 'TICKET_PROMEDIO_ALUMNOS',
  torneoCompleto: 'TORNEO_COMPLETO',
  ticketTorneoCompleto: 'TICKET_PROMEDIO_TORNEO_COMPLETO',
  torneoPagoSemanal: 'TORNEO_PAGO_SEMANAL',
  ticketPagoSemanal: 'TICKET_PROMEDIO_PAGO_SEMANAL',
} as const;

// Códigos predefinidos que ya se consumen en los pares cantidad × ticket.
const CODIGOS_CANTIDAD_PREDEFINIDOS = new Set<string>([
  CODIGOS.alumnosActivos,
  CODIGOS.torneoCompleto,
  CODIGOS.torneoPagoSemanal,
]);

export type LineaIngreso = {
  concepto: string;
  cantidad: number | null;
  ticketPromedio: number | null;
  total: number;
};

export type LineaEgreso = {
  id: string | null;
  descripcion: string;
  valor: number;
};

export type LineaCantidad = {
  variable: string;
  total: number;
};

export type EstadoResultadosEsperados = {
  sedeId: string;
  ingresos: {
    lineas: LineaIngreso[];
    total: number;
  };
  egresos: {
    lineas: LineaEgreso[];
    total: number;
  };
  utilidadEsperada: number;
  margenUtilidad: number | null;
  cantidades: LineaCantidad[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export class EstadoResultadosService {
  async calcular(user: AuthUser, sedeId?: string): Promise<EstadoResultadosEsperados> {
    const sede = resolverSedeObligatoria(user, sedeId);
    assertSedeAccess(user, sede);

    const [inputs, outputs] = await Promise.all([
      db.input.findMany({
        where: { sedeId: sede, activo: true },
        select: { codigo: true, descripcion: true, valor: true, tipoValor: true },
      }),
      db.output.findMany({
        where: { sedeId: sede, activo: true },
        select: { id: true, descripcion: true, valor: true, tipoValor: true },
        orderBy: { descripcion: 'asc' },
      }),
    ]);

    const valorPorCodigo = new Map<string, number>();
    for (const input of inputs) {
      if (input.codigo) valorPorCodigo.set(input.codigo, Number(input.valor));
    }
    const v = (codigo: string) => valorPorCodigo.get(codigo) ?? 0;

    // Acumulador de cantidades, agrupado por variable (misma descripción).
    const cantidadesPorVariable = new Map<string, { variable: string; total: number }>();
    const agregarCantidad = (descripcion: string, valor: number) => {
      const clave = descripcion.trim().toLowerCase();
      const prev = cantidadesPorVariable.get(clave);
      if (prev) prev.total = round2(prev.total + valor);
      else cantidadesPorVariable.set(clave, { variable: descripcion.trim(), total: round2(valor) });
    };

    const lineasIngreso: LineaIngreso[] = [];

    const agregarLineaProducto = (
      concepto: string,
      codigoCantidad: string,
      codigoTicket: string
    ) => {
      const cantidad = v(codigoCantidad);
      const ticketPromedio = v(codigoTicket);
      lineasIngreso.push({
        concepto,
        cantidad,
        ticketPromedio,
        total: round2(cantidad * ticketPromedio),
      });
    };

    agregarLineaProducto('Academia (alumnos)', CODIGOS.alumnosActivos, CODIGOS.ticketAlumnos);
    agregarLineaProducto('Torneo completo', CODIGOS.torneoCompleto, CODIGOS.ticketTorneoCompleto);
    agregarLineaProducto('Torneo pago semanal', CODIGOS.torneoPagoSemanal, CODIGOS.ticketPagoSemanal);

    // Inputs adicionales (creados manualmente): monetarios suman como ingreso,
    // las cantidades se agrupan aparte por variable.
    for (const input of inputs) {
      if (input.codigo) {
        // Predefinidos: las cantidades ya se consumieron en los pares; los
        // tickets (monetarios) tampoco se suman sueltos.
        continue;
      }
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

    const lineasEgreso: LineaEgreso[] = [];
    for (const o of outputs) {
      const valor = Number(o.valor);
      if (o.tipoValor === 'MONETARIO') {
        lineasEgreso.push({ id: o.id, descripcion: o.descripcion, valor: round2(valor) });
      } else {
        agregarCantidad(o.descripcion, valor);
      }
    }

    const totalIngresos = round2(lineasIngreso.reduce((acc, l) => acc + l.total, 0));
    const totalEgresos = round2(lineasEgreso.reduce((acc, l) => acc + l.valor, 0));
    const utilidadEsperada = round2(totalIngresos - totalEgresos);
    const margenUtilidad =
      totalIngresos > 0 ? round2((utilidadEsperada / totalIngresos) * 100) : null;

    const cantidades = [...cantidadesPorVariable.values()].sort((a, b) =>
      a.variable.localeCompare(b.variable)
    );

    return {
      sedeId: sede,
      ingresos: { lineas: lineasIngreso, total: totalIngresos },
      egresos: { lineas: lineasEgreso, total: totalEgresos },
      utilidadEsperada,
      margenUtilidad,
      cantidades,
    };
  }
}
