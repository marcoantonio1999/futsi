/**
 * Opciones de «Servicio Arbitraje» en gastos de torneo.
 * Reúne las variantes ya registradas (mismas personas con distinta puntuación o mayúsculas)
 * y arma el concepto que se guarda.
 */

const PREFIJO =
  /^(?:servicio\s+de\s+arbitraje|servicio\s+arbitraje)\b\s*[-–—:]?\s*(.*)$/i;

export function esConceptoServicioArbitraje(concepto?: string | null): boolean {
  return PREFIJO.test((concepto ?? '').replace(/\s+/g, ' ').trim());
}

/** Texto después de «Servicio Arbitraje». Vacío si es el concepto genérico. */
export function detalleServicioArbitraje(concepto: string): string {
  const limpio = concepto.replace(/\s+/g, ' ').trim();
  const match = limpio.match(PREFIJO);
  if (!match) return '';
  return (match[1] ?? '').replace(/^[-–—:\s]+/, '').replace(/\s+/g, ' ').trim();
}

export function conceptoServicioArbitraje(detalle: string): string {
  const nombre = detalle.replace(/\s+/g, ' ').trim();
  return nombre ? `Servicio Arbitraje ${nombre}` : 'Servicio Arbitraje';
}

function puntajeGrafia(texto: string): number {
  if (!texto) return 1;
  const grita = texto === texto.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(texto);
  return grita ? 0 : 2;
}

/**
 * Une duplicados (mayúsculas, guiones y espacios) y devuelve los conceptos
 * listos para elegir. El genérico va primero; el resto, alfabético.
 */
export function compilarOpcionesServicioArbitraje(conceptos: string[]): string[] {
  const grupos = new Map<string, Map<string, number>>();

  for (const raw of conceptos) {
    if (!esConceptoServicioArbitraje(raw)) continue;
    const detalle = detalleServicioArbitraje(raw);
    const clave = detalle.toLocaleLowerCase('es-MX');
    const exactos = grupos.get(clave) ?? new Map<string, number>();
    exactos.set(detalle, (exactos.get(detalle) ?? 0) + 1);
    grupos.set(clave, exactos);
  }

  const opciones: string[] = [];
  for (const exactos of grupos.values()) {
    let mejor = '';
    let mejorN = -1;
    let mejorScore = -1;
    for (const [texto, n] of exactos) {
      const score = puntajeGrafia(texto);
      if (n > mejorN || (n === mejorN && score > mejorScore)) {
        mejor = texto;
        mejorN = n;
        mejorScore = score;
      }
    }
    opciones.push(conceptoServicioArbitraje(mejor));
  }

  const generico = 'Servicio Arbitraje';
  const nombradas = opciones
    .filter((o) => o !== generico)
    .sort((a, b) => a.localeCompare(b, 'es'));
  const tieneGenerico = opciones.some((o) => o === generico);
  return tieneGenerico ? [generico, ...nombradas] : nombradas;
}
