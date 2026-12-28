/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ApiService — dominio: ventas
 */

import {
  CONFIG,
  buildCajaFinalQuery,
  buildCorteDiarioQuery,
  buildVentasQuery,
  makeRequest,
  VentasQueryParams,
  CajaFinalQueryParams,
  CorteDiarioQueryParams,
} from '../client';

import {
  EstadoResultadosOperativoInforme,
  EstimacionVentasInforme,
  InformeAuditoria,
  Jugador,
  MovimientoAlumno,
  RegistroFinanciero,
} from '../../types';

import {
  calcularEstadoResultadosOperativo,
  ultimosMeses,
} from '../../utils/estadoResultadosOperativo';

import {
  calcularEstimacionVentas,
} from '../../utils/estimacionVentas';

import {
  ApiCajaFinalResponse,
  ApiCorteDiarioResponse,
  CajaFinalInforme,
  CorteDiarioInforme,
  mapCajaFinalResponse,
  mapCorteDiarioResponse,
} from '../cajaMappers';

import {
  ESTADO_RESULTADOS_ESPERADOS_ENDPOINT,
  EstadoResultadosEsperados,
  parseEstadoResultadosEsperados,
} from '../estadoResultadosEsperadosMappers';

import {
  INPUTS_ENDPOINT,
  InputConfigurable,
  parseInput,
  parseInputsResponse,
} from '../inputsMappers';

import {
  ApiAuditoriaResponse,
  mapApiAuditoria,
  mesToDateRange,
} from '../mappers';

import {
  OUTPUTS_ENDPOINT,
  OutputConfigurable,
  parseOutput,
  parseOutputsResponse,
} from '../outputsMappers';

import {
  parseReplicarVariablesSedeResult,
  type ReplicarVariablesSedePayload,
  type ReplicarVariablesSedeResult,
} from '../variablesSedeMappers';

import {
  ApiCuadreEfectivoResponse,
  ApiUtilidadEstimadaResponse,
  ApiVentasResumenResponse,
  mapDashboardToEstimacionVentas,
} from '../ventasMappers';

