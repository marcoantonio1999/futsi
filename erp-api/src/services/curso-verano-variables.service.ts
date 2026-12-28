import type { ModoDescuento, Prisma, TipoValor } from '@prisma/client';
import db from '../config/database.js';
import type {
  CreateInputCursoVeranoInput,
  CreateOutputCursoVeranoInput,
  UpdateInputCursoVeranoInput,
  UpdateOutputCursoVeranoInput,
  UpsertDescuentosCursoVeranoInput,
} from '../schema/curso-verano.schema.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import { assertSedeAccess } from '../utils/sedeAccess.js';
import { asegurarInputsPredefinidosCurso } from '../utils/curso-verano-inputs-seed.js';

const inputSelect = {
  id: true,
  cursoVeranoId: true,
  codigo: true,
  descripcion: true,
  valor: true,
  tipoValor: true,
  activo: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.InputCursoVeranoSelect;

const outputSelect = {
  id: true,
  cursoVeranoId: true,
  descripcion: true,
  valor: true,
  tipoValor: true,
  activo: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.OutputCursoVeranoSelect;

function formatInput(i: Prisma.InputCursoVeranoGetPayload<{ select: typeof inputSelect }>) {
  return {
    id: i.id,
    cursoVeranoId: i.cursoVeranoId,
    codigo: i.codigo,
    descripcion: i.descripcion,
    valor: Number(i.valor),
    tipoValor: i.tipoValor as TipoValor,
    predefinido: i.codigo !== null,
    activo: i.activo,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
  };
}

function formatOutput(o: Prisma.OutputCursoVeranoGetPayload<{ select: typeof outputSelect }>) {
  return {
    id: o.id,
    cursoVeranoId: o.cursoVeranoId,
    descripcion: o.descripcion,
    valor: Number(o.valor),
    tipoValor: o.tipoValor as TipoValor,
    activo: o.activo,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
  };
}

export class CursoVeranoVariablesService {
  private async getCursoId(cursoId: string, user: AuthUser) {
    const curso = await db.cursoVerano.findUnique({
      where: { id: cursoId },
      select: { id: true, sedeId: true },
    });
    if (!curso) throw httpError('Curso de verano no encontrado.', 404);
    assertSedeAccess(user, curso.sedeId);
    return curso;
  }

  async listarInputs(user: AuthUser, cursoId: string, incluirInactivos = false) {
    const curso = await this.getCursoId(cursoId, user);
    await asegurarInputsPredefinidosCurso(db, curso.id);

    const inputs = await db.inputCursoVerano.findMany({
      where: { cursoVeranoId: cursoId, ...(incluirInactivos ? {} : { activo: true }) },
      select: inputSelect,
      orderBy: [{ codigo: 'asc' }, { descripcion: 'asc' }],
    });
    return inputs.map(formatInput);
  }

  async crearInput(user: AuthUser, cursoId: string, data: CreateInputCursoVeranoInput) {
    await this.getCursoId(cursoId, user);
    const input = await db.inputCursoVerano.create({
      data: {
        cursoVeranoId: cursoId,
        descripcion: data.descripcion,
        valor: data.valor,
        tipoValor: data.tipoValor,
      },
      select: inputSelect,
    });
    return formatInput(input);
  }

  async actualizarInput(user: AuthUser, cursoId: string, inputId: string, data: UpdateInputCursoVeranoInput) {
    await this.getCursoId(cursoId, user);
    const actual = await db.inputCursoVerano.findFirst({
      where: { id: inputId, cursoVeranoId: cursoId },
      select: { id: true, codigo: true },
    });
    if (!actual) throw httpError('Input no encontrado.', 404);

    const input = await db.inputCursoVerano.update({
      where: { id: inputId },
      data: {
        ...(data.descripcion !== undefined && { descripcion: data.descripcion }),
        ...(data.valor !== undefined && { valor: data.valor }),
        ...(data.tipoValor !== undefined && { tipoValor: data.tipoValor }),
        ...(data.activo !== undefined && { activo: data.activo }),
      },
      select: inputSelect,
    });
    return formatInput(input);
  }

  async listarOutputs(user: AuthUser, cursoId: string, incluirInactivos = false) {
    await this.getCursoId(cursoId, user);
    const outputs = await db.outputCursoVerano.findMany({
      where: { cursoVeranoId: cursoId, ...(incluirInactivos ? {} : { activo: true }) },
      select: outputSelect,
      orderBy: { descripcion: 'asc' },
    });
    return outputs.map(formatOutput);
  }

  async crearOutput(user: AuthUser, cursoId: string, data: CreateOutputCursoVeranoInput) {
    await this.getCursoId(cursoId, user);
    const output = await db.outputCursoVerano.create({
      data: {
        cursoVeranoId: cursoId,
        descripcion: data.descripcion,
        valor: data.valor,
        tipoValor: data.tipoValor,
      },
      select: outputSelect,
    });
    return formatOutput(output);
  }

  async actualizarOutput(
    user: AuthUser,
    cursoId: string,
    outputId: string,
    data: UpdateOutputCursoVeranoInput
  ) {
    await this.getCursoId(cursoId, user);
    const actual = await db.outputCursoVerano.findFirst({
      where: { id: outputId, cursoVeranoId: cursoId },
    });
    if (!actual) throw httpError('Output no encontrado.', 404);

    const output = await db.outputCursoVerano.update({
      where: { id: outputId },
      data: {
        ...(data.descripcion !== undefined && { descripcion: data.descripcion }),
        ...(data.valor !== undefined && { valor: data.valor }),
        ...(data.tipoValor !== undefined && { tipoValor: data.tipoValor }),
        ...(data.activo !== undefined && { activo: data.activo }),
      },
      select: outputSelect,
    });
    return formatOutput(output);
  }

  async listarDescuentos(user: AuthUser, cursoId: string) {
    await this.getCursoId(cursoId, user);
    const tipos = await db.tipoDescuento.findMany({
      where: { activo: true },
      orderBy: { codigo: 'asc' },
    });
    const montos = await db.montoDescuentoCursoVerano.findMany({
      where: { cursoVeranoId: cursoId },
      include: { tipoDescuento: { select: { id: true, codigo: true, descripcion: true, activo: true } } },
    });
    const map = new Map(montos.map((m) => [m.tipoDescuentoId, m]));

    return {
      cursoVeranoId: cursoId,
      montos: tipos.map((t) => {
        const m = map.get(t.id);
        return {
          tipoDescuentoId: t.id,
          tipoDescuento: t,
          modoDescuento: (m?.modoDescuento ?? null) as ModoDescuento | null,
          monto: m ? Number(m.monto) : null,
          configuradoPor: m?.configuradoPor ?? null,
          updatedAt: m?.updatedAt.toISOString() ?? null,
        };
      }),
    };
  }

  async configurarDescuentos(user: AuthUser, cursoId: string, data: UpsertDescuentosCursoVeranoInput) {
    await this.getCursoId(cursoId, user);

    await db.$transaction(
      data.montos.map((m) =>
        db.montoDescuentoCursoVerano.upsert({
          where: {
            cursoVeranoId_tipoDescuentoId: {
              cursoVeranoId: cursoId,
              tipoDescuentoId: m.tipoDescuentoId,
            },
          },
          update: {
            modoDescuento: m.modoDescuento,
            monto: m.monto,
            configuradoPor: user.id,
          },
          create: {
            cursoVeranoId: cursoId,
            tipoDescuentoId: m.tipoDescuentoId,
            modoDescuento: m.modoDescuento,
            monto: m.monto,
            configuradoPor: user.id,
          },
        })
      )
    );

    return this.listarDescuentos(user, cursoId);
  }
}
