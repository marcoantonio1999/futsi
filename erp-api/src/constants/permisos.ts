import { Rol } from './roles.js';

export const Permiso = {
  ALUMNOS_VER: 'alumnos.ver',
  ALUMNOS_GESTIONAR: 'alumnos.gestionar',
  ALUMNOS_IMPORTAR: 'alumnos.importar',
  ADEUDOS_VER: 'adeudos.ver',
  ADEUDOS_JUSTIFICAR: 'adeudos.justificar',
  GRUPOS_VER: 'grupos.ver',
  GRUPOS_GESTIONAR: 'grupos.gestionar',
  ASISTENCIA_VER: 'asistencia.ver',
  ASISTENCIA_GESTIONAR: 'asistencia.gestionar',
  ASISTENCIA_CHEQUEO_VER: 'asistencia.chequeo.ver',
  ASISTENCIA_CHEQUEO_GESTIONAR: 'asistencia.chequeo.gestionar',
  JUGADORES_VER: 'jugadores.ver',
  JUGADORES_GESTIONAR: 'jugadores.gestionar',
  MOVIMIENTOS_VER: 'movimientos.ver',
  MOVIMIENTOS_REGISTRAR: 'movimientos.registrar',
  SEDES_VER: 'sedes.ver',
  SEDES_GESTIONAR: 'sedes.gestionar',
  DESCUENTOS_VER: 'descuentos.ver',
  DESCUENTOS_CONFIGURAR: 'descuentos.configurar',
  CLAVES_INGRESO_VER: 'claves-ingreso.ver',
  CLAVES_INGRESO_GESTIONAR: 'claves-ingreso.gestionar',
  CLAVES_INGRESO_MONTOS_VER: 'claves-ingreso.montos.ver',
  CLAVES_INGRESO_MONTOS_CONFIGURAR: 'claves-ingreso.montos.configurar',
  NOMINA_COACHES_VER: 'nomina-coaches.ver',
  NOMINA_COACHES_CONFIGURAR: 'nomina-coaches.configurar',
  CLAVES_EGRESO_VER: 'claves-egreso.ver',
  CLAVES_EGRESO_GESTIONAR: 'claves-egreso.gestionar',
  INPUTS_VER: 'inputs.ver',
  INPUTS_GESTIONAR: 'inputs.gestionar',
  OUTPUTS_VER: 'outputs.ver',
  OUTPUTS_GESTIONAR: 'outputs.gestionar',
  /** Legado: equivale a todos los permisos .ver del módulo */
  CURSOS_VERANO_VER: 'cursos-verano.ver',
  /** Legado: equivale a todos los permisos de escritura del módulo */
  CURSOS_VERANO_GESTIONAR: 'cursos-verano.gestionar',
  CURSOS_VERANO_CURSOS_VER: 'cursos-verano.cursos.ver',
  CURSOS_VERANO_CURSOS_CREAR: 'cursos-verano.cursos.crear',
  CURSOS_VERANO_CURSOS_EDITAR: 'cursos-verano.cursos.editar',
  CURSOS_VERANO_INSCRIPCIONES_VER: 'cursos-verano.inscripciones.ver',
  CURSOS_VERANO_INSCRIPCIONES_GESTIONAR: 'cursos-verano.inscripciones.gestionar',
  CURSOS_VERANO_MOVIMIENTOS_VER: 'cursos-verano.movimientos.ver',
  CURSOS_VERANO_INGRESOS_GESTIONAR: 'cursos-verano.ingresos.gestionar',
  CURSOS_VERANO_GASTOS_GESTIONAR: 'cursos-verano.gastos.gestionar',
  CURSOS_VERANO_PAGOS_VER: 'cursos-verano.pagos.ver',
  CURSOS_VERANO_PAGOS_REGISTRAR: 'cursos-verano.pagos.registrar',
  CURSOS_VERANO_INPUTS_VER: 'cursos-verano.inputs.ver',
  CURSOS_VERANO_INPUTS_GESTIONAR: 'cursos-verano.inputs.gestionar',
  CURSOS_VERANO_OUTPUTS_VER: 'cursos-verano.outputs.ver',
  CURSOS_VERANO_OUTPUTS_GESTIONAR: 'cursos-verano.outputs.gestionar',
  CURSOS_VERANO_DESCUENTOS_VER: 'cursos-verano.descuentos.ver',
  CURSOS_VERANO_DESCUENTOS_CONFIGURAR: 'cursos-verano.descuentos.configurar',
  CURSOS_VERANO_REPORTES_VER: 'cursos-verano.reportes.ver',
  HORARIOS_ENTRENAMIENTO_VER: 'horarios-entrenamiento.ver',
  HORARIOS_ENTRENAMIENTO_GESTIONAR: 'horarios-entrenamiento.gestionar',
  TEMPORADAS_VER: 'temporadas.ver',
  TEMPORADAS_GESTIONAR: 'temporadas.gestionar',
  DESEMPENO_COACHES_VER: 'desempeno-coaches.ver',
  LOGROS_COMPETICION_VER: 'logros-competicion.ver',
  LOGROS_COMPETICION_GESTIONAR: 'logros-competicion.gestionar',
  CAJA_VER: 'caja.ver',
  DASHBOARD_AUDITORIA: 'dashboard.auditoria',
  DASHBOARD_VENTAS: 'dashboard.ventas',
  EGRESOS_CORPORATIVOS: 'egresos.corporativos',
  TORNEOS_VER: 'torneos.ver',
  TORNEOS_GESTIONAR: 'torneos.gestionar',
  RENTA_CANCHAS_VER: 'renta-canchas.ver',
  RENTA_CANCHAS_GESTIONAR: 'renta-canchas.gestionar',
  USUARIOS_AGREGAR: 'usuarios.agregar',
  USUARIOS_GESTIONAR: 'usuarios.gestionar',
  CLAVES_GENERAR: 'claves.generar',
  PAGOS_CANCELAR: 'pagos.cancelar',
  CORREOS_VER: 'correos.ver',
  CORREOS_ENVIAR: 'correos.enviar',
} as const;

