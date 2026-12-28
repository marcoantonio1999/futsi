const WEAK_JWT_SECRETS = new Set([
  'cambiar-este-secreto-en-produccion',
  'secret',
  'jwt_secret',
  'changeme',
]);

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function assertSecureRuntimeConfig(): void {
  const secret = process.env.JWT_SECRET?.trim() ?? '';
  if (!secret) {
    throw new Error('JWT_SECRET no está configurado.');
  }

  if (isProduction()) {
    if (secret.length < 32 || WEAK_JWT_SECRETS.has(secret)) {
      throw new Error(
        'JWT_SECRET es demasiado débil para producción. Usa un secreto aleatorio de al menos 32 caracteres.'
      );
    }
    if (!process.env.ALLOWED_ORIGINS?.trim()) {
      throw new Error(
        'ALLOWED_ORIGINS es obligatorio en producción. Indica los orígenes del frontend separados por coma.'
      );
    }
  }
}

export function corsOrigins(): string[] | false {
  const raw = process.env.ALLOWED_ORIGINS?.trim();
  if (raw) {
    return raw
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  }
  if (isProduction()) return false;
  return [
    'http://localhost:3001',
    'http://127.0.0.1:3001',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ];
}

export function jwtExpiresIn(): `${number}${'s' | 'm' | 'h' | 'd'}` | number {
  const configured = process.env.JWT_EXPIRES_IN?.trim();
  if (configured && /^\d+[smhd]$/.test(configured)) {
    return configured as `${number}${'s' | 'm' | 'h' | 'd'}`;
  }
  return '8h';
}
