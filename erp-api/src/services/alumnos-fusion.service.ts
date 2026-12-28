import { AccionCatalogo, EntidadCatalogo } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import { httpError } from '../utils/httpError.js';
import {
  etiquetaMotivoNombreSimilar,
  nombresJugadorSimilares,
  normalizarNombrePersona,
  type MotivoNombreSimilar,
} from '../utils/nombre-similar.js';
import { registrarBajaCatalogo } from './registro-baja-catalogo.service.js';
import { ClavesAutorizacionService } from './claves-autorizacion.service.js';

function clavePersona(nombre: string, apellido: string): string {
  return normalizarNombrePersona(`${nombre} ${apellido}`);
}

function nombreCompleto(nombre: string, apellido: string): string {
  return `${nombre} ${apellido}`.trim();
}

/** Union-Find para agrupar fichas parecidas dentro de una sede. */
class UnionFind {
  private parent: number[];
  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
  }
  find(i: number): number {
    let p = i;
    while (this.parent[p] !== p) p = this.parent[p]!;
    let cur = i;
    while (this.parent[cur] !== cur) {
      const next = this.parent[cur]!;
      this.parent[cur] = p;
      cur = next;
    }
    return p;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[rb] = ra;
  }
}

type AlumnoFusionRow = {
  id: string;
  nombre: string;
  apellido: string;
  numero: number | null;
  numeroCliente: string;
  numeroUsuario: number;
  activo: boolean;
  createdAt: Date;
  grupoId: string;
  telefono: string | null;
  fotoUrl: string | null;
  padreTutor: string | null;
  fechaNac: Date | null;
  grupo: {
    id: string;
    nombre: string;
    sedeId: string;
    activo: boolean;
    sede: { id: string; nombre: string };
  };
  _count: {
    pagos: number;
    asistencias: number;
    movimientosFinancieros: number;
    notasPago: number;
    equiposTorneo: number;
    inscripcionesCursoVerano: number;
  };
};

const alumnoFusionSelect = {
  id: true,
  nombre: true,
  apellido: true,
  numero: true,
  numeroCliente: true,
  numeroUsuario: true,
  activo: true,
  createdAt: true,
  grupoId: true,
  telefono: true,
  fotoUrl: true,
  padreTutor: true,
  fechaNac: true,
  grupo: {
    select: {
      id: true,
      nombre: true,
      sedeId: true,
      activo: true,
      sede: { select: { id: true, nombre: true } },
    },
  },
  _count: {
    select: {
      pagos: true,
      asistencias: true,
      movimientosFinancieros: true,
      notasPago: true,
      equiposTorneo: true,
      inscripcionesCursoVerano: true,
    },
  },
} as const;

function resumenAlumno(a: AlumnoFusionRow) {
  return {
    id: a.id,
    nombre: a.nombre,
    apellido: a.apellido,
    nombreCompleto: nombreCompleto(a.nombre, a.apellido),
    numero: a.numero,
    numeroCliente: a.numeroCliente,
    numeroUsuario: a.numeroUsuario,
    activo: a.activo,
    createdAt: a.createdAt.toISOString(),
    grupoId: a.grupoId,
    grupoNombre: a.grupo.nombre,
    grupoActivo: a.grupo.activo !== false,
    sedeId: a.grupo.sedeId,
    sedeNombre: a.grupo.sede.nombre,
    telefono: a.telefono,
    tieneFoto: Boolean(a.fotoUrl),
    conteos: {
      pagos: a._count.pagos,
      asistencias: a._count.asistencias,
      movimientos: a._count.movimientosFinancieros,
      notasPago: a._count.notasPago,
      equiposTorneo: a._count.equiposTorneo,
      cursosVerano: a._count.inscripcionesCursoVerano,
    },
  };
}

export class AlumnosFusionService {
  private claves = new ClavesAutorizacionService();