export type Permiso = (typeof Permiso)[keyof typeof Permiso];

export const TODOS_LOS_PERMISOS: Permiso[] = Object.values(Permiso);

export type PermisoCatalogoItem = {
  codigo: Permiso;
  modulo: string;
  descripcion: string;
};

export const PERMISO_CATALOGO: PermisoCatalogoItem[] = [
  { codigo: Permiso.ALUMNOS_VER, modulo: 'Académico', descripcion: 'Ver listado y detalle de alumnos' },
  { codigo: Permiso.ALUMNOS_GESTIONAR, modulo: 'Académico', descripcion: 'Crear, editar y dar de baja alumnos' },
  { codigo: Permiso.ALUMNOS_IMPORTAR, modulo: 'Académico', descripcion: 'Importar alumnos desde Excel' },
  { codigo: Permiso.ADEUDOS_VER, modulo: 'Académico', descripcion: 'Consultar adeudos mensuales' },
  { codigo: Permiso.ADEUDOS_JUSTIFICAR, modulo: 'Académico', descripcion: 'Justificar adeudos de alumnos' },
  { codigo: Permiso.GRUPOS_VER, modulo: 'Grupos', descripcion: 'Ver grupos' },
  { codigo: Permiso.GRUPOS_GESTIONAR, modulo: 'Grupos', descripcion: 'Crear, editar y dar de baja grupos' },
  { codigo: Permiso.ASISTENCIA_VER, modulo: 'Académico', descripcion: 'Ver asistencia e historial' },
  { codigo: Permiso.ASISTENCIA_GESTIONAR, modulo: 'Académico', descripcion: 'Registrar y editar pase de lista' },
  { codigo: Permiso.ASISTENCIA_CHEQUEO_VER, modulo: 'Académico', descripcion: 'Ver chequeos de asistencia y resumen mensual' },
  { codigo: Permiso.ASISTENCIA_CHEQUEO_GESTIONAR, modulo: 'Académico', descripcion: 'Registrar chequeo (double check) de asistencia' },
  { codigo: Permiso.JUGADORES_VER, modulo: 'Jugadores', descripcion: 'Ver jugadores' },
  { codigo: Permiso.JUGADORES_GESTIONAR, modulo: 'Jugadores', descripcion: 'Crear, editar y dar de baja jugadores' },
  { codigo: Permiso.SEDES_VER, modulo: 'Sedes', descripcion: 'Ver sedes y filiales' },
  { codigo: Permiso.SEDES_GESTIONAR, modulo: 'Sedes', descripcion: 'Crear, editar y dar de baja sedes' },
  { codigo: Permiso.DESCUENTOS_VER, modulo: 'Descuentos', descripcion: 'Ver descuentos predefinidos (alumnos y torneos)' },
  { codigo: Permiso.DESCUENTOS_CONFIGURAR, modulo: 'Descuentos', descripcion: 'Configurar descuentos predefinidos (alumnos y torneos)' },
  { codigo: Permiso.CLAVES_INGRESO_VER, modulo: 'Claves de ingreso', descripcion: 'Ver catálogo de claves de ingreso' },
  { codigo: Permiso.CLAVES_INGRESO_GESTIONAR, modulo: 'Claves de ingreso', descripcion: 'Crear, editar y dar de baja claves de ingreso' },
  {
    codigo: Permiso.CLAVES_INGRESO_MONTOS_VER,
    modulo: 'Claves de ingreso',
    descripcion: 'Ver montos predefinidos por clave de ingreso',
  },
  {
    codigo: Permiso.CLAVES_INGRESO_MONTOS_CONFIGURAR,
    modulo: 'Claves de ingreso',
    descripcion: 'Configurar montos predefinidos por clave de ingreso',
  },
  {
    codigo: Permiso.NOMINA_COACHES_VER,
    modulo: 'Nómina coaches',
    descripcion: 'Ver montos de nómina configurados por coach',
  },
  {
    codigo: Permiso.NOMINA_COACHES_CONFIGURAR,
    modulo: 'Nómina coaches',
    descripcion: 'Configurar montos de nómina individuales por coach',
  },
  { codigo: Permiso.CLAVES_EGRESO_VER, modulo: 'Claves de egreso', descripcion: 'Ver catálogo de claves de egreso' },
  { codigo: Permiso.CLAVES_EGRESO_GESTIONAR, modulo: 'Claves de egreso', descripcion: 'Crear, editar y dar de baja claves de egreso' },
  { codigo: Permiso.INPUTS_VER, modulo: 'Inputs', descripcion: 'Ver inputs configurables (proyecciones)' },
  { codigo: Permiso.INPUTS_GESTIONAR, modulo: 'Inputs', descripcion: 'Crear, editar y eliminar inputs configurables' },
  { codigo: Permiso.OUTPUTS_VER, modulo: 'Outputs', descripcion: 'Ver outputs configurables (proyecciones)' },
  { codigo: Permiso.OUTPUTS_GESTIONAR, modulo: 'Outputs', descripcion: 'Crear, editar y eliminar outputs configurables' },
  { codigo: Permiso.CURSOS_VERANO_CURSOS_VER, modulo: 'Cursos de verano', descripcion: 'Ver listado y detalle de cursos' },
  { codigo: Permiso.CURSOS_VERANO_CURSOS_CREAR, modulo: 'Cursos de verano', descripcion: 'Crear cursos de verano' },
  { codigo: Permiso.CURSOS_VERANO_CURSOS_EDITAR, modulo: 'Cursos de verano', descripcion: 'Editar y dar de baja cursos' },
  { codigo: Permiso.CURSOS_VERANO_INSCRIPCIONES_VER, modulo: 'Cursos de verano', descripcion: 'Ver inscritos, adeudos y buscar alumnos de academia' },
  { codigo: Permiso.CURSOS_VERANO_INSCRIPCIONES_GESTIONAR, modulo: 'Cursos de verano', descripcion: 'Inscribir, copiar, editar y eliminar participantes' },
  { codigo: Permiso.CURSOS_VERANO_MOVIMIENTOS_VER, modulo: 'Cursos de verano', descripcion: 'Ver movimientos financieros del curso' },
  { codigo: Permiso.CURSOS_VERANO_INGRESOS_GESTIONAR, modulo: 'Cursos de verano', descripcion: 'Registrar ingresos del curso' },
  { codigo: Permiso.CURSOS_VERANO_GASTOS_GESTIONAR, modulo: 'Cursos de verano', descripcion: 'Registrar gastos del curso' },
  { codigo: Permiso.CURSOS_VERANO_PAGOS_VER, modulo: 'Cursos de verano', descripcion: 'Ver pagos de inscripción y cuotas' },
  { codigo: Permiso.CURSOS_VERANO_PAGOS_REGISTRAR, modulo: 'Cursos de verano', descripcion: 'Registrar pagos (parciales, cuotas, adelantos)' },
  { codigo: Permiso.CURSOS_VERANO_INPUTS_VER, modulo: 'Cursos de verano', descripcion: 'Ver inputs del curso (proyección semanal)' },
  { codigo: Permiso.CURSOS_VERANO_INPUTS_GESTIONAR, modulo: 'Cursos de verano', descripcion: 'Configurar inputs del curso' },
  { codigo: Permiso.CURSOS_VERANO_OUTPUTS_VER, modulo: 'Cursos de verano', descripcion: 'Ver outputs del curso (proyección semanal)' },
  { codigo: Permiso.CURSOS_VERANO_OUTPUTS_GESTIONAR, modulo: 'Cursos de verano', descripcion: 'Configurar outputs del curso' },
  { codigo: Permiso.CURSOS_VERANO_DESCUENTOS_VER, modulo: 'Cursos de verano', descripcion: 'Ver descuentos predefinidos del curso' },
  { codigo: Permiso.CURSOS_VERANO_DESCUENTOS_CONFIGURAR, modulo: 'Cursos de verano', descripcion: 'Configurar descuentos del curso' },
  { codigo: Permiso.CURSOS_VERANO_REPORTES_VER, modulo: 'Cursos de verano', descripcion: 'Ver estado de resultados y resumen financiero' },
  {
    codigo: Permiso.CURSOS_VERANO_VER,
    modulo: 'Cursos de verano',
    descripcion: '(Legado) Ver todo el módulo',
  },
  {
    codigo: Permiso.CURSOS_VERANO_GESTIONAR,
    modulo: 'Cursos de verano',
    descripcion: '(Legado) Gestionar todo el módulo',
  },
  { codigo: Permiso.HORARIOS_ENTRENAMIENTO_VER, modulo: 'Horarios de entrenamiento', descripcion: 'Ver horarios de entrenamiento por sede y grupo' },
  { codigo: Permiso.HORARIOS_ENTRENAMIENTO_GESTIONAR, modulo: 'Horarios de entrenamiento', descripcion: 'Configurar horarios de entrenamiento por sede y grupo' },
  { codigo: Permiso.MOVIMIENTOS_VER, modulo: 'Financiero', descripcion: 'Ver movimientos financieros' },
  { codigo: Permiso.MOVIMIENTOS_REGISTRAR, modulo: 'Financiero', descripcion: 'Registrar ingresos, egresos y movimientos' },
  { codigo: Permiso.CAJA_VER, modulo: 'Financiero', descripcion: 'Consultar caja final y cortes diarios' },
  { codigo: Permiso.DASHBOARD_AUDITORIA, modulo: 'Dashboard', descripcion: 'Reportes de auditoría asistencia/pagos' },
  { codigo: Permiso.DASHBOARD_VENTAS, modulo: 'Dashboard', descripcion: 'Resumen de ventas, cuadre y utilidad' },
  { codigo: Permiso.EGRESOS_CORPORATIVOS, modulo: 'Financiero', descripcion: 'Gestionar egresos corporativos' },
  { codigo: Permiso.TORNEOS_VER, modulo: 'Torneos', descripcion: 'Ver torneos, equipos y hojas' },
  { codigo: Permiso.TORNEOS_GESTIONAR, modulo: 'Torneos', descripcion: 'Administrar torneos, equipos y pagos' },
  { codigo: Permiso.RENTA_CANCHAS_VER, modulo: 'Renta de canchas', descripcion: 'Ver clientes, hojas y pagos de renta de canchas' },
  { codigo: Permiso.RENTA_CANCHAS_GESTIONAR, modulo: 'Renta de canchas', descripcion: 'Registrar clientes, cargos y cobros de renta de canchas' },
  { codigo: Permiso.TEMPORADAS_VER, modulo: 'Desempeño coaches', descripcion: 'Ver temporadas y asignaciones coach-grupo' },
  { codigo: Permiso.TEMPORADAS_GESTIONAR, modulo: 'Desempeño coaches', descripcion: 'Gestionar temporadas, asignaciones y snapshots' },
  { codigo: Permiso.DESEMPENO_COACHES_VER, modulo: 'Desempeño coaches', descripcion: 'Comparar métricas de entrenadores' },
  { codigo: Permiso.LOGROS_COMPETICION_VER, modulo: 'Desempeño coaches', descripcion: 'Ver logros y títulos por temporada' },
  { codigo: Permiso.LOGROS_COMPETICION_GESTIONAR, modulo: 'Desempeño coaches', descripcion: 'Registrar y editar logros deportivos' },
  { codigo: Permiso.USUARIOS_AGREGAR, modulo: 'Administración', descripcion: 'Agregar nuevos usuarios al sistema' },
  { codigo: Permiso.USUARIOS_GESTIONAR, modulo: 'Administración', descripcion: 'Ver, editar usuarios y asignar permisos' },
  { codigo: Permiso.CLAVES_GENERAR, modulo: 'Administración', descripcion: 'Generar contraseñas aleatorias seguras' },
  { codigo: Permiso.PAGOS_CANCELAR, modulo: 'Financiero', descripcion: 'Cancelar pagos y egresos con clave de autorización de un administrador' },
  { codigo: Permiso.CORREOS_VER, modulo: 'Correos', descripcion: 'Ver estado de configuración del servicio de correo' },
  { codigo: Permiso.CORREOS_ENVIAR, modulo: 'Correos', descripcion: 'Enviar correos y notas de pago por email' },
];

