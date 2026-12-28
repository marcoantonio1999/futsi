import { AccionCatalogo, EntidadCatalogo } from '@prisma/client';
import db from '../config/database.js';
import {
  ajusteMesesPorBaja,
  type AjusteBajaAdeudo,
  type EventoEstadoAlumno,
} from '../utils/ajuste-baja-adeudo.js';

type AlumnoBaja = {
  id: string;
  activo: boolean;
  fechaDesactivacion: Date | null;
};

async function eventosPorAlumno(ids: string[]): Promise<Map<string, EventoEstadoAlumno[]>> {
  const mapa = new Map<string, EventoEstadoAlumno[]>();
  if (ids.length === 0) return mapa;
  const filas = await db.registroBajaCatalogo.findMany({
    where: {
      entidad: EntidadCatalogo.ALUMNO,
      entidadId: { in: ids },
      accion: { in: [AccionCatalogo.BAJA, AccionCatalogo.ACTIVACION] },
    },
    select: { entidadId: true, accion: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const fila of filas) {
    const lista = mapa.get(fila.entidadId) ?? [];
    lista.push({ accion: fila.accion, createdAt: fila.createdAt });
    mapa.set(fila.entidadId, lista);
  }
  return mapa;
}

export async function resolverAjusteBajaPorAlumnos(
  alumnos: AlumnoBaja[],
  mesHastaRef: string
): Promise<Map<string, AjusteBajaAdeudo>> {
  const eventos = await eventosPorAlumno(alumnos.map((a) => a.id));
  const mapa = new Map<string, AjusteBajaAdeudo>();
  for (const alumno of alumnos) {
    mapa.set(
      alumno.id,
      ajusteMesesPorBaja({
        activo: alumno.activo,
        fechaDesactivacion: alumno.fechaDesactivacion,
        eventos: eventos.get(alumno.id) ?? [],
        mesHastaRef,
      })
    );
  }
  return mapa;
}

export function aplicarAjusteMesHasta(mesHasta: string, mesDesde: string, ajuste: AjusteBajaAdeudo) {
  let hasta = ajuste.mesHasta < mesHasta ? ajuste.mesHasta : mesHasta;
  if (hasta < mesDesde) hasta = mesDesde;
  return { mesHasta: hasta, mesesSinCargo: ajuste.mesesSinCargo };
}
