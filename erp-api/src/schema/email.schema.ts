import { z } from 'zod';

const emailSchema = z.email({ message: 'Correo electrónico inválido' });

const destinatariosSchema = z
  .union([
    emailSchema,
    z.array(emailSchema).min(1, 'Indica al menos un destinatario').max(5, 'Máximo 5 destinatarios'),
  ])
  .transform((value) => (Array.isArray(value) ? value : [value]));

export const SendEmailSchema = z
  .object({
    to: destinatariosSchema,
    cc: z
      .union([emailSchema, z.array(emailSchema).max(5, 'Máximo 5 destinatarios en copia')])
      .optional(),
    subject: z.string().trim().min(1, 'El asunto es obligatorio').max(200),
    text: z.string().trim().max(10000).optional(),
    html: z.string().trim().max(20000).optional(),
  })
  .refine((data) => !!(data.text?.trim() || data.html?.trim()), {
    message: 'Indica el contenido del correo en text o html',
    path: ['text'],
  });

export const SendTestEmailSchema = z.object({
  to: emailSchema,
});

export const SendNotaPagoEmailSchema = z.object({
  to: emailSchema,
  cc: z
    .union([emailSchema, z.array(emailSchema).max(5, 'Máximo 5 destinatarios en copia')])
    .optional(),
  mensaje: z.string().trim().max(2000).optional(),
});

export type SendEmailInput = z.infer<typeof SendEmailSchema>;
export type SendTestEmailInput = z.infer<typeof SendTestEmailSchema>;
export type SendNotaPagoEmailInput = z.infer<typeof SendNotaPagoEmailSchema>;
