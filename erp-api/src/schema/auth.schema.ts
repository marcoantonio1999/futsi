import { z } from 'zod';

export const LoginSchema = z.object({
  email: z.email({ message: 'Correo electrónico inválido' }),
  password: z.string().min(1, { message: 'La contraseña es obligatoria' }),
});

export const UpdateMiPasswordSchema = z
  .object({
    passwordActual: z.string().min(1, { message: 'La contraseña actual es obligatoria' }),
    passwordNuevo: z
      .string()
      .min(8, { message: 'La nueva contraseña debe tener al menos 8 caracteres' }),
    passwordNuevoConfirmacion: z.string().min(1, { message: 'Confirma la nueva contraseña' }),
  })
  .refine((data) => data.passwordNuevo === data.passwordNuevoConfirmacion, {
    message: 'La confirmación no coincide con la nueva contraseña',
    path: ['passwordNuevoConfirmacion'],
  });

export type UpdateMiPasswordInput = z.infer<typeof UpdateMiPasswordSchema>;

export const MisPermisosQuerySchema = z.object({
  agrupado: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
