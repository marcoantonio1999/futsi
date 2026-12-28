/**
 * Detección de nombres de jugadores iguales o parecidos
 * (typos, apellidos incompletos, nombres compuestos).
 */

export function normalizarNombrePersona(v: string): string {
  return v
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokensNombreCompleto(nombre: string, apellido: string): string[] {
  return normalizarNombrePersona(`${nombre} ${apellido}`)
    .split(' ')
    .filter((t) => t.length > 0);
}

export function distanciaLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j] ?? 0;
  }
  return prev[b.length] ?? 0;
}

/** Tokens casi iguales (typo: Peres ≈ Perez). */
export function tokensSimilares(a: string, b: string): boolean {
  if (a === b) return true;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen <= 2) return a === b;
  const dist = distanciaLevenshtein(a, b);
  if (maxLen <= 4) return dist <= 1;
  if (maxLen <= 7) return dist <= 1;
  return dist <= 2;
}

export type MotivoNombreSimilar = 'exacto' | 'contenido' | 'parecido';

export type ResultadoNombreSimilar = {
  match: boolean;
  motivo: MotivoNombreSimilar | null;
  /** 0–1; mayor = más seguro. */
  score: number;
  detalle: string;
};

/**
 * ¿Dos fichas parecen el mismo jugador?
 * - exacto: misma cadena normalizada
 * - contenido: el nombre corto está contenido en el largo (Carlos Perez ⊆ Carlos A. Perez Sanchez)
 * - parecido: typos / coincidencia fuerte de tokens (Carlos Peres ≈ Carlos Perez)
 */
export function nombresJugadorSimilares(
  nombreA: string,
  apellidoA: string,
  nombreB: string,
  apellidoB: string
): ResultadoNombreSimilar {
  const ta = tokensNombreCompleto(nombreA, apellidoA);
  const tb = tokensNombreCompleto(nombreB, apellidoB);
  if (ta.length === 0 || tb.length === 0) {
    return { match: false, motivo: null, score: 0, detalle: 'Nombre vacío' };
  }

  const claveA = ta.join(' ');
  const claveB = tb.join(' ');
  if (claveA === claveB) {
    return {
      match: true,
      motivo: 'exacto',
      score: 1,
      detalle: 'Nombre y apellido idénticos',
    };
  }

  const [corto, largo] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const usados = new Set<number>();
  let matched = 0;
  for (const t of corto) {
    let idx = -1;
    for (let i = 0; i < largo.length; i++) {
      if (usados.has(i)) continue;
      if (tokensSimilares(t, largo[i]!)) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      usados.add(idx);
      matched += 1;
    }
  }
  const cobertura = matched / corto.length;

  // Nombre corto contenido en el largo (con tolerancia a typo por token).
  if (corto.length >= 2 && matched === corto.length) {
    const typo = claveA !== claveB;
    return {
      match: true,
      motivo: typo && ta.length === tb.length ? 'parecido' : 'contenido',
      score: typo ? 0.88 : 0.92,
      detalle:
        ta.length === tb.length
          ? 'Nombres casi iguales (posible mala escritura)'
          : 'Uno de los nombres está contenido en el otro',
    };
  }

  // Coincidencia fuerte: ≥2 tokens y ≥75% del nombre corto.
  if (corto.length >= 2 && matched >= 2 && cobertura >= 0.75) {
    return {
      match: true,
      motivo: 'parecido',
      score: 0.8,
      detalle: 'Nombres parecidos por tokens coincidentes',
    };
  }

  // Un solo apellido + nombre muy similares en cadena completa.
  const dist = distanciaLevenshtein(claveA, claveB);
  const maxLen = Math.max(claveA.length, claveB.length);
  if (maxLen >= 8 && dist <= Math.max(1, Math.floor(maxLen * 0.15)) && matched >= 1) {
    return {
      match: true,
      motivo: 'parecido',
      score: 0.72,
      detalle: 'Cadenas de nombre muy parecidas',
    };
  }

  return { match: false, motivo: null, score: cobertura * 0.5, detalle: 'No coinciden' };
}

export function etiquetaMotivoNombreSimilar(motivo: MotivoNombreSimilar | null | undefined): string {
  if (motivo === 'exacto') return 'Igual';
  if (motivo === 'contenido') return 'Nombre contenido';
  if (motivo === 'parecido') return 'Parecido / typo';
  return 'Similar';
}
