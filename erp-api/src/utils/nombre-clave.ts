/** Normaliza nombre para unicidad por sede (minúsculas, sin acentos, espacios colapsados). */
export function nombreClave(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ');
}
