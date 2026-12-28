/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Utilidad para exportar datos tabulares a un archivo Excel (.xlsx) desde el navegador.
 */

import * as XLSX from 'xlsx';

type Celda = string | number | null | undefined;

export interface ExportarExcelBloque {
  /** Título opcional del bloque (fila completa). */
  titulo?: string;
  /** Encabezados de columna del bloque. */
  encabezados?: string[];
  /** Filas de datos. */
  filas?: Array<Celda[]>;
  /** Filas tras los datos del bloque (p. ej. subtotales). */
  lineasFinales?: Array<Celda[]>;
}

export interface ExportarExcelOpciones {
  /** Nombre del archivo (sin extensión). */
  nombreArchivo: string;
  /** Nombre de la hoja. */
  nombreHoja?: string;
  /** Encabezados de columna. */
  encabezados: string[];
  /** Filas de datos (cada fila es un arreglo de celdas). */
  filas: Array<Celda[]>;
  /** Filas mostradas antes de los encabezados (p. ej. filtros aplicados). */
  lineasPrevias?: Array<Celda[]>;
  /** Filas mostradas después de los datos (p. ej. totales). */
  lineasFinales?: Array<Celda[]>;
  /** Bloques adicionales debajo del cuerpo principal (p. ej. Cancelaciones). */
  bloquesExtra?: ExportarExcelBloque[];
}

/**
 * Genera y descarga un archivo .xlsx con los encabezados y filas indicados.
 */
export function exportarExcel({
  nombreArchivo,
  nombreHoja = 'Hoja1',
  encabezados,
  filas,
  lineasPrevias = [],
  lineasFinales = [],
  bloquesExtra = [],
}: ExportarExcelOpciones): void {
  const aoa: Array<Celda[]> = [];
  if (lineasPrevias.length > 0) {
    aoa.push(...lineasPrevias, []);
  }
  aoa.push(encabezados, ...filas);
  if (lineasFinales.length > 0) {
    aoa.push([], ...lineasFinales);
  }
  for (const bloque of bloquesExtra) {
    aoa.push([]);
    if (bloque.titulo) aoa.push([bloque.titulo]);
    if (bloque.encabezados?.length) aoa.push(bloque.encabezados);
    if (bloque.filas?.length) aoa.push(...bloque.filas);
    if (bloque.lineasFinales?.length) aoa.push([], ...bloque.lineasFinales);
  }

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);

  // Ancho de columnas aproximado según contenido de todas las filas.
  const totalColumnas = aoa.reduce((max, fila) => Math.max(max, fila.length), 0);
  worksheet['!cols'] = Array.from({ length: totalColumnas }, (_, col) => {
    const maxContenido = aoa.reduce((max, fila) => {
      const valor = fila[col];
      const largo = valor == null ? 0 : String(valor).length;
      return Math.max(max, largo);
    }, 0);
    return { wch: Math.min(Math.max(maxContenido + 2, 10), 50) };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, nombreHoja.slice(0, 31));
  XLSX.writeFile(workbook, `${nombreArchivo}.xlsx`);
}
