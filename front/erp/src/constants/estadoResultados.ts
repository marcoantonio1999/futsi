/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Estructura del estado de resultados (formato Excel Academia).
 */

export type TipoFilaEstadoResultados = 'seccion' | 'detalle' | 'subtotal' | 'total' | 'porcentaje';

export interface DefinicionLineaEstadoResultados {
  id: string;
  label: string;
  tipo: TipoFilaEstadoResultados;
  clavesIngreso?: readonly string[];
  clavesEgresoOperativo?: readonly string[];
  clavesEgresoFijos?: readonly string[];
  clavesEgresoCorporativo?: readonly string[];
  clavesEgresoNoRecurrentes?: readonly string[];
  /** IDs de subtotales para fórmulas derivadas */
  formula?:
    | 'ingresos_totales'
    | 'gastos_operativos'
    | 'utilidad_operativa'
    | 'gastos_fijos'
    | 'utilidad_antes_corporativo'
    | 'gastos_corporativos'
    | 'utilidad_bruta'
    | 'gastos_no_recurrentes'
    | 'total_gastos'
    | 'utilidad_neta';
}

/** Claves de ingreso agrupadas como en el Excel. */
export const CLAVES_INGRESO_ACADEMIA = ['ACA', 'UNI', 'FIE', 'HR', 'DEU', 'PER', 'SAN'] as const;
export const CLAVES_INGRESO_COPAS = ['LIG', 'TIN', 'INT', 'REG', 'ARB', 'ANT'] as const;
export const CLAVES_INGRESO_OTROS = ['REN', 'DEP'] as const;

/** Egresos operativos (excluye rentas, mejoras y claves solo corporativas). */
export const CLAVES_EGRESO_OPERATIVO_EXCEL = [
  'ADM',
  'BON',
  'COA',
  'TOR',
  'ARB',
  'TRA',
  'DEP',
  'PRE',
  'MAN',
  'PUB',
  'SER',
  'OTR',
] as const;

export const CLAVES_EGRESO_FIJOS = ['INS', 'CAN'] as const;
export const CLAVES_EGRESO_NO_RECURRENTES = ['MEJ'] as const;

/** Etiquetas corporativas alineadas al Excel (clave API → etiqueta). */
export const ETIQUETAS_EGRESO_CORPORATIVO: Record<string, string> = {
  SER: 'Sistemas (Tandem)',
  PAP: 'Papelería',
  MAN: 'Mantenimiento',
  TRA: 'Combustible/Peajes',
  PRE: 'Premiaciones / Vacantes',
  REM: 'Reembolsos / Pago bella',
  TOR: 'Torneos corporativos',
  DEP: 'Material deportivo (corp.)',
  MEJ: 'Mejoras (corp.)',
  OTR: 'Otros corporativos',
};

export const LINEAS_EGRESO_CORPORATIVO: { clave: string; label: string }[] = [
  { clave: 'SER', label: ETIQUETAS_EGRESO_CORPORATIVO.SER },
  { clave: 'PAP', label: ETIQUETAS_EGRESO_CORPORATIVO.PAP },
  { clave: 'MAN', label: ETIQUETAS_EGRESO_CORPORATIVO.MAN },
  { clave: 'TRA', label: ETIQUETAS_EGRESO_CORPORATIVO.TRA },
  { clave: 'PRE', label: ETIQUETAS_EGRESO_CORPORATIVO.PRE },
  { clave: 'REM', label: ETIQUETAS_EGRESO_CORPORATIVO.REM },
  { clave: 'TOR', label: ETIQUETAS_EGRESO_CORPORATIVO.TOR },
  { clave: 'DEP', label: ETIQUETAS_EGRESO_CORPORATIVO.DEP },
  { clave: 'OTR', label: ETIQUETAS_EGRESO_CORPORATIVO.OTR },
];

export function etiquetasRentasSede(sedeNombre: string): { id: string; label: string; clave: string }[] {
  const n = sedeNombre.toLowerCase();
  if (n.includes('satélite') || n.includes('satelite')) {
    return [
      { id: 'renta-ins', label: 'Renta Itapebi', clave: 'INS' },
      { id: 'renta-can', label: 'Renta Baza', clave: 'CAN' },
    ];
  }
  return [
    { id: 'renta-ins', label: 'Renta de instalación', clave: 'INS' },
    { id: 'renta-can', label: 'Renta de canchas', clave: 'CAN' },
  ];
}

