import type { OrigenNotaPago } from '@prisma/client';

type ContraparteNota = {
  contraparteNombre?: string | null;
  beneficiarioNombre?: string | null;
  pagadorNombre?: string | null;
  origen?: OrigenNotaPago | string | null;
  tipoComprobante?: 'PAGO' | 'EGRESO' | string | null;
};

/** Nombre a mostrar: contraparte → beneficiario → pagador. */
export function resolverNombreContraparteNota(nota: ContraparteNota): string {
  return (
    nota.contraparteNombre?.trim() ||
    nota.beneficiarioNombre?.trim() ||
    nota.pagadorNombre?.trim() ||
    ''
  );
}

export function etiquetaContraparteNota(esEgreso: boolean): 'Beneficiario' | 'Pagador' {
  return esEgreso ? 'Beneficiario' : 'Pagador';
}

/**
 * En academia/CV el coach va en el concepto del egreso, no como beneficiario.
 * Solo muestra contraparte si hay nombre y no es ese caso.
 */
export function debeMostrarContraparteNota(nota: ContraparteNota): boolean {
  const nombre = resolverNombreContraparteNota(nota);
  if (!nombre) return false;
  const esEgreso = nota.tipoComprobante === 'EGRESO';
  const origenAcademiaCv = nota.origen === 'ACADEMIA' || nota.origen === 'CURSO_VERANO';
  if (esEgreso && origenAcademiaCv) return false;
  return true;
}

export function tituloComprobanteNota(esEgreso: boolean, estilo: 'pdf' | 'email' = 'pdf'): string {
  if (estilo === 'email') return esEgreso ? 'Nota de egreso' : 'Nota de pago';
  return esEgreso ? 'NOTA DE EGRESO' : 'NOTA DE PAGO';
}
