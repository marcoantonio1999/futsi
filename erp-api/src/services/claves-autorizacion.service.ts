import bcrypt from 'bcryptjs';
import type { Prisma, PropositoClaveAutorizacion, Rol } from '@prisma/client';
import db from '../config/database.js';
import type { AuthUser } from '../types/auth.types.js';
import {
  cifrarClaveAutorizacion,
  descifrarClaveAutorizacion,
} from '../utils/cifrar-clave-autorizacion.js';
import { generarClaveAleatoria } from '../utils/generar-clave.js';
import { httpError } from '../utils/httpError.js';

const ROLES_CLAVE_PERSONAL: Rol[] = ['ADMIN', 'COORDINADOR'];

export function rolTieneClaveAutorizacion(rol: string): boolean {
  return ROLES_CLAVE_PERSONAL.includes(rol as Rol);
}

function puedeGestionarClavePersonal(user: AuthUser): boolean {
  return rolTieneClaveAutorizacion(user.rol);
}

function leerClaveVisible(cifrada: string | null | undefined): string | null {
  if (!cifrada) return null;
  try {
    return descifrarClaveAutorizacion(cifrada);
  } catch {
    return null;
  }
}

export type VerificacionClavePersonal = {
  /** Siempre null: ya no se usan filas ClaveAutorizacionAdmin de un solo uso. */
  id: null;
  autorizadoPor: string;
};

