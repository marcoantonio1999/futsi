/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: cursoVerano
 */

import {
  buildMovimientosCursoQuery,
  makeRequest,
  unwrapApiData,
  RegistrarGastoCursoResult,
} from '../client';

import {
  Grupo,
  Jugador,
  MetodoPago,
  Sede,
} from '../../types';

import {
  mesActualIso,
} from '../../utils/adeudosAlumno';

import {
  calcularDeudoresCursoVeranoLocal,
} from '../../utils/calcularDeudoresCursoVerano';

import {
  CURSO_VERANO_ESTADO_ESPERADO_ENDPOINT,
  CURSO_VERANO_RESUMEN_FINANCIERO_ENDPOINT,
  parseAdeudosInscritoCurso,
  parseAlumnosAcademiaCursoBusqueda,
  parseDescuentosCursoVerano,
  parseEstadoResultadosEsperadosCurso,
  parseGrupoCobroCursoVerano,
  parsePagosCursoVerano,
  parseRegistrarPagoCursoResult,
  parseResumenFinancieroCursoVerano,
  parseVariableCursoVerano,
  parseVariablesCursoVerano,
  type AdeudosInscritoCursoVerano,
  type AlumnoAcademiaCursoBusqueda,
  type ConceptoPagoCursoVerano,
  type CopiarAlumnoCursoItem,
  type DescuentoCursoVerano,
  type EstadoResultadosEsperadosCurso,
  type GrupoCobroCursoVerano,
  type PagoCursoVerano,
  type RegistrarPagoCursoResult,
  type ResumenFinancieroCursoVerano,
  type VariableCursoVerano,
} from '../cursoVeranoExtrasMappers';

import {
  CURSOS_VERANO_ENDPOINT,
  parseCopiarAlumnosResult,
  parseCursoVerano,
  parseCursosVerano,
  parseGastosCurso,
  parseIngresosCurso,
  parseInscripcionCurso,
  parseInscripcionesCursoResult,
  parseMovimientoCurso,
  parseMovimientosCurso,
  type CopiarAlumnosResult,
  type CursoVerano,
  type EstatusInscripcionCurso,
  type GastosCursoResult,
  type IngresosCursoResult,
  type InscripcionCursoVerano,
  type InscripcionCursoVeranoBusqueda,
  type InscripcionesCursoResult,
  type ModalidadAsistenciaVerano,
  type MovimientosCursoQueryParams,
  type MovimientosCursoResult,
} from '../cursosVeranoMappers';

import {
  parseDeudoresCursoVerano,
  type DeudoresCursoVeranoQuery,
  type DeudoresCursoVeranoResult,
} from '../deudoresCursoVeranoMappers';

import {
  parseNotaPago,
  type NotaPago,
} from '../notasPagoMappers';