  /**
   * Sugiere grupos de fichas iguales o parecidas (typo / nombre parcial)
   * dentro de la misma sede.
   */
  async listarDuplicadosSugeridos(opts?: { sedeId?: string }) {
    const alumnos = (await db.alumno.findMany({
      ...(opts?.sedeId ? { where: { grupo: { sedeId: opts.sedeId } } } : {}),
      select: alumnoFusionSelect,
      orderBy: { createdAt: 'asc' },
    })) as unknown as AlumnoFusionRow[];

    // Agrupar primero por sede para no cruzar sedes.
    const porSede = new Map<string, AlumnoFusionRow[]>();
    for (const a of alumnos) {
      const list = porSede.get(a.grupo.sedeId) ?? [];
      list.push(a);
      porSede.set(a.grupo.sedeId, list);
    }

    const grupos: Array<{
      clave: string;
      nombreCompleto: string;
      sedeId: string;
      sedeNombre: string;
      tipoCoincidencia: MotivoNombreSimilar;
      motivo: string;
      mantener: ReturnType<typeof resumenAlumno>;
      duplicados: ReturnType<typeof resumenAlumno>[];
      sugerencia: string;
    }> = [];

    for (const [, listaSede] of porSede) {
      if (listaSede.length < 2) continue;
      const uf = new UnionFind(listaSede.length);
      const motivoPar = new Map<string, MotivoNombreSimilar>();

      for (let i = 0; i < listaSede.length; i++) {
        const a = listaSede[i]!;
        for (let j = i + 1; j < listaSede.length; j++) {
          const b = listaSede[j]!;
          const sim = nombresJugadorSimilares(a.nombre, a.apellido, b.nombre, b.apellido);
          if (!sim.match || !sim.motivo) continue;
          uf.union(i, j);
          const key = `${Math.min(i, j)}-${Math.max(i, j)}`;
          motivoPar.set(key, sim.motivo);
        }
      }

      const clusters = new Map<number, number[]>();
      for (let i = 0; i < listaSede.length; i++) {
        const root = uf.find(i);
        const arr = clusters.get(root) ?? [];
        arr.push(i);
        clusters.set(root, arr);
      }

      for (const idxs of clusters.values()) {
        if (idxs.length < 2) continue;
        const list = idxs.map((i) => listaSede[i]!);
        const ordenados = [...list].sort(
          (x, y) => x.createdAt.getTime() - y.createdAt.getTime()
        );
        const mantener = ordenados[0]!;
        const duplicados = ordenados.slice(1);

        let tipo: MotivoNombreSimilar = 'exacto';
        for (let i = 0; i < idxs.length; i++) {
          for (let j = i + 1; j < idxs.length; j++) {
            const ia = idxs[i]!;
            const ib = idxs[j]!;
            const m = motivoPar.get(`${Math.min(ia, ib)}-${Math.max(ia, ib)}`);
            if (m === 'parecido') tipo = 'parecido';
            else if (m === 'contenido' && tipo === 'exacto') tipo = 'contenido';
          }
        }

        grupos.push({
          clave: clavePersona(mantener.nombre, mantener.apellido),
          nombreCompleto: nombreCompleto(mantener.nombre, mantener.apellido),
          sedeId: mantener.grupo.sedeId,
          sedeNombre: mantener.grupo.sede.nombre,
          tipoCoincidencia: tipo,
          motivo: etiquetaMotivoNombreSimilar(tipo),
          mantener: resumenAlumno(mantener),
          duplicados: duplicados.map(resumenAlumno),
          sugerencia: `Posible mismo jugador (${etiquetaMotivoNombreSimilar(tipo).toLowerCase()}). Migrar ${duplicados.length} ficha(s) hacia la creada el ${mantener.createdAt.toISOString().slice(0, 10)} y dar de baja el duplicado.`,
        });
      }
    }

    grupos.sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));
    return { totalGrupos: grupos.length, grupos };
  }

  private async cargarPar(
    alumnoIdA: string,
    alumnoIdB: string
  ): Promise<{ mantener: AlumnoFusionRow; duplicado: AlumnoFusionRow }> {
    if (alumnoIdA === alumnoIdB) {
      throw httpError('Debes indicar dos fichas distintas.', 400);
    }
    const rows = (await db.alumno.findMany({
      where: { id: { in: [alumnoIdA, alumnoIdB] } },
      select: alumnoFusionSelect,
    })) as unknown as AlumnoFusionRow[];
    if (rows.length !== 2) throw httpError('Uno o ambos jugadores no existen.', 404);
    const a = rows[0]!;
    const b = rows[1]!;
    if (a.grupo.sedeId !== b.grupo.sedeId) {
      throw httpError('Solo se pueden fusionar fichas de la misma sede.', 400);
    }
    const sim = nombresJugadorSimilares(a.nombre, a.apellido, b.nombre, b.apellido);
    if (!sim.match) {
      throw httpError(
        'Los nombres no son iguales ni lo bastante parecidos. Confirma que se trata del mismo jugador antes de migrar.',
        400
      );
    }
    const [mantener, duplicado] =
      a.createdAt.getTime() <= b.createdAt.getTime() ? [a, b] : [b, a];
    return { mantener, duplicado };
  }

  async previsualizar(alumnoIdA: string, alumnoIdB: string) {
    const { mantener, duplicado } = await this.cargarPar(alumnoIdA, alumnoIdB);
    const keepId = mantener.id;
    const dupId = duplicado.id;

    const [
      pagosDup,
      movsDup,
      asistDup,
      notasDup,
      notasUniDup,
      gruposCobroDup,
      justAdeudoDup,
      justPagoDup,
      equiposDup,
      inscCvDup,
      snapshotsDup,
      histDup,
      verifDup,
    ] = await Promise.all([
      db.pago.count({ where: { alumnoId: dupId } }),
      db.movimientoFinanciero.count({ where: { jugadorId: dupId } }),
      db.registroAsistencia.count({ where: { alumnoId: dupId } }),
      db.notaPago.count({ where: { alumnoId: dupId } }),
      db.notaPagoUnificada.count({ where: { alumnoId: dupId } }),
      db.grupoCobro.count({ where: { alumnoId: dupId } }),
      db.justificacionAdeudoAlumno.count({ where: { alumnoId: dupId } }),
      db.justificacionPago.count({ where: { alumnoId: dupId } }),
      db.alumnoEquipo.count({ where: { alumnoId: dupId } }),
      db.inscripcionCursoVerano.count({ where: { alumnoId: dupId } }),
      db.alumnoTemporadaSnapshot.count({ where: { alumnoId: dupId } }),
      db.historialDeudaBaja.count({ where: { alumnoId: dupId } }),
      db.verificacionDescuentoPago.count({ where: { alumnoId: dupId } }),
    ]);

    const migrarGrupo =
      mantener.grupo.activo === false && duplicado.grupoId !== mantener.grupoId;

    return {
      mantener: resumenAlumno(mantener),
      duplicado: resumenAlumno(duplicado),
      migracion: {
        destino: keepId,
        origen: dupId,
        regla: 'Siempre se conservan los datos en la ficha creada primero.',
        migrarGrupo,
        grupoDestinoId: migrarGrupo ? duplicado.grupoId : mantener.grupoId,
        grupoDestinoNombre: migrarGrupo
          ? duplicado.grupo.nombre
          : mantener.grupo.nombre,
        notaGrupo: migrarGrupo
          ? `El grupo de la ficha antigua (${mantener.grupo.nombre}) está inactivo: se moverá a ${duplicado.grupo.nombre}.`
          : 'El grupo de la ficha antigua permanece igual.',
        registrosAMover: {
          pagos: pagosDup,
          movimientos: movsDup,
          asistencias: asistDup,
          notasPago: notasDup,
          notasPagoUnificadas: notasUniDup,
          gruposCobro: gruposCobroDup,
          justificacionesAdeudo: justAdeudoDup,
          justificacionesPago: justPagoDup,
          equiposTorneo: equiposDup,
          inscripcionesCursoVerano: inscCvDup,
          snapshotsTemporada: snapshotsDup,
          historialDeudaBaja: histDup,
          verificacionesDescuento: verifDup,
        },
        despues: 'La ficha duplicada queda dada de baja (no se elimina el historial de auditoría).',
      },
    };
  }

  /**
   * Migra todo del duplicado (más reciente) al mantener (más antiguo) y da de baja el duplicado.
   * Requiere clave personal de admin/coordinador.
   */
  async migrar(
    alumnoIdA: string,
    alumnoIdB: string,
    claveAutorizacion: string,
    user: AuthUser
  ) {
    await this.claves.verificarClavePersonal(claveAutorizacion);
    const preview = await this.previsualizar(alumnoIdA, alumnoIdB);
    const keepId = preview.mantener.id;
    const dupId = preview.duplicado.id;

    const resultado = await db.$transaction(async (tx) => {
      // Uniques: eliminar del duplicado lo que ya tiene el keep
      const mesesAdeudoKeep = new Set(
        (
          await tx.justificacionAdeudoAlumno.findMany({
            where: { alumnoId: keepId },
            select: { mes: true },
          })
        ).map((r) => r.mes)
      );
      await tx.justificacionAdeudoAlumno.deleteMany({
        where: { alumnoId: dupId, mes: { in: [...mesesAdeudoKeep] } },
      });
      await tx.justificacionAdeudoAlumno.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });

      const mesesPagoKeep = new Set(
        (
          await tx.justificacionPago.findMany({
            where: { alumnoId: keepId },
            select: { mes: true },
          })
        ).map((r) => r.mes)
      );
      await tx.justificacionPago.deleteMany({
        where: { alumnoId: dupId, mes: { in: [...mesesPagoKeep] } },
      });
      await tx.justificacionPago.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });

      const equiposKeep = new Set(
        (
          await tx.alumnoEquipo.findMany({
            where: { alumnoId: keepId },
            select: { equipoTorneoId: true },
          })
        ).map((r) => r.equipoTorneoId)
      );
      await tx.alumnoEquipo.deleteMany({
        where: { alumnoId: dupId, equipoTorneoId: { in: [...equiposKeep] } },
      });
      await tx.alumnoEquipo.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });

      const inscKeep = new Set(
        (
          await tx.inscripcionCursoVerano.findMany({
            where: { alumnoId: keepId },
            select: { cursoVeranoId: true },
          })
        ).map((r) => r.cursoVeranoId)
      );
      await tx.inscripcionCursoVerano.deleteMany({
        where: {
          alumnoId: dupId,
          cursoVeranoId: { in: [...inscKeep] },
        },
      });
      await tx.inscripcionCursoVerano.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });

      const snapsKeep = await tx.alumnoTemporadaSnapshot.findMany({
        where: { alumnoId: keepId },
        select: { temporadaId: true, momento: true },
      });
      for (const s of snapsKeep) {
        await tx.alumnoTemporadaSnapshot.deleteMany({
          where: {
            alumnoId: dupId,
            temporadaId: s.temporadaId,
            momento: s.momento,
          },
        });
      }
      await tx.alumnoTemporadaSnapshot.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });

      // Reasignaciones directas
      const pagos = await tx.pago.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });
      const movimientos = await tx.movimientoFinanciero.updateMany({
        where: { jugadorId: dupId },
        data: { jugadorId: keepId },
      });
      const asistencias = await tx.registroAsistencia.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });
      const notasPago = await tx.notaPago.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });
      const notasUni = await tx.notaPagoUnificada.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });
      const gruposCobro = await tx.grupoCobro.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });
      const hist = await tx.historialDeudaBaja.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });
      const verif = await tx.verificacionDescuentoPago.updateMany({
        where: { alumnoId: dupId },
        data: { alumnoId: keepId },
      });

      // Completar perfil del keep con datos faltantes del duplicado.
      // Si el grupo de la ficha antigua está inactivo, usar el del duplicado.
      const keep = await tx.alumno.findUniqueOrThrow({
        where: { id: keepId },
        include: { grupo: { select: { id: true, activo: true, nombre: true } } },
      });
      const dup = await tx.alumno.findUniqueOrThrow({
        where: { id: dupId },
        select: {
          grupoId: true,
          telefono: true,
          fotoUrl: true,
          padreTutor: true,
          padreTutorEmail: true,
          padreTutor2: true,
          padreTutor2Telefono: true,
          padreTutor2Email: true,
          fechaNac: true,
          numero: true,
          clasificacionEP: true,
          tipoMiembro: true,
        },
      });
      const migrarGrupo = keep.grupo.activo === false && dup.grupoId !== keep.grupoId;
      await tx.alumno.update({
        where: { id: keepId },
        data: {
          ...(migrarGrupo ? { grupoId: dup.grupoId } : {}),
          telefono: keep.telefono || dup.telefono,
          fotoUrl: keep.fotoUrl || dup.fotoUrl,
          padreTutor: keep.padreTutor || dup.padreTutor,
          padreTutorEmail: keep.padreTutorEmail || dup.padreTutorEmail,
          padreTutor2: keep.padreTutor2 || dup.padreTutor2,
          padreTutor2Telefono: keep.padreTutor2Telefono || dup.padreTutor2Telefono,
          padreTutor2Email: keep.padreTutor2Email || dup.padreTutor2Email,
          fechaNac: keep.fechaNac || dup.fechaNac,
          numero: keep.numero ?? dup.numero,
          clasificacionEP: keep.clasificacionEP || dup.clasificacionEP,
          tipoMiembro: keep.tipoMiembro ?? dup.tipoMiembro,
        },
      });

      // Baja del duplicado (soft)
      await tx.alumno.update({
        where: { id: dupId },
        data: {
          activo: false,
          estatusPago: 'INACTIVO',
          estatusInscripcion: 'BAJA',
          fechaDesactivacion: new Date(),
        },
      });

      return {
        movidos: {
          pagos: pagos.count,
          movimientos: movimientos.count,
          asistencias: asistencias.count,
          notasPago: notasPago.count,
          notasPagoUnificadas: notasUni.count,
          gruposCobro: gruposCobro.count,
          historialDeudaBaja: hist.count,
          verificacionesDescuento: verif.count,
        },
      };
    });

    await registrarBajaCatalogo({
      entidad: EntidadCatalogo.ALUMNO,
      entidadId: dupId,
      accion: AccionCatalogo.BAJA,
      nombre: preview.duplicado.nombreCompleto,
      realizadoPor: user.id,
      comentarios: `Fusión de duplicado → ficha conservada ${keepId} (${preview.mantener.nombreCompleto}). Autorizado con clave personal.`,
    });

    return {
      ok: true,
      mensaje: `Se migraron los datos a la ficha más antigua y se dio de baja el duplicado.`,
      mantener: preview.mantener,
      duplicadoBaja: { ...preview.duplicado, activo: false },
      ...resultado,
    };
  }
}
