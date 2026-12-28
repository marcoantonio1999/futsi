import * as XLSX from 'xlsx';
import { EstatusInscripcion, EstatusMatricula, TipoMiembro } from '@prisma/client';

export type AlumnoExcelRow = {
  fila: number;
  numero?: number;
  nombre: string;
  apellido: string;
  fechaNac?: Date;
  tipoMiembro?: TipoMiembro;
  padreTutor?: string;
  padreTutorEmail?: string;
  padreTutor2?: string;
  padreTutor2Telefono?: string;
  padreTutor2Email?: string;
  /** Teléfono del padre o tutor 1. */
  telefono?: string;
  clasificacionEP?: string;
  grupoId?: string;
  grupoNombre?: string;
  estatusPago: EstatusMatricula;
  estatusInscripcion?: EstatusInscripcion;
};

/** Campos que se pueden mapear directamente desde una columna del Excel. */
type ColumnField =
  | 'numero'
  | 'nombre'
  | 'apellido'
  | 'fechaNac'
  | 'tipoMiembro'
  | 'padreTutor'
  | 'padreTutorEmail'
  | 'padreTutor2'
  | 'padreTutor2Telefono'
  | 'padreTutor2Email'
  | 'telefono'
  | 'clasificacionEP'
  | 'grupoId'
  | 'grupoNombre'
  | 'estatusPago'
  | 'estatusInscripcion';

const HEADER_ALIASES: Record<string, ColumnField> = {
  // No.
  no: 'numero',
  'no.': 'numero',
  numero: 'numero',
  num: 'numero',
  '#': 'numero',
  // Categoria = grupo (por nombre)
  categoria: 'grupoNombre',
  grupo: 'grupoNombre',
  'nombre grupo': 'grupoNombre',
  'nombre del grupo': 'grupoNombre',
  // Grupo por ID (UUID) si la hoja lo trae explícito
  grupoid: 'grupoId',
  grupo_id: 'grupoId',
  'id grupo': 'grupoId',
  idgrupo: 'grupoId',
  // Nombre (puede venir completo en una sola columna)
  nombre: 'nombre',
  nombres: 'nombre',
  'nombre(s)': 'nombre',
  'nombre completo': 'nombre',
  'nombre y apellido': 'nombre',
  'nombre y apellidos': 'nombre',
  'nombre del alumno': 'nombre',
  'nombre del jugador': 'nombre',
  'nombre alumno': 'nombre',
  'nombre jugador': 'nombre',
  'nombre y apellido del alumno': 'nombre',
  'nombre completo del alumno': 'nombre',
  'nombre completo del jugador': 'nombre',
  alumno: 'nombre',
  alumnos: 'nombre',
  jugador: 'nombre',
  jugadores: 'nombre',
  // Apellido (si viene separado)
  apellido: 'apellido',
  apellidos: 'apellido',
  'apellido paterno': 'apellido',
  'apellidos del alumno': 'apellido',
  'apellido(s)': 'apellido',
  // Fecha de nacimiento (puede no venir en la hoja)
  fechanac: 'fechaNac',
  fecha_nac: 'fechaNac',
  fechanacimiento: 'fechaNac',
  'fecha de nacimiento': 'fechaNac',
  'fecha nacimiento': 'fechaNac',
  nacimiento: 'fechaNac',
  // S/E -> socio o externo
  's/e': 'tipoMiembro',
  se: 'tipoMiembro',
  'socio/externo': 'tipoMiembro',
  'socio o externo': 'tipoMiembro',
  socioexterno: 'tipoMiembro',
  tipomiembro: 'tipoMiembro',
  'tipo miembro': 'tipoMiembro',
  // Padre o Tutor
  'padre o tutor': 'padreTutor',
  'padre/tutor': 'padreTutor',
  'padre o tutora': 'padreTutor',
  tutor: 'padreTutor',
  padre: 'padreTutor',
  'padre o tutor responsable': 'padreTutor',
  'padre tutor': 'padreTutor',
  // Teléfono padre o tutor 1 → campo `telefono`
  'telefono padre o tutor': 'telefono',
  'telefono padre/tutor': 'telefono',
  'tel padre o tutor': 'telefono',
  'celular padre o tutor': 'telefono',
  padretutortelefono: 'telefono',
  // Correo padre o tutor 1
  'correo padre o tutor': 'padreTutorEmail',
  'email padre o tutor': 'padreTutorEmail',
  'mail padre o tutor': 'padreTutorEmail',
  padretutoremail: 'padreTutorEmail',
  // Padre o Tutor 2
  'padre o tutor 2': 'padreTutor2',
  'padre/tutor 2': 'padreTutor2',
  'padre tutor 2': 'padreTutor2',
  'padre o tutora 2': 'padreTutor2',
  padretutor2: 'padreTutor2',
  tutor2: 'padreTutor2',
  'telefono padre o tutor 2': 'padreTutor2Telefono',
  'telefono padre/tutor 2': 'padreTutor2Telefono',
  'tel padre o tutor 2': 'padreTutor2Telefono',
  padretutor2telefono: 'padreTutor2Telefono',
  'correo padre o tutor 2': 'padreTutor2Email',
  'email padre o tutor 2': 'padreTutor2Email',
  padretutor2email: 'padreTutor2Email',
  // Teléfono (padre/tutor 1)
  telefono: 'telefono',
  tel: 'telefono',
  celular: 'telefono',
  movil: 'telefono',
  'telefono de contacto': 'telefono',
  // E/P
  'e/p': 'clasificacionEP',
  ep: 'clasificacionEP',
  // STATUS -> estatus de inscripción
  status: 'estatusInscripcion',
  estatusinscripcion: 'estatusInscripcion',
  'estatus inscripcion': 'estatusInscripcion',
  'estatus de inscripcion': 'estatusInscripcion',
  inscripcion: 'estatusInscripcion',
  // Estatus de pago (si la hoja lo incluye)
  estatuspago: 'estatusPago',
  estatus_pago: 'estatusPago',
  'estatus pago': 'estatusPago',
  'estatus de pago': 'estatusPago',
};

