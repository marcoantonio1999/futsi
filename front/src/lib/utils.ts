/** Join the explicit class variants used by the local UI primitives. */
export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}
