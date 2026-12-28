import type { DiaSemana } from '@prisma/client';

export type HorarioDefectoSlot = {
  diaSemana: DiaSemana;
  horaInicio: string;
  horaFin: string;
};

/** Horario plantilla al crear una sede o grupo nuevo. */
export const HORARIOS_ENTRENAMIENTO_DEFECTO: HorarioDefectoSlot[] = [
  { diaSemana: 'LUNES', horaInicio: '18:00', horaFin: '20:00' },
  { diaSemana: 'MIERCOLES', horaInicio: '18:00', horaFin: '20:00' },
  { diaSemana: 'VIERNES', horaInicio: '18:00', horaFin: '20:00' },
];
