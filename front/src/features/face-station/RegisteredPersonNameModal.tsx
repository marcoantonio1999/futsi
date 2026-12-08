import { useState } from "react";
import { LoaderCircle, Pencil, X } from "lucide-react";
import { Button } from "./components";
import { useEscape } from "./hooks";

export function RegisteredPersonNameModal({
  currentName,
  saving,
  error,
  onClose,
  onSave,
}: {
  currentName: string;
  saving: boolean;
  error: string;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(currentName);
  const normalizedName = name.trim().replace(/\s+/g, " ");
  const unchanged = normalizedName === currentName;
  const valid = normalizedName.length >= 2 && normalizedName.length <= 150;
  useEscape(onClose, !saving);

  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-emerald-950/75 p-4 backdrop-blur-sm"
      onMouseDown={(event) => event.target === event.currentTarget && !saving && onClose()}
      role="presentation"
    >
      <form
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/20 bg-white shadow-2xl"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && !unchanged && !saving) onSave(normalizedName);
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rename-registered-person-title"
      >
        <header className="flex items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[9px] font-extrabold uppercase tracking-widest text-emerald-700">
              <Pencil size={13} /> Persona registrada
            </p>
            <h2 id="rename-registered-person-title" className="mt-1 text-lg font-bold tracking-tight text-zinc-900">
              Corregir nombre
            </h2>
            <p className="mt-1 text-[11px] leading-5 text-zinc-500">
              La asistencia, los recortes y la referencia facial permanecerán ligados a la misma persona.
            </p>
          </div>
          <button
            aria-label="Cerrar"
            className="grid size-9 shrink-0 place-items-center rounded-lg border border-zinc-200 text-zinc-500 hover:bg-zinc-50"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            <X size={16} />
          </button>
        </header>
        <div className="p-5">
          <label className="block text-[9px] font-extrabold uppercase tracking-wider text-zinc-500">
            Nombre completo
            <input
              autoFocus
              className="mt-1.5 min-h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm font-semibold normal-case tracking-normal text-zinc-900 outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
              disabled={saving}
              maxLength={150}
              onChange={(event) => setName(event.target.value)}
              value={name}
            />
          </label>
          <p className="mt-2 text-[10px] text-zinc-400">Nombre actual: {currentName}</p>
          {error ? (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[10px] font-semibold text-red-700">
              {error}
            </p>
          ) : null}
        </div>
        <footer className="flex justify-end gap-2 border-t border-zinc-100 bg-zinc-50 px-5 py-4">
          <Button disabled={saving} onClick={onClose} type="button">Cancelar</Button>
          <Button disabled={!valid || unchanged || saving} tone="primary" type="submit">
            {saving ? <LoaderCircle className="animate-spin" size={13} /> : <Pencil size={13} />}
            {saving ? "Guardando..." : "Guardar nombre"}
          </Button>
        </footer>
      </form>
    </div>
  );
}
