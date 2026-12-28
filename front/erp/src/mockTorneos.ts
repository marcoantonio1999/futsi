/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Mock alineado con prisma/seed-torneos.mjs del backend.
 */

import { HojaEquipoTorneo, TorneoBusquedaResultado } from './types';

const EID_ALEMANIA = '00000000-0000-4000-9001-000000000001';
const EID_TORNADOS = '00000000-0000-4000-9001-000000000002';
const EID_MANCHESTER = '00000000-0000-4000-9001-000000000003';
const JID_ALEJANDRO = '00000000-0000-4000-9002-000000000001';
const TID_LIGA_ES = '00000000-0000-4000-9000-000000000001';
const TID_LIGA_EN = '00000000-0000-4000-9000-000000000002';
const TID_LIGA_PREMIER = '00000000-0000-4000-9000-000000000003';

export const MOCK_TORNEOS_BUSQUEDA: TorneoBusquedaResultado[] = [
  {
    id: `equipo:${EID_ALEMANIA}`,
    tipo: 'equipo',
    equipoId: EID_ALEMANIA,
    etiqueta: 'Alemania, Liga Española, Representante: Luis Martínez',
    nombreEquipo: 'Alemania',
    nombreTorneo: 'Liga Española',
    nombreRepresentante: 'Luis Martínez',
  },
  {
    id: `jugador:${JID_ALEJANDRO}:${EID_TORNADOS}`,
    tipo: 'jugador',
    equipoId: EID_TORNADOS,
    jugadorMayorId: JID_ALEJANDRO,
    etiqueta: 'Alejandro González, Equipo Los Tornados, Liga Inglesa',
    nombreEquipo: 'Los Tornados',
    nombreTorneo: 'Liga Inglesa',
    nombreRepresentante: 'Carlos Ruiz',
    jugadorNombre: 'Alejandro González',
  },
  {
    id: `jugador:${JID_ALEJANDRO}:${EID_MANCHESTER}`,
    tipo: 'jugador',
    equipoId: EID_MANCHESTER,
    jugadorMayorId: JID_ALEJANDRO,
    etiqueta: 'Alejandro González, Equipo Manchester, Liga Premier',
    nombreEquipo: 'Manchester',
    nombreTorneo: 'Liga Premier',
    nombreRepresentante: 'James Wilson',
    jugadorNombre: 'Alejandro González',
  },
];

export const MOCK_TORNEOS_HOJAS: Record<string, HojaEquipoTorneo> = {
  [EID_ALEMANIA]: {
    equipoId: EID_ALEMANIA,
    nombreEquipo: 'Alemania',
    nombreRepresentante: 'Luis Martínez',
    representanteTelefono: '9991234567',
    representanteEmail: null,
    torneo: {
      id: TID_LIGA_ES,
      nombre: 'Liga Española',
      tipoPago: 'TORNEO_COMPLETO',
    },
    resumenFinanciero: {
      tipoPago: 'TORNEO_COMPLETO',
      montoTotalAPagar: 8500,
      pagosRealizados: [
        {
          id: 'p1',
          monto: 3000,
          fecha: '2026-03-05',
          metodoPago: 'TRANSFERENCIA',
          concepto: 'Anticipo inscripción',
        },
        {
          id: 'p2',
          monto: 2000,
          fecha: '2026-04-10',
          metodoPago: 'EFECTIVO',
          concepto: 'Segundo abono',
        },
      ],
      montoPagado: 5000,
      montoAdeudado: 3500,
    },
    jugadores: [],
  },
  [EID_TORNADOS]: {
    equipoId: EID_TORNADOS,
    nombreEquipo: 'Los Tornados',
    nombreRepresentante: 'Carlos Ruiz',
    representanteTelefono: null,
    representanteEmail: null,
    torneo: {
      id: TID_LIGA_EN,
      nombre: 'Liga Inglesa',
      tipoPago: 'SEMANAL',
    },
    resumenFinanciero: {
      tipoPago: 'SEMANAL',
      montoPartidosHastaLaFecha: 1350,
      partidos: [
        { id: 'pt1', fecha: '2026-03-08', rival: 'Leones FC', monto: 450 },
        { id: 'pt2', fecha: '2026-03-15', rival: 'Águilas', monto: 450 },
        { id: 'pt3', fecha: '2026-03-22', rival: 'Titanes', monto: 450 },
      ],
      pagosRealizados: [
        {
          id: 'p3',
          monto: 900,
          fecha: '2026-03-15',
          metodoPago: 'EFECTIVO',
          concepto: 'Pagos semanales marzo',
        },
      ],
      montoPagado: 900,
      montoAdeudado: 450,
    },
    jugadores: [
      {
        id: JID_ALEJANDRO,
        nombre: 'Alejandro',
        apellido: 'González',
        nombreCompleto: 'Alejandro González',
        numeroCamiseta: 10,
      },
    ],
  },
  [EID_MANCHESTER]: {
    equipoId: EID_MANCHESTER,
    nombreEquipo: 'Manchester',
    nombreRepresentante: 'James Wilson',
    representanteTelefono: null,
    representanteEmail: null,
    torneo: {
      id: TID_LIGA_PREMIER,
      nombre: 'Liga Premier',
      tipoPago: 'SEMANAL',
    },
    resumenFinanciero: {
      tipoPago: 'SEMANAL',
      montoPartidosHastaLaFecha: 1000,
      partidos: [
        { id: 'pm1', fecha: '2026-03-10', rival: 'Chelsea FC', monto: 500 },
        { id: 'pm2', fecha: '2026-03-17', rival: 'Arsenal', monto: 500 },
      ],
      pagosRealizados: [
        {
          id: 'p4',
          monto: 500,
          fecha: '2026-03-20',
          metodoPago: 'TRANSFERENCIA',
        },
      ],
      montoPagado: 500,
      montoAdeudado: 500,
    },
    jugadores: [
      {
        id: JID_ALEJANDRO,
        nombre: 'Alejandro',
        apellido: 'González',
        nombreCompleto: 'Alejandro González',
        numeroCamiseta: 7,
      },
    ],
  },
};