export const ventasService = {

  async getVentasResumen(params?: VentasQueryParams): Promise<ApiVentasResumenResponse> {
    return makeRequest<ApiVentasResumenResponse>(
      'GET',
      `/dashboard/ventas/resumen${buildVentasQuery(params)}`
    );
  },
  async getCuadreEfectivo(params?: VentasQueryParams): Promise<ApiCuadreEfectivoResponse> {
    return makeRequest<ApiCuadreEfectivoResponse>(
      'GET',
      `/dashboard/ventas/cuadre-efectivo${buildVentasQuery(params)}`
    );
  },
  async getUtilidadEstimada(params?: VentasQueryParams): Promise<ApiUtilidadEstimadaResponse> {
    return makeRequest<ApiUtilidadEstimadaResponse>(
      'GET',
      `/dashboard/ventas/utilidad-estimada${buildVentasQuery(params)}`
    );
  },

  /** GET /dashboard/caja/final — caja al día (ventas + aportaciones − egresos). */
  async getCajaFinal(params?: CajaFinalQueryParams): Promise<CajaFinalInforme> {
    const data = await makeRequest<ApiCajaFinalResponse>(
      'GET',
      `/dashboard/caja/final${buildCajaFinalQuery(params)}`
    );
    return mapCajaFinalResponse(data, params?.sedeId);
  },

  /** GET /dashboard/caja/corte-diario — cobros del día por método (academia / CV). */
  async getCorteDiario(params: CorteDiarioQueryParams): Promise<CorteDiarioInforme> {
    const data = await makeRequest<ApiCorteDiarioResponse>(
      'GET',
      `/dashboard/caja/corte-diario${buildCorteDiarioQuery(params)}`
    );
    return mapCorteDiarioResponse(data);
  },

  // Auth Operations
  async getInformeAuditoria(params: {
    mes: string;
    sedeId?: string;
    grupoId?: string;
    soloAlertas?: boolean;
    busqueda?: string;
  }): Promise<InformeAuditoria> {
    if (CONFIG.modoMock) {
      const qs = new URLSearchParams();
      qs.set('mes', params.mes);
      if (params.sedeId) qs.set('sedeId', params.sedeId);
      if (params.grupoId) qs.set('grupoId', params.grupoId);
      if (params.soloAlertas) qs.set('soloAlertas', 'true');
      if (params.busqueda) qs.set('busqueda', params.busqueda);
      return makeRequest<InformeAuditoria>('GET', `/auditoria/alertas?${qs.toString()}`);
    }

    const { fechaDesde, fechaHasta } = mesToDateRange(params.mes);
    const qs = new URLSearchParams();
    qs.set('fechaDesde', fechaDesde);
    qs.set('fechaHasta', fechaHasta);
    qs.set('nivel', 'todos');
    if (params.sedeId) qs.set('sedeId', params.sedeId);
    if (params.grupoId) qs.set('grupoId', params.grupoId);

    const data = await makeRequest<ApiAuditoriaResponse>(
      'GET',
      `/dashboard/auditoria/cruce-asistencia-pagos?${qs.toString()}`
    );
    return mapApiAuditoria(data, params.mes, {
      soloAlertas: params.soloAlertas,
      busqueda: params.busqueda,
    });
  },

  /** GET /inputs — inputs configurables para estados esperados. */
  async getInputs(sedeId?: string, incluirInactivos = false): Promise<InputConfigurable[]> {
    const qs = new URLSearchParams();
    if (sedeId) qs.set('sedeId', sedeId);
    if (incluirInactivos) qs.set('incluirInactivos', 'true');
    const endpoint = qs.toString() ? `${INPUTS_ENDPOINT}?${qs.toString()}` : INPUTS_ENDPOINT;
    const data = await makeRequest<unknown>('GET', endpoint);
    return parseInputsResponse(data);
  },

  /** POST /inputs — crear input (opcionalmente predefinido / por sede). */
  async createInput(payload: {
    descripcion: string;
    valor?: number;
    predefinido?: boolean;
    codigo?: string;
    sedeId?: string;
    tipoValor?: 'CANTIDAD' | 'MONETARIO';
  }): Promise<InputConfigurable> {
    const body: Record<string, unknown> = {
      descripcion: payload.descripcion.trim(),
      valor: payload.valor ?? 0,
      tipoValor: payload.tipoValor ?? 'MONETARIO',
    };
    if (payload.sedeId) body.sedeId = payload.sedeId;
    if (payload.predefinido) body.predefinido = true;
    if (payload.codigo?.trim()) body.codigo = payload.codigo.trim().toUpperCase();
    const data = await makeRequest<unknown>('POST', INPUTS_ENDPOINT, body);
    const parsed = parseInput((data as { data?: unknown })?.data ?? data);
    return (
      parsed ?? {
        id: `input-${Date.now()}`,
        sedeId: (body.sedeId as string) ?? null,
        codigo: (body.codigo as string) ?? null,
        descripcion: String(body.descripcion),
        valor: Number(body.valor),
        tipoValor: (body.tipoValor as 'CANTIDAD' | 'MONETARIO') ?? 'MONETARIO',
        predefinido: payload.predefinido === true,
        activo: true,
      }
    );
  },

  /** PATCH /inputs/{id} — actualizar descripción, valor, tipoValor y/o activo. */
  async updateInput(
    id: string,
    payload: {
      descripcion?: string;
      valor?: number;
      activo?: boolean;
      tipoValor?: 'CANTIDAD' | 'MONETARIO';
    }
  ): Promise<InputConfigurable> {
    const body: Record<string, unknown> = {};
    if (payload.descripcion !== undefined) body.descripcion = payload.descripcion.trim();
    if (payload.valor !== undefined) body.valor = payload.valor;
    if (payload.tipoValor !== undefined) body.tipoValor = payload.tipoValor;
    if (payload.activo !== undefined) body.activo = payload.activo;
    const data = await makeRequest<unknown>(
      'PATCH',
      `${INPUTS_ENDPOINT}/${encodeURIComponent(id)}`,
      body
    );
    const parsed = parseInput((data as { data?: unknown })?.data ?? data);
    return (
      parsed ?? {
        id,
        sedeId: null,
        codigo: null,
        descripcion: String(body.descripcion ?? ''),
        valor: Number(body.valor ?? 0),
        tipoValor: (body.tipoValor as 'CANTIDAD' | 'MONETARIO') ?? 'MONETARIO',
        predefinido: false,
        activo: body.activo !== false,
      }
    );
  },

  /** DELETE /inputs/{id} — eliminar (o desactivar si es predefinido). */
  async deleteInput(id: string): Promise<void> {
    await makeRequest<unknown>('DELETE', `${INPUTS_ENDPOINT}/${encodeURIComponent(id)}`);
  },

  /** POST /inputs/replicar — copiar inputs de una sede a otras. */
  async replicarInputs(
    payload: ReplicarVariablesSedePayload
  ): Promise<ReplicarVariablesSedeResult> {
    const body: Record<string, unknown> = {
      sedeOrigenId: payload.sedeOrigenId,
      sedeDestinoIds: payload.sedeDestinoIds,
    };
    if (payload.soloManuales !== undefined) body.soloManuales = payload.soloManuales;
    if (payload.variableIds?.length) body.variableIds = payload.variableIds;
    const data = await makeRequest<unknown>('POST', `${INPUTS_ENDPOINT}/replicar`, body);
    return parseReplicarVariablesSedeResult(data);
  },

  /** GET /outputs — outputs configurables para estados esperados. */
  async getOutputs(sedeId?: string, incluirInactivos = false): Promise<OutputConfigurable[]> {
    const qs = new URLSearchParams();
    if (sedeId) qs.set('sedeId', sedeId);
    if (incluirInactivos) qs.set('incluirInactivos', 'true');
    const endpoint = qs.toString() ? `${OUTPUTS_ENDPOINT}?${qs.toString()}` : OUTPUTS_ENDPOINT;
    const data = await makeRequest<unknown>('GET', endpoint);
    return parseOutputsResponse(data);
  },

  /** POST /outputs — crear output (opcionalmente predefinido / por sede). */
  async createOutput(payload: {
    descripcion: string;
    valor?: number;
    predefinido?: boolean;
    codigo?: string;
    sedeId?: string;
    tipoValor?: 'CANTIDAD' | 'MONETARIO';
  }): Promise<OutputConfigurable> {
    const body: Record<string, unknown> = {
      descripcion: payload.descripcion.trim(),
      valor: payload.valor ?? 0,
      tipoValor: payload.tipoValor ?? 'MONETARIO',
    };
    if (payload.sedeId) body.sedeId = payload.sedeId;
    if (payload.predefinido) body.predefinido = true;
    if (payload.codigo?.trim()) body.codigo = payload.codigo.trim().toUpperCase();
    const data = await makeRequest<unknown>('POST', OUTPUTS_ENDPOINT, body);
    const parsed = parseOutput((data as { data?: unknown })?.data ?? data);
    return (
      parsed ?? {
        id: `output-${Date.now()}`,
        sedeId: (body.sedeId as string) ?? null,
        codigo: (body.codigo as string) ?? null,
        descripcion: String(body.descripcion),
        valor: Number(body.valor),
        tipoValor: (body.tipoValor as 'CANTIDAD' | 'MONETARIO') ?? 'MONETARIO',
        predefinido: payload.predefinido === true,
        activo: true,
      }
    );
  },

  /** PATCH /outputs/{id} — actualizar descripción, valor, tipoValor y/o activo. */
  async updateOutput(
    id: string,
    payload: {
      descripcion?: string;
      valor?: number;
      activo?: boolean;
      tipoValor?: 'CANTIDAD' | 'MONETARIO';
    }
  ): Promise<OutputConfigurable> {
    const body: Record<string, unknown> = {};
    if (payload.descripcion !== undefined) body.descripcion = payload.descripcion.trim();
    if (payload.valor !== undefined) body.valor = payload.valor;
    if (payload.tipoValor !== undefined) body.tipoValor = payload.tipoValor;
    if (payload.activo !== undefined) body.activo = payload.activo;
    const data = await makeRequest<unknown>(
      'PATCH',
      `${OUTPUTS_ENDPOINT}/${encodeURIComponent(id)}`,
      body
    );
    const parsed = parseOutput((data as { data?: unknown })?.data ?? data);
    return (
      parsed ?? {
        id,
        sedeId: null,
        codigo: null,
        descripcion: String(body.descripcion ?? ''),
        valor: Number(body.valor ?? 0),
        tipoValor: (body.tipoValor as 'CANTIDAD' | 'MONETARIO') ?? 'MONETARIO',
        predefinido: false,
        activo: body.activo !== false,
      }
    );
  },

  /** DELETE /outputs/{id} — eliminar (o desactivar si es predefinido). */
  async deleteOutput(id: string): Promise<void> {
    await makeRequest<unknown>('DELETE', `${OUTPUTS_ENDPOINT}/${encodeURIComponent(id)}`);
  },

  /** POST /outputs/replicar — copiar outputs de una sede a otras. */
  async replicarOutputs(
    payload: ReplicarVariablesSedePayload
  ): Promise<ReplicarVariablesSedeResult> {
    const body: Record<string, unknown> = {
      sedeOrigenId: payload.sedeOrigenId,
      sedeDestinoIds: payload.sedeDestinoIds,
    };
    if (payload.variableIds?.length) body.variableIds = payload.variableIds;
    const data = await makeRequest<unknown>('POST', `${OUTPUTS_ENDPOINT}/replicar`, body);
    return parseReplicarVariablesSedeResult(data);
  },

  /** GET /estado-resultados-esperados — utilidad esperada (inputs vs outputs). */
  async getEstadoResultadosEsperados(sedeId?: string): Promise<EstadoResultadosEsperados> {
    const endpoint = sedeId
      ? `${ESTADO_RESULTADOS_ESPERADOS_ENDPOINT}?sedeId=${encodeURIComponent(sedeId)}`
      : ESTADO_RESULTADOS_ESPERADOS_ENDPOINT;
    const data = await makeRequest<unknown>('GET', endpoint);
    return parseEstadoResultadosEsperados(data);
  },

  /** GET /temporadas — listar temporadas deportivas. */
  async getEstimacionVentas(
    mes: string,
    fechaCorte?: string,
    sedeId?: string
  ): Promise<EstimacionVentasInforme> {
    const corte =
      fechaCorte ||
      (() => {
        const hoy = new Date();
        const tz = hoy.getTimezoneOffset() * 60000;
        return new Date(hoy.getTime() - tz).toISOString().slice(0, 10);
      })();

    if (!CONFIG.modoMock) {
      const { fechaDesde, fechaHasta } = mesToDateRange(mes);
      const params: VentasQueryParams = { fechaDesde, fechaHasta, sedeId };
      const [resumen, cuadre, utilidad] = await Promise.all([
        this.getVentasResumen(params),
        this.getCuadreEfectivo(params),
        this.getUtilidadEstimada(params),
      ]);
      return mapDashboardToEstimacionVentas(resumen, cuadre, utilidad, mes, corte);
    }

    const sedes = await this.getSedes();
    const grupos = await this.getGrupos();

    const jugadoresPorGrupo = await Promise.all(
      grupos.map((g) => this.getJugadores(g.id).catch(() => [] as Jugador[]))
    );
    const jugadores = jugadoresPorGrupo.flat();

    const ingresosPorSede = await Promise.all(
      sedes.map((s) => this.getRegistrosFinancieros(s.id, 'nomina', mes).catch(() => []))
    );
    const [egresosOperativosPorSede, egresosCorporativosPorSede] = await Promise.all([
      Promise.all(
        sedes.map((s) => this.getRegistrosFinancieros(s.id, 'gasto', mes).catch(() => []))
      ),
      Promise.all(
        sedes.map((s) => this.getEgresosCorporativos(s.id, mes).catch(() => []))
      ),
    ]);
    const ingresos = ingresosPorSede.flat();
    const egresos = [...egresosOperativosPorSede.flat(), ...egresosCorporativosPorSede.flat()];

    const movimientosLists = await Promise.all(
      grupos.map((g) => this.getMovimientos(undefined, g.id).catch(() => [] as MovimientoAlumno[]))
    );
    const movimientos = movimientosLists.flat().filter((m) => m.fecha.startsWith(mes));

    return calcularEstimacionVentas({
      mes,
      fechaCorte: corte,
      sedes,
      grupos,
      jugadores,
      ingresos,
      egresos,
      movimientos,
    });
  },

  /** Estado de resultados operativo: sedes × meses (sin egresos corporativos). */
  async getEstadoResultadosOperativo(
    mesHasta: string,
    cantidadMeses = 6
  ): Promise<EstadoResultadosOperativoInforme> {
    const { mesDesde } = ultimosMeses(mesHasta, cantidadMeses);
    const { fechaDesde } = mesToDateRange(mesDesde);
    const { fechaHasta } = mesToDateRange(mesHasta);
    const rango = { fechaDesde, fechaHasta };

    const sedes = await this.getSedes();
    const grupos = await this.getGrupos();

    const [ingresosPorSede, egresosPorSede, egresosCorpPorSede] = await Promise.all([
      Promise.all(
        sedes.map((s) =>
          this.getRegistrosFinancieros(s.id, 'nomina', undefined, rango).catch(() => [] as RegistroFinanciero[])
        )
      ),
      Promise.all(
        sedes.map((s) =>
          this.getRegistrosFinancieros(s.id, 'gasto', undefined, rango).catch(() => [] as RegistroFinanciero[])
        )
      ),
      Promise.all(
        sedes.map((s) =>
          this.getEgresosCorporativos(s.id, undefined, rango).catch(() => [] as RegistroFinanciero[])
        )
      ),
    ]);

    const movimientosLists = await Promise.all(
      grupos.map((g) => this.getMovimientos(undefined, g.id).catch(() => [] as MovimientoAlumno[]))
    );
    const movimientos = movimientosLists
      .flat()
      .filter((m) => m.fecha >= fechaDesde && m.fecha <= fechaHasta);

    return calcularEstadoResultadosOperativo({
      mesDesde,
      mesHasta,
      sedes,
      grupos,
      ingresos: ingresosPorSede.flat(),
      egresosOperativos: egresosPorSede.flat(),
      egresosCorporativos: egresosCorpPorSede.flat(),
      movimientos,
    });
  },
};
