/**
 * Deep-link temporal a Catálogos (desde Pagos)
 * y retorno a Pagos con el mismo alumno / inscrito CV.
 */

const FOCUS_KEY = 'filial_betis_catalogo_focus';
const RETURN_KEY = 'filial_betis_pagos_alumno_return';
const RETURN_CV_KEY = 'filial_betis_pagos_cv_return';

export type CatalogoJugadorFocus = {
  tab: 'jugadores';
  sedeId: string;
  grupoId: string;
  /** Vacío = solo restaurar listado (sin abrir edición). */
  jugadorId: string;
};

export type CatalogoInscritoCvFocus = {
  tab: 'jugadores-curso-verano';
  sedeId: string;
  cursoId: string;
  inscripcionId: string;
};

export type CatalogoFocus = CatalogoJugadorFocus | CatalogoInscritoCvFocus;

export type PagosAlumnoReturn = {
  sedeId: string;
  grupoId: string;
  jugadorId: string;
  nombre?: string;
  grupoNombre?: string;
  /** Desde búsqueda del cajero: abre directo la pantalla de cobro. */
  modoCobroRapido?: boolean;
  /** Entró desde Catálogos → Jugadores: sin hub intermedio y con vuelta a catálogos. */
  desdeCatalogo?: boolean;
};

export type PagosInscritoCvReturn = {
  sedeId: string;
  cursoId: string;
  inscripcionId: string;
  nombre?: string;
  cursoNombre?: string;
};

let stickyFocus: CatalogoFocus | null = null;
let stickyClearTimer: ReturnType<typeof setTimeout> | null = null;
let stickyReturn: PagosAlumnoReturn | null = null;
let stickyReturnCv: PagosInscritoCvReturn | null = null;