export function filtrarMockTorneosBusqueda(q: string, limite = 15): TorneoBusquedaResultado[] {
  const tokens = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  return MOCK_TORNEOS_BUSQUEDA.filter((item) => {
    const hay = item.etiqueta.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  }).slice(0, limite);
}

function recalcularResumen(hoja: HojaEquipoTorneo): HojaEquipoTorneo {
  const pagos = hoja.resumenFinanciero.pagosRealizados;
  const montoPagado = pagos.reduce((s, p) => s + p.monto, 0);
  const montoDescuentos = pagos.reduce((s, p) => s + (p.montoDescuento ?? 0), 0);
  const montoCubierto = montoPagado + montoDescuentos;
  if (hoja.resumenFinanciero.tipoPago === 'TORNEO_COMPLETO') {
    const total = hoja.resumenFinanciero.montoTotalAPagar;
    const montoAdeudado = Math.max(0, total - montoCubierto);
    return {
      ...hoja,
      resumenFinanciero: {
        ...hoja.resumenFinanciero,
        montoPagado,
        montoDescuentos,
        montoAdeudado,
        montoCuota: total,
        saldoAFavor: Math.max(0, montoCubierto - total),
      },
    };
  }
  const partidos = hoja.resumenFinanciero.montoPartidosHastaLaFecha;
  const montoCuota =
    hoja.torneo.montoPartido ??
    hoja.resumenFinanciero.montoCuota ??
    (hoja.resumenFinanciero.partidos[0]?.monto ?? 0);
  const montoAdeudado = Math.max(0, partidos - montoCubierto);
  return {
    ...hoja,
    resumenFinanciero: {
      ...hoja.resumenFinanciero,
      montoPagado,
      montoDescuentos,
      montoAdeudado,
      montoCuota: montoCuota > 0 ? montoCuota : undefined,
      saldoAFavor: Math.max(0, montoCubierto - partidos),
    },
  };
}

export function getMockHojaEquipo(
  equipoId: string,
  pagosExtra: Record<string, HojaEquipoTorneo['resumenFinanciero']['pagosRealizados']>
): HojaEquipoTorneo | null {
  const base = MOCK_TORNEOS_HOJAS[equipoId];
  if (!base) return null;
  const extra = pagosExtra[equipoId] || [];
  const merged: HojaEquipoTorneo = {
    ...base,
    resumenFinanciero: {
      ...base.resumenFinanciero,
      pagosRealizados: [...base.resumenFinanciero.pagosRealizados, ...extra],
    },
  };
  return recalcularResumen(merged);
}
