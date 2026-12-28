/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Flujo registrar egreso → confirmación (academia / torneos).
 * Cajero: modoEgresoRapido (sin stepper, historial/notas colapsables, hábito).
 */

import { useState, useCallback } from 'react';
import type { User } from '../types';
import type { OrigenNotaPago } from '../api/notasPagoMappers';
import RegistroContablePanel, { type EgresoRegistradoResult } from './RegistroContablePanel';
import ListaUnificadaEgresosPanel from './ListaUnificadaEgresosPanel';
import StepperPagos, { type AcentoStepperPagos } from './StepperPagos';
import PasoPostGastoAcciones from './PasoPostGastoAcciones';
import NotasPagoInscritoPanel from './NotasPagoInscritoPanel';
import { formatMonto } from '../constants/pagos';
import { abrirNotaPagoPdf } from '../utils/notaPagoPdf';
import { ChevronDown } from 'lucide-react';

type PasoEgreso = 1 | 2;

interface EgresosRegistroStepperViewProps {
  user: User;
  sedeId: string;
  origenNota: OrigenNotaPago;
  conceptoPresetIds: readonly string[];
  acento: AcentoStepperPagos;
  onRegistroGuardado?: () => void;
  showMsg: (text: string, type: 'success' | 'error') => void;
  /** Cajero: registro ágil (sin stepper; historial/notas colapsables). */
  modoEgresoRapido?: boolean;
}