export class ClavesAutorizacionService {
  /**
   * Genera una clave única por usuario, la guarda hasheada + cifrada y
   * devuelve el plano. No sobrescribe si ya existe (salvo `forzar`).
   */
  async asignarClavePorDefecto(
    usuarioId: string,
    opts?: { forzar?: boolean; tx?: Prisma.TransactionClient }
  ): Promise<{ clavePlano: string; actualizadaAt: string } | null> {
    const client = opts?.tx ?? db;
    const row = await client.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        id: true,
        rol: true,
        claveAutorizacionHash: true,
        claveAutorizacionCifrada: true,
      },
    });
    if (!row || !rolTieneClaveAutorizacion(row.rol)) return null;
    if (row.claveAutorizacionHash && !opts?.forzar) {
      // Si ya hay hash pero falta cifrado recuperable, no regeneramos aquí.
      return null;
    }

    const clavePlano = generarClaveAleatoria({ longitud: 12, incluirSimbolos: true });
    const claveHash = await bcrypt.hash(clavePlano, 10);
    const claveCifrada = cifrarClaveAutorizacion(clavePlano);
    const actualizadaAt = new Date();
    await client.usuario.update({
      where: { id: usuarioId },
      data: {
        claveAutorizacionHash: claveHash,
        claveAutorizacionCifrada: claveCifrada,
        claveAutorizacionActualizadaAt: actualizadaAt,
      },
    });
    return { clavePlano, actualizadaAt: actualizadaAt.toISOString() };
  }

  /**
   * Guarda la versión cifrada de una clave ya hasheada (backfill sin regenerar).
   * Verifica con bcrypt antes de persistir.
   */
  async guardarCifradoDesdePlano(
    usuarioId: string,
    clavePlano: string,
    opts?: { tx?: Prisma.TransactionClient }
  ): Promise<boolean> {
    const client = opts?.tx ?? db;
    const row = await client.usuario.findUnique({
      where: { id: usuarioId },
      select: { id: true, rol: true, claveAutorizacionHash: true },
    });
    if (!row || !rolTieneClaveAutorizacion(row.rol) || !row.claveAutorizacionHash) {
      return false;
    }
    const ok = await bcrypt.compare(clavePlano.trim(), row.claveAutorizacionHash);
    if (!ok) return false;
    await client.usuario.update({
      where: { id: usuarioId },
      data: { claveAutorizacionCifrada: cifrarClaveAutorizacion(clavePlano.trim()) },
    });
    return true;
  }

  /**
   * Asegura clave por defecto a todos los ADMIN/COORDINADOR activos sin clave.
   * Devuelve el plano una sola vez (para backfill / entrega manual).
   */
  async asegurarClavesPorDefectoPendientes(): Promise<
    Array<{
      usuarioId: string;
      email: string;
      nombre: string;
      rol: Rol;
      clavePlano: string;
      actualizadaAt: string;
    }>
  > {
    const pendientes = await db.usuario.findMany({
      where: {
        activo: true,
        rol: { in: ROLES_CLAVE_PERSONAL },
        claveAutorizacionHash: null,
      },
      select: { id: true, email: true, nombre: true, rol: true },
      orderBy: [{ rol: 'asc' }, { email: 'asc' }],
    });
    const generadas: Array<{
      usuarioId: string;
      email: string;
      nombre: string;
      rol: Rol;
      clavePlano: string;
      actualizadaAt: string;
    }> = [];
    for (const u of pendientes) {
      const r = await this.asignarClavePorDefecto(u.id);
      if (!r) continue;
      generadas.push({
        usuarioId: u.id,
        email: u.email,
        nombre: u.nombre,
        rol: u.rol,
        clavePlano: r.clavePlano,
        actualizadaAt: r.actualizadaAt,
      });
    }
    return generadas;
  }

  async estadoClavePersonal(user: AuthUser) {
    if (!puedeGestionarClavePersonal(user)) {
      throw httpError('Solo administradores y coordinadores tienen clave de autorización.', 403);
    }
    const row = await db.usuario.findUnique({
      where: { id: user.id },
      select: {
        claveAutorizacionHash: true,
        claveAutorizacionCifrada: true,
        claveAutorizacionActualizadaAt: true,
      },
    });

    if (!row?.claveAutorizacionHash) {
      const generada = await this.asignarClavePorDefecto(user.id);
      return {
        configurada: true,
        actualizadaAt: generada?.actualizadaAt ?? null,
        clave: generada?.clavePlano ?? null,
        clavePorDefecto: generada?.clavePlano ?? null,
        recienGenerada: Boolean(generada?.clavePlano),
      };
    }

    let clave = leerClaveVisible(row.claveAutorizacionCifrada);
    // Si el hash existe pero no hay cifrado consultable, regeneramos cifrado
    // solo cuando aún no hay cifrada: no podemos recuperar bcrypt; se deja null
    // hasta backfill o cambio de clave.
    return {
      configurada: true,
      actualizadaAt: row.claveAutorizacionActualizadaAt?.toISOString() ?? null,
      clave,
      clavePorDefecto: null as string | null,
      recienGenerada: false,
    };
  }

  async establecerClavePersonal(
    user: AuthUser,
    input: { claveNueva: string; claveActual?: string | undefined }
  ) {
    if (!puedeGestionarClavePersonal(user)) {
      throw httpError('Solo administradores y coordinadores pueden configurar esta clave.', 403);
    }
    const claveNueva = input.claveNueva.trim();
    if (claveNueva.length < 8) {
      throw httpError('La clave debe tener al menos 8 caracteres.', 400);
    }

    const actual = await db.usuario.findUnique({
      where: { id: user.id },
      select: { claveAutorizacionHash: true },
    });
    if (!actual) throw httpError('Usuario no encontrado.', 404);

    if (actual.claveAutorizacionHash) {
      const previa = (input.claveActual ?? '').trim();
      if (!previa) {
        throw httpError('Ingresa tu clave actual para poder cambiarla.', 400);
      }
      const ok = await bcrypt.compare(previa, actual.claveAutorizacionHash);
      if (!ok) throw httpError('La clave actual no es correcta.', 403);
    }

    const claveHash = await bcrypt.hash(claveNueva, 10);
    const claveCifrada = cifrarClaveAutorizacion(claveNueva);
    const actualizadaAt = new Date();
    await db.usuario.update({
      where: { id: user.id },
      data: {
        claveAutorizacionHash: claveHash,
        claveAutorizacionCifrada: claveCifrada,
        claveAutorizacionActualizadaAt: actualizadaAt,
      },
    });

    return {
      configurada: true,
      actualizadaAt: actualizadaAt.toISOString(),
      clave: claveNueva,
      mensaje: actual.claveAutorizacionHash
        ? 'Clave de autorización actualizada.'
        : 'Clave de autorización configurada.',
    };
  }

  /**
   * Valida la clave personal de un ADMIN/COORDINADOR activo.
   * Si `soloUsuarioId` se indica, debe coincidir con ese usuario (p. ej. el que resuelve).
   */
  async verificarClavePersonal(
    clavePlano: string,
    opts?: { soloUsuarioId?: string | undefined; tx?: Prisma.TransactionClient }
  ): Promise<VerificacionClavePersonal> {
    const clave = clavePlano.trim();
    if (clave.length < 8) {
      throw httpError('Clave de autorización inválida.', 403);
    }
    const client = opts?.tx ?? db;
    const candidatos = await client.usuario.findMany({
      where: {
        activo: true,
        rol: { in: ROLES_CLAVE_PERSONAL },
        claveAutorizacionHash: { not: null },
        ...(opts?.soloUsuarioId ? { id: opts.soloUsuarioId } : {}),
      },
      select: { id: true, claveAutorizacionHash: true },
      take: 200,
    });

    for (const u of candidatos) {
      if (!u.claveAutorizacionHash) continue;
      if (await bcrypt.compare(clave, u.claveAutorizacionHash)) {
        return { id: null, autorizadoPor: u.id };
      }
    }
    throw httpError(
      opts?.soloUsuarioId
        ? 'Tu clave de autorización no es correcta.'
        : 'Clave de autorización inválida. Debe ser la clave personal de un admin o coordinador.',
      403
    );
  }

  /**
   * Compatibilidad con cobros/descuentos: valida clave personal (reutilizable).
   * Ya no consume claves aleatorias de un solo uso.
   */
  async verificarYConsumir(
    tx: Prisma.TransactionClient,
    clavePlano: string,
    _usuarioId: string,
    _proposito: PropositoClaveAutorizacion = 'CANCELACION_PAGO'
  ): Promise<VerificacionClavePersonal> {
    void _usuarioId;
    void _proposito;
    return this.verificarClavePersonal(clavePlano, { tx });
  }

  async autorizarCancelacion() {
    throw httpError(
      'Las claves aleatorias ya no se usan. Configura tu clave personal en Gerencia → Clave autorización.',
      410
    );
  }

  async autorizarDescuentoCobro() {
    throw httpError(
      'Las claves aleatorias ya no se usan. Configura tu clave personal en Gerencia → Clave autorización.',
      410
    );
  }

  async listar() {
    return [];
  }

  async revocar() {
    throw httpError(
      'Las claves aleatorias ya no se usan. Configura tu clave personal en Gerencia → Clave autorización.',
      410
    );
  }
}