const ESTATUS_PAGO_ALIASES: Record<string, EstatusMatricula> = {
  AL_CORRIENTE: 'AL_CORRIENTE',
  'AL CORRIENTE': 'AL_CORRIENTE',
  CORRIENTE: 'AL_CORRIENTE',
  DEUDOR: 'DEUDOR',
  INACTIVO: 'INACTIVO',
  PAUSA_AUTORIZADA: 'PAUSA_AUTORIZADA',
  'PAUSA AUTORIZADA': 'PAUSA_AUTORIZADA',
  PAUSA: 'PAUSA_AUTORIZADA',
};

const TIPO_MIEMBRO_ALIASES: Record<string, TipoMiembro> = {
  S: 'SOCIO',
  SOCIO: 'SOCIO',
  E: 'EXTERNO',
  EXTERNO: 'EXTERNO',
  EXT: 'EXTERNO',
};

const ESTATUS_INSCRIPCION_ALIASES: Record<string, EstatusInscripcion> = {
  INS: 'INSCRITO',
  INSCRITO: 'INSCRITO',
  INSCRIPTO: 'INSCRITO',
  ALTA: 'INSCRITO',
  BAJA: 'BAJA',
  B: 'BAJA',
  PERMISO: 'PERMISO',
  PER: 'PERMISO',
  P: 'PERMISO',
  'N/A': 'NA',
  NA: 'NA',
  'N.A.': 'NA',
  'N/D': 'NA',
  ND: 'NA',
};

const FOTO_HEADERS = new Set([
  'foto',
  'fotos',
  'fotografia',
  'fotografias',
  'imagen',
  'imagenes',
  'photo',
  'picture',
]);

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ');
}

function parseExcelDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }

  if (typeof value === 'number' && value > 0) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      return new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d, 12, 0, 0));
    }
  }

  const text = String(value).trim();
  const iso = new Date(text);
  if (!Number.isNaN(iso.getTime()) && /^\d{4}/.test(text)) {
    return iso;
  }

  const dmy = text.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy?.[1] && dmy[2] && dmy[3]) {
    return new Date(Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1], 12, 0, 0));
  }

  const ymd = text.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd?.[1] && ymd[2] && ymd[3]) {
    return new Date(Date.UTC(+ymd[1], +ymd[2] - 1, +ymd[3], 12, 0, 0));
  }

  return null;
}

function parseEstatusPago(value: unknown): EstatusMatricula | null {
  if (value === null || value === undefined || String(value).trim() === '') {
    return 'DEUDOR';
  }
  const key = String(value).trim().toUpperCase().replace(/\s+/g, ' ');
  return ESTATUS_PAGO_ALIASES[key] ?? ESTATUS_PAGO_ALIASES[key.replace(/ /g, '_')] ?? null;
}

function parseTipoMiembro(value: unknown): TipoMiembro | null | undefined {
  if (value === null || value === undefined || String(value).trim() === '') return undefined;
  const key = String(value).trim().toUpperCase();
  return TIPO_MIEMBRO_ALIASES[key] ?? null;
}

function parseEstatusInscripcion(value: unknown): EstatusInscripcion | null {
  // STATUS vacío se cataloga como N/A.
  if (value === null || value === undefined || String(value).trim() === '') return 'NA';
  const key = String(value).trim().toUpperCase();
  return ESTATUS_INSCRIPCION_ALIASES[key] ?? null;
}

