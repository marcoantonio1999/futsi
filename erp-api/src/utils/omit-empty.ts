/** Omite `null`, `undefined` y strings vacíos (tras trim). Conserva `false`, `0` y objetos. */
export function omitEmptyFields<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) continue;
    if (typeof value === 'string' && value.trim() === '') continue;

    if (Array.isArray(value)) {
      out[key] = value.map((item) =>
        item !== null && typeof item === 'object' && !Array.isArray(item) && !(item instanceof Date)
          ? omitEmptyFields(item as Record<string, unknown>)
          : item
      );
      continue;
    }

    if (typeof value === 'object' && !(value instanceof Date)) {
      out[key] = omitEmptyFields(value as Record<string, unknown>);
      continue;
    }

    out[key] = value;
  }

  return out as Partial<T>;
}

/** Normaliza texto opcional: `undefined` no toca; `''` → `null`; resto trim. */
export function normalizeOptionalText(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}
