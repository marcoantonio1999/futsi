/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type AccionCatalogoHistorial = 'BAJA' | 'ELIMINACION' | 'ACTIVACION';

export type RegistroBajaCatalogo = {
  accion: AccionCatalogoHistorial;
  nombreUsuario: string;
  creadoEn: string;
  nombre?: string;
  comentarios?: string | null;
};

/** Entrada del historial de activación / desactivación de un jugador. */
export type HistorialActivoJugador = RegistroBajaCatalogo & {
  id: string;
  nombre: string;
};

/** Mes de adeudo guardado al dar de baja. `estadoActual` es el adeudo vigente. */
export type MesDeudaBaja = {
  mes: string;
  mesLabel: string;
  montoExigible: number;
  montoPagado: number;
  montoAdeudado: number;
  estado: string;
  estadoActual?: string;
  montoExigibleActual?: number;
};

/** Deuda registrada al dar de baja. Continúa al reactivar al alumno. */
export type HistorialDeudaBaja = {
  id: string;
  alumnoId: string;
  sedeId: string;
  alumno: string;
  grupo: string;
  activo: boolean;
  motivo: string;
  totalAdeudo: number;
  meses: MesDeudaBaja[];
  registradoPor: string;
  createdAt: string;
  reactivadoEn: string | null;
  deudaContinua: boolean;
};

export type Role =
  | 'entrenador'
  | 'coordinador'
  | 'administrador'
  | 'cajero'
  | 'contador'
  | 'gerente_zona'
  /** Portal de padres / tutores (clientes). */
  | 'padre';

export type AppView =
  | 'login'
  | 'attendance'
  | 'pagos'
  | 'precargas'
  | 'egresos'
  | 'corporativo'
  | 'auditoria'
  | 'ventas'
  | 'ventas-curso-verano'
  | 'montos-ingreso'
  | 'nomina-coaches'
  | 'admin-usuarios'
  | 'lista-revision'
  | 'gerencia-catalogos'
  | 'corte-caja-diario'
  | 'claves-cancelacion-pagos'
  | 'desempeno-coaches'
  | 'temporadas-academia'
  | 'perfil'
  | 'pagos-por-verificar';

export type TipoAlertaAuditoria =
  | 'asistio_sin_pago'
  | 'pago_sin_asistencia'
  | 'al_corriente'
  | 'sin_actividad';

export interface FilaAuditoria {
  jugadorId: string;
  jugadorNombre: string;
  numero: number;
  grupoId: string;
  grupoNombre: string;
  sedeId: string;
  sedeNombre: string;
  asistenciasMes: number;
  ultimaAsistencia?: string;
  pagosMes: number;
  montoPagadoMes: number;
  tipoAlerta: TipoAlertaAuditoria;
}

export interface ResumenAuditoria {
  mes: string;
  totalAlumnos: number;
  alertasRojas: number;
  alertasAmarillas: number;
  alCorriente: number;
  porcentajeCumplimiento: number;
}

export interface InformeAuditoria {
  filas: FilaAuditoria[];
  resumen: ResumenAuditoria;
}

