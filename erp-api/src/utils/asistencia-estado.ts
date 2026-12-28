export const estadosAsistenciaFrontend = ['presente', 'falta'] as const;
export type EstadoAsistenciaFrontend = (typeof estadosAsistenciaFrontend)[number];

export function estadoToAsistio(estado: string): boolean {
  return estado.toLowerCase() === 'presente';
}

export function asistioToEstado(asistio: boolean): EstadoAsistenciaFrontend {
  return asistio ? 'presente' : 'falta';
}