export const MODULOS_PERMISOS = [
  'Sedes',
  'Descuentos',
  'Grupos',
  'Jugadores',
  'Claves de ingreso',
  'Nómina coaches',
  'Claves de egreso',
  'Inputs',
  'Outputs',
  'Cursos de verano',
  'Horarios de entrenamiento',
  'Desempeño coaches',
  'Académico',
  'Financiero',
  'Dashboard',
  'Torneos',
  'Renta de canchas',
  'Administración',
  'Correos',
] as const;

const cursoVeranoVer: Permiso[] = [
  Permiso.CURSOS_VERANO_CURSOS_VER,
  Permiso.CURSOS_VERANO_INSCRIPCIONES_VER,
  Permiso.CURSOS_VERANO_MOVIMIENTOS_VER,
  Permiso.CURSOS_VERANO_PAGOS_VER,
  Permiso.CURSOS_VERANO_INPUTS_VER,
  Permiso.CURSOS_VERANO_OUTPUTS_VER,
  Permiso.CURSOS_VERANO_DESCUENTOS_VER,
  Permiso.CURSOS_VERANO_REPORTES_VER,
];

const cursoVeranoGestion: Permiso[] = [
  Permiso.CURSOS_VERANO_CURSOS_CREAR,
  Permiso.CURSOS_VERANO_CURSOS_EDITAR,
  Permiso.CURSOS_VERANO_INSCRIPCIONES_GESTIONAR,
  Permiso.CURSOS_VERANO_INGRESOS_GESTIONAR,
  Permiso.CURSOS_VERANO_GASTOS_GESTIONAR,
  Permiso.CURSOS_VERANO_PAGOS_REGISTRAR,
  Permiso.CURSOS_VERANO_INPUTS_GESTIONAR,
  Permiso.CURSOS_VERANO_OUTPUTS_GESTIONAR,
  Permiso.CURSOS_VERANO_DESCUENTOS_CONFIGURAR,
];

