import multer from 'multer';
import type { Request, Response, NextFunction } from 'express';
import { httpError } from '../utils/httpError.js';

const MAX_EXCEL_BYTES = 10 * 1024 * 1024;

const ALLOWED_MIME = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
]);

const storage = multer.memoryStorage();

const excelUpload = multer({
  storage,
  limits: { fileSize: MAX_EXCEL_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.toLowerCase();
    const validExt = ext.endsWith('.xlsx') || ext.endsWith('.xls');
    const validMime =
      ALLOWED_MIME.has(file.mimetype) || file.mimetype === 'application/octet-stream';

    if (!validExt || !validMime) {
      cb(httpError('Solo se permiten archivos Excel (.xlsx, .xls).', 400));
      return;
    }

    cb(null, true);
  },
});

const uploadSingle = excelUpload.single('archivo');

/** Procesa la subida y traduce los errores de Multer a respuestas HTTP claras. */
export const uploadAlumnosExcel = (req: Request, res: Response, next: NextFunction): void => {
  uploadSingle(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(httpError('El archivo Excel excede el máximo permitido de 10 MB.', 400));
        return;
      }
      next(httpError(`Error al subir el archivo: ${err.message}.`, 400));
      return;
    }
    if (err) {
      next(err);
      return;
    }
    next();
  });
};

function esExcelValido(buffer: Buffer, originalname: string): boolean {
  const name = originalname.toLowerCase();
  if (name.endsWith('.xlsx')) {
    return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  }
  if (name.endsWith('.xls')) {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0
    );
  }
  return false;
}

export function requireUploadedExcel(req: Request) {
  if (!req.file?.buffer?.length) {
    throw httpError('Debe enviar un archivo Excel en el campo "archivo".', 400);
  }
  if (!esExcelValido(req.file.buffer, req.file.originalname)) {
    throw httpError('El archivo no es un Excel válido.', 400);
  }
  return req.file;
}
