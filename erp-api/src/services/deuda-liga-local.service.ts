/**
 * Deuda por defecto «Liga Local» (clave LIG) para alumnos inscritos de academia.
 */

import db from '../config/database.js';
import { money } from '../utils/money.js';
import { resolverClaveIngresoPorCodigo } from '../utils/claveIngresoLookup.js';
import { normalizarFechaPagoRegistro } from '../utils/zona-horaria.js';
import { crearDeudaPendienteEnTx } from './grupo-cobro.service.js';
import { sincronizarEstatusAdeudoAlumno } from './adeudos-sync.service.js';

export const CONCEPTO_LIGA_LOCAL = 'Liga Local';
export const CLAVE_LIGA_LOCAL = 'LIG';

const ESTADOS_LIGA_VIGENTE = ['PENDIENTE', 'ABIERTO', 'CUBIERTO'] as const;
const ESTADOS_LIGA_CANCELABLES = ['PENDIENTE', 'ABIERTO'] as const;

async function obtenerMontoLigaLocalSede(sedeId: string): Promise<number> {
  const clave = await resolverClaveIngresoPorCodigo(CLAVE_LIGA_LOCAL, sedeId);
  if (!clave?.activo) return 0;

  const monto = await db.montoClaveIngreso.findUnique({
    where: {
      sedeId_claveIngresoId: {
        sedeId,
        claveIngresoId: clave.id,
      },
    },
    select: { monto: true },
  });
  return money(Number(monto?.monto ?? 0));
}

async function alumnoTieneLigaVigente(alumnoId: string): Promise<boolean> {
  const existente = await db.grupoCobro.findFirst({
    where: {
      origen: 'ACADEMIA',
      alumnoId,
      conceptoTexto: { equals: CONCEPTO_LIGA_LOCAL, mode: 'insensitive' },
      estado: { in: [...ESTADOS_LIGA_VIGENTE] },
    },
    select: { id: true },
  });
  return Boolean(existente);
}

function esConceptoLigaLocalTexto(label: string | null | undefined): boolean {
  const t = (label ?? '').trim().toLowerCase();
  return t === 'liga local' || t === 'liga' || t.startsWith('liga ');
}

/**
 * Cancela deudas Liga Local sin cobro aplicado (PENDIENTE/ABIERTO con montoPagado 0).
 * No toca CUBIERTO ni abonos ya registrados.
 */
export async function cancelarDeudasLigaLocalSinPago(alumnoId: string): Promise<number> {
  if (!alumnoId?.trim()) return 0;
  const candidatas = await db.grupoCobro.findMany({
    where: {
      origen: 'ACADEMIA',
      alumnoId,
      estado: { in: [...ESTADOS_LIGA_CANCELABLES] },
      montoPagado: 0,
      pagosAcademia: { none: {} },
    },
    select: { id: true, conceptoTexto: true },
  });
  const ids = candidatas
    .filter((c) => esConceptoLigaLocalTexto(c.conceptoTexto))
    .map((c) => c.id);
  if (ids.length === 0) return 0;
  const result = await db.grupoCobro.updateMany({
    where: { id: { in: ids } },
    data: { estado: 'CANCELADO' },
  });
  return result.count;
}

/**
 * Crea deuda PENDIENTE de Liga Local si el alumno inscrito aún no la tiene
 * (pendiente, abierta o ya cubierta) y no está perdonado. Devuelve true si se creó.
 */
export async function asegurarDeudaLigaLocalAlumno(
  alumnoId: string,
  registradoPor: string
): Promise<boolean> {
  if (!alumnoId?.trim() || !registradoPor?.trim()) return false;

  const alumno = await db.alumno.findUnique({
    where: { id: alumnoId },
    select: {
      id: true,
      activo: true,
      esPrueba: true,
      estatusInscripcion: true,
      ligaLocalPerdonada: true,
      grupo: { select: { sedeId: true, activo: true } },
    },
  });
  if (!alumno?.activo || alumno.esPrueba) return false;
  if (alumno.estatusInscripcion === 'NA') return false;
  if (alumno.ligaLocalPerdonada) return false;
  if (!alumno.grupo.activo) return false;

  if (await alumnoTieneLigaVigente(alumno.id)) return false;

  const sedeId = alumno.grupo.sedeId;
  const monto = await obtenerMontoLigaLocalSede(sedeId);
  if (monto <= 0) return false;

  const fecha = normalizarFechaPagoRegistro(new Date());
  await db.$transaction(async (tx) => {
    await crearDeudaPendienteEnTx(tx, {
      origen: 'ACADEMIA',
      sedeId,
      alumnoId: alumno.id,
      conceptoAcademia: 'OTRO',
      conceptoTexto: CONCEPTO_LIGA_LOCAL,
      montoBruto: monto,
      montoDescuento: 0,
      motivoDescuento: null,
      tipoDescuentoId: null,
      montoNeto: monto,
      registradoPor,
      fecha,
    });
  });

  await sincronizarEstatusAdeudoAlumno(alumno.id);
  return true;
}