const cursoVeranoCompleto: Permiso[] = [...cursoVeranoVer, ...cursoVeranoGestion];

const IMPLICACIONES_PERMISOS: Partial<Record<Permiso, Permiso[]>> = {
  [Permiso.ALUMNOS_GESTIONAR]: [
    Permiso.ALUMNOS_VER,
    Permiso.JUGADORES_GESTIONAR,
    Permiso.JUGADORES_VER,
  ],
  [Permiso.JUGADORES_GESTIONAR]: [
    Permiso.JUGADORES_VER,
    Permiso.ALUMNOS_GESTIONAR,
    Permiso.ALUMNOS_VER,
  ],
  [Permiso.TORNEOS_GESTIONAR]: [Permiso.TORNEOS_VER],
  [Permiso.RENTA_CANCHAS_GESTIONAR]: [Permiso.RENTA_CANCHAS_VER],
  [Permiso.CORREOS_ENVIAR]: [Permiso.CORREOS_VER],
  [Permiso.CURSOS_VERANO_VER]: [...cursoVeranoVer],
  [Permiso.CURSOS_VERANO_GESTIONAR]: [...cursoVeranoCompleto],
  [Permiso.CURSOS_VERANO_CURSOS_CREAR]: [Permiso.CURSOS_VERANO_CURSOS_VER],
  [Permiso.CURSOS_VERANO_CURSOS_EDITAR]: [Permiso.CURSOS_VERANO_CURSOS_VER],
  [Permiso.CURSOS_VERANO_INSCRIPCIONES_GESTIONAR]: [Permiso.CURSOS_VERANO_INSCRIPCIONES_VER],
  [Permiso.CURSOS_VERANO_INGRESOS_GESTIONAR]: [Permiso.CURSOS_VERANO_MOVIMIENTOS_VER],
  [Permiso.CURSOS_VERANO_GASTOS_GESTIONAR]: [Permiso.CURSOS_VERANO_MOVIMIENTOS_VER],
  [Permiso.CURSOS_VERANO_PAGOS_REGISTRAR]: [Permiso.CURSOS_VERANO_PAGOS_VER],
  [Permiso.CURSOS_VERANO_INPUTS_GESTIONAR]: [Permiso.CURSOS_VERANO_INPUTS_VER],
  [Permiso.CURSOS_VERANO_OUTPUTS_GESTIONAR]: [Permiso.CURSOS_VERANO_OUTPUTS_VER],
  [Permiso.CURSOS_VERANO_DESCUENTOS_CONFIGURAR]: [Permiso.CURSOS_VERANO_DESCUENTOS_VER],
  [Permiso.NOMINA_COACHES_CONFIGURAR]: [Permiso.NOMINA_COACHES_VER],
};

