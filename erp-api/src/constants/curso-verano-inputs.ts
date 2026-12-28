import type { TipoValor } from '@prisma/client';

export const CODIGOS_INPUT_CURSO_VERANO = {
  inscritosSemanal: 'INSCRITOS_SEMANAL',
  inscritosDiario: 'INSCRITOS_DIARIO',
  ticketSemanal: 'TICKET_SEMANAL',
  ticketDiario: 'TICKET_DIARIO',
  inscripcionesSemana: 'INSCRIPCIONES_SEMANA',
  precioInscripcion: 'PRECIO_INSCRIPCION',
} as const;

export const INPUTS_PREDEFINIDOS_CURSO_VERANO: Array<{
  codigo: string;
  descripcion: string;
  tipoValor: TipoValor;
}> = [
  { codigo: CODIGOS_INPUT_CURSO_VERANO.inscritosSemanal, descripcion: 'Inscritos modalidad semanal', tipoValor: 'CANTIDAD' },
  { codigo: CODIGOS_INPUT_CURSO_VERANO.inscritosDiario, descripcion: 'Inscritos modalidad diaria', tipoValor: 'CANTIDAD' },
  { codigo: CODIGOS_INPUT_CURSO_VERANO.ticketSemanal, descripcion: 'Ticket semanal', tipoValor: 'MONETARIO' },
  { codigo: CODIGOS_INPUT_CURSO_VERANO.ticketDiario, descripcion: 'Ticket diario', tipoValor: 'MONETARIO' },
  {
    codigo: CODIGOS_INPUT_CURSO_VERANO.inscripcionesSemana,
    descripcion: 'Inscripciones nuevas (semana)',
    tipoValor: 'CANTIDAD',
  },
  { codigo: CODIGOS_INPUT_CURSO_VERANO.precioInscripcion, descripcion: 'Precio de inscripción', tipoValor: 'MONETARIO' },
];