export default function EgresosRegistroStepperView({
  user,
  sedeId,
  origenNota,
  conceptoPresetIds,
  acento,
  onRegistroGuardado,
  showMsg,
  modoEgresoRapido = false,
}: EgresosRegistroStepperViewProps) {
  const [paso, setPaso] = useState<PasoEgreso>(1);
  const [formKey, setFormKey] = useState(0);
  const [ultimo, setUltimo] = useState<EgresoRegistradoResult | null>(null);
  const [notasRefreshKey, setNotasRefreshKey] = useState(0);
  const [historialAbierto, setHistorialAbierto] = useState(!modoEgresoRapido);
  const [notasAbiertas, setNotasAbiertas] = useState(false);

  const reiniciar = useCallback(() => {
    setPaso(1);
    setUltimo(null);
    setFormKey((k) => k + 1);
  }, []);

  const handleEgresoRegistrado = useCallback(
    (result: EgresoRegistradoResult) => {
      setUltimo(result);
      setNotasRefreshKey((k) => k + 1);
      onRegistroGuardado?.();
      showMsg('Egreso registrado correctamente.', 'success');
      if (modoEgresoRapido) {
        setNotasAbiertas(true);
        setFormKey((k) => k + 1);
        return;
      }
      setPaso(2);
    },
    [onRegistroGuardado, showMsg, modoEgresoRapido]
  );

  const imprimirComprobante = async () => {
    const nota = ultimo?.notaUnificada ?? ultimo?.notasEmitidas[0];
    if (!nota?.id && !nota?.folio) {
      showMsg('No hay comprobante disponible para imprimir.', 'error');
      return;
    }
    try {
      await abrirNotaPagoPdf({
        id: nota.id,
        folio: nota.folio,
        notaUnificadaId: nota.notaUnificada?.id,
      });
    } catch (err) {
      showMsg(
        err instanceof Error ? err.message : 'No se pudo abrir el comprobante.',
        'error'
      );
    }
  };

  const resumenExito = ultimo
    ? ultimo.lineas.length > 1
      ? `${ultimo.lineas.length} conceptos · ${formatMonto(ultimo.montoTotal)} registrados correctamente.`
      : `${ultimo.conceptoResumen} · ${formatMonto(ultimo.montoTotal)} registrado correctamente.`
    : 'El egreso se guardó correctamente.';

  const tituloHistorial =
    origenNota === 'TORNEO'
      ? 'Historial de egresos de torneos'
      : 'Historial de egresos de academia';

  const historialPanel = (
    <ListaUnificadaEgresosPanel
      sedeId={sedeId}
      conceptoPresetIds={conceptoPresetIds}
      origen={origenNota}
      titulo={tituloHistorial}
      refreshKey={notasRefreshKey}
      user={user}
      onMessage={(text, type) => showMsg(text, type)}
    />
  );

  if (modoEgresoRapido) {
    return (
      <div className="space-y-3">
        <div key={formKey}>
          <RegistroContablePanel
            user={user}
            sedeId={sedeId}
            secciones={['gasto']}
            mostrarTablasSeccion={false}
            mostrarBarraSuperior={false}
            historialColapsable={false}
            mostrarSeccionNotas={false}
            conceptoPresetIds={[...conceptoPresetIds]}
            origenNota={origenNota}
            varianteFormularioEgreso="modulo"
            acentoEgreso={acento === 'torneo' ? 'torneo' : 'academia'}
            modoEgresoRapido
            onEgresoRegistrado={handleEgresoRegistrado}
          />
        </div>

        {ultimo ? (
          <div className="px-4 sm:px-5">
            <PasoPostGastoAcciones
              descripcion={resumenExito}
              onImprimir={imprimirComprobante}
              onOtroGasto={() => {
                setUltimo(null);
                setNotasAbiertas(false);
                reiniciar();
              }}
              acento={acento}
            />
          </div>
        ) : null}

        <div className="px-4 sm:px-5 pb-2 space-y-2">
          <button
            type="button"
            onClick={() => setNotasAbiertas((v) => !v)}
            className="w-full flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <span>Comprobantes / notas</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${notasAbiertas ? 'rotate-180' : ''}`}
            />
          </button>
          {notasAbiertas ? (
            <NotasPagoInscritoPanel
              sedeId={sedeId}
              origen={origenNota}
              tipoComprobante="EGRESO"
              titulo="Notas de egreso"
              refreshKey={notasRefreshKey}
              emptyMessage="Aún no hay notas de egreso en esta sede."
            />
          ) : null}

          <button
            type="button"
            onClick={() => setHistorialAbierto((v) => !v)}
            className="w-full flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <span>Historial de egresos</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${historialAbierto ? 'rotate-180' : ''}`}
            />
          </button>
          {historialAbierto ? historialPanel : null}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="px-4 sm:px-5 pt-3">
        <StepperPagos
          pasoActivo={paso}
          acento={acento}
          pasos={[
            { id: 1, titulo: 'Registrar', descripcion: 'Concepto y monto' },
            { id: 2, titulo: 'Listo', descripcion: 'Comprobante e historial' },
          ]}
        />
      </div>

      {paso === 1 ? (
        <div key={formKey}>
          <RegistroContablePanel
            user={user}
            sedeId={sedeId}
            secciones={['gasto']}
            mostrarTablasSeccion={false}
            mostrarBarraSuperior={false}
            historialColapsable={false}
            mostrarSeccionNotas={false}
            conceptoPresetIds={[...conceptoPresetIds]}
            origenNota={origenNota}
            varianteFormularioEgreso="modulo"
            acentoEgreso={acento === 'torneo' ? 'torneo' : 'academia'}
            onEgresoRegistrado={handleEgresoRegistrado}
          />
          {historialPanel}
        </div>
      ) : (
        <div className="px-4 sm:p-6 space-y-5">
          <PasoPostGastoAcciones
            descripcion={resumenExito}
            onImprimir={imprimirComprobante}
            onOtroGasto={reiniciar}
            acento={acento}
          />
          <NotasPagoInscritoPanel
            sedeId={sedeId}
            origen={origenNota}
            tipoComprobante="EGRESO"
            titulo="Comprobante generado"
            refreshKey={notasRefreshKey}
            emptyMessage="No se encontró el comprobante del egreso."
          />
          {historialPanel}
        </div>
      )}
    </div>
  );
}
