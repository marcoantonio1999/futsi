import { z } from 'zod';

export const ImportAlumnosExcelFormSchema = z.object({
  grupoId: z.uuid({ message: 'ID de grupo inválido' }).optional(),
});

export type ImportAlumnosExcelForm = z.infer<typeof ImportAlumnosExcelFormSchema>;