function parseNumero(value: unknown): number | null | undefined {
  if (value === null || value === undefined || String(value).trim() === '') return undefined;
  const n = Number(String(value).trim());
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

/** Separa "Aleli Kielmanowicz" -> { nombre: "Aleli", apellido: "Kielmanowicz" }. */
function splitNombreCompleto(full: string): { nombre: string; apellido: string } {
  const partes = full.trim().split(/\s+/);
  if (partes.length <= 1) {
    return { nombre: partes[0] ?? '', apellido: '' };
  }
  // Heurística: si hay 4+ palabras, se asume 2 nombres + 2 apellidos.
  if (partes.length >= 4) {
    return {
      nombre: partes.slice(0, 2).join(' '),
      apellido: partes.slice(2).join(' '),
    };
  }
  // 2 o 3 palabras: primera es nombre, el resto apellidos.
  return {
    nombre: partes[0] ?? '',
    apellido: partes.slice(1).join(' '),
  };
}

function cleanText(value: unknown): string {
  return String(value ?? '').trim();
}

function isEmptyRow(row: unknown[]): boolean {
  return row.every((cell) => cell === null || cell === undefined || String(cell).trim() === '');
}

function mapearEncabezados(row: unknown[]): Map<number, ColumnField> {
  const map = new Map<number, ColumnField>();
  row.forEach((cell, index) => {
    const field = HEADER_ALIASES[normalizeHeader(cell)];
    // No sobrescribir si ya se mapeó ese campo en una columna anterior.
    if (field && ![...map.values()].includes(field)) {
      map.set(index, field);
    }
  });
  return map;
}

/**
 * Detecta la fila de encabezados (puede no ser la primera: las hojas de registro
 * suelen tener títulos/logos arriba). Elige la fila con más columnas reconocidas
 * que además contenga la columna de nombre.
 */
function detectarFilaEncabezados(
  matrix: unknown[][],
  maxScan = 20
): { index: number; columnMap: Map<number, ColumnField> } | null {
  let best: { index: number; columnMap: Map<number, ColumnField>; score: number } | null = null;

  const limite = Math.min(matrix.length, maxScan);
  for (let r = 0; r < limite; r++) {
    const row = matrix[r];
    if (!Array.isArray(row)) continue;

    const columnMap = mapearEncabezados(row);
    const fields = [...columnMap.values()];
    if (!fields.includes('nombre')) continue;

    const score = fields.length;
    if (!best || score > best.score) {
      best = { index: r, columnMap, score };
    }
  }

  return best ? { index: best.index, columnMap: best.columnMap } : null;
}

export function parseAlumnosExcelBuffer(
  buffer: Buffer,
  defaultGrupoId?: string
): {
  filas: AlumnoExcelRow[];
  errores: { fila: number; mensaje: string }[];
  fotoColIndex?: number;
} {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { filas: [], errores: [{ fila: 0, mensaje: 'El archivo Excel no contiene hojas.' }] };
  }

  const sheet = workbook.Sheets[sheetName]!;
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

  if (matrix.length < 2) {
    return {
      filas: [],
      errores: [{ fila: 0, mensaje: 'El archivo debe incluir encabezados y al menos una fila de datos.' }],
    };
  }

  const deteccion = detectarFilaEncabezados(matrix);

  if (!deteccion) {
    // Encabezados detectados en la primera fila para ayudar a diagnosticar.
    const encontrados = (matrix[0] as unknown[])
      .map((c) => cleanText(c))
      .filter((c) => c !== '')
      .join(', ');
    return {
      filas: [],
      errores: [
        {
          fila: 1,
          mensaje:
            'Falta la columna de nombre. Use "Nombre" (nombre completo) o columnas "Nombre" y "Apellido".' +
            (encontrados ? ` Encabezados detectados: ${encontrados}.` : ''),
        },
      ],
    };
  }

  const { index: headerIndex, columnMap } = deteccion;

  // Columna donde se anclan las fotos (no se mapea como dato de texto).
  let fotoColIndex: number | undefined;
  (matrix[headerIndex] as unknown[]).forEach((cell, index) => {
    if (fotoColIndex === undefined && FOTO_HEADERS.has(normalizeHeader(cell))) {
      fotoColIndex = index;
    }
  });

  const mappedFields = [...columnMap.values()];
  const hasApellidoCol = mappedFields.includes('apellido');
  const hasGrupoCol = mappedFields.includes('grupoId') || mappedFields.includes('grupoNombre');

  // El grupo puede venir como columna "Categoria"/"Grupo" (nombre) o desde el formulario (grupoId).
  if (!hasGrupoCol && !defaultGrupoId) {
    return {
      filas: [],
      errores: [
        {
          fila: 1,
          mensaje:
            'Incluya la columna "Categoria"/"Grupo" (nombre del grupo) o seleccione el grupo en el formulario de carga.',
        },
      ],
    };
  }

  const filas: AlumnoExcelRow[] = [];
  const errores: { fila: number; mensaje: string }[] = [];

  for (let i = headerIndex + 1; i < matrix.length; i++) {
    const row = matrix[i] as unknown[];
    const fila = i + 1;

    if (isEmptyRow(row)) continue;

    const raw: Partial<Record<ColumnField, unknown>> = {};
    for (const [colIndex, field] of columnMap.entries()) {
      raw[field] = row[colIndex];
    }

    // Nombre / apellido: si no hay columna de apellido, se separa del nombre completo.
    let nombre = cleanText(raw.nombre);
    let apellido = cleanText(raw.apellido);
    if (!hasApellidoCol && nombre) {
      const split = splitNombreCompleto(nombre);
      nombre = split.nombre;
      apellido = split.apellido;
    }

    const grupoId = cleanText(raw.grupoId);
    const grupoNombre = cleanText(raw.grupoNombre);
    const fechaNac = raw.fechaNac !== undefined ? parseExcelDate(raw.fechaNac) : null;
    const numero = parseNumero(raw.numero);
    const tipoMiembro = parseTipoMiembro(raw.tipoMiembro);
    const estatusInscripcion = parseEstatusInscripcion(raw.estatusInscripcion);
    const estatusPago = parseEstatusPago(raw.estatusPago);
    const padreTutor = cleanText(raw.padreTutor);
    const padreTutorEmail = cleanText(raw.padreTutorEmail);
    const padreTutor2 = cleanText(raw.padreTutor2);
    const padreTutor2Telefono = cleanText(raw.padreTutor2Telefono);
    const padreTutor2Email = cleanText(raw.padreTutor2Email);
    const telefono = cleanText(raw.telefono);
    const clasificacionEP = cleanText(raw.clasificacionEP);

    const rowErrors: string[] = [];
    if (!nombre) rowErrors.push('nombre es obligatorio');
    if (!apellido) rowErrors.push('apellido es obligatorio (incluya apellido en el nombre completo)');
    if (!grupoId && !grupoNombre && !cleanText(defaultGrupoId)) {
      rowErrors.push('grupo es obligatorio (columna Categoria/Grupo o grupoId en el formulario)');
    }
    if (raw.fechaNac !== undefined && cleanText(raw.fechaNac) !== '' && !fechaNac) {
      rowErrors.push('fechaNac inválida (use YYYY-MM-DD o DD/MM/YYYY)');
    }
    if (numero === null) rowErrors.push('No. debe ser un entero positivo');
    if (tipoMiembro === null) rowErrors.push('S/E inválido (use S = socio, E = externo)');
    if (estatusInscripcion === null) rowErrors.push('STATUS inválido (use INS, BAJA o PERMISO)');
    if (estatusPago === null) {
      rowErrors.push('estatusPago inválido (AL_CORRIENTE, DEUDOR, INACTIVO, PAUSA_AUTORIZADA)');
    }

    if (rowErrors.length > 0) {
      errores.push({ fila, mensaje: rowErrors.join('; ') });
      continue;
    }

    const registro: AlumnoExcelRow = {
      fila,
      nombre,
      apellido,
      estatusPago: estatusPago!,
    };

    if (grupoId) registro.grupoId = grupoId;
    if (grupoNombre) registro.grupoNombre = grupoNombre;
    if (numero !== undefined && numero !== null) registro.numero = numero;
    if (fechaNac) registro.fechaNac = fechaNac;
    if (tipoMiembro) registro.tipoMiembro = tipoMiembro;
    if (padreTutor) registro.padreTutor = padreTutor;
    if (padreTutorEmail) registro.padreTutorEmail = padreTutorEmail;
    if (padreTutor2) registro.padreTutor2 = padreTutor2;
    if (padreTutor2Telefono) registro.padreTutor2Telefono = padreTutor2Telefono;
    if (padreTutor2Email) registro.padreTutor2Email = padreTutor2Email;
    if (telefono) registro.telefono = telefono;
    if (clasificacionEP) registro.clasificacionEP = clasificacionEP;
    if (estatusInscripcion) registro.estatusInscripcion = estatusInscripcion;

    filas.push(registro);
  }

  return fotoColIndex !== undefined ? { filas, errores, fotoColIndex } : { filas, errores };
}