/**
 * Aplica el switch de perdón de Liga Local:
 * - perdonada=true → cancela deudas sin pago y no vuelve a generarlas
 * - perdonada=false → asegura la deuda si aplica
 */
export async function aplicarPerdonLigaLocalAlumno(
  alumnoId: string,
  perdonada: boolean,
  registradoPor: string
): Promise<void> {
  if (!alumnoId?.trim() || !registradoPor?.trim()) return;

  await db.alumno.update({
    where: { id: alumnoId },
    data: { ligaLocalPerdonada: perdonada },
  });

  if (perdonada) {
    await cancelarDeudasLigaLocalSinPago(alumnoId);
    await sincronizarEstatusAdeudoAlumno(alumnoId);
    return;
  }

  await asegurarDeudaLigaLocalAlumno(alumnoId, registradoPor);
}

export type BackfillLigaLocalResultado = {
  inscritos: number;
  creadas: number;
  omitidasConLiga: number;
  omitidasPerdonadas: number;
  omitidasSinMonto: number;
  porSede: Record<string, { creadas: number; omitidasSinMonto: number }>;
};

/** Asigna Liga Local a todos los inscritos activos que aún no la tienen (y no están perdonados). */
export async function backfillDeudaLigaLocalInscritos(
  registradoPor: string
): Promise<BackfillLigaLocalResultado> {
  const alumnos = await db.alumno.findMany({
    where: {
      activo: true,
      esPrueba: false,
      estatusInscripcion: 'INSCRITO',
      ligaLocalPerdonada: false,
      grupo: { activo: true },
    },
    select: {
      id: true,
      grupo: { select: { sedeId: true, sede: { select: { nombre: true } } } },
    },
    orderBy: { createdAt: 'asc' },
  });

  const resultado: BackfillLigaLocalResultado = {
    inscritos: alumnos.length,
    creadas: 0,
    omitidasConLiga: 0,
    omitidasPerdonadas: 0,
    omitidasSinMonto: 0,
    porSede: {},
  };

  const montoPorSede = new Map<string, number>();

  for (const alumno of alumnos) {
    const sedeId = alumno.grupo.sedeId;
    const sedeNombre = alumno.grupo.sede.nombre;
    if (!resultado.porSede[sedeNombre]) {
      resultado.porSede[sedeNombre] = { creadas: 0, omitidasSinMonto: 0 };
    }

    if (await alumnoTieneLigaVigente(alumno.id)) {
      resultado.omitidasConLiga += 1;
      continue;
    }

    let monto = montoPorSede.get(sedeId);
    if (monto === undefined) {
      monto = await obtenerMontoLigaLocalSede(sedeId);
      montoPorSede.set(sedeId, monto);
    }
    if (monto <= 0) {
      resultado.omitidasSinMonto += 1;
      resultado.porSede[sedeNombre]!.omitidasSinMonto += 1;
      continue;
    }

    const fecha = normalizarFechaPagoRegistro(new Date());
    await db.$transaction(async (tx) => {
      await crearDeudaPendienteEnTx(tx, {
        origen: 'ACADEMIA',
        sedeId,
        alumnoId: alumno.id,
        conceptoAcademia: 'OTRO',
        conceptoTexto: CONCEPTO_LIGA_LOCAL,
        montoBruto: monto,
        montoDescuento: 0,
        motivoDescuento: null,
        tipoDescuentoId: null,
        montoNeto: monto,
        registradoPor,
        fecha,
      });
    });
    await sincronizarEstatusAdeudoAlumno(alumno.id);
    resultado.creadas += 1;
    resultado.porSede[sedeNombre]!.creadas += 1;
  }

  return resultado;
}