export function expandirPermisosImplicitos(permisos: Permiso[]): Set<Permiso> {
  const result = new Set<Permiso>(permisos);
  let changed = true;
  while (changed) {
    changed = false;
    for (const permiso of [...result]) {
      for (const implicito of IMPLICACIONES_PERMISOS[permiso] ?? []) {
        if (!result.has(implicito)) {
          result.add(implicito);
          changed = true;
        }
      }
    }
  }
  return result;
}

const acadBasico: Permiso[] = [
  Permiso.ALUMNOS_VER,
  Permiso.ADEUDOS_VER,
  Permiso.GRUPOS_VER,
  Permiso.ASISTENCIA_VER,
  Permiso.ASISTENCIA_CHEQUEO_VER,
  Permiso.JUGADORES_VER,
  Permiso.SEDES_VER,
  ...cursoVeranoVer,
  Permiso.HORARIOS_ENTRENAMIENTO_VER,
];

const acadCompleto: Permiso[] = [
  ...acadBasico,
  Permiso.ALUMNOS_GESTIONAR,
  Permiso.ALUMNOS_IMPORTAR,
  Permiso.ADEUDOS_JUSTIFICAR,
  Permiso.GRUPOS_GESTIONAR,
  Permiso.ASISTENCIA_GESTIONAR,
  Permiso.ASISTENCIA_CHEQUEO_GESTIONAR,
  Permiso.JUGADORES_GESTIONAR,
  ...cursoVeranoCompleto,
  Permiso.HORARIOS_ENTRENAMIENTO_GESTIONAR,
];

