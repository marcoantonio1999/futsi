import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import type { NextFunction, Request, Response } from 'express';
import { httpError } from '../utils/httpError.js';
import { detectSafeImageExt } from '../utils/imageBytes.js';
import { isUuid } from '../utils/safeIds.js';

export const ALUMNOS_FOTOS_DIR = path.join(process.cwd(), 'uploads', 'alumnos');

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const storage = multer.diskStorage({
  destination: async (_req, _file, cb) => {
    if (process.env.NODE_ENV === 'production') return cb(httpError('Las fotos de Asistencia aún no están vinculadas.', 409), '');
    try {
      await fs.mkdir(ALUMNOS_FOTOS_DIR, { recursive: true });
      cb(null, ALUMNOS_FOTOS_DIR);
    } catch (error) {
      cb(error as Error, ALUMNOS_FOTOS_DIR);
    }
  },
  filename: (req, file, cb) => {
    const alumnoId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!isUuid(alumnoId)) {
      cb(httpError('Identificador inválido.', 400), '');
      return;
    }
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXT.has(ext) ? (ext === '.jpeg' ? '.jpg' : ext) : '.jpg';
    cb(null, `${alumnoId}${safeExt}`);
  },
});

const fotoUpload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const validExt = ALLOWED_EXT.has(ext);
    const validMime = ALLOWED_MIME.has(file.mimetype);

    if (!validExt || !validMime) {
      cb(httpError('Solo se permiten imágenes JPG, PNG o WEBP.', 400));
      return;
    }

    cb(null, true);
  },
});

const uploadSingle = fotoUpload.single('foto');

export function requireUuidParam(req: Request, _res: Response, next: NextFunction): void {
  if (typeof req.params.id !== 'string' || !isUuid(req.params.id)) {
    next(httpError('Identificador inválido.', 400));
    return;
  }
  next();
}

export const uploadFotoAlumno = (req: Request, res: Response, next: NextFunction): void => {
  uploadSingle(req, res, (err: unknown) => {
    if (err) {
      next(err);
      return;
    }
    void verificarFotoSubida(req, next);
  });
};

async function verificarFotoSubida(req: Request, next: NextFunction): Promise<void> {
  try {
    if (!req.file?.path) {
      next();
      return;
    }
    const buffer = await fs.readFile(req.file.path);
    const detected = detectSafeImageExt(buffer);
    if (!detected) {
      await fs.unlink(req.file.path).catch(() => undefined);
      next(httpError('El archivo no es una imagen JPG, PNG o WEBP válida.', 400));
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function requireUploadedFoto(req: Request) {
  if (!req.file?.path) {
    throw httpError('Debe enviar una imagen en el campo "foto".', 400);
  }
  return req.file;
}

export function fotoPublicPath(filename: string): string {
  return `/uploads/alumnos/${path.basename(filename)}`;
}

/** Guarda una foto desde un buffer (p. ej. imagen incrustada en Excel) y devuelve su URL pública. */
export async function guardarFotoAlumnoBuffer(
  alumnoId: string,
  buffer: Buffer,
  _ext: string
): Promise<string> {
  if (!isUuid(alumnoId)) {
    throw httpError('Identificador de alumno inválido.', 400);
  }
  const detected = detectSafeImageExt(buffer);
  if (!detected) {
    throw httpError('La imagen incrustada no es JPG, PNG o WEBP.', 400);
  }
  if (buffer.length > 2 * 1024 * 1024) {
    throw httpError('La imagen excede el máximo permitido de 2 MB.', 400);
  }

  await fs.mkdir(ALUMNOS_FOTOS_DIR, { recursive: true });
  const filename = `${alumnoId}${detected}`;
  await fs.writeFile(path.join(ALUMNOS_FOTOS_DIR, filename), buffer);
  return fotoPublicPath(filename);
}

export async function deleteFotoFile(fotoUrl: string | null | undefined): Promise<void> {
  if (!fotoUrl || !fotoUrl.startsWith('/uploads/alumnos/')) return;
  const filename = path.basename(fotoUrl);
  const fullPath = path.join(ALUMNOS_FOTOS_DIR, filename);
  try {
    await fs.unlink(fullPath);
  } catch {
    // Ignorar si el archivo ya no existe
  }
}