function parseFocus(raw: string): CatalogoFocus | null {
  try {
    const parsed = JSON.parse(raw) as Partial<CatalogoFocus>;
    if (parsed?.tab === 'jugadores') {
      return {
        tab: 'jugadores',
        sedeId: typeof parsed.sedeId === 'string' ? parsed.sedeId : '',
        grupoId:
          typeof (parsed as CatalogoJugadorFocus).grupoId === 'string'
            ? (parsed as CatalogoJugadorFocus).grupoId
            : '',
        jugadorId:
          typeof (parsed as CatalogoJugadorFocus).jugadorId === 'string'
            ? (parsed as CatalogoJugadorFocus).jugadorId
            : '',
      };
    }
    if (
      parsed?.tab === 'jugadores-curso-verano' &&
      typeof (parsed as CatalogoInscritoCvFocus).cursoId === 'string' &&
      (parsed as CatalogoInscritoCvFocus).cursoId &&
      typeof (parsed as CatalogoInscritoCvFocus).inscripcionId === 'string' &&
      (parsed as CatalogoInscritoCvFocus).inscripcionId
    ) {
      return {
        tab: 'jugadores-curso-verano',
        sedeId: typeof parsed.sedeId === 'string' ? parsed.sedeId : '',
        cursoId: (parsed as CatalogoInscritoCvFocus).cursoId,
        inscripcionId: (parsed as CatalogoInscritoCvFocus).inscripcionId,
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function parseReturn(raw: string): PagosAlumnoReturn | null {
  try {
    const parsed = JSON.parse(raw) as Partial<PagosAlumnoReturn>;
    if (
      typeof parsed?.grupoId === 'string' &&
      parsed.grupoId &&
      typeof parsed.jugadorId === 'string' &&
      parsed.jugadorId
    ) {
      return {
        sedeId: typeof parsed.sedeId === 'string' ? parsed.sedeId : '',
        grupoId: parsed.grupoId,
        jugadorId: parsed.jugadorId,
        nombre: typeof parsed.nombre === 'string' ? parsed.nombre : undefined,
        grupoNombre: typeof parsed.grupoNombre === 'string' ? parsed.grupoNombre : undefined,
        modoCobroRapido: parsed.modoCobroRapido === true,
        desdeCatalogo: parsed.desdeCatalogo === true,
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function parseReturnCv(raw: string): PagosInscritoCvReturn | null {
  try {
    const parsed = JSON.parse(raw) as Partial<PagosInscritoCvReturn>;
    if (
      typeof parsed?.cursoId === 'string' &&
      parsed.cursoId &&
      typeof parsed.inscripcionId === 'string' &&
      parsed.inscripcionId
    ) {
      return {
        sedeId: typeof parsed.sedeId === 'string' ? parsed.sedeId : '',
        cursoId: parsed.cursoId,
        inscripcionId: parsed.inscripcionId,
        nombre: typeof parsed.nombre === 'string' ? parsed.nombre : undefined,
        cursoNombre: typeof parsed.cursoNombre === 'string' ? parsed.cursoNombre : undefined,
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function setCatalogoJugadorFocus(focus: {
  sedeId: string;
  grupoId: string;
  jugadorId: string;
  nombre?: string;
  grupoNombre?: string;
}): void {
  if (stickyClearTimer) {
    clearTimeout(stickyClearTimer);
    stickyClearTimer = null;
  }
  clearPagosCvReturn();
  const payload: CatalogoJugadorFocus = {
    tab: 'jugadores',
    sedeId: focus.sedeId,
    grupoId: focus.grupoId,
    jugadorId: focus.jugadorId,
  };
  stickyFocus = payload;
  try {
    sessionStorage.setItem(FOCUS_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
  setPagosAlumnoReturn({
    sedeId: focus.sedeId,
    grupoId: focus.grupoId,
    jugadorId: focus.jugadorId,
    nombre: focus.nombre,
    grupoNombre: focus.grupoNombre,
  });
}

/** Restaurar Catálogos → Jugadores (sede/grupo) sin abrir el formulario de edición. */
export function setCatalogoJugadoresListadoFocus(focus: {
  sedeId: string;
  grupoId: string;
}): void {
  if (stickyClearTimer) {
    clearTimeout(stickyClearTimer);
    stickyClearTimer = null;
  }
  const payload: CatalogoJugadorFocus = {
    tab: 'jugadores',
    sedeId: focus.sedeId,
    grupoId: focus.grupoId,
    jugadorId: '',
  };
  stickyFocus = payload;
  try {
    sessionStorage.setItem(FOCUS_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

export function setCatalogoInscritoCvFocus(focus: {
  sedeId: string;
  cursoId: string;
  inscripcionId: string;
  nombre?: string;
  cursoNombre?: string;
}): void {
  if (stickyClearTimer) {
    clearTimeout(stickyClearTimer);
    stickyClearTimer = null;
  }
  clearPagosAlumnoReturn();
  const payload: CatalogoInscritoCvFocus = {
    tab: 'jugadores-curso-verano',
    sedeId: focus.sedeId,
    cursoId: focus.cursoId,
    inscripcionId: focus.inscripcionId,
  };
  stickyFocus = payload;
  try {
    sessionStorage.setItem(FOCUS_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
  setPagosCvReturn({
    sedeId: focus.sedeId,
    cursoId: focus.cursoId,
    inscripcionId: focus.inscripcionId,
    nombre: focus.nombre,
    cursoNombre: focus.cursoNombre,
  });
}

/** Lee el foco sin borrarlo (seguro ante remount). */
export function peekCatalogoFocus(): CatalogoFocus | null {
  if (stickyFocus) return stickyFocus;
  try {
    const raw = sessionStorage.getItem(FOCUS_KEY);
    if (!raw) return null;
    stickyFocus = parseFocus(raw);
    return stickyFocus;
  } catch {
    return null;
  }
}

export function clearCatalogoFocus(): void {
  try {
    sessionStorage.removeItem(FOCUS_KEY);
  } catch {
    /* ignore */
  }
  if (stickyClearTimer) clearTimeout(stickyClearTimer);
  // Diferir el clear de sticky para no perder el foco si hay remount inmediato (Strict Mode).
  stickyClearTimer = setTimeout(() => {
    stickyFocus = null;
    stickyClearTimer = null;
  }, 2000);
}

export function setPagosAlumnoReturn(ret: PagosAlumnoReturn): void {
  stickyReturn = ret;
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify(ret));
  } catch {
    /* ignore */
  }
}

export function peekPagosAlumnoReturn(): PagosAlumnoReturn | null {
  if (stickyReturn) return stickyReturn;
  try {
    const raw = sessionStorage.getItem(RETURN_KEY);
    if (!raw) return null;
    stickyReturn = parseReturn(raw);
    return stickyReturn;
  } catch {
    return null;
  }
}

export function clearPagosAlumnoReturn(): void {
  stickyReturn = null;
  try {
    sessionStorage.removeItem(RETURN_KEY);
  } catch {
    /* ignore */
  }
}

export function setPagosCvReturn(ret: PagosInscritoCvReturn): void {
  stickyReturnCv = ret;
  try {
    sessionStorage.setItem(RETURN_CV_KEY, JSON.stringify(ret));
  } catch {
    /* ignore */
  }
}

export function peekPagosCvReturn(): PagosInscritoCvReturn | null {
  if (stickyReturnCv) return stickyReturnCv;
  try {
    const raw = sessionStorage.getItem(RETURN_CV_KEY);
    if (!raw) return null;
    stickyReturnCv = parseReturnCv(raw);
    return stickyReturnCv;
  } catch {
    return null;
  }
}

export function clearPagosCvReturn(): void {
  stickyReturnCv = null;
  try {
    sessionStorage.removeItem(RETURN_CV_KEY);
  } catch {
    /* ignore */
  }
}