const finBasico: Permiso[] = [
  Permiso.MOVIMIENTOS_VER,
  Permiso.MOVIMIENTOS_REGISTRAR,
  Permiso.PAGOS_CANCELAR,
  Permiso.CLAVES_INGRESO_VER,
  Permiso.CLAVES_INGRESO_MONTOS_VER,
  Permiso.NOMINA_COACHES_VER,
  Permiso.CLAVES_EGRESO_VER,
  Permiso.DESCUENTOS_VER,
  Permiso.INPUTS_VER,
  Permiso.OUTPUTS_VER,
  Permiso.CAJA_VER,
];

const finAvanzado: Permiso[] = [
  ...finBasico,
  Permiso.CLAVES_INGRESO_MONTOS_CONFIGURAR,
  Permiso.NOMINA_COACHES_CONFIGURAR,
  Permiso.DESCUENTOS_CONFIGURAR,
  Permiso.INPUTS_GESTIONAR,
  Permiso.OUTPUTS_GESTIONAR,
  Permiso.EGRESOS_CORPORATIVOS,
];

const dashboardCompleto: Permiso[] = [
  Permiso.DASHBOARD_AUDITORIA,
  Permiso.DASHBOARD_VENTAS,
  Permiso.CAJA_VER,
];

const torneosCompleto: Permiso[] = [Permiso.TORNEOS_VER, Permiso.TORNEOS_GESTIONAR];
const rentaCanchasCompleto: Permiso[] = [
  Permiso.RENTA_CANCHAS_VER,
  Permiso.RENTA_CANCHAS_GESTIONAR,
];