export interface User {
  id: string;
  nombre: string;
  email: string;
  rol: Role;
  sedeId?: string;
  /** Permisos efectivos devueltos por el API al iniciar sesión. */
  permisos?: string[];
  /** Solo superusuario puede resetear y ver contraseñas temporales. */
  esSuperUsuario?: boolean;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Sede {
  id: string;
  nombre: string;
  ciudad: string;
  direccion: string;
  /** false cuando la sede está inactiva en el backend */
  activo?: boolean;
  fechaActivacion?: string | null;
  fechaDesactivacion?: string | null;
  /** Quién inactivó la sede, si aplica. */
  bajaRegistro?: RegistroBajaCatalogo | null;
  /** Tarifas del curso de verano (un curso por sede). */
  precioInscripcionCv?: number;
  precioSemanalCv?: number;
  precioDiarioCv?: number;
}

export interface Grupo {
  id: string;
  nombre: string;
  sedeId: string;
  categoria: string; // e.g., "Sub-10", "Sub-12", "Femenil"
  horario: string;
  /** false cuando el grupo está dado de baja en el backend */
  activo?: boolean;
  fechaActivacion?: string | null;
  fechaDesactivacion?: string | null;
  /** Quién inactivó el grupo, si aplica. */
  bajaRegistro?: RegistroBajaCatalogo | null;
}

/** Columna S/E de la hoja de registro: socio o externo. */
export type TipoMiembro = 'SOCIO' | 'EXTERNO';

/** Columna STATUS: estado de inscripción del alumno (NA = sin dato / no aplica). */
export type EstatusInscripcion = 'INSCRITO' | 'BAJA' | 'PERMISO' | 'NA';

/** Justificación operativa del mes (catálogo jugadores / habilita justificar pago). */
export type TipoJustificacionAlumno = 'NO_APLICA' | 'PERMISO' | 'LESION' | 'INGRESO_TARDIO';

export interface UltimaJustificacionPago {
  id?: string;
  mes: string;
  tipo: TipoJustificacionAlumno;
  comentarios: string;
  porcentajeDescuento?: number;
  monto?: number;
  justificadoPor?: string | null;
  justificadoEn?: string;
}

export interface Jugador {
  id: string;
  nombre: string;
  /** Apellido por separado (la API lo expone aparte de `nombre`). */
  apellido?: string;
  /** Número de lista (único entre categorías/grupos según API). */
  numero: number;
  /**
   * Número de cliente único generado por el API al alta (solo lectura).
   * Ver `JugadorConFoto.numeroCliente` en Swagger.
   */
  numeroCliente?: string | null;
  /** Número de usuario dentro de la sede. Lo asigna el API al alta. */
  numeroUsuario?: number | null;
  posicion: string; // e.g., "Portero", "Defensa", "Medio", "Delantero"
  grupoId: string;
  /** Estatus de mensualidad según el backend (AL_CORRIENTE, DEUDOR, etc.) */
  estatusPago?: string;
  /** Ruta o URL de foto del alumno (prefijar con host del API si es relativa). */
  fotoUrl?: string | null;
  /** Fecha de nacimiento (YYYY-MM-DD). */
  fechaNac?: string | null;
  tipoMiembro?: TipoMiembro | null;
  /** Nombre del padre o tutor 1. */
  padreTutor?: string | null;
  /** Teléfono del padre o tutor 1 (`telefono` en el API). */
  telefono?: string | null;
  /** Email del padre o tutor 1. */
  padreTutorEmail?: string | null;
  /** Nombre del padre o tutor 2. */
  padreTutor2?: string | null;
  padreTutor2Telefono?: string | null;
  padreTutor2Email?: string | null;
  /** Columna E/P de la hoja de registro. */
  clasificacionEP?: string | null;
  estatusInscripcion?: EstatusInscripcion | null;
  /** Justificación del mes: NO_APLICA (default), PERMISO o LESION. */
  justificacion?: TipoJustificacionAlumno | null;
  /** YYYY-MM de vigencia de la justificación. */
  justificacionVigenteMes?: string | null;
  /** El jugador quedó marcado como ingreso tardío. */
  ingresoTardio?: boolean;
  /** Si true, Liga Local está perdonada (no se cobra). */
  ligaLocalPerdonada?: boolean;
  /** Última justificación de pago registrada (comentarios / monto). */
  ultimaJustificacionPago?: UltimaJustificacionPago | null;
  /** True si es jugador de clase muestra (prueba) y aún no pertenece al grupo. */
  esPrueba?: boolean;
  /** Estado operativo del jugador (default true). */
  activo?: boolean;
  /** ISO de la última activación. */
  fechaActivacion?: string | null;
  /** ISO de la última desactivación. */
  fechaDesactivacion?: string | null;
  /** Quién inactivó o eliminó al jugador, si aplica. */
  bajaRegistro?: RegistroBajaCatalogo | null;
}

export type EstadoAsistencia = 'presente' | 'ausente' | 'retardo' | 'justificado';

export interface JugadorAsistencia {
  jugadorId: string;
  estado: EstadoAsistencia;
  notas?: string;
}

export interface RegistroAsistencia {
  id: string;
  grupoId: string;
  fecha: string; // YYYY-MM-DD
  creadoPor: string; // Nombre del usuario
  creadoEn: string; // ISO String
  jugadores: JugadorAsistencia[];
  bloqueado: boolean;
  bloqueadoPor?: string;
  bloqueadoEn?: string;
}

/** Ventana de edición del pase de lista según horario de entrenamiento (GET /asistencia). */
export interface VentanaEdicionAsistencia {
  enHorarioEntrenamiento: boolean;
  /** Puede editar registros (en horario y desbloqueado). */
  editable: boolean;
  puedeDesbloquear: boolean;
  usaHorarioGrupo: boolean;
  horarioDelDia: { horaInicio: string; horaFin: string } | null;
}

export interface AsistenciaConsulta {
  registro: RegistroAsistencia | null;
  ventana: VentanaEdicionAsistencia;
}

export type TipoMovimiento = 'pago' | 'descuento';

export interface MovimientoAlumno {
  id: string;
  jugadorId: string;
  grupoId: string;
  tipo: TipoMovimiento;
  concepto: string;
  monto: number;
  fecha: string; // YYYY-MM-DD
  notas?: string;
  registradoPor: string;
  responsable?: string;
  metodoPago?: MetodoPago;
  recibo?: string;
  creadoEn: string;
  /**
   * Mes de adeudo dirigido (YYYY-MM). Si se omite en mensualidad, el pago entra
   * a la bolsa. Otros conceptos (uniforme, inscripción) no afectan mensualidades.
   */
  mesAplicado?: string;
  /** Descuento embebido en el cobro (bono aplicado junto al efectivo). */
  montoDescuento?: number;
  motivoDescuento?: string;
  /** Id de nota individual (NP-/NE-). */
  notaPagoId?: string;
  /** Id de nota unificada persistida (NPU-/NEU-) si el pago fue multipago. */
  notaUnificadaId?: string;
  notaUnificadaFolio?: string;
}

/** Secciones del libro contable (hoja de control financiero). */
export type SeccionContable =
  | 'nomina'
  | 'gasto'
  | 'gasto_corporativo'
  | 'aportacion'
  | 'retiro_efectivo';

export type MetodoPago = 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA';

export interface RegistroFinanciero {
  id: string;
  sedeId: string;
  seccion: SeccionContable;
  fecha: string; // YYYY-MM-DD
  clave?: string;
  nombre?: string;
  concepto: string;
  conceptoPresetId?: string;
  monto: number;
  recibo?: string;
  responsable?: string;
  metodoPago?: MetodoPago;
  notas?: string;
  /**
   * Detalle libre para la nota de egreso (p. ej. semana pagada en nómina coaches).
   * Se envía al API como `conceptoDetalle`.
   */
  conceptoDetalle?: string;
  registradoPor: string;
  creadoEn: string;
  /**
   * Módulo del egreso/ingreso operativo.
   * Separa academia, torneos y curso de verano aunque compartan claves.
   */
  origen?: 'ACADEMIA' | 'CURSO_VERANO' | 'TORNEO' | 'RENTA_CANCHA';
  /** Id de nota de comprobante (pago o egreso) para PDF. */
  notaPagoId?: string;
  /** Nota unificada persistida (multipago/egreso múltiple). */
  notaUnificadaId?: string;
  notaUnificadaFolio?: string;
}

export type PagosTab =
  | 'ingresos'
  | 'historial'
  | 'caja'
  | 'deudores'
  | 'cancelaciones';

export type ModuloIngresos = 'academia' | 'torneos' | 'curso-verano' | 'renta-canchas';

export type ModuloEgresos = 'academia' | 'torneos' | 'curso-verano';

export type EgresosTab = 'registrar' | 'lista' | 'cancelaciones';

export type CorporativoTab = 'registrar' | 'listado';

export type TipoPagoTorneo = 'TORNEO_COMPLETO' | 'SEMANAL';

/** Categoría del catálogo GET /torneos/tipos (tipoPago solo aplica si categoria es TORNEO). */
export type CategoriaTipoTorneo = 'TORNEO' | 'SANCION' | 'PERMISO' | 'REGISTRO';

export type TipoResultadoBusquedaTorneo = 'equipo' | 'jugador';

export interface TorneoBusquedaResultado {
  id: string;
  tipo: TipoResultadoBusquedaTorneo;
  equipoId: string;
  jugadorMayorId?: string;
  etiqueta: string;
  nombreEquipo: string;
  nombreTorneo: string;
  nombreRepresentante?: string;
  jugadorNombre?: string;
}

export interface PagoTorneoRealizado {
  id: string;
  monto: number;
  /** Descuento embebido en el cobro (cubre adeudo junto con el efectivo). */
  montoDescuento?: number;
  fecha: string;
  metodoPago?: MetodoPago;
  concepto?: string;
  recibo?: string;
  notaPagoId?: string;
  notaUnificadaId?: string;
  notaUnificadaFolio?: string;
  /** Timestamp ISO del registro (hora del pago). */
  createdAt?: string;
}

export interface PartidoTorneoSemanal {
  id: string;
  fecha: string;
  rival: string;
  monto: number;
}

export interface ResumenFinancieroTorneoCompleto {
  tipoPago: 'TORNEO_COMPLETO';
  montoTotalAPagar: number;
  pagosRealizados: PagoTorneoRealizado[];
  montoPagado: number;
  montoDescuentos?: number;
  montoAdeudado: number;
  /** Referencia de cuota (total pactado) para anticipo/bono. */
  montoCuota?: number;
  saldoAFavor?: number;
}

export interface SemanaTorneoAdeudo {
  numero: number;
  fechaInicio: string;
  fechaFin: string;
  esperado: number;
  pagado: number;
  falta: number;
  cubierto: boolean;
  adelantado: boolean;
  etiqueta: string;
}

export interface AdelantoSemanaTorneo {
  numero: number;
  etiqueta: string;
  monto: number;
  fechaInicio: string;
  fechaFin: string;
  completo: boolean;
}

export interface ResumenFinancieroTorneoSemanal {
  tipoPago: 'SEMANAL';
  /** Adeudo basado en enfrentamientos programados (default) o semanas calendario. */
  modoAdeudo?: 'PARTIDOS' | 'SEMANAS';
  montoPartidosHastaLaFecha: number;
  partidos: PartidoTorneoSemanal[];
  pagosRealizados: PagoTorneoRealizado[];
  montoPagado: number;
  montoDescuentos?: number;
  montoAdeudado: number;
  /** Monto por semana / partido. */
  montoCuota?: number;
  /** Suma de adelantos a partidos futuros. */
  saldoAFavor?: number;
  semanaActual?: number;
  adeudoSemanaActual?: number;
  anclaSemana?: string;
  semanas?: SemanaTorneoAdeudo[];
  adelantos?: AdelantoSemanaTorneo[];
}

export type ResumenFinancieroTorneo =
  | ResumenFinancieroTorneoCompleto
  | ResumenFinancieroTorneoSemanal;

export interface JugadorTorneoMayor {
  id: string;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  numeroCamiseta?: number;
}

export interface HojaEquipoTorneo {
  equipoId: string;
  nombreEquipo: string;
  nombreRepresentante: string;
  representanteTelefono?: string | null;
  representanteEmail?: string | null;
  torneo: {
    id: string;
    nombre: string;
    tipoPago: TipoPagoTorneo;
    /** YYYY-MM-DD; usada para detectar alta tardía en torneo completo. */
    fechaInicio?: string | null;
    montoPartido?: number | null;
    montoInscripcion?: number | null;
  };
  resumenFinanciero: ResumenFinancieroTorneo;
  jugadores: JugadorTorneoMayor[];
}

/** Fila del libro unificado de ingresos (alumno + operativo). */
export interface FilaIngresoUnificado {
  id: string;
  origen: 'alumno' | 'operativo';
  fecha: string;
  clave?: string;
  concepto: string;
  nombre?: string;
  monto: number;
  esDescuento: boolean;
  responsable?: string;
  metodoPago?: MetodoPago;
  registradoPor: string;
  /** Folio de nota / recibo (NP-, NPU-, etc.). */
  folio?: string;
  /** Timestamp ISO del registro (para hora). */
  creadoEn?: string;
}

export interface ApiLog {
  id: string;
  timestamp: string;
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  endpoint: string;
  payload?: any;
  respuesta?: any;
  exitoso: boolean;
  modoMock: boolean;
}

/** Bloque de estimación por sede (matriz cuadrar efectivo). */
export interface BloqueEstimacion {
  alumnos?: number;
  equipos?: number;
  ticketPromedio: number;
  ventaEsperadaCorte: number;
  ventaEsperadaMes: number;
}

export interface ReporteClaveVentas {
  clave: string;
  label: string;
  reportado: number;
}

export interface VentasPorMetodo {
  estimado: { efectivo: number; transferencia: number; tarjeta: number; total: number };
  reportado: { efectivo: number; transferencia: number; tarjeta: number; total: number };
  diferencia: { efectivo: number; transferencia: number; tarjeta: number; total: number };
  cumplimiento: number | null;
}

export interface LineaGastoEsperadoReportado {
  esperado: number;
  reportado: number;
  diferencia: number;
}

/** Gastos esperados (fórmulas/presupuesto) vs reportados (movimientos). */
export interface GastosEsperadosReportados {
  coachesEsperados: number;
  horasEstimadasCoach: number;
  pagoHoraCoach: number;
  nominaCoaches: LineaGastoEsperadoReportado;
  administrativosEsperados: number;
  nominaAdmin: LineaGastoEsperadoReportado;
  mantenimiento: LineaGastoEsperadoReportado;
  publicidad: LineaGastoEsperadoReportado;
  nominaCorporativo: LineaGastoEsperadoReportado;
  gastosCorporativos: LineaGastoEsperadoReportado;
  arbitros: LineaGastoEsperadoReportado;
  rentas: LineaGastoEsperadoReportado;
  total: LineaGastoEsperadoReportado;
}

export interface UtilidadEstimada {
  ventasEsperadas: number;
  ventasReportadas: number;
  nominaCoaches: number;
  nominaAdmin: number;
  arbitros: number;
  publicidad: number;
  corporativo: number;
  rentas: number;
  totalGastos: number;
  utilidadEsperada: number;
  utilidadReportada: number;
  /** Desglose esperado vs reportado con fórmulas de presupuesto. */
  gastosDetalle?: GastosEsperadosReportados;
  /** Montos por clave de egreso (para cálculo de reportados). */
  porClaveEgresos?: Record<string, number>;
}

export interface ColumnaEstimacionVentas {
  sedeId: string;
  sedeNombre: string;
  academica: BloqueEstimacion;
  torneosCompletos: BloqueEstimacion;
  torneosSemanales: BloqueEstimacion;
  otrosIngresos: BloqueEstimacion;
  ingresosPorClave: ReporteClaveVentas[];
  totalIngresosReportado: number;
  ventasPorMetodo: VentasPorMetodo;
  utilidad: UtilidadEstimada;
  egresosDirectos: {
    renta: number;
    arbitros: number;
    nomina: number;
    total: number;
  };
  totalEsperado: number;
  totalEsperadoCorte: number;
  diferenciaCorte: number;
}

export interface EstimacionVentasInforme {
  mes: string;
  fechaCorte: string;
  porcentajeMes: number;
  columnas: ColumnaEstimacionVentas[];
  totales: ColumnaEstimacionVentas;
}

/** Celda mensual del estado de resultados operativo (sin egresos corporativos). */
export interface CeldaResultadoOperativo {
  ingresos: number;
  egresos: number;
  resultado: number;
}

export interface FilaEstadoResultadosOperativo {
  sedeId: string;
  sedeNombre: string;
  porMes: Record<string, CeldaResultadoOperativo>;
}

export interface LineaDesgloseEstadoResultados {
  id: string;
  label: string;
  tipo: 'seccion' | 'detalle' | 'subtotal' | 'total' | 'porcentaje';
  porMes: Record<string, number>;
  acumulado: number;
}

export interface DesgloseEstadoResultadosSede {
  sedeId: string;
  sedeNombre: string;
  lineas: LineaDesgloseEstadoResultados[];
}

export interface EstadoResultadosOperativoInforme {
  mesDesde: string;
  mesHasta: string;
  meses: string[];
  filas: FilaEstadoResultadosOperativo[];
  totales: FilaEstadoResultadosOperativo;
  desglose: DesgloseEstadoResultadosSede[];
}
