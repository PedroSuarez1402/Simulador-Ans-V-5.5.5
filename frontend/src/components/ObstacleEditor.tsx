import React, { useState } from 'react';
import { useLinkStore } from '../store/useLinkStore';
import { Trees, Plus, Trash2, Building2, Check, Ban } from 'lucide-react';

export const ObstacleEditor: React.FC = () => {
  const {
    profile,
    obstacles,
    exclusionZones,
    eeProject,
    setEeProject,
    reapplyCanopyAndObstacles,
    addObstacle,
    removeObstacle,
    toggleObstacle,
    updateObstacle,
    addExclusionZone,
    removeExclusionZone,
  } = useLinkStore();

  const [analyzingCanopy, setAnalyzingCanopy] = useState(false);

  const handleAnalyzeCanopy = async () => {
    setAnalyzingCanopy(true);
    try {
      await reapplyCanopyAndObstacles();
    } finally {
      setAnalyzingCanopy(false);
    }
  };

  const distanceKm = profile?.distancia_total_km || 10;

  // Formulario nuevo obstáculo / árbol
  const [obsName, setObsName] = useState('Estructura / Árbol');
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

  return (
    <div className="w-full bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-xl flex flex-col gap-4">
      {/* Encabezado */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Trees className="w-4 h-4 text-emerald-400" />
          <h3 className="font-bold text-slate-100 text-xs tracking-wider uppercase">
            Editor de Vegetación y Obstáculos Puntuales
          </h3>
        </div>
        <span className="text-[11px] text-slate-400 font-mono">
          ETH Zurich 10m + Sobrescrituras
        </span>
      </div>

      {/* Barra de Análisis Automático Earth Engine (ETH 10m / GEDI) */}
      <div className="bg-slate-950/80 border border-emerald-900/40 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-emerald-300">Google Earth Engine Project:</span>
            <input
              type="text"
              value={eeProject}
              onChange={(e) => setEeProject(e.target.value)}
              placeholder="saf-link-planner"
              className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-slate-200 font-mono text-xs focus:border-emerald-500 focus:outline-none w-48"
            />
          </div>
          <span className="text-[11px] text-slate-400">
            Modelo de altura de copa global Sentinel-2 + GEDI (resolución 10 m).
          </span>
        </div>

        <button
          type="button"
          onClick={handleAnalyzeCanopy}
          disabled={analyzingCanopy}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-lg shadow-emerald-950/40 cursor-pointer transition-all"
        >
          <Trees className={`w-4 h-4 ${analyzingCanopy ? 'animate-bounce' : ''}`} />
          <span>{analyzingCanopy ? 'Consultando Earth Engine...' : '🌳 ANALIZAR ARBORIZACIÓN 10 m'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* TABLA DE OBSTÁCULOS / ÁRBOLES ESPECÍFICOS */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-amber-400" />
              Árboles Puntuales o Estructuras
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {obstacles.length} elemento(s)
            </span>
          </div>

          {/* Formulario de adición rápida */}
          <form onSubmit={handleCreateObstacle} className="grid grid-cols-4 gap-2 text-xs bg-slate-900 p-2 rounded-lg border border-slate-800">
            <div className="col-span-2">
              <label className="text-[10px] text-slate-400 block mb-0.5">Nombre / Tipo</label>
              <input
                type="text"
                value={obsName}
                onChange={(e) => setObsName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Km</label>
              <input
                type="number"
                step="0.05"
                min="0"
                max={distanceKm}
                value={obsKm}
                onChange={(e) => setObsKm(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Altura (m)</label>
              <input
                type="number"
                step="1"
                min="1"
                max="200"
                value={obsHeight}
                onChange={(e) => setObsHeight(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono focus:outline-none"
              />
            </div>
            <div className="col-span-4 flex justify-end">
              <button
                type="submit"
                className="flex items-center gap-1 px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Añadir Obstáculo
              </button>
            </div>
          </form>

          {/* Tabla interactiva */}
          <div className="max-h-48 overflow-y-auto border border-slate-800/80 rounded-lg">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-900 text-[10px] text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="p-2">Activo</th>
                  <th className="p-2">Nombre</th>
                  <th className="p-2">Km</th>
                  <th className="p-2">Altura</th>
                  <th className="p-2 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {obstacles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-3 text-center text-slate-500 italic text-[11px]">
                      No hay árboles ni estructuras manuales añadidas.
                    </td>
                  </tr>
                ) : (
                  obstacles.map((obs) => (
                    <tr key={obs.id} className="hover:bg-slate-900/50">
                      <td className="p-2">
                        <input
                          type="checkbox"
                          checked={obs.activo}
                          onChange={() => toggleObstacle(obs.id)}
                          className="rounded border-slate-700 text-amber-500 cursor-pointer"
                        />
                      </td>
                      <td className="p-2 font-sans font-medium text-slate-200">
                        {obs.nombre}
                      </td>
                      <td className="p-2 text-amber-400">
                        {obs.distancia_km.toFixed(2)} km
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="1"
                          value={obs.altura_m}
                          onChange={(e) =>
                            updateObstacle(obs.id, { altura_m: parseFloat(e.target.value) || 0 })
                          }
                          className="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-xs text-slate-100"
                        />{' '}
                        m
                      </td>
                      <td className="p-2 text-right">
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

        {/* TABLA DE TRAMOS DE EXCLUSIÓN */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <Ban className="w-3.5 h-3.5 text-emerald-400" />
              Tramos de Exclusión de Canopia
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {exclusionZones.length} tramo(s)
            </span>
          </div>

          {/* Formulario adición de tramo */}
          <form onSubmit={handleCreateExclusion} className="grid grid-cols-3 gap-2 text-xs bg-slate-900 p-2 rounded-lg border border-slate-800">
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
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full flex items-center justify-center gap-1 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Excluir Tramo
              </button>
            </div>
          </form>

          {/* Lista de tramos */}
          <div className="max-h-48 overflow-y-auto border border-slate-800/80 rounded-lg">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-900 text-[10px] text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="p-2">Tramo</th>
                  <th className="p-2">Desde</th>
                  <th className="p-2">Hasta</th>
                  <th className="p-2 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {exclusionZones.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-3 text-center text-slate-500 italic text-[11px]">
                      Sin exclusiones (se calcula la canopia en toda la longitud).
                    </td>
                  </tr>
                ) : (
                  exclusionZones.map((zone, idx) => (
                    <tr key={zone.id} className="hover:bg-slate-900/50">
                      <td className="p-2 text-slate-400 font-sans">
                        Tramo #{idx + 1}
                      </td>
                      <td className="p-2 text-emerald-400">
                        {zone.inicio_km.toFixed(2)} km
                      </td>
                      <td className="p-2 text-emerald-400">
                        {zone.fin_km.toFixed(2)} km
                      </td>
                      <td className="p-2 text-right">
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
      </div>
    </div>
  );
};