export const PERMISOS_POR_ROL: Record<Rol, Permiso[]> = {
  [Rol.ADMIN]: [...TODOS_LOS_PERMISOS],
  [Rol.CONTADOR]: [
    ...finBasico,
    ...dashboardCompleto,
    Permiso.EGRESOS_CORPORATIVOS,
    Permiso.TORNEOS_VER,
    Permiso.RENTA_CANCHAS_VER,
    Permiso.CORREOS_ENVIAR,
    Permiso.ASISTENCIA_CHEQUEO_VER,
    Permiso.SEDES_VER,
    Permiso.GRUPOS_VER,
    Permiso.JUGADORES_VER,
    Permiso.ALUMNOS_VER,
    Permiso.ADEUDOS_VER,
    ...cursoVeranoVer,
    Permiso.HORARIOS_ENTRENAMIENTO_VER,
    Permiso.TEMPORADAS_VER,
    Permiso.DESEMPENO_COACHES_VER,
    Permiso.LOGROS_COMPETICION_VER,
  ],
  [Rol.COORDINADOR]: [
    ...acadCompleto,
    ...finBasico,
    Permiso.CLAVES_GENERAR,
    Permiso.CLAVES_INGRESO_GESTIONAR,
    Permiso.CLAVES_INGRESO_MONTOS_CONFIGURAR,
    Permiso.NOMINA_COACHES_CONFIGURAR,
    Permiso.DESCUENTOS_CONFIGURAR,
    Permiso.INPUTS_GESTIONAR,
    Permiso.OUTPUTS_GESTIONAR,
    Permiso.HORARIOS_ENTRENAMIENTO_GESTIONAR,
    Permiso.TORNEOS_VER,
    Permiso.TORNEOS_GESTIONAR,
    ...rentaCanchasCompleto,
    Permiso.TEMPORADAS_GESTIONAR,
    Permiso.DESEMPENO_COACHES_VER,
    Permiso.LOGROS_COMPETICION_GESTIONAR,
    Permiso.CORREOS_ENVIAR,
  ],
  [Rol.ENTRENADOR]: [
    ...acadBasico,
    Permiso.ALUMNOS_GESTIONAR,
    Permiso.GRUPOS_GESTIONAR,
    Permiso.ASISTENCIA_GESTIONAR,
    Permiso.JUGADORES_GESTIONAR,
    Permiso.HORARIOS_ENTRENAMIENTO_VER,
  ],
  [Rol.CAJERO]: [
    Permiso.ALUMNOS_VER,
    Permiso.ALUMNOS_GESTIONAR,
    Permiso.ADEUDOS_VER,
    Permiso.SEDES_VER,
    Permiso.GRUPOS_VER,
    Permiso.JUGADORES_VER,
    Permiso.JUGADORES_GESTIONAR,
    ...cursoVeranoCompleto,
    ...torneosCompleto,
    ...rentaCanchasCompleto,
    Permiso.HORARIOS_ENTRENAMIENTO_GESTIONAR,
    ...finBasico,
    Permiso.CORREOS_ENVIAR,
  ],
  [Rol.GERENTE_ZONA]: [
    ...acadCompleto,
    ...finAvanzado,
    ...dashboardCompleto,
    ...torneosCompleto,
    ...rentaCanchasCompleto,
    Permiso.TEMPORADAS_GESTIONAR,
    Permiso.DESEMPENO_COACHES_VER,
    Permiso.LOGROS_COMPETICION_GESTIONAR,
    Permiso.SEDES_VER,
    Permiso.CORREOS_ENVIAR,
  ],
};

