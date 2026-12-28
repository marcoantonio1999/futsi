/** Niveles visuales para el dashboard del dueño */
export const NIVELES_ALERTA = ['rojo', 'amarillo', 'verde'] as const;
export type NivelAlerta = (typeof NIVELES_ALERTA)[number];

/** Tipos de alerta del cruce asistencia vs pagos */
export const TIPOS_ALERTA = [
  'ASISTIO_SIN_PAGO',
  'DEUDOR_CON_ASISTENCIA',
  'AL_CORRIENTE',
] as const;
export type TipoAlerta = (typeof TIPOS_ALERTA)[number];

export const NIVEL_POR_TIPO: Record<TipoAlerta, NivelAlerta> = {
  ASISTIO_SIN_PAGO: 'rojo',
  DEUDOR_CON_ASISTENCIA: 'amarillo',
  AL_CORRIENTE: 'verde',
};

export const MENSAJES_ALERTA: Record<TipoAlerta, string> = {
  ASISTIO_SIN_PAGO: 'Asistió en el periodo y no ha pagado la mensualidad',
  DEUDOR_CON_ASISTENCIA: 'Asistió sin pago pero figura como al corriente (inconsistencia)',
  AL_CORRIENTE: 'Asistió y tiene mensualidad registrada en el periodo',
};
