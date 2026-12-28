import { z } from 'zod';
import { esPermisoValido } from '../constants/permisos.js';
import { requiereSedeAsignada, Rol } from '../constants/roles.js';

const rolEnum = z.enum([
  Rol.ADMIN,
  Rol.CONTADOR,
  Rol.COORDINADOR,
  Rol.ENTRENADOR,
  Rol.CAJERO,
  Rol.GERENTE_ZONA,
]);

export const CreateUsuarioAdminSchema = z
  .object({
    email: z.email({ message: 'Correo electrónico inválido' }),
    nombre: z.string().min(1, { message: 'El nombre es obligatorio' }),
    password: z.string().min(8, { message: 'La contraseña debe tener al menos 8 caracteres' }),
    rol: rolEnum,
    sedeId: z.uuid({ message: 'ID de sede inválido' }).optional(),
  })
  .refine((data) => !requiereSedeAsignada(data.rol) || data.sedeId !== undefined, {
    message: 'Este rol debe tener una sede asignada',
    path: ['sedeId'],
  });

export const ListUsuariosAdminQuerySchema = z.object({
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  rol: rolEnum.optional(),
});

export const UpdateUsuarioAdminSchema = z
  .object({
    nombre: z.string().min(1).optional(),
    rol: rolEnum.optional(),
    sedeId: z.string().uuid().nullable().optional(),
    activo: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar',
  });

export const UpdatePermisosUsuarioSchema = z
  .object({
    usarPermisosRol: z.boolean(),
    permisos: z.array(z.string().refine(esPermisoValido, { message: 'Permiso inválido' })).optional(),
  })
  .refine((data) => data.usarPermisosRol || (data.permisos !== undefined && data.permisos.length > 0), {
    message: 'Indica permisos personalizados o usa usarPermisosRol: true',
  });

export const CatalogoPermisosQuerySchema = z.object({
  modulo: z.string().min(1).optional(),
  agrupado: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export type CreateUsuarioAdminInput = z.infer<typeof CreateUsuarioAdminSchema>;
export type ListUsuariosAdminQuery = z.infer<typeof ListUsuariosAdminQuerySchema>;
export type UpdateUsuarioAdminInput = z.infer<typeof UpdateUsuarioAdminSchema>;
export type UpdatePermisosUsuarioInput = z.infer<typeof UpdatePermisosUsuarioSchema>;
export type CatalogoPermisosQuery = z.infer<typeof CatalogoPermisosQuerySchema>;
