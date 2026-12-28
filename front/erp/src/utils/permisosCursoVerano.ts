/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Permisos granulares del módulo curso de verano — alineado con el backend.
 */

/** Códigos de permiso del módulo curso de verano. */
export const CV = {
  VER: 'cursos-verano.ver',
  GESTIONAR: 'cursos-verano.gestionar',
  CURSOS_VER: 'cursos-verano.cursos.ver',
  CURSOS_CREAR: 'cursos-verano.cursos.crear',
  CURSOS_EDITAR: 'cursos-verano.cursos.editar',
  INSCRIPCIONES_VER: 'cursos-verano.inscripciones.ver',
  INSCRIPCIONES_GESTIONAR: 'cursos-verano.inscripciones.gestionar',
  MOVIMIENTOS_VER: 'cursos-verano.movimientos.ver',
  INGRESOS_GESTIONAR: 'cursos-verano.ingresos.gestionar',
  GASTOS_GESTIONAR: 'cursos-verano.gastos.gestionar',
  PAGOS_VER: 'cursos-verano.pagos.ver',
  PAGOS_REGISTRAR: 'cursos-verano.pagos.registrar',
  INPUTS_VER: 'cursos-verano.inputs.ver',
  INPUTS_GESTIONAR: 'cursos-verano.inputs.gestionar',
  OUTPUTS_VER: 'cursos-verano.outputs.ver',
  OUTPUTS_GESTIONAR: 'cursos-verano.outputs.gestionar',
  DESCUENTOS_VER: 'cursos-verano.descuentos.ver',
  DESCUENTOS_CONFIGURAR: 'cursos-verano.descuentos.configurar',
  REPORTES_VER: 'cursos-verano.reportes.ver',
} as const;

const CURSO_VERANO_VER: string[] = [
  CV.CURSOS_VER,
  CV.INSCRIPCIONES_VER,
  CV.MOVIMIENTOS_VER,
  CV.PAGOS_VER,
  CV.INPUTS_VER,
  CV.OUTPUTS_VER,
  CV.DESCUENTOS_VER,
  CV.REPORTES_VER,
];

const CURSO_VERANO_GESTION: string[] = [
  CV.CURSOS_CREAR,
  CV.CURSOS_EDITAR,
  CV.INSCRIPCIONES_GESTIONAR,
  CV.INGRESOS_GESTIONAR,
  CV.GASTOS_GESTIONAR,
  CV.PAGOS_REGISTRAR,
  CV.INPUTS_GESTIONAR,
  CV.OUTPUTS_GESTIONAR,
  CV.DESCUENTOS_CONFIGURAR,
];

const CURSO_VERANO_COMPLETO = [...CURSO_VERANO_VER, ...CURSO_VERANO_GESTION];

/** Implicaciones automáticas (réplica de IMPLICACIONES_PERMISOS del backend). */
const IMPLICACIONES: Record<string, string[]> = {
  [CV.VER]: [...CURSO_VERANO_VER],
  [CV.GESTIONAR]: [...CURSO_VERANO_COMPLETO],
  [CV.CURSOS_CREAR]: [CV.CURSOS_VER],
  [CV.CURSOS_EDITAR]: [CV.CURSOS_VER],
  [CV.INSCRIPCIONES_GESTIONAR]: [CV.INSCRIPCIONES_VER],
  [CV.INGRESOS_GESTIONAR]: [CV.MOVIMIENTOS_VER],
  [CV.GASTOS_GESTIONAR]: [CV.MOVIMIENTOS_VER],
  [CV.PAGOS_REGISTRAR]: [CV.PAGOS_VER],
  [CV.INPUTS_GESTIONAR]: [CV.INPUTS_VER],
  [CV.OUTPUTS_GESTIONAR]: [CV.OUTPUTS_VER],
  [CV.DESCUENTOS_CONFIGURAR]: [CV.DESCUENTOS_VER],
};

/** Expande permisos legados y dependencias implícitas del módulo. */
export function expandirPermisosImplicitos(permisos: string[]): Set<string> {
  const result = new Set(permisos);
  let changed = true;
  while (changed) {
    changed = false;
    for (const permiso of [...result]) {
      for (const implicito of IMPLICACIONES[permiso] ?? []) {
        if (!result.has(implicito)) {
          result.add(implicito);
          changed = true;
        }
      }
    }
  }
  return result;
}

/** Ítems del catálogo de permisos del módulo (mock / UI de usuarios). */
export const CURSO_VERANO_PERMISOS_CATALOGO = [
  { codigo: CV.CURSOS_VER, modulo: 'Cursos de verano', descripcion: 'Ver listado y detalle de cursos' },
  { codigo: CV.CURSOS_CREAR, modulo: 'Cursos de verano', descripcion: 'Crear cursos de verano' },
  { codigo: CV.CURSOS_EDITAR, modulo: 'Cursos de verano', descripcion: 'Editar y dar de baja cursos' },
  {
    codigo: CV.INSCRIPCIONES_VER,
    modulo: 'Cursos de verano',
    descripcion: 'Ver inscritos, adeudos y buscar alumnos de academia',
  },
  {
    codigo: CV.INSCRIPCIONES_GESTIONAR,
    modulo: 'Cursos de verano',
    descripcion: 'Inscribir, copiar, editar y eliminar participantes',
  },
  {
    codigo: CV.MOVIMIENTOS_VER,
    modulo: 'Cursos de verano',
    descripcion: 'Ver movimientos financieros del curso',
  },
  { codigo: CV.INGRESOS_GESTIONAR, modulo: 'Cursos de verano', descripcion: 'Registrar ingresos del curso' },
  { codigo: CV.GASTOS_GESTIONAR, modulo: 'Cursos de verano', descripcion: 'Registrar gastos del curso' },
  { codigo: CV.PAGOS_VER, modulo: 'Cursos de verano', descripcion: 'Ver pagos de inscripción y cuotas' },
  {
    codigo: CV.PAGOS_REGISTRAR,
    modulo: 'Cursos de verano',
    descripcion: 'Registrar pagos (parciales, cuotas, adelantos)',
  },
  { codigo: CV.INPUTS_VER, modulo: 'Cursos de verano', descripcion: 'Ver inputs del curso (proyección semanal)' },
  { codigo: CV.INPUTS_GESTIONAR, modulo: 'Cursos de verano', descripcion: 'Configurar inputs del curso' },
  { codigo: CV.OUTPUTS_VER, modulo: 'Cursos de verano', descripcion: 'Ver outputs del curso (proyección semanal)' },
  { codigo: CV.OUTPUTS_GESTIONAR, modulo: 'Cursos de verano', descripcion: 'Configurar outputs del curso' },
  {
    codigo: CV.DESCUENTOS_VER,
    modulo: 'Cursos de verano',
    descripcion: 'Ver descuentos predefinidos del curso',
  },
  {
    codigo: CV.DESCUENTOS_CONFIGURAR,
    modulo: 'Cursos de verano',
    descripcion: 'Configurar descuentos del curso',
  },
  {
    codigo: CV.REPORTES_VER,
    modulo: 'Cursos de verano',
    descripcion: 'Ver estado de resultados y resumen financiero',
  },
  { codigo: CV.VER, modulo: 'Cursos de verano', descripcion: '(Legado) Ver todo el módulo' },
  { codigo: CV.GESTIONAR, modulo: 'Cursos de verano', descripcion: '(Legado) Gestionar todo el módulo' },
] as const;
