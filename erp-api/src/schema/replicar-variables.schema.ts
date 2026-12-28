import { z } from 'zod';

/** Copia inputs/outputs activos de una sede origen hacia otras sedes. */
export const ReplicarVariablesSedeSchema = z.object({
  sedeOrigenId: z.string().uuid({ message: 'sedeOrigenId debe ser un UUID válido' }),
  sedeDestinoIds: z
    .array(z.string().uuid({ message: 'Cada sedeDestinoId debe ser un UUID válido' }))
    .min(1, { message: 'Indica al menos una sede destino' }),
  /** IDs concretos a replicar. Si se omite, se replica el conjunto según soloManuales (inputs) o todos (outputs). */
  variableIds: z
    .array(z.string().uuid({ message: 'Cada variableId debe ser un UUID válido' }))
    .min(1, { message: 'Indica al menos una variable' })
    .optional(),
  /** Solo aplica a inputs cuando no se envían variableIds: true = solo variables manuales. */
  soloManuales: z.boolean().default(true),
});

export type ReplicarVariablesSedeInput = z.infer<typeof ReplicarVariablesSedeSchema>;
