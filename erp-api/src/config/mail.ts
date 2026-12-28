export type MailConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string | undefined;
  pass: string | undefined;
  from: string;
  replyTo: string | undefined;
};

function parsePort(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const port = Number.parseInt(value, 10);
  return Number.isFinite(port) ? port : fallback;
}

function parseSecure(value: string | undefined, port: number): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return port === 465;
}

export function getMailConfig(): MailConfig | null {
  const host = process.env.SMTP_HOST?.trim();
  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();

  if (!host || !from) return null;

  const port = parsePort(process.env.SMTP_PORT, 587);
  const secure = parseSecure(process.env.SMTP_SECURE, port);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const replyTo = process.env.SMTP_REPLY_TO?.trim();

  return {
    host,
    port,
    secure,
    user,
    pass,
    from,
    replyTo,
  };
}

export function getMailEstadoPublico() {
  const config = getMailConfig();
  return {
    configurado: !!config,
    host: config?.host ?? null,
    port: config?.port ?? null,
    secure: config?.secure ?? null,
    from: config?.from ?? null,
    replyTo: config?.replyTo ?? null,
    requiereAutenticacion: !!(config?.user && config?.pass),
  };
}
