import React, { useState, useMemo, useEffect } from 'react';
import { useLinkStore } from '../store/useLinkStore';
import {
  Trees,
  Plus,
  Trash2,
  Building2,
  Ban,
  Search,
  RotateCcw,
  Scissors,
  Check,
  X,
} from 'lucide-react';

export const ObstacleEditor: React.FC = () => {
  const {
    profile,
    obstacles,
    exclusionZones,
    pointTreeOverrides,
    pointBuildingOverrides,
    selectedSampleIndex,
    eeProject,
    setEeProject,
    setSelectedSampleIndex,
    setPointTreeHeight,
    applyBulkPointTreeHeights,
    restorePointTreeHeight,
    restoreAllPointTreeHeights,
    setPointBuildingHeight,
    restorePointBuildingHeight,
    restoreAllPointBuildingHeights,
    reapplyCanopyAndObstacles,
    addObstacle,
    removeObstacle,
    toggleObstacle,
    updateObstacle,
    addExclusionZone,
    removeExclusionZone,
  } = useLinkStore();

  const [analyzingCanopy, setAnalyzingCanopy] = useState(false);
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<'vegetation' | 'buildings' | 'critical' | 'all'>('vegetation');
  const [searchQuery, setSearchQuery] = useState('');
  const [draftHeights, setDraftHeights] = useState<Record<number, string>>({});
  const [draftBuildingHeights, setDraftBuildingHeights] = useState<Record<number, string>>({});
  const [appliedToast, setAppliedToast] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'obstacles' | 'exclusions'>('obstacles');

  // Si el usuario hace clic en un árbol o edificio de la gráfica, abrimos el modal y enfocamos la fila
  useEffect(() => {
    if (selectedSampleIndex !== null) {
      const clickedPt = (profile?.puntos || []).find((p) => p.sample_index === selectedSampleIndex);
      if (clickedPt && (clickedPt.altura_edificio_m || 0) > 0 && (clickedPt.altura_arbol_m || 0) <= 0) {
        setFilterMode('buildings');
      }
      setIsTableModalOpen(true);
      setTimeout(() => {
        const el = document.getElementById(`veg-row-${selectedSampleIndex}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 80);
    }
  }, [selectedSampleIndex]);

  const handleAnalyzeCanopy = async () => {
    setAnalyzingCanopy(true);
    try {
      await reapplyCanopyAndObstacles();
    } finally {
      setAnalyzingCanopy(false);
    }
  };

  const points = profile?.puntos || [];
  const distanceKm = profile?.distancia_total_km || 10;

  // Cálculo de métricas críticas exactas (como en Streamlit)
  const criticalMetrics = useMemo(() => {
    if (!points || points.length === 0) {
      return {
        critLosKm: 0,
        minLosMargin: 0,
        critFresnelKm: 0,
        minFresnelMargin: 0,
      };
    }

    let minLosMargin = Infinity;
    let critLosKm = 0;
    let minFresnelMargin = Infinity;
    let critFresnelKm = 0;

    for (const p of points) {
      const obsTop =
        p.cota_obstruccion_m ??
        p.elevacion_terreno_m + Math.max(p.altura_arbol_m || 0, p.altura_edificio_m || 0);
      const losRef = p.cota_los_worst_m ?? p.cota_los_m;
      const mLos = p.margen_los_m ?? losRef - obsTop;
      const mFresnel = p.margen_fresnel_m ?? p.fresnel_inferior_m - obsTop;

      if (mLos < minLosMargin) {
        minLosMargin = mLos;
        critLosKm = p.distancia_km;
      }
      if (mFresnel < minFresnelMargin) {
        minFresnelMargin = mFresnel;
        critFresnelKm = p.distancia_km;
      }
    }

    return {
      critLosKm,
      minLosMargin: Number.isFinite(minLosMargin) ? minLosMargin : 0,
      critFresnelKm,
      minFresnelMargin: Number.isFinite(minFresnelMargin) ? minFresnelMargin : 0,
    };
  }, [points]);

  // Filtrado de puntos de vegetación y edificaciones para la tabla interactiva dentro del modal
  const filteredPoints = useMemo(() => {
    if (!points || points.length === 0) return [];

    return points.filter((p) => {
      const autoTreeH = p.altura_arbol_auto_m ?? p.altura_arbol_m ?? 0;
      const currTreeH = p.altura_arbol_m ?? 0;
      const isTreeEdited = pointTreeOverrides[p.sample_index] !== undefined;

      const autoBldgH = p.altura_edificio_auto_m ?? p.altura_edificio_m ?? 0;
      const currBldgH = p.altura_edificio_m ?? 0;
      const isBldgEdited = pointBuildingOverrides[p.sample_index] !== undefined;

      if (selectedSampleIndex === p.sample_index) return true;

      if (filterMode === 'vegetation') {
        if (autoTreeH <= 0 && currTreeH <= 0 && !isTreeEdited) return false;
      } else if (filterMode === 'buildings') {
        if (autoBldgH <= 0 && currBldgH <= 0 && !isBldgEdited) return false;
      } else if (filterMode === 'critical') {
        const isCrit =
          (typeof p.status === 'string' && !p.status.includes('Despejado')) ||
          (p.margen_despeje_m !== undefined &&
            p.margen_despeje_m !== null &&
            p.margen_despeje_m < 2.0);
        if (!isCrit && !isTreeEdited && !isBldgEdited) return false;
      }

      if (searchQuery.trim() !== '') {
        const q = searchQuery.trim().replace(',', '.');
        const distKmStr = p.distancia_km.toFixed(3);
        const distMStr = Math.round(p.distancia_km * 1000).toString();
        const numQ = parseFloat(q);

        if (!Number.isNaN(numQ)) {
          if (numQ >= 50) {
            const distM = p.distancia_km * 1000;
            if (Math.abs(distM - numQ) <= 80 || distMStr.includes(q)) return true;
          } else {
            if (Math.abs(p.distancia_km - numQ) <= 0.08 || distKmStr.includes(q)) return true;
          }
          return false;
        }
        return distKmStr.includes(q) || distMStr.includes(q);
      }

      return true;
    });
  }, [points, filterMode, searchQuery, pointTreeOverrides, pointBuildingOverrides, selectedSampleIndex]);

  const handleHeightInputChange = (sampleIndex: number, rawValue: string) => {
    setDraftHeights((prev) => ({ ...prev, [sampleIndex]: rawValue }));
    const parsed = parseFloat(rawValue);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      setPointTreeHeight(sampleIndex, parsed);
    }
  };

  const handleBuildingHeightInputChange = (sampleIndex: number, rawValue: string) => {
    setDraftBuildingHeights((prev) => ({ ...prev, [sampleIndex]: rawValue }));
    const parsed = parseFloat(rawValue);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      setPointBuildingHeight(sampleIndex, parsed);
    }
  };

  const handleApplyAllDrafts = () => {
    const edits: Record<number, number> = {};
    for (const [key, val] of Object.entries(draftHeights)) {
      const num = parseFloat(val);
      if (!Number.isNaN(num) && num >= 0) {
        edits[Number(key)] = num;
      }
    }
    if (Object.keys(edits).length > 0) {
      applyBulkPointTreeHeights(edits);
    }
    for (const [key, val] of Object.entries(draftBuildingHeights)) {
      const num = parseFloat(val);
      if (!Number.isNaN(num) && num >= 0) {
        setPointBuildingHeight(Number(key), num);
      }
    }
    setDraftHeights({});
    setDraftBuildingHeights({});
    setAppliedToast(true);
    setTimeout(() => setAppliedToast(false), 2500);
  };

  // Formulario nuevo obstáculo / estructura
  const [obsName, setObsName] = useState('Estructura / Bodega');
  const [obsKm, setObsKm] = useState('1.0');
  const [obsHeight, setObsHeight] = useState('15');
  const [obsWidth, setObsWidth] = useState('20');

  // Formulario nueva exclusión
  const [exStart, setExStart] = useState('0.5');
  const [exEnd, setExEnd] = useState('1.5');

  const handleCreateObstacle = (e: React.FormEvent) => {
    e.preventDefault();
    const km = parseFloat(obsKm);
    const h = parseFloat(obsHeight);
    const w = parseFloat(obsWidth);
    if (isNaN(km) || isNaN(h)) return;

    addObstacle({
      nombre: obsName.trim() || 'Obstáculo',
      distancia_km: km,
      altura_m: h,
      ancho_m: w || 20,
      activo: true,
    });
  };

  const handleCreateExclusion = (e: React.FormEvent) => {
    e.preventDefault();
    const start = parseFloat(exStart);
    const end = parseFloat(exEnd);
    if (isNaN(start) || isNaN(end) || start >= end) return;

    addExclusionZone({
      inicio_km: start,
      fin_km: end,
    });
  };

  const editedTreeCount = Object.keys(pointTreeOverrides).length;
  const editedBldgCount = Object.keys(pointBuildingOverrides).length;
  const editedCount = editedTreeCount + editedBldgCount;

  const totalVegPoints = points.filter(
    (p) => (p.altura_arbol_auto_m ?? p.altura_arbol_m ?? 0) > 0 || (p.altura_arbol_m ?? 0) > 0
  ).length;
  const totalBldgPoints = points.filter(
    (p) => (p.altura_edificio_auto_m ?? p.altura_edificio_m ?? 0) > 0 || (p.altura_edificio_m ?? 0) > 0
  ).length;

  return (
    <div className="w-full bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-xl flex flex-col gap-3.5 justify-between">
      <div className="flex flex-col gap-3.5">
        {/* Encabezado */}
        <div className="flex flex-wrap items-center justify-between pb-2 border-b border-slate-800 gap-2">
          <div className="flex items-center gap-2">
            <Trees className="w-4 h-4 text-emerald-400" />
            <Building2 className="w-4 h-4 text-rose-400" />
            <h3 className="font-bold text-slate-100 text-xs tracking-wider uppercase">
              🌳 Arborización 10m y 🏢 Edificaciones 2.5D
            </h3>
          </div>
          <span className="text-[10px] text-slate-400 font-mono">
            ETH 10m (Verde) + Google Open Buildings 2.5D / OSM (Rojo)
          </span>
        </div>

        {/* Barra de Análisis Automático Earth Engine + Botones de Modal de Tabla */}
        <div className="bg-slate-950/80 border border-emerald-900/40 rounded-xl p-3 flex flex-col gap-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-emerald-300 text-[11px]">GEE Project:</span>
              <input
                type="text"
                value={eeProject}
                onChange={(e) => setEeProject(e.target.value)}
                placeholder="proyecto-radio-enlace"
                className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono text-xs focus:border-emerald-500 focus:outline-none w-44"
              />
            </div>

            <button
              type="button"
              onClick={handleAnalyzeCanopy}
              disabled={analyzingCanopy}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-md cursor-pointer transition-all"
            >
              <Trees className={`w-3.5 h-3.5 ${analyzingCanopy ? 'animate-bounce' : ''}`} />
              <span>
                {analyzingCanopy
                  ? 'Consultando GEE + OSM...'
                  : '🛰️ Analizar Árboles (10m) y Edificios (2.5D)'}
              </span>
            </button>
          </div>

          {/* Botones Destacados para Abrir el Modal en modo Árboles (Verde) o Edificaciones (Rojo) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] text-slate-300">
                🌳 Árboles:{' '}
                <strong className="text-emerald-400 font-mono">{totalVegPoints}</strong>
              </span>
              <span className="text-[11px] text-slate-300">
                🏢 Edificaciones:{' '}
                <strong className="text-rose-400 font-mono">{totalBldgPoints}</strong>
              </span>
              {editedCount > 0 && (
                <span className="text-[10px] bg-amber-950/90 text-amber-300 border border-amber-700/60 px-2 py-0.5 rounded-full font-mono">
                  ✏️ {editedCount} editado(s)
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setFilterMode('vegetation');
                  setIsTableModalOpen(true);
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-[11px] font-bold shadow cursor-pointer transition-all"
              >
                <Trees className="w-3.5 h-3.5" />
                <span>Editar Árboles ({totalVegPoints})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setFilterMode(totalBldgPoints > 0 ? 'buildings' : 'all');
                  setIsTableModalOpen(true);
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-700 hover:bg-rose-600 text-white rounded-lg text-[11px] font-bold shadow cursor-pointer transition-all"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Editar Edificios ({totalBldgPoints})</span>
              </button>
            </div>
          </div>
        </div>

        {/* 4 Tarjetas Compactas de Criticidad (LOS y Fresnel) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
            <span className="text-[10px] text-slate-400 block">Crítico LOS</span>
            <strong className="text-xs font-mono text-slate-100">
              {criticalMetrics.critLosKm.toFixed(3)} km
            </strong>
          </div>
          <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
            <span className="text-[10px] text-slate-400 block">Margen LOS</span>
            <strong
              className={`text-xs font-mono ${
                criticalMetrics.minLosMargin < 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {criticalMetrics.minLosMargin.toFixed(2)} m
            </strong>
          </div>
          <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
            <span className="text-[10px] text-slate-400 block">Crítico Fresnel</span>
            <strong className="text-xs font-mono text-slate-100">
              {criticalMetrics.critFresnelKm.toFixed(3)} km
            </strong>
          </div>
          <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
            <span className="text-[10px] text-slate-400 block">Margen Fresnel</span>
            <strong
              className={`text-xs font-mono ${
                criticalMetrics.minFresnelMargin < 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {criticalMetrics.minFresnelMargin.toFixed(2)} m
            </strong>
          </div>
        </div>

        {/* Pestañas Internas Compactas: Obstáculos Manuales vs Tramos de Exclusión */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setActiveSubTab('obstacles')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer transition-colors ${
                  activeSubTab === 'obstacles'
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Building2 className="w-3 h-3" />
                <span>Estructuras Manuales ({obstacles.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('exclusions')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer transition-colors ${
                  activeSubTab === 'exclusions'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Ban className="w-3 h-3" />
                <span>Exclusión por Tramo ({exclusionZones.length})</span>
              </button>
            </div>
          </div>

          {activeSubTab === 'obstacles' ? (
            <div className="flex flex-col gap-2">
              <form
                onSubmit={handleCreateObstacle}
                className="grid grid-cols-12 gap-2 text-xs bg-slate-900 p-2 rounded-lg border border-slate-800 items-end"
              >
                <div className="col-span-5">
                  <label className="text-[10px] text-slate-400 block mb-0.5">Nombre / Tipo</label>
                  <input
                    type="text"
                    value={obsName}
                    onChange={(e) => setObsName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-[10px] text-slate-400 block mb-0.5">Km</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max={distanceKm}
                    value={obsKm}
                    onChange={(e) => setObsKm(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 font-mono focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-[10px] text-slate-400 block mb-0.5">Altura (m)</label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    max="200"
                    value={obsHeight}
                    onChange={(e) => setObsHeight(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 font-mono focus:outline-none"
                  />
                </div>
                <div className="col-span-3">
                  <button
                    type="submit"
                    className="w-full flex items-center justify-center gap-1 px-2 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Añadir
                  </button>
                </div>
              </form>

              <div className="max-h-32 overflow-y-auto border border-slate-800/80 rounded-lg">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-900 text-[10px] text-slate-400 uppercase border-b border-slate-800">
                    <tr>
                      <th className="p-1.5">Act.</th>
                      <th className="p-1.5">Nombre</th>
                      <th className="p-1.5">Km</th>
                      <th className="p-1.5">Altura</th>
                      <th className="p-1.5 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {obstacles.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-2.5 text-center text-slate-500 italic text-[11px]">
                          Sin estructuras manuales añadidas.
                        </td>
                      </tr>
                    ) : (
                      obstacles.map((obs) => (
                        <tr key={obs.id} className="hover:bg-slate-900/50">
                          <td className="p-1.5">
                            <input
                              type="checkbox"
                              checked={obs.activo}
                              onChange={() => toggleObstacle(obs.id)}
                              className="rounded border-slate-700 text-amber-500 cursor-pointer"
                            />
                          </td>
                          <td className="p-1.5 font-sans font-medium text-slate-200">{obs.nombre}</td>
                          <td className="p-1.5 text-amber-400">{obs.distancia_km.toFixed(2)} km</td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="1"
                              value={obs.altura_m}
                              onChange={(e) =>
                                updateObstacle(obs.id, {
                                  altura_m: parseFloat(e.target.value) || 0,
                                })
                              }
                              className="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-xs text-slate-100"
                            />{' '}
                            m
                          </td>
                          <td className="p-1.5 text-right">
                            <button
                              onClick={() => removeObstacle(obs.id)}
                              className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <form
                onSubmit={handleCreateExclusion}
                className="grid grid-cols-3 gap-2 text-xs bg-slate-900 p-2 rounded-lg border border-slate-800 items-end"
              >
                <div>
                  <label className="text-[10px] text-slate-400 block mb-0.5">Km Inicial</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={exStart}
                    onChange={(e) => setExStart(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-0.5">Km Final</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={exEnd}
                    onChange={(e) => setExEnd(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <button
                    type="submit"
                    className="w-full flex items-center justify-center gap-1 px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Excluir Tramo
                  </button>
                </div>
              </form>

              <div className="max-h-32 overflow-y-auto border border-slate-800/80 rounded-lg">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-900 text-[10px] text-slate-400 uppercase border-b border-slate-800">
                    <tr>
                      <th className="p-1.5">Tramo</th>
                      <th className="p-1.5">Desde</th>
                      <th className="p-1.5">Hasta</th>
                      <th className="p-1.5 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {exclusionZones.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-2.5 text-center text-slate-500 italic text-[11px]">
                          Sin tramos excluidos.
                        </td>
                      </tr>
                    ) : (
                      exclusionZones.map((zone, idx) => (
                        <tr key={zone.id} className="hover:bg-slate-900/50">
                          <td className="p-1.5 text-slate-400 font-sans">Tramo #{idx + 1}</td>
                          <td className="p-1.5 text-emerald-400">{zone.inicio_km.toFixed(2)} km</td>
                          <td className="p-1.5 text-emerald-400">{zone.fin_km.toFixed(2)} km</td>
                          <td className="p-1.5 text-right">
                            <button
                              onClick={() => removeExclusionZone(zone.id)}
                              className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* =====================================================================
          MODAL INTERACTIVO: TABLA DE VEGETACIÓN (VERDE) Y EDIFICACIONES (ROJO)
         ===================================================================== */}
      {isTableModalOpen && (
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={() => setIsTableModalOpen(false)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-7xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabecera del Modal */}
            <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trees className="w-5 h-5 text-emerald-400" />
                <Building2 className="w-5 h-5 text-rose-400" />
                <div>
                  <h3 className="font-bold text-slate-100 text-sm">
                    Editor Interactivo de Vegetación (Verde) y Edificaciones / Estructuras (Rojo)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Edita <strong className="text-emerald-400">🌳 ALTURA ÁRBOL (m)</strong> o{' '}
                    <strong className="text-rose-400">🏢 ALTURA EDIFICIO / ESTRUCTURA (m)</strong>{' '}
                    (datos satelitales reales de <em>Google Open Buildings 2.5D</em> + <em>OSM</em>). Pon{' '}
                    <code className="text-amber-300">0</code> si fue talado/demolido o ingresa una altura para proyectarla en el gráfico al instante.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {editedCount > 0 && (
                  <span className="text-xs bg-amber-950 text-amber-300 border border-amber-700/60 px-2.5 py-1 rounded-full font-mono">
                    ✏️ {editedCount} editado(s)
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setIsTableModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Controles de Búsqueda y Filtro dentro del Modal */}
            <div className="px-5 py-3 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar distancia ej: 4751 m o 4.75 km..."
                  className="bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-64"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={() => setFilterMode('vegetation')}
                    className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                      filterMode === 'vegetation'
                        ? 'bg-emerald-600 text-white font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    🌳 Con árboles ({totalVegPoints})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode('buildings')}
                    className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                      filterMode === 'buildings'
                        ? 'bg-rose-600 text-white font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    🏢 Con edificaciones ({totalBldgPoints})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode('critical')}
                    className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                      filterMode === 'critical'
                        ? 'bg-amber-600 text-white font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    ⚠️ Críticos
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode('all')}
                    className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                      filterMode === 'all'
                        ? 'bg-sky-600 text-white font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Todos ({points.length})
                  </button>
                </div>
              </div>
            </div>

            {/* Tabla Interactiva Completa */}
            <div className="flex-1 overflow-y-auto bg-slate-950/60">
              <table className="w-full text-left text-xs text-slate-200 border-collapse">
                <thead className="bg-slate-900 sticky top-0 z-10 text-[11px] text-slate-400 uppercase border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Distancia (km / m)</th>
                    <th className="py-2.5 px-2">Coordenadas</th>
                    <th className="py-2.5 px-2 text-right">Terreno (m)</th>
                    <th className="py-2.5 px-3 bg-emerald-950/40 text-emerald-300 border-x border-emerald-900/40">
                      🌳 ALTURA ÁRBOL (VERDE)
                    </th>
                    <th className="py-2.5 px-3 bg-rose-950/40 text-rose-300 border-r border-rose-900/40">
                      🏢 ALTURA EDIFICIO / ESTRUCTURA (ROJO)
                    </th>
                    <th className="py-2.5 px-2 text-right">Cota Sup. (m)</th>
                    <th className="py-2.5 px-2 text-right">Margen LOS (m)</th>
                    <th className="py-2.5 px-2 text-right">Margen Fresnel (m)</th>
                    <th className="py-2.5 px-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-xs">
                  {filteredPoints.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-500 font-sans">
                        No se encontraron puntos con ese filtro. Prueba cambiar a{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setFilterMode('all');
                            setSearchQuery('');
                          }}
                          className="text-sky-400 underline cursor-pointer font-semibold"
                        >
                          Todos los puntos ({points.length})
                        </button>{' '}
                        para ver o agregar edificaciones/árboles en cualquier kilómetro.
                      </td>
                    </tr>
                  ) : (
                    filteredPoints.map((pt) => {
                      const autoH = pt.altura_arbol_auto_m ?? pt.altura_arbol_m ?? 0;
                      const currH = pt.altura_arbol_m ?? 0;
                      const isTreeEdited =
                        pointTreeOverrides[pt.sample_index] !== undefined ||
                        Math.abs(currH - autoH) > 0.05;

                      const autoBldgH = pt.altura_edificio_auto_m ?? pt.altura_edificio_m ?? 0;
                      const currBldgH = pt.altura_edificio_m ?? 0;
                      const isBldgEdited =
                        pointBuildingOverrides[pt.sample_index] !== undefined ||
                        Math.abs(currBldgH - autoBldgH) > 0.05;

                      const isEdited = isTreeEdited || isBldgEdited;
                      const isSelected = selectedSampleIndex === pt.sample_index;

                      const obsTop =
                        pt.cota_obstruccion_m ??
                        pt.elevacion_terreno_m + Math.max(currH, currBldgH);
                      const losRef = pt.cota_los_worst_m ?? pt.cota_los_m;
                      const margenLos = pt.margen_los_m ?? losRef - obsTop;
                      const margenFresnel =
                        pt.margen_fresnel_m ?? pt.fresnel_inferior_m - obsTop;
                      const distMeters = Math.round(pt.distancia_km * 1000);

                      const inputValue =
                        draftHeights[pt.sample_index] !== undefined
                          ? draftHeights[pt.sample_index]
                          : currH.toString();

                      const bldgInputValue =
                        draftBuildingHeights[pt.sample_index] !== undefined
                          ? draftBuildingHeights[pt.sample_index]
                          : currBldgH.toString();

                      return (
                        <tr
                          id={`veg-row-${pt.sample_index}`}
                          key={pt.sample_index}
                          onClick={() => setSelectedSampleIndex(pt.sample_index)}
                          className={`transition-colors ${
                            isSelected
                              ? 'bg-sky-950/60 ring-1 ring-inset ring-sky-500/60'
                              : isEdited
                              ? 'bg-amber-950/20 hover:bg-amber-950/30'
                              : 'hover:bg-slate-900/70'
                          }`}
                        >
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span className="font-bold text-slate-100">
                              {pt.distancia_km.toFixed(3)} km
                            </span>{' '}
                            <span className="text-[11px] text-slate-400">({distMeters} m)</span>
                          </td>

                          <td className="py-2 px-2 text-slate-400 text-[11px] whitespace-nowrap">
                            {pt.lat.toFixed(5)}, {pt.lon.toFixed(5)}
                          </td>

                          <td className="py-2 px-2 text-right text-slate-200">
                            {pt.elevacion_terreno_m.toFixed(1)}
                          </td>

                          {/* COLUMNA VERDE: ALTURA ÁRBOL */}
                          <td
                            className="py-1.5 px-3 bg-emerald-950/20 border-x border-emerald-900/30"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className="text-[10px] text-slate-400 w-12 text-right"
                                title="Altura automática satelital ETH 10m"
                              >
                                Auto:{autoH.toFixed(0)}m
                              </span>
                              <input
                                type="number"
                                step="1"
                                min="0"
                                max="150"
                                value={inputValue}
                                onChange={(e) =>
                                  handleHeightInputChange(pt.sample_index, e.target.value)
                                }
                                onBlur={() => {
                                  setDraftHeights((prev) => {
                                    const copy = { ...prev };
                                    delete copy[pt.sample_index];
                                    return copy;
                                  });
                                }}
                                className={`w-16 bg-slate-900 border rounded px-2 py-1 text-xs font-bold focus:outline-none ${
                                  isTreeEdited
                                    ? 'border-amber-500 text-amber-300'
                                    : 'border-slate-700 text-emerald-300 focus:border-emerald-500'
                                }`}
                              />

                              {currH > 0 && (
                                <button
                                  type="button"
                                  title="Árbol talado / caído (poner en 0 m)"
                                  onClick={() => {
                                    setDraftHeights((prev) => {
                                      const copy = { ...prev };
                                      delete copy[pt.sample_index];
                                      return copy;
                                    });
                                    setPointTreeHeight(pt.sample_index, 0);
                                  }}
                                  className="flex items-center gap-0.5 px-1.5 py-1 rounded bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-800/70 text-[10px] font-sans font-semibold cursor-pointer transition-colors"
                                >
                                  <Scissors className="w-3 h-3" />
                                  <span>0m</span>
                                </button>
                              )}

                              {isTreeEdited && (
                                <button
                                  type="button"
                                  title={`Restaurar altura satelital de árbol (${autoH.toFixed(1)} m)`}
                                  onClick={() => {
                                    setDraftHeights((prev) => {
                                      const copy = { ...prev };
                                      delete copy[pt.sample_index];
                                      return copy;
                                    });
                                    restorePointTreeHeight(pt.sample_index);
                                  }}
                                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </td>

                          {/* COLUMNA ROJA: ALTURA EDIFICIO / ESTRUCTURA */}
                          <td
                            className="py-1.5 px-3 bg-rose-950/20 border-r border-rose-900/30"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className="text-[10px] text-rose-300/80 w-12 text-right"
                                title="Altura satelital Google Open Buildings 2.5D + OSM"
                              >
                                Auto:{autoBldgH.toFixed(1)}m
                              </span>
                              <input
                                type="number"
                                step="1"
                                min="0"
                                max="250"
                                value={bldgInputValue}
                                onChange={(e) =>
                                  handleBuildingHeightInputChange(pt.sample_index, e.target.value)
                                }
                                onBlur={() => {
                                  setDraftBuildingHeights((prev) => {
                                    const copy = { ...prev };
                                    delete copy[pt.sample_index];
                                    return copy;
                                  });
                                }}
                                className={`w-16 bg-slate-900 border rounded px-2 py-1 text-xs font-bold focus:outline-none ${
                                  isBldgEdited
                                    ? 'border-amber-500 text-amber-300'
                                    : currBldgH > 0
                                    ? 'border-rose-600 text-rose-300 focus:border-rose-400'
                                    : 'border-slate-700 text-slate-400 focus:border-rose-500'
                                }`}
                              />

                              {currBldgH > 0 && (
                                <button
                                  type="button"
                                  title="Quitar / demoler edificación en este punto (poner en 0 m)"
                                  onClick={() => {
                                    setDraftBuildingHeights((prev) => {
                                      const copy = { ...prev };
                                      delete copy[pt.sample_index];
                                      return copy;
                                    });
                                    setPointBuildingHeight(pt.sample_index, 0);
                                  }}
                                  className="flex items-center gap-0.5 px-1.5 py-1 rounded bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-800/70 text-[10px] font-sans font-semibold cursor-pointer transition-colors"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>0m</span>
                                </button>
                              )}

                              {isBldgEdited && (
                                <button
                                  type="button"
                                  title={`Restaurar altura satelital de edificación (${autoBldgH.toFixed(1)} m)`}
                                  onClick={() => {
                                    setDraftBuildingHeights((prev) => {
                                      const copy = { ...prev };
                                      delete copy[pt.sample_index];
                                      return copy;
                                    });
                                    restorePointBuildingHeight(pt.sample_index);
                                  }}
                                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}

                              {pt.tipo_estructura && currBldgH > 0 && (
                                <span className="text-[9px] font-sans px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800/60 uppercase">
                                  {pt.tipo_estructura.replace(/_/g, ' ')}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-2 px-2 text-right font-semibold text-slate-100">
                            {obsTop.toFixed(1)}
                          </td>

                          <td
                            className={`py-2 px-2 text-right font-semibold ${
                              margenLos < 0 ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {margenLos.toFixed(2)}
                          </td>

                          <td
                            className={`py-2 px-2 text-right font-semibold ${
                              margenFresnel < 0 ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          >
                            {margenFresnel.toFixed(2)}
                          </td>

                          <td className="py-2 px-3 font-sans text-[11px] whitespace-nowrap">
                            {pt.status}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pie del Modal con Botones de Aplicar y Métricas */}
            <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleApplyAllDrafts}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold shadow-md cursor-pointer transition-colors"
                >
                  <Check className="w-4 h-4" />
                  <span>Aplicar cambios de árboles y edificaciones</span>
                </button>

                {editedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftHeights({});
                      setDraftBuildingHeights({});
                      restoreAllPointTreeHeights();
                      restoreAllPointBuildingHeights();
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 bg-amber-950/60 hover:bg-amber-900/70 text-amber-300 border border-amber-800/60 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurar todas ({editedCount})</span>
                  </button>
                )}

                {appliedToast && (
                  <span className="flex items-center gap-1 text-xs text-emerald-400 font-medium">
                    <Check className="w-4 h-4" /> Cambios aplicados al perfil
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsTableModalOpen(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cerrar ventana
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
