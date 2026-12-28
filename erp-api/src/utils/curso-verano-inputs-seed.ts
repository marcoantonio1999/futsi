import type { PrismaClient } from '@prisma/client';
import {
  CODIGOS_INPUT_CURSO_VERANO,
  INPUTS_PREDEFINIDOS_CURSO_VERANO,
} from '../constants/curso-verano-inputs.js';

type PreciosCurso = {
  precioSemanal: number;
  precioDiario: number;
  precioInscripcion: number;
};

export async function asegurarInputsPredefinidosCurso(
  db: PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0],
  cursoVeranoId: string,
  precios?: PreciosCurso
) {
  const existentes = await db.inputCursoVerano.findMany({
    where: { cursoVeranoId, codigo: { not: null } },
    select: { codigo: true },
  });
  const set = new Set(existentes.map((e) => e.codigo));

  const valoresIniciales: Record<string, number> = {
    [CODIGOS_INPUT_CURSO_VERANO.ticketSemanal]: precios?.precioSemanal ?? 0,
    [CODIGOS_INPUT_CURSO_VERANO.ticketDiario]: precios?.precioDiario ?? 0,
    [CODIGOS_INPUT_CURSO_VERANO.precioInscripcion]: precios?.precioInscripcion ?? 0,
  };

  const faltantes = INPUTS_PREDEFINIDOS_CURSO_VERANO.filter((i) => !set.has(i.codigo));
  if (faltantes.length > 0) {
    await db.inputCursoVerano.createMany({
      data: faltantes.map((i) => ({
        cursoVeranoId,
        codigo: i.codigo,
        descripcion: i.descripcion,
        tipoValor: i.tipoValor,
        valor: valoresIniciales[i.codigo] ?? 0,
      })),
    });
  }
}

export async function sincronizarPreciosEnInputs(
  db: PrismaClient,
  cursoVeranoId: string,
  precios: PreciosCurso
) {
  const map = [
    { codigo: CODIGOS_INPUT_CURSO_VERANO.ticketSemanal, valor: precios.precioSemanal },
    { codigo: CODIGOS_INPUT_CURSO_VERANO.ticketDiario, valor: precios.precioDiario },
    { codigo: CODIGOS_INPUT_CURSO_VERANO.precioInscripcion, valor: precios.precioInscripcion },
  ];

  for (const item of map) {
    await db.inputCursoVerano.updateMany({
      where: { cursoVeranoId, codigo: item.codigo },
      data: { valor: item.valor },
    });
  }
}