export function construirPlantillaEstadoResultados(sedeNombre: string): DefinicionLineaEstadoResultados[] {
  const rentas = etiquetasRentasSede(sedeNombre);
  const lineas: DefinicionLineaEstadoResultados[] = [
    { id: 'sec-ing', label: 'Ingresos', tipo: 'seccion' },
    { id: 'ing-academia', label: 'Ingresos academia', tipo: 'detalle', clavesIngreso: CLAVES_INGRESO_ACADEMIA },
    { id: 'ing-copas', label: 'Ingr. Copas', tipo: 'detalle', clavesIngreso: CLAVES_INGRESO_COPAS },
    { id: 'ing-cui', label: 'Curso Intensivo', tipo: 'detalle', clavesIngreso: ['CUI'] },
    { id: 'ing-cuv', label: 'Curso de Verano', tipo: 'detalle', clavesIngreso: ['CUV'] },
    {
      id: 'ing-otros',
      label: 'Otros ingresos',
      tipo: 'detalle',
      clavesIngreso: CLAVES_INGRESO_OTROS,
    },
    { id: 'ing-totales', label: 'Ingresos Totales', tipo: 'subtotal', formula: 'ingresos_totales' },
    { id: 'ing-pct', label: '% sobre ingresos', tipo: 'porcentaje', formula: 'ingresos_totales' },

    { id: 'sec-op', label: 'Gastos Operativos', tipo: 'seccion' },
    { id: 'op-adm', label: 'Nómina Administrativa', tipo: 'detalle', clavesEgresoOperativo: ['ADM'] },
    { id: 'op-bon', label: 'Bonos', tipo: 'detalle', clavesEgresoOperativo: ['BON'] },
    { id: 'op-coa', label: 'Nómina coaches', tipo: 'detalle', clavesEgresoOperativo: ['COA'] },
    { id: 'op-copas', label: 'Copas/Ligas', tipo: 'detalle', clavesEgresoOperativo: ['TOR', 'ARB'] },
    { id: 'op-tra', label: 'Traslados Coaches', tipo: 'detalle', clavesEgresoOperativo: ['TRA'] },
    { id: 'op-dep', label: 'Mat. Deportivo', tipo: 'detalle', clavesEgresoOperativo: ['DEP'] },
    { id: 'op-pre', label: 'Balones / Premiaciones', tipo: 'detalle', clavesEgresoOperativo: ['PRE'] },
    { id: 'op-man', label: 'Mantto y Limpieza', tipo: 'detalle', clavesEgresoOperativo: ['MAN'] },
    { id: 'op-pub', label: 'Publicidad', tipo: 'detalle', clavesEgresoOperativo: ['PUB'] },
    { id: 'op-ser', label: 'Servicios (Luz, Tel)', tipo: 'detalle', clavesEgresoOperativo: ['SER'] },
    { id: 'op-otr', label: 'Despacho / Otros', tipo: 'detalle', clavesEgresoOperativo: ['OTR'] },
    { id: 'util-op', label: 'Utilidad Operativa', tipo: 'subtotal', formula: 'utilidad_operativa' },

    { id: 'sec-fijos', label: 'Gastos Fijos', tipo: 'seccion' },
  ];

  for (const r of rentas) {
    lineas.push({
      id: r.id,
      label: r.label,
      tipo: 'detalle',
      clavesEgresoFijos: [r.clave],
    });
  }

  lineas.push(
    { id: 'util-antes-corp', label: 'Utilidad antes de Corporativo', tipo: 'subtotal', formula: 'utilidad_antes_corporativo' },

    { id: 'sec-corp', label: 'Gastos Corporativos', tipo: 'seccion' }
  );

  for (const c of LINEAS_EGRESO_CORPORATIVO) {
    lineas.push({
      id: `corp-${c.clave.toLowerCase()}`,
      label: c.label,
      tipo: 'detalle',
      clavesEgresoCorporativo: [c.clave],
    });
  }

  lineas.push(
    { id: 'util-bruta', label: 'Utilidad Bruta', tipo: 'subtotal', formula: 'utilidad_bruta' },

    { id: 'sec-norec', label: 'Gastos No Recurrentes', tipo: 'seccion' },
    { id: 'nr-mej', label: 'Mejoras', tipo: 'detalle', clavesEgresoNoRecurrentes: ['MEJ'] },
    { id: 'nr-otr', label: 'Pasto sintético / Redes / Otros', tipo: 'detalle', clavesEgresoNoRecurrentes: [] },
    { id: 'total-gastos', label: 'Total gastos', tipo: 'subtotal', formula: 'total_gastos' },
    { id: 'util-neta', label: 'Utilidad Neta', tipo: 'total', formula: 'utilidad_neta' }
  );

  return lineas;
}