export function esPermisoValido(codigo: string): codigo is Permiso {
  return TODOS_LOS_PERMISOS.includes(codigo as Permiso);
}

export function permisosPorDefectoRol(rol: Rol): Permiso[] {
  return [...PERMISOS_POR_ROL[rol]];
}

export function tieneAlgunPermiso(permisos: Permiso[], codigos: Permiso[]): boolean {
  const expandidos = expandirPermisosImplicitos(permisos);
  return codigos.some((c) => expandidos.has(c));
}

export function filtrarCatalogoPermisos(modulo?: string): PermisoCatalogoItem[] {
  if (!modulo) return PERMISO_CATALOGO;
  const normalizado = modulo.trim().toLowerCase();
  return PERMISO_CATALOGO.filter((item) => item.modulo.toLowerCase() === normalizado);
}

export function catalogoPermisosAgrupado(modulo?: string) {
  const items = filtrarCatalogoPermisos(modulo);
  const agrupado = new Map<string, PermisoCatalogoItem[]>();

  for (const item of items) {
    const lista = agrupado.get(item.modulo) ?? [];
    lista.push(item);
    agrupado.set(item.modulo, lista);
  }

  return [...agrupado.entries()].map(([nombre, permisos]) => ({
    modulo: nombre,
    permisos,
  }));
}