export const cursoVeranoService = {

  async listCursosVerano(params: {
    sedeId?: string;
    incluirInactivos?: boolean;
  } = {}): Promise<CursoVerano[]> {
    const qs = new URLSearchParams();
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.incluirInactivos) qs.set('incluirInactivos', 'true');
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}${query ? `?${query}` : ''}`
    );
    return parseCursosVerano(data);
  },

  /** GET /cursos-verano/{id} — detalle de un curso. */
  async getCursoVerano(id: string): Promise<CursoVerano> {
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}`
    );
    return parseCursoVerano(data);
  },

  /** POST /cursos-verano — crear curso. */
  async createCursoVerano(payload: {
    nombre: string;
    sedeId?: string;
    precioSemanal?: number;
    precioInscripcion?: number;
    precioDiario?: number;
    fechaInicio?: string;
    fechaFin?: string;
  }): Promise<CursoVerano> {
    const body: Record<string, unknown> = { nombre: payload.nombre.trim() };
    if (payload.sedeId) body.sedeId = payload.sedeId;
    if (payload.precioSemanal != null) body.precioSemanal = payload.precioSemanal;
    if (payload.precioInscripcion != null) body.precioInscripcion = payload.precioInscripcion;
    if (payload.precioDiario != null) body.precioDiario = payload.precioDiario;
    if (payload.fechaInicio) body.fechaInicio = payload.fechaInicio;
    if (payload.fechaFin) body.fechaFin = payload.fechaFin;
    const data = await makeRequest<unknown>('POST', CURSOS_VERANO_ENDPOINT, body);
    return parseCursoVerano(data);
  },

  /** PATCH /cursos-verano/{id} — actualizar curso. */
  async updateCursoVerano(
    id: string,
    payload: {
      nombre?: string;
      precioSemanal?: number;
      precioInscripcion?: number;
      precioDiario?: number;
      fechaInicio?: string;
      fechaFin?: string;
      activo?: boolean;
    }
  ): Promise<CursoVerano> {
    const data = await makeRequest<unknown>(
      'PATCH',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}`,
      payload
    );
    return parseCursoVerano(data);
  },

  /** DELETE /cursos-verano/{id} — baja lógica del curso. */
  async bajaCursoVerano(id: string): Promise<void> {
    await makeRequest<unknown>('DELETE', `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}`);
  },

  /** POST /cursos-verano/{id}/ingresos — registrar ingreso del curso. */
  async registrarIngresoCurso(
    id: string,
    payload: {
      fecha: string;
      monto?: number;
      inscripcionId?: string;
      clave?: string;
      concepto?: string;
      nombre?: string;
      metodoPago?: MetodoPago;
    }
  ): Promise<{ notaPago?: NotaPago }> {
    const body: Record<string, unknown> = { fecha: payload.fecha };
    if (payload.monto != null) body.monto = payload.monto;
    if (payload.inscripcionId) body.inscripcionId = payload.inscripcionId;
    body.clave = payload.clave?.trim() || 'CUV';
    if (payload.concepto?.trim()) body.concepto = payload.concepto.trim();
    if (payload.nombre?.trim()) body.nombre = payload.nombre.trim();
    if (payload.metodoPago) body.metodoPago = payload.metodoPago;
    const data = await makeRequest<unknown>(
      'POST',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/ingresos`,
      body
    );
    const o =
      typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    const inner = unwrapApiData<unknown>(o);
    const raw = (typeof inner === 'object' && inner !== null ? inner : o) as Record<string, unknown>;
    const notaPago = parseNotaPago(raw.notaPago ?? o.notaPago) ?? undefined;
    return { notaPago };
  },

  /** POST /cursos-verano/{id}/gastos — registrar gasto del curso. */
  async registrarGastoCurso(
    id: string,
    payload: {
      monto: number;
      fecha: string;
      clave: string;
      concepto?: string;
      nombre?: string;
      responsable?: string;
      recibo?: string;
      metodoPago?: MetodoPago;
      conceptoDetalle?: string;
    }
  ): Promise<RegistrarGastoCursoResult> {
    const body: Record<string, unknown> = {
      monto: payload.monto,
      fecha: payload.fecha,
      clave: payload.clave.trim(),
    };
    if (payload.concepto?.trim()) body.concepto = payload.concepto.trim();
    if (payload.nombre?.trim()) body.nombre = payload.nombre.trim();
    if (payload.responsable?.trim()) body.responsable = payload.responsable.trim();
    if (payload.recibo?.trim()) body.recibo = payload.recibo.trim();
    if (payload.metodoPago) body.metodoPago = payload.metodoPago;
    if (payload.conceptoDetalle?.trim()) body.conceptoDetalle = payload.conceptoDetalle.trim();
    const data = await makeRequest<unknown>(
      'POST',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/gastos`,
      body
    );
    const o =
      typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    const inner = unwrapApiData<unknown>(o);
    const raw = (typeof inner === 'object' && inner !== null ? inner : o) as Record<string, unknown>;
    const gasto = parseMovimientoCurso(raw);
    const notaPago = parseNotaPago(raw.notaPago ?? o.notaPago) ?? undefined;
    if (notaPago && gasto) {
      gasto.recibo = notaPago.folio;
      gasto.notaPago = {
        id: notaPago.id,
        folio: notaPago.folio,
        tipoComprobante: notaPago.tipoComprobante ?? 'EGRESO',
        movimientoId: notaPago.movimientoId ?? gasto.id,
        notaUnificada: notaPago.notaUnificada,
      };
    }
    return { gasto, notaPago };
  },

  /** GET /cursos-verano/{id}/gastos — historial de egresos del curso. */
  async getGastosCurso(
    id: string,
    params: MovimientosCursoQueryParams = {}
  ): Promise<GastosCursoResult> {
    const qs = buildMovimientosCursoQuery(params);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/gastos${query ? `?${query}` : ''}`
    );
    return parseGastosCurso(data);
  },

  /** GET /cursos-verano/{id}/ingresos — historial de ingresos (movimientos). */
  async getIngresosCurso(
    id: string,
    params: MovimientosCursoQueryParams = {}
  ): Promise<IngresosCursoResult> {
    const qs = buildMovimientosCursoQuery(params);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/ingresos${query ? `?${query}` : ''}`
    );
    return parseIngresosCurso(data);
  },

  /** GET /cursos-verano/{id}/movimientos — lista unificada ingresos + egresos. */
  async getMovimientosCurso(
    id: string,
    params: MovimientosCursoQueryParams = {}
  ): Promise<MovimientosCursoResult> {
    const qs = buildMovimientosCursoQuery(params);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/movimientos${query ? `?${query}` : ''}`
    );
    return parseMovimientosCurso(data);
  },

  /** GET /cursos-verano/{id}/inscripciones — inscritos del curso con resumen. */
  async getInscripcionesCurso(
    id: string,
    params: {
      incluirInactivos?: boolean;
      modalidadAsistencia?: ModalidadAsistenciaVerano;
      q?: string;
      estatusPago?: EstatusInscripcionCurso;
      kitBienvenidaEntregado?: boolean;
    } = {}
  ): Promise<InscripcionesCursoResult> {
    const qs = new URLSearchParams();
    if (params.incluirInactivos) qs.set('incluirInactivos', 'true');
    if (params.modalidadAsistencia) qs.set('modalidadAsistencia', params.modalidadAsistencia);
    if (params.q) qs.set('q', params.q);
    if (params.estatusPago) qs.set('estatusPago', params.estatusPago);
    if (params.kitBienvenidaEntregado === true) qs.set('kitBienvenidaEntregado', 'true');
    if (params.kitBienvenidaEntregado === false) qs.set('kitBienvenidaEntregado', 'false');
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/inscripciones${query ? `?${query}` : ''}`
    );
    return parseInscripcionesCursoResult(data);
  },

  /** Busca inscritos activos por nombre en el curso de verano de la sede (sin duplicados). */
  async buscarInscripcionesCursosVeranoSede(
    sedeId: string,
    q: string,
    params: { incluirInactivos?: boolean; cursoActualId?: string } = {}
  ): Promise<InscripcionCursoVeranoBusqueda[]> {
    const termino = q.trim();
    if (!sedeId || termino.length < 2) return [];

    const cursos = await this.listCursosVerano({ sedeId });
    const cursosActivos = cursos.filter((c) => c.activo);
    if (!cursosActivos.length) return [];

    const porCurso = await Promise.all(
      cursosActivos.map(async (c) => {
        try {
          const res = await this.getInscripcionesCurso(c.id, {
            q: termino,
            incluirInactivos: params.incluirInactivos ?? false,
          });
          return res.inscripciones
            .filter((i) => (params.incluirInactivos ? true : i.activo))
            .map((inscripcion) => ({
              inscripcion,
              cursoId: c.id,
              cursoNombre: c.nombre,
            }));
        } catch {
          return [] as InscripcionCursoVeranoBusqueda[];
        }
      })
    );

    const hits = porCurso.flat();
    hits.sort((a, b) => {
      const na = `${a.inscripcion.nombre} ${a.inscripcion.apellido}`.trim();
      const nb = `${b.inscripcion.nombre} ${b.inscripcion.apellido}`.trim();
      const cmp = na.localeCompare(nb, 'es', { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
      if (params.cursoActualId) {
        if (a.cursoId === params.cursoActualId) return -1;
        if (b.cursoId === params.cursoActualId) return 1;
      }
      return a.cursoNombre.localeCompare(b.cursoNombre, 'es', { sensitivity: 'base' });
    });

    // Una sola fila por persona (alumnoId o nombre+teléfono normalizado).
    const seenAlumno = new Set<string>();
    const seenPersona = new Set<string>();
    const unicos: InscripcionCursoVeranoBusqueda[] = [];
    for (const h of hits) {
      const alumnoId = h.inscripcion.alumnoId;
      if (alumnoId) {
        if (seenAlumno.has(alumnoId)) continue;
        seenAlumno.add(alumnoId);
      } else {
        const key = `${h.inscripcion.nombre}|${h.inscripcion.apellido}|${h.inscripcion.telefono || ''}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '');
        if (seenPersona.has(key)) continue;
        seenPersona.add(key);
      }
      unicos.push(h);
    }
    return unicos;
  },

  /**
   * GET /cursos-verano/deudores — deudores por sede o curso y periodo (hasta 6 meses).
   * Si el endpoint no existe aún, calcula con inscripciones + adeudos.
   */
  async getDeudoresCursoVerano(
    params: DeudoresCursoVeranoQuery
  ): Promise<DeudoresCursoVeranoResult> {
    const mesHasta = params.mesHasta || mesActualIso();
    const meses = Math.min(6, Math.max(1, params.meses ?? 1));
    const qs = new URLSearchParams();
    qs.set('sedeId', params.sedeId);
    if (params.cursoVeranoId) qs.set('cursoVeranoId', params.cursoVeranoId);
    qs.set('mesHasta', mesHasta);
    qs.set('meses', String(meses));
    try {
      const data = await makeRequest<unknown>(
        'GET',
        `${CURSOS_VERANO_ENDPOINT}/deudores?${qs.toString()}`
      );
      return parseDeudoresCursoVerano(data);
    } catch {
      return calcularDeudoresCursoVeranoLocal(
        { ...params, mesHasta, meses },
        {
          listCursosVerano: (p) => this.listCursosVerano(p),
          getCursoVerano: (id) => this.getCursoVerano(id),
          getInscripcionesCurso: (id, p) => this.getInscripcionesCurso(id, p),
          getPagosCurso: (id) => this.getPagosCurso(id),
          getAdeudosInscripcionCurso: (cursoId, inscripcionId) =>
            this.getAdeudosInscripcionCurso(cursoId, inscripcionId),
        }
      );
    }
  },

  /** POST /cursos-verano/{id}/inscripciones — inscribir participante (alumno o externo). */
  async inscribirParticipanteCurso(
    id: string,
    payload: {
      alumnoId?: string;
      nombre?: string;
      apellido?: string;
      fechaNac?: string;
      telefono?: string;
      padreTutor?: string;
      padreTutor2?: string;
      padreTutor2Telefono?: string;
      modalidadAsistencia?: ModalidadAsistenciaVerano;
      kitBienvenidaEntregado?: boolean;
    }
  ): Promise<InscripcionCursoVerano> {
    const body: Record<string, unknown> = {};
    if (payload.alumnoId) body.alumnoId = payload.alumnoId;
    if (payload.nombre?.trim()) body.nombre = payload.nombre.trim();
    if (payload.apellido?.trim()) body.apellido = payload.apellido.trim();
    if (payload.fechaNac?.trim()) body.fechaNac = payload.fechaNac.trim();
    if (payload.telefono?.trim()) body.telefono = payload.telefono.trim();
    if (payload.padreTutor?.trim()) body.padreTutor = payload.padreTutor.trim();
    if (payload.padreTutor2?.trim()) body.padreTutor2 = payload.padreTutor2.trim();
    if (payload.padreTutor2Telefono?.trim()) {
      body.padreTutor2Telefono = payload.padreTutor2Telefono.trim();
    }
    if (payload.modalidadAsistencia) body.modalidadAsistencia = payload.modalidadAsistencia;
    if (payload.kitBienvenidaEntregado === true) body.kitBienvenidaEntregado = true;
    const data = await makeRequest<unknown>(
      'POST',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/inscripciones`,
      body
    );
    const insc = parseInscripcionCurso(data);
    if (!insc.cursoVeranoId) insc.cursoVeranoId = id;
    return insc;
  },

  /** POST /cursos-verano/{id}/inscripciones/copiar — copiar alumnos de academia. */
  async copiarAlumnosCurso(
    id: string,
    payload: {
      alumnos?: CopiarAlumnoCursoItem[];
      alumnoIds?: string[];
      grupoId?: string;
      modalidadAsistencia?: ModalidadAsistenciaVerano;
      kitBienvenidaEntregado?: boolean;
    }
  ): Promise<CopiarAlumnosResult> {
    const body: Record<string, unknown> = {};
    if (payload.alumnos?.length) body.alumnos = payload.alumnos;
    if (payload.alumnoIds?.length) body.alumnoIds = payload.alumnoIds;
    if (payload.grupoId) body.grupoId = payload.grupoId;
    if (payload.modalidadAsistencia) body.modalidadAsistencia = payload.modalidadAsistencia;
    if (payload.kitBienvenidaEntregado === true) body.kitBienvenidaEntregado = true;
    const data = await makeRequest<unknown>(
      'POST',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/inscripciones/copiar`,
      body
    );
    return parseCopiarAlumnosResult(data);
  },

  /** PATCH /cursos-verano/{id}/inscripciones/{inscripcionId} — editar inscrito. */
  async updateInscripcionCurso(
    id: string,
    inscripcionId: string,
    payload: {
      nombre?: string;
      apellido?: string;
      fechaNac?: string | null;
      telefono?: string | null;
      padreTutor?: string | null;
      padreTutorEmail?: string | null;
      padreTutor2?: string | null;
      padreTutor2Telefono?: string | null;
      padreTutor2Email?: string | null;
      estatusPago?: EstatusInscripcionCurso;
      modalidadAsistencia?: ModalidadAsistenciaVerano;
      activo?: boolean;
      kitBienvenidaEntregado?: boolean;
    }
  ): Promise<InscripcionCursoVerano> {
    const body: Record<string, unknown> = {};
    if (payload.nombre !== undefined) body.nombre = payload.nombre.trim();
    if (payload.apellido !== undefined) body.apellido = payload.apellido.trim();
    if (payload.fechaNac !== undefined) {
      const fn = payload.fechaNac?.trim();
      if (fn) body.fechaNac = fn;
    }
    if (payload.telefono !== undefined) {
      body.telefono = payload.telefono?.trim() || '';
    }
    if (payload.padreTutor !== undefined) {
      body.padreTutor = payload.padreTutor?.trim() || '';
    }
    if (payload.padreTutorEmail !== undefined) {
      body.padreTutorEmail = payload.padreTutorEmail?.trim() || '';
    }
    if (payload.padreTutor2 !== undefined) {
      body.padreTutor2 = payload.padreTutor2?.trim() || '';
    }
    if (payload.padreTutor2Telefono !== undefined) {
      body.padreTutor2Telefono = payload.padreTutor2Telefono?.trim() || '';
    }
    if (payload.padreTutor2Email !== undefined) {
      body.padreTutor2Email = payload.padreTutor2Email?.trim() || '';
    }
    if (payload.estatusPago !== undefined) body.estatusPago = payload.estatusPago;
    if (payload.modalidadAsistencia !== undefined) {
      body.modalidadAsistencia = payload.modalidadAsistencia;
    }
    if (payload.activo !== undefined) body.activo = payload.activo;
    if (payload.kitBienvenidaEntregado !== undefined) {
      body.kitBienvenidaEntregado = payload.kitBienvenidaEntregado;
    }
    const data = await makeRequest<unknown>(
      'PATCH',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/inscripciones/${encodeURIComponent(
        inscripcionId
      )}`,
      body
    );
    const insc = parseInscripcionCurso(data);
    if (!insc.cursoVeranoId) insc.cursoVeranoId = id;
    if (!insc.id) insc.id = inscripcionId;
    return insc;
  },

  /** GET /cursos-verano/{id}/inscripciones/{inscripcionId} */
  async getInscripcionCurso(id: string, inscripcionId: string): Promise<InscripcionCursoVerano> {
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/inscripciones/${encodeURIComponent(
        inscripcionId
      )}`
    );
    const insc = parseInscripcionCurso(data);
    if (!insc.cursoVeranoId) insc.cursoVeranoId = id;
    return insc;
  },

  /**
   * POST /cursos-verano/{id}/inscripciones/{inscripcionId}/alta-academia
   * Crea alumno de academia (grupoId) o vincula uno existente (alumnoId).
   */
  async altaAcademiaDesdeInscripcion(
    id: string,
    inscripcionId: string,
    payload: {
      grupoId?: string;
      alumnoId?: string;
      vincularNotas?: boolean;
      nombre?: string;
      apellido?: string;
    }
  ): Promise<{
    creado: boolean;
    alumnoId: string;
    inscripcion: InscripcionCursoVerano;
    mensaje?: string;
  }> {
    const body: Record<string, unknown> = {};
    if (payload.grupoId) body.grupoId = payload.grupoId;
    if (payload.alumnoId) body.alumnoId = payload.alumnoId;
    if (payload.vincularNotas !== undefined) body.vincularNotas = payload.vincularNotas;
    if (payload.nombre?.trim()) body.nombre = payload.nombre.trim();
    if (payload.apellido?.trim()) body.apellido = payload.apellido.trim();
    const data = await makeRequest<unknown>(
      'POST',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/inscripciones/${encodeURIComponent(
        inscripcionId
      )}/alta-academia`,
      body
    );
    const o =
      typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    const inscRaw = o.inscripcion ?? o;
    const insc = parseInscripcionCurso(inscRaw);
    if (!insc.cursoVeranoId) insc.cursoVeranoId = id;
    const alumno =
      typeof o.alumno === 'object' && o.alumno !== null
        ? (o.alumno as Record<string, unknown>)
        : null;
    return {
      creado: o.creado === true,
      alumnoId:
        (alumno?.id != null ? String(alumno.id) : null) ||
        (o.alumnoId != null ? String(o.alumnoId) : null) ||
        insc.alumnoId ||
        '',
      inscripcion: insc,
      mensaje: o.message != null ? String(o.message) : undefined,
    };
  },

  /** DELETE /cursos-verano/{id}/inscripciones/{inscripcionId} — eliminar inscrito. */
  async eliminarInscripcionCurso(id: string, inscripcionId: string): Promise<void> {
    await makeRequest<unknown>(
      'DELETE',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/inscripciones/${encodeURIComponent(
        inscripcionId
      )}`
    );
  },

  /** GET /cursos-verano/{id}/pagos — listar pagos del curso. */
  async getPagosCurso(
    id: string,
    params: {
      inscripcionId?: string;
      concepto?: ConceptoPagoCursoVerano;
      semana?: string;
      q?: string;
    } = {}
  ): Promise<PagoCursoVerano[]> {
    const qs = new URLSearchParams();
    if (params.inscripcionId) qs.set('inscripcionId', params.inscripcionId);
    if (params.concepto) qs.set('concepto', params.concepto);
    if (params.semana) qs.set('semana', params.semana);
    if (params.q) qs.set('q', params.q);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/pagos${query ? `?${query}` : ''}`
    );
    return parsePagosCursoVerano(data);
  },

  /** GET /cursos-verano/{id}/inscripciones/{inscripcionId}/adeudos — saldo pendiente y adelantos. */
  async getAdeudosInscripcionCurso(
    cursoId: string,
    inscripcionId: string,
    params: { semana?: string; fecha?: string } = {}
  ): Promise<AdeudosInscritoCursoVerano> {
    const qs = new URLSearchParams();
    if (params.semana) qs.set('semana', params.semana);
    if (params.fecha) qs.set('fecha', params.fecha);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(cursoId)}/inscripciones/${encodeURIComponent(inscripcionId)}/adeudos${query ? `?${query}` : ''}`
    );
    return parseAdeudosInscritoCurso(data);
  },

  /** POST /cursos-verano/{id}/pagos — parcial, cuota, adelantado o abono de grupo. */
  async registrarPagoCurso(
    id: string,
    payload: {
      inscripcionId: string;
      /** Enum de cuota o texto del motivo en descuentos puros (mismo valor que motivoDescuento). */
      concepto: ConceptoPagoCursoVerano | string;
      monto?: number;
      cantidad?: number;
      semana?: string;
      fechaInicio?: string;
      tipoDescuentoId?: string;
      montoDescuento?: number;
      motivoDescuento?: string;
      /** Solo registra el descuento; abre grupo si aplica. */
      soloDescuento?: boolean;
      /** Continuar abonos de un grupo abierto (GC-…). */
      grupoCobroId?: string;
      metodoPago?: MetodoPago;
    }
  ): Promise<RegistrarPagoCursoResult> {
    const motivo = payload.motivoDescuento?.trim() || '';
    const montoDesc = payload.montoDescuento ?? 0;
    const esDescuentoPuro = montoDesc > 0 && (payload.monto == null || payload.monto <= 0);
    const soloDescuento = payload.soloDescuento ?? esDescuentoPuro;

    const body: Record<string, unknown> = {
      inscripcionId: payload.inscripcionId,
      concepto: payload.concepto,
    };

    if (payload.grupoCobroId) body.grupoCobroId = payload.grupoCobroId;
    if (payload.monto != null && payload.monto > 0) {
      body.monto = payload.monto;
    }

    if (payload.cantidad != null) body.cantidad = payload.cantidad;
    if (payload.semana) body.semana = payload.semana;
    if (payload.fechaInicio) body.fechaInicio = payload.fechaInicio;
    // Solo UUIDs reales del catálogo; «otro-descuento» / Pago en efectivo va solo como motivo.
    if (
      payload.tipoDescuentoId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        payload.tipoDescuentoId
      )
    ) {
      body.tipoDescuentoId = payload.tipoDescuentoId;
    }
    if (montoDesc > 0) body.montoDescuento = montoDesc;
    if (motivo) body.motivoDescuento = motivo;
    if (soloDescuento) body.soloDescuento = true;
    if (payload.metodoPago) body.metodoPago = payload.metodoPago;

    const data = await makeRequest<unknown>(
      'POST',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/pagos`,
      body
    );
    const parsed = parseRegistrarPagoCursoResult(data, { soloDescuento });
    // Si el API aún no refleja metodoPago en la respuesta, conservar el enviado.
    if (payload.metodoPago) {
      if (!parsed.pago.metodoPago) {
        parsed.pago = { ...parsed.pago, metodoPago: payload.metodoPago };
      }
      if (parsed.notaPago && !parsed.notaPago.metodoPago) {
        parsed.notaPago = { ...parsed.notaPago, metodoPago: payload.metodoPago };
      }
    }
    return parsed;
  },

  /** GET /cursos-verano/{cursoId}/grupos-cobro/{grupoId} — desglose con abonos y notas. */
  async getGrupoCobroCurso(
    cursoId: string,
    grupoId: string
  ): Promise<GrupoCobroCursoVerano> {
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(cursoId)}/grupos-cobro/${encodeURIComponent(grupoId)}`
    );
    const grupo = parseGrupoCobroCursoVerano(data);
    if (!grupo) throw new Error('Grupo de cobro no encontrado.');
    return grupo;
  },

  /** GET /cursos-verano/{id}/alumnos-academia/buscar — búsqueda para copiar. */
  async buscarAlumnosAcademiaCurso(
    id: string,
    params: {
      q: string;
      grupoId?: string;
      sedeId?: string;
      limit?: number;
      /** Si true, busca alumnos de academia en todas las sedes (no solo la del curso). */
      todasLasSedes?: boolean;
    }
  ): Promise<AlumnoAcademiaCursoBusqueda[]> {
    if (params.todasLasSedes) {
      return this.buscarAlumnosAcademiaCursoTodasSedes(id, params);
    }
    const qs = new URLSearchParams();
    qs.set('q', params.q);
    if (params.grupoId) qs.set('grupoId', params.grupoId);
    // El API exige UUID válido; no enviar cadena vacía.
    if (params.sedeId?.trim()) qs.set('sedeId', params.sedeId.trim());
    // Backend: limit max 50 (BuscarAlumnosAcademiaQuerySchema).
    const limit = Math.min(50, Math.max(1, params.limit ?? 20));
    qs.set('limit', String(limit));
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/alumnos-academia/buscar?${qs}`
    );
    return parseAlumnosAcademiaCursoBusqueda(data);
  },

  /** Agrega alumnos de todas las sedes (fallback cuando el API filtra por sede del curso). */
  async buscarAlumnosAcademiaCursoTodasSedes(
    id: string,
    params: {
      q: string;
      grupoId?: string;
      sedeId?: string;
      limit?: number;
    }
  ): Promise<AlumnoAcademiaCursoBusqueda[]> {
    const q = params.q.trim().toLowerCase();
    if (q.length < 2) return [];
    const limit = Math.min(50, Math.max(1, params.limit ?? 40));

    try {
      const qs = new URLSearchParams();
      qs.set('q', params.q);
      // Sin sedeId el backend ya busca multisede (según permisos del usuario).
      if (params.grupoId) qs.set('grupoId', params.grupoId);
      if (params.sedeId?.trim()) qs.set('sedeId', params.sedeId.trim());
      qs.set('limit', String(limit));
      const data = await makeRequest<unknown>(
        'GET',
        `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/alumnos-academia/buscar?${qs}`
      );
      const fromApi = parseAlumnosAcademiaCursoBusqueda(data);
      if (fromApi.length > 0) {
        const sedesCat = await this.getSedes().catch(() => [] as Sede[]);
        const sedeMapApi = new Map<string, Sede>(sedesCat.map((s) => [s.id, s]));
        return fromApi
          .map((a) => ({
            ...a,
            sedeNombre:
              a.sedeNombre ??
              (a.sedeId ? sedeMapApi.get(a.sedeId)?.nombre ?? null : null),
          }))
          .filter((a) => !params.sedeId || a.sedeId === params.sedeId)
          .slice(0, limit);
      }
    } catch {
      /* agregar con catálogo local */
    }

    const sedes = await this.getSedes().catch(() => [] as Sede[]);
    const gruposPorSede = await Promise.all(
      sedes.map((s) => this.getGrupos(s.id).catch(() => [] as Grupo[]))
    );
    const todosGrupos = gruposPorSede.flat();
    const grupoMap = new Map<string, Grupo>(todosGrupos.map((g) => [g.id, g]));
    const sedeMap = new Map<string, Sede>(sedes.map((s) => [s.id, s]));

    const inscritosRes = await this.getInscripcionesCurso(id, { incluirInactivos: true }).catch(
      () => ({ inscripciones: [] })
    );
    const inscritosIds = new Set(
      inscritosRes.inscripciones
        .map((i) => i.alumnoId)
        .filter((aid): aid is string => Boolean(aid))
    );

    let alumnos = await this.getAlumnos().catch(() => [] as Jugador[]);
    if (alumnos.length === 0 && sedes.length > 0) {
      const porSede = await Promise.all(
        sedes.map((s) => this.getAlumnos({ sedeId: s.id }).catch(() => [] as Jugador[]))
      );
      alumnos = porSede.flat();
    }

    const coincide = (nombre: string, apellido: string) => {
      const full = `${nombre} ${apellido}`.trim().toLowerCase();
      return full.includes(q) || nombre.toLowerCase().includes(q) || apellido.toLowerCase().includes(q);
    };

    const vistos = new Set<string>();
    const resultados: AlumnoAcademiaCursoBusqueda[] = [];

    for (const j of alumnos) {
      if (vistos.has(j.id)) continue;
      if (params.grupoId && j.grupoId !== params.grupoId) continue;
      const g = grupoMap.get(j.grupoId);
      const sedeIdAlumno = g?.sedeId ?? null;
      if (params.sedeId && sedeIdAlumno !== params.sedeId) continue;
      const nombre = j.nombre ?? '';
      const apellido = j.apellido ?? '';
      if (!coincide(nombre, apellido)) continue;

      vistos.add(j.id);
      const sede = sedeIdAlumno ? sedeMap.get(sedeIdAlumno) : undefined;
      resultados.push({
        alumnoId: j.id,
        nombre,
        apellido,
        nombreCompleto: `${nombre} ${apellido}`.trim() || nombre,
        grupoId: j.grupoId ?? null,
        grupoNombre: g?.nombre ?? null,
        sedeId: sedeIdAlumno,
        sedeNombre: sede?.nombre ?? null,
        yaInscritoEnCurso: inscritosIds.has(j.id),
      });
      if (resultados.length >= limit) break;
    }

    return resultados;
  },

  /** GET /cursos-verano/{id}/descuentos — descuentos predefinidos del curso. */
  async getDescuentosCursoVerano(id: string): Promise<DescuentoCursoVerano[]> {
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/descuentos`
    );
    return parseDescuentosCursoVerano(data);
  },

  /** PUT /cursos-verano/{id}/descuentos — configurar descuentos del curso. */
  async putDescuentosCursoVerano(
    id: string,
    montos: { tipoDescuentoId: string; monto: number; activo?: boolean }[]
  ): Promise<DescuentoCursoVerano[]> {
    const data = await makeRequest<unknown>(
      'PUT',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/descuentos`,
      { montos }
    );
    return parseDescuentosCursoVerano(data);
  },

  /** GET /cursos-verano/{id}/inputs */
  async getInputsCursoVerano(id: string): Promise<VariableCursoVerano[]> {
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/inputs`
    );
    return parseVariablesCursoVerano(data);
  },

  /** POST /cursos-verano/{id}/inputs */
  async createInputCursoVerano(
    id: string,
    payload: {
      descripcion: string;
      valor?: number;
      tipoValor?: 'CANTIDAD' | 'MONETARIO';
      codigo?: string;
    }
  ): Promise<VariableCursoVerano> {
    const data = await makeRequest<unknown>(
      'POST',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/inputs`,
      payload
    );
    const root =
      typeof data === 'object' && data !== null && 'data' in (data as object)
        ? (data as { data: unknown }).data
        : data;
    const one = parseVariableCursoVerano(root);
    if (!one) throw new Error('No se pudo interpretar el input creado.');
    return one;
  },

  /** GET /cursos-verano/{id}/outputs */
  async getOutputsCursoVerano(id: string): Promise<VariableCursoVerano[]> {
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/outputs`
    );
    return parseVariablesCursoVerano(data);
  },

  /** POST /cursos-verano/{id}/outputs */
  async createOutputCursoVerano(
    id: string,
    payload: {
      descripcion: string;
      valor?: number;
      tipoValor?: 'CANTIDAD' | 'MONETARIO';
      codigo?: string;
    }
  ): Promise<VariableCursoVerano> {
    const data = await makeRequest<unknown>(
      'POST',
      `${CURSOS_VERANO_ENDPOINT}/${encodeURIComponent(id)}/outputs`,
      payload
    );
    const root =
      typeof data === 'object' && data !== null && 'data' in (data as object)
        ? (data as { data: unknown }).data
        : data;
    const one = parseVariableCursoVerano(root);
    if (!one) throw new Error('No se pudo interpretar el output creado.');
    return one;
  },

  /** GET /cursos-verano/estado-resultados-esperados — proyección semanal. */
  async getEstadoResultadosEsperadosCursoVerano(params: {
    sedeId?: string;
    cursoVeranoId?: string;
    semana?: string;
  } = {}): Promise<EstadoResultadosEsperadosCurso> {
    const qs = new URLSearchParams();
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.cursoVeranoId) qs.set('cursoVeranoId', params.cursoVeranoId);
    if (params.semana) qs.set('semana', params.semana);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSO_VERANO_ESTADO_ESPERADO_ENDPOINT}${query ? `?${query}` : ''}`
    );
    return parseEstadoResultadosEsperadosCurso(data);
  },

  /** GET /cursos-verano/resumen-financiero — estado reportado semanal. */
  async getResumenFinancieroCursoVerano(params: {
    sedeId?: string;
    cursoVeranoId?: string;
    semana?: string;
    desde?: string;
    hasta?: string;
  } = {}): Promise<ResumenFinancieroCursoVerano> {
    const qs = new URLSearchParams();
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.cursoVeranoId) qs.set('cursoVeranoId', params.cursoVeranoId);
    if (params.semana) qs.set('semana', params.semana);
    if (params.desde) qs.set('desde', params.desde);
    if (params.hasta) qs.set('hasta', params.hasta);
    const query = qs.toString();
    const data = await makeRequest<unknown>(
      'GET',
      `${CURSO_VERANO_RESUMEN_FINANCIERO_ENDPOINT}${query ? `?${query}` : ''}`
    );
    return parseResumenFinancieroCursoVerano(data);
  },
};
