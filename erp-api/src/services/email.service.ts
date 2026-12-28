import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { getMailConfig, getMailEstadoPublico } from '../config/mail.js';
import type { AuthUser } from '../types/auth.types.js';
import type {
  SendEmailInput,
  SendNotaPagoEmailInput,
  SendTestEmailInput,
} from '../schema/email.schema.js';
import { NotaPagoService } from './nota-pago.service.js';
import { nombreArchivoNotaPago } from './nota-pago-pdf.service.js';
import { httpError } from '../utils/httpError.js';
import { formatMoneyMx } from '../utils/money.js';
import {
  debeMostrarContraparteNota,
  etiquetaContraparteNota,
  resolverNombreContraparteNota,
  tituloComprobanteNota,
} from '../utils/nota-pago-display.js';
import { formatFechaHoraCdmx } from '../utils/zona-horaria.js';

type EmailAttachment = {
  filename: string;
  content: Buffer;
  contentType?: string;
};

type SendMailOptions = {
  to: string[];
  cc?: string[];
  subject: string;
  text?: string;
  html?: string;
  attachments?: EmailAttachment[];
};

let transporterCache: Transporter | null = null;

function normalizarDestinatarios(value: string | string[] | undefined): string[] | undefined {
  if (!value) return undefined;
  return Array.isArray(value) ? value : [value];
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function plantillaBaseHtml(titulo: string, cuerpo: string): string {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(titulo)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f5;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;">
          <tr>
            <td style="background:#00843D;padding:20px 24px;">
              <div style="color:#ffffff;font-size:20px;font-weight:bold;">B-Power</div>
              <div style="color:#d1fae5;font-size:13px;margin-top:4px;">${escapeHtml(titulo)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;font-size:14px;line-height:1.6;">${cuerpo}</td>
          </tr>
          <tr>
            <td style="padding:16px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:11px;color:#6b7280;">
              Este correo fue enviado automáticamente por FutSi Technology. No respondas a este mensaje.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function getTransporter(): Transporter {
  const config = getMailConfig();
  if (!config) {
    throw httpError(
      'El servicio de correo no está configurado. Define SMTP_HOST y SMTP_FROM en las variables de entorno.',
      503
    );
  }

  if (!transporterCache) {
    transporterCache = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth:
        config.user && config.pass
          ? {
              user: config.user,
              pass: config.pass,
            }
          : undefined,
    });
  }

  return transporterCache;
}

export class EmailService {
  private readonly notaPagoService = new NotaPagoService();

  obtenerEstado() {
    return getMailEstadoPublico();
  }

  async verificarConexion() {
    const transporter = getTransporter();
    await transporter.verify();
    return { ok: true, ...getMailEstadoPublico() };
  }

  private async enviarCorreo(options: SendMailOptions) {
    const config = getMailConfig();
    if (!config) {
      throw httpError('El servicio de correo no está configurado.', 503);
    }

    const transporter = getTransporter();
    const info = await transporter.sendMail({
      from: config.from,
      ...(config.replyTo ? { replyTo: config.replyTo } : {}),
      to: options.to.join(', '),
      ...(options.cc?.length ? { cc: options.cc.join(', ') } : {}),
      subject: options.subject,
      ...(options.text ? { text: options.text } : {}),
      ...(options.html ? { html: options.html } : {}),
      ...(options.attachments?.length ? { attachments: options.attachments } : {}),
    });

    return {
      messageId: info.messageId,
      accepted: info.accepted as string[],
      rejected: info.rejected as string[],
      to: options.to,
      cc: options.cc ?? [],
      subject: options.subject,
    };
  }

  async enviar(_user: AuthUser, input: SendEmailInput) {
    const cc = normalizarDestinatarios(input.cc);
    return this.enviarCorreo({
      to: input.to,
      ...(cc ? { cc } : {}),
      subject: input.subject,
      ...(input.text ? { text: input.text } : {}),
      ...(input.html ? { html: input.html } : {}),
    });
  }

  async enviarPrueba(_user: AuthUser, input: SendTestEmailInput) {
    const html = plantillaBaseHtml(
      'Correo de prueba',
      `<p>Hola,</p>
       <p>Este es un correo de prueba del sistema <strong>B-Power</strong>.</p>
       <p>Si recibiste este mensaje, la configuración SMTP es correcta.</p>`
    );

    return this.enviarCorreo({
      to: [input.to],
      subject: 'Prueba de correo — B-Power',
      text: 'Este es un correo de prueba del sistema B-Power. Si lo recibiste, la configuración SMTP es correcta.',
      html,
    });
  }

  async enviarNotaPago(user: AuthUser, notaId: string, input: SendNotaPagoEmailInput) {
    const nota = await this.notaPagoService.obtenerPorId(user, notaId);
    const { pdf, filename } = await this.notaPagoService.generarPdfPorId(user, notaId);
    const cc = normalizarDestinatarios(input.cc);

    const esEgreso = nota.tipoComprobante === 'EGRESO';
    const titulo = tituloComprobanteNota(esEgreso, 'email');
    const contraparte = resolverNombreContraparteNota(nota);
    const etiquetaContraparte = etiquetaContraparteNota(esEgreso);
    const mostrarContraparte = debeMostrarContraparteNota(nota);
    const fechaTexto = nota.fechaPagoTexto ?? formatFechaHoraCdmx(nota.fechaPago);

    const lineasResumen = [
      `<p><strong>Folio:</strong> ${escapeHtml(nota.folio)}</p>`,
      `<p><strong>Sede:</strong> ${escapeHtml(nota.sede.nombre)}</p>`,
    ];
    if (mostrarContraparte) {
      lineasResumen.push(
        `<p><strong>${etiquetaContraparte}:</strong> ${escapeHtml(contraparte)}</p>`
      );
    }
    lineasResumen.push(
      `<p><strong>Concepto:</strong> ${escapeHtml(nota.concepto)}</p>`,
      `<p><strong>Fecha:</strong> ${escapeHtml(fechaTexto)}</p>`
    );

    if (nota.tieneDescuento) {
      lineasResumen.push(
        `<p><strong>Subtotal:</strong> ${formatMoneyMx(nota.montoBruto)}</p>`,
        `<p><strong>Descuento${nota.motivoDescuento ? ` (${escapeHtml(nota.motivoDescuento)})` : ''}:</strong> - ${formatMoneyMx(nota.montoDescuento)}</p>`,
        `<p><strong>Total pagado:</strong> ${formatMoneyMx(nota.montoNeto)}</p>`
      );
    } else {
      lineasResumen.push(
        `<p><strong>Total ${esEgreso ? 'egresado' : 'pagado'}:</strong> ${formatMoneyMx(nota.montoNeto)}</p>`
      );
    }

    const mensajePersonalizado = input.mensaje?.trim()
      ? `<p style="margin-bottom:16px;">${escapeHtml(input.mensaje).replaceAll('\n', '<br />')}</p>`
      : `<p>Adjuntamos tu comprobante de ${esEgreso ? 'egreso' : 'pago'}.</p>`;

    const html = plantillaBaseHtml(
      titulo,
      `${mensajePersonalizado}
       ${lineasResumen.join('\n')}
       <p style="margin-top:16px;">El PDF del comprobante va adjunto a este correo.</p>`
    );

    const text = [
      input.mensaje?.trim() || `Adjuntamos tu comprobante de ${esEgreso ? 'egreso' : 'pago'}.`,
      '',
      `Folio: ${nota.folio}`,
      `Sede: ${nota.sede.nombre}`,
      ...(mostrarContraparte ? [`${etiquetaContraparte}: ${contraparte}`] : []),
      `Concepto: ${nota.concepto}`,
      `Fecha: ${fechaTexto}`,
      nota.tieneDescuento
        ? `Subtotal: ${formatMoneyMx(nota.montoBruto)}\nDescuento: -${formatMoneyMx(nota.montoDescuento)}\nTotal pagado: ${formatMoneyMx(nota.montoNeto)}`
        : `Total: ${formatMoneyMx(nota.montoNeto)}`,
      '',
      'El PDF del comprobante va adjunto.',
    ].join('\n');

    const resultado = await this.enviarCorreo({
      to: [input.to],
      ...(cc ? { cc } : {}),
      subject: `${titulo} ${nota.folio} — B-Power`,
      text,
      html,
      attachments: [
        {
          filename: filename || nombreArchivoNotaPago(nota.folio, nota.tipoComprobante),
          content: pdf,
          contentType: 'application/pdf',
        },
      ],
    });

    return {
      ...resultado,
      notaPago: {
        id: nota.id,
        folio: nota.folio,
        tipoComprobante: nota.tipoComprobante,
        montoNeto: nota.montoNeto,
        tieneDescuento: nota.tieneDescuento,
      },
    };
  }
}
