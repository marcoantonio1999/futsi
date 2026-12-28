/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Catálogo de cursos de verano por sede: alta, edición y listado.
 */

import { useState, useEffect, useCallback } from 'react';
import { ApiService } from '../../api';
import type { CursoVerano } from '../../api/cursosVeranoMappers';
import { formatMonto } from '../../constants/pagos';
import CursoVeranoSelector from '../CursoVeranoSelector';
import { Sun } from 'lucide-react';
import { leyendaResponsableBaja } from '../../utils/activoEstado';

interface CursosVeranoCatalogoPanelProps {
  sedeId: string;
  puedeCrear: boolean;
  puedeEditar: boolean;
  showMsg?: (text: string, type: 'success' | 'error') => void;
  refreshKey?: number;
}

export default function CursosVeranoCatalogoPanel({
  sedeId,
  puedeCrear,
  puedeEditar,
  showMsg,
  refreshKey = 0,
}: CursosVeranoCatalogoPanelProps) {
  const [cursos, setCursos] = useState<CursoVerano[]>([]);
  const [cursoSel, setCursoSel] = useState<CursoVerano | null>(null);
  const [loading, setLoading] = useState(false);

  const cargarLista = useCallback(async () => {
    if (!sedeId) {
      setCursos([]);
      setCursoSel(null);
      return;
    }
    setLoading(true);
    try {
      const lista = await ApiService.listCursosVerano({ sedeId, incluirInactivos: true });
      setCursos(lista);
      setCursoSel((prev) => {
        if (!prev) return lista[0] ?? null;
        return lista.find((c) => c.id === prev.id) ?? lista[0] ?? null;
      });
    } catch {
      showMsg?.('No se pudieron cargar los cursos de verano.', 'error');
      setCursos([]);
      setCursoSel(null);
    } finally {
      setLoading(false);
    }
  }, [sedeId, showMsg]);

  useEffect(() => {
    void cargarLista();
  }, [cargarLista, refreshKey]);

  const toggleActivo = async (curso: CursoVerano) => {
    if (!puedeEditar) return;
    try {
      await ApiService.updateCursoVerano(curso.id, { activo: !curso.activo });
      showMsg?.(
        curso.activo ? `${curso.nombre} desactivado.` : `${curso.nombre} activado.`,
        'success'
      );
      await cargarLista();
    } catch (err: unknown) {
      showMsg?.(
        err instanceof Error ? err.message : 'No se pudo cambiar el estado del curso.',
        'error'
      );
    }
  };

  if (!sedeId) {
    return <p className="text-sm text-gray-400 py-8 text-center">Selecciona una sede.</p>;
  }

  return (
    <div className="space-y-6">
      <p className="text-xs text-gray-500 leading-relaxed max-w-2xl">
        Cada sede tiene un solo curso de verano. Aquí configuras el periodo y las tarifas de
        inscripción, cuota semanal y diaria (quedan guardadas a nivel sede). Los participantes se
        gestionan en <strong>Jugadores curso verano</strong> sin duplicar alumnos de academia.
      </p>

      {(puedeCrear || puedeEditar) && (
        <CursoVeranoSelector
          sedeId={sedeId}
          cursoSeleccionado={cursoSel}
          onSeleccionar={setCursoSel}
          showMsg={showMsg}
          permitirCrear={puedeCrear}
          permitirEditar={puedeEditar}
          accent="green"
          listaExterna={cursos}
          onMutacion={cargarLista}
          mostrarDetalleInscritos
        />
      )}

      <div className="space-y-2">
        <p className="text-xs font-black uppercase text-gray-500 tracking-wider flex items-center gap-1.5">
          <Sun className="w-3.5 h-3.5 text-amber-500" />
          Cursos en esta sede · {cursos.length === 0 ? 'sin configurar' : '1'}
        </p>
        {loading ? (
          <p className="text-sm text-gray-400 py-6 text-center">Cargando…</p>
        ) : cursos.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">
            Esta sede aún no tiene curso de verano.
            {puedeCrear && ' Usa «Configurar» arriba para crearlo con tarifas semanal/diaria.'}
          </p>
        ) : (
          <div className="rounded-xl border border-gray-100 overflow-hidden">
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-xs">
                <thead className="bg-gray-100 sticky top-0">
                  <tr className="text-[9px] uppercase text-gray-500 tracking-wider">
                    <th className="px-3 py-2 text-left font-black">Nombre</th>
                    <th className="px-3 py-2 text-left font-black">Inscripción</th>
                    <th className="px-3 py-2 text-left font-black">Semanal</th>
                    <th className="px-3 py-2 text-left font-black">Diario</th>
                    <th className="px-3 py-2 text-left font-black">Inscritos</th>
                    <th className="px-3 py-2 text-left font-black">Periodo</th>
                    <th className="px-3 py-2 text-left font-black">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {cursos.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setCursoSel(c)}
                      className={`border-t border-gray-50 cursor-pointer ${
                        cursoSel?.id === c.id ? 'bg-amber-50' : 'bg-white hover:bg-gray-50'
                      }`}
                    >
                      <td className="px-3 py-2 font-bold text-gray-800">{c.nombre}</td>
                      <td className="px-3 py-2 text-gray-700">{formatMonto(c.precioInscripcion)}</td>
                      <td className="px-3 py-2 text-gray-700">{formatMonto(c.precioSemanal)}</td>
                      <td className="px-3 py-2 text-gray-700">{formatMonto(c.precioDiario)}</td>
                      <td className="px-3 py-2 text-gray-700">{c.inscritos}</td>
                      <td className="px-3 py-2 text-gray-600">
                        {c.fechaInicio ?? '—'} → {c.fechaFin ?? '—'}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          {puedeEditar ? (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={c.activo}
                              onClick={(e) => {
                                e.stopPropagation();
                                void toggleActivo(c);
                              }}
                              title={c.activo ? 'Desactivar curso' : 'Activar curso'}
                              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                c.activo ? 'bg-betis-green' : 'bg-gray-300'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                                  c.activo ? 'translate-x-4' : 'translate-x-0.5'
                                }`}
                              />
                            </button>
                          ) : null}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                              c.activo
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {c.activo ? 'Activo' : 'Inactivo'}
                          </span>
                        </div>
                        {!c.activo && c.bajaRegistro ? (
                          <p className="text-[9px] text-gray-500 mt-1">
                            {leyendaResponsableBaja(c.bajaRegistro)}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
