import { API_URL, ApiError } from "./api";

type EventKind = "render" | "runtime" | "promise";

const errorNames = new Set(["Error", "TypeError", "ReferenceError", "SyntaxError", "RangeError", "URIError", "EvalError", "ChunkLoadError"]);
const expectedNetworkError = /^(failed to fetch|fetch failed|networkerror when attempting to fetch resource\.?|load failed|network request failed)$/i;
const seen = new Map<string, number>();

function area() {
  const hash = window.location.hash;
  if (/^#\/admin\/inscripciones\/game-roles(?:-planner|-schedule)?(?:[/?]|$)/.test(hash)) return "roles-de-juego";
  if (hash.startsWith("#/inscripcion/")) return "inscripcion-publica";
  if (hash.startsWith("#/baja/")) return "baja-publica";
  if (hash.startsWith("#/permiso/")) return "permiso-publico";
  if (hash.startsWith("#/rol-de-juego/")) return "rol-publico";
  if (hash.startsWith("#/admin/inscripciones") || import.meta.env.VITE_APP_BRAND === "inscripciones") return "inscripciones";
  return import.meta.env.VITE_APP_BRAND === "soccerwa" ? "soccerwa" : "futsi";
}

export function reportBrowserError(error: unknown, event: EventKind) {
  if (!import.meta.env.PROD || !(error instanceof Error) || error instanceof ApiError || !navigator.onLine) return;
  if (!errorNames.has(error.name) || (error.name === "TypeError" && expectedNetworkError.test(error.message))) return;
  // Send only a built bundle identifier and coordinates, never the stack or message.
  const location = error.stack?.match(/\/assets\/([A-Za-z0-9_-]{1,100}-[A-Za-z0-9_-]{8,32}\.js:\d{1,8}:\d{1,8})(?=[\s)]|$)/)?.[1] ?? "";
  sendFailure(event, error.name, location);
}

export type ScannerFailure = "ScanTimeout" |
  "ScanDisconnected" | "DeviceError" | "ImageTransfer" | "InvalidImage" | "ImageProcessing";

export function reportScannerFailure(kind: ScannerFailure) {
  if (import.meta.env.PROD && navigator.onLine) sendFailure("scanner", kind, "");
}

function sendFailure(event: EventKind | "scanner", kind: string, location: string) {
  try {
    const token = localStorage.getItem("futsi_token");
    if (!token) return;
    const section = area();
    const key = JSON.stringify([section, event, kind, location]);
    const now = Date.now();
    for (const [entry, time] of seen) if (now - time >= 60_000) seen.delete(entry);
    if (seen.has(key) || seen.size >= 10) return;
    seen.set(key, now);
    void fetch(`${API_URL}/app-errors/`, {
      method: "POST", keepalive: true,
      headers: { Authorization: `Token ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ area: section, event, kind, location }),
    }).catch(() => undefined);
  } catch {
    // Reporting must never interfere with the app.
  }
}
