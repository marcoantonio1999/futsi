import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

function claveMaestra(): Buffer {
  const secret =
    process.env.CLAVE_AUTORIZACION_SECRET?.trim() || process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error('JWT_SECRET o CLAVE_AUTORIZACION_SECRET debe estar configurado.');
  }
  return createHash('sha256').update(`filial-clave-autorizacion:v1:${secret}`).digest();
}

/** AES-256-GCM. Formato: v1:iv:tag:ciphertext (base64url). */
export function cifrarClaveAutorizacion(plano: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', claveMaestra(), iv);
  const enc = Buffer.concat([cipher.update(plano, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    'v1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    enc.toString('base64url'),
  ].join(':');
}

export function descifrarClaveAutorizacion(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Formato de clave cifrada inválido.');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('Formato de clave cifrada inválido.');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    claveMaestra(),
    Buffer.from(ivB64, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const plano = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]);
  return plano.toString('utf8');
}
