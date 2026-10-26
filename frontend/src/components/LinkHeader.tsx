import React, { useState } from 'react';
import { useLinkStore } from '../store/useLinkStore';
import { parseCoordinatePair } from '../utils/coordinateParser';
import {
  RadioTower,
  MapPin,
  ClipboardPaste,
  RefreshCw,
  Compass,
  Sliders,
  CheckCircle,
  AlertTriangle,
  XCircle,
  X,
  Plus,
  Trash2,
  Link2,
  GitCommit,
  Layers,
} from 'lucide-react';

export const LinkHeader: React.FC = () => {
  const {
    siteA,
    siteB,
    setSiteA,
    setSiteB,
    sites,
    activeHopIndex,
    addSite,
    removeSite,
    setActiveHopIndex,
    chainBudget,
    chainProfile,
    recalculateChain,
    loadingChain,
    freqGhz,
    factorK,
    samples,
    smoothing,
    setLinkParams,
    profile,
    loadingProfile,
    recalculateProfile,
  } = useLinkStore();

  // Estado del modal de pegado inteligente de coordenadas
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [targetSite, setTargetSite] = useState<'A' | 'B'>('A');
  const [pasteInput, setPasteInput] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  // Parámetros avanzados desplegables
  const [showAdvanced, setShowAdvanced] = useState(false);

  const openPasteModal = (site: 'A' | 'B') => {
    setTargetSite(site);
    setPasteInput('');
    setPasteError(null);
    setPasteModalOpen(true);
  };

  const handleApplyPaste = () => {
    try {
      const coords = parseCoordinatePair(pasteInput);
      if (targetSite === 'A') {
        setSiteA({ lat: coords.lat, lon: coords.lon });
      } else {
        setSiteB({ lat: coords.lat, lon: coords.lon });
      }
      setPasteModalOpen(false);
      recalculateProfile();
    } catch (err: any) {
      setPasteError(err.message || 'Formato de coordenadas no reconocido.');
    }
  };

  const distanceKm = profile?.distancia_total_km;
  const azimuthAB = profile?.azimut_ab_deg;
  const azimuthBA = profile?.azimut_ba_deg;
  const clearanceStatus = profile?.resumen_despeje?.estado_linea_vista;

  const originLetter = String.fromCharCode(65 + activeHopIndex);
  const destLetter = String.fromCharCode(65 + activeHopIndex + 1);

  return (
    <div className="w-full bg-slate-900 border-b border-slate-800 shadow-md">
      {/* Barra superior de métricas del enlace */}
      <div className="max-w-7xl mx-auto px-4 py-2.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-1.5 font-bold text-sky-400">
            <RadioTower className="w-4 h-4 text-sky-400" />
            <span className="tracking-wide">ANSLINKS</span>
            <span className="text-[10px] bg-sky-950 text-sky-300 border border-sky-800 px-1.5 py-0.2 rounded font-mono">
              PTP PRO
            </span>
          </div>

          {distanceKm !== undefined && (
            <div className="flex items-center gap-1 text-slate-300 font-mono">
              <span className="text-slate-500">Distancia:</span>
              <strong className="text-white bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                {distanceKm.toFixed(3)} km
              </strong>
            </div>
          )}

          {azimuthAB !== undefined && (
            <div className="flex items-center gap-2 text-slate-300 font-mono">
              <Compass className="w-3.5 h-3.5 text-slate-500" />
              <span>
                A&rarr;B: <strong className="text-white">{azimuthAB.toFixed(1)}°</strong>
              </span>
              <span className="text-slate-600">|</span>
              <span>
                B&rarr;A: <strong className="text-white">{azimuthBA?.toFixed(1)}°</strong>
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          {profile && profile.puntos && profile.puntos.length > 0 && (() => {
            const obsCount = profile.puntos.filter(
              (p) => typeof p.status === 'string' && (p.status.includes('Obstru') || p.status === 'OBSTRUCTED')
            ).length;
            const warnCount = profile.puntos.filter(
              (p) => typeof p.status === 'string' && (p.status.includes('Fresnel') || p.status === 'FRESNEL_WARNING')
            ).length;

            if (obsCount === 0 && warnCount === 0) {
              return (
                <div className="flex items-center gap-1.5 font-medium">
                  <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-950/90 text-emerald-300 border border-emerald-700 text-[11px]">
                    <CheckCircle className="w-3.5 h-3.5" /> Línea de Vista Despejada
                  </span>
                </div>
              );
            }
            if (obsCount === 0 && warnCount > 0) {
              return (
                <div className="flex items-center gap-1.5 font-medium">
                  <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-950/90 text-amber-300 border border-amber-700 text-[11px]">
                    <AlertTriangle className="w-3.5 h-3.5" /> Intrusión 60% Fresnel ({warnCount})
                  </span>
                </div>
              );
            }
            return (
              <div className="flex items-center gap-1.5 font-medium">
                <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-950/90 text-rose-300 border border-rose-700 text-[11px]">
                  <XCircle className="w-3.5 h-3.5" /> Obstrucción Directa LOS ({obsCount})
                </span>
              </div>
            );
          })()}

          <button
            onClick={() => recalculateProfile()}
            disabled={loadingProfile}
            className="flex items-center gap-1.5 px-3 py-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white rounded text-xs font-semibold shadow transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingProfile ? 'animate-spin' : ''}`} />
            <span>{loadingProfile ? 'Calculando...' : 'Recalcular'}</span>
          </button>
        </div>
      </div>

      {/* BARRA DE NAVEGACIÓN Y GESTIÓN MULTI-SALTO (A -> B -> C ...) */}
      <div className="max-w-7xl mx-auto px-4 pt-2.5 pb-1 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/60">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1 mr-1">
            <Link2 className="w-3.5 h-3.5 text-sky-400" />
            <span>Saltos:</span>
          </span>
          {sites.slice(0, sites.length - 1).map((_, idx) => {
            const fromName = sites[idx]?.name || `Sitio ${idx + 1}`;
            const toName = sites[idx + 1]?.name || `Sitio ${idx + 2}`;
            const isActive = idx === activeHopIndex;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveHopIndex(idx)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-all border ${
                  isActive
                    ? 'bg-sky-600 text-white border-sky-400 shadow-md ring-1 ring-sky-400/50'
                    : 'bg-slate-950/80 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold ${
                    isActive ? 'bg-white text-sky-700' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {idx + 1}
                </span>
                <span>
                  {fromName} ➔ {toName}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => addSite()}
            className="flex items-center gap-1 px-2.5 py-1 bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-800/80 hover:border-emerald-600 rounded-lg text-xs font-semibold cursor-pointer transition-all shadow-sm"
            title="Añadir un nuevo punto consecutivo a la cadena (Salto consecutivo)"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Añadir Salto ({String.fromCharCode(65 + sites.length)})</span>
          </button>

          {sites.length > 2 && (
            <button
              type="button"
              onClick={() => removeSite(activeHopIndex + 1)}
              className="flex items-center gap-1 px-2 py-1 bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-800/60 rounded-lg text-xs cursor-pointer transition-all"
              title="Eliminar el extremo destino de este salto y compactar la cadena"
            >
              <Trash2 className="w-3 h-3" />
              <span>Quitar Salto {activeHopIndex + 1}</span>
            </button>
          )}
        </div>

        {/* Resumen Global E2E si hay más de 1 salto */}
        {sites.length > 2 && (
          <div className="flex items-center gap-3 text-xs flex-wrap bg-slate-950/90 px-3 py-1 rounded-lg border border-slate-800">
            <div className="flex items-center gap-1 text-slate-300 font-mono">
              <span className="text-slate-500 font-sans">Cadena Total:</span>
              <strong className="text-sky-300">
                {sites.length - 1} saltos ({sites.length} sitios)
              </strong>
            </div>
            {chainProfile?.distancia_total_cadena_km !== undefined && (
              <div className="flex items-center gap-1 font-mono text-slate-300">
                <span className="text-slate-500 font-sans">Dist. Acum:</span>
                <strong className="text-white">{chainProfile.distancia_total_cadena_km.toFixed(2)} km</strong>
              </div>
            )}
            {chainBudget && (
              <>
                <div className="flex items-center gap-1 font-mono text-slate-300">
                  <span className="text-slate-500 font-sans">Disp. E2E:</span>
                  <strong className={chainBudget.cumple_99_99_global ? 'text-emerald-400' : 'text-amber-400'}>
                    {chainBudget.disponibilidad_acumulada_pct.toFixed(4)}%
                  </strong>
                </div>
                <div className="flex items-center gap-1 font-mono text-slate-300">
                  <span className="text-slate-500 font-sans">Cuello Botella:</span>
                  <strong className="text-sky-400">{chainBudget.capacidad_cuello_botella_mbps} Mbps</strong>
                </div>
              </>
            )}
            <button
              type="button"
              onClick={() => recalculateChain()}
              disabled={loadingChain}
              className="text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer flex items-center gap-1 font-semibold"
              title="Recalcular métricas de toda la cadena multi-salto"
            >
              <RefreshCw className={`w-3 h-3 ${loadingChain ? 'animate-spin' : ''}`} />
              <span>E2E</span>
            </button>
          </div>
        )}
      </div>

      {/* Inputs de Sitios A y B */}
      <div className="max-w-7xl mx-auto px-4 py-3">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* SITIO A / ORIGEN */}
          <div className="bg-slate-950/70 border border-sky-900/50 rounded-xl p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[11px] font-bold flex items-center justify-center">
                  {originLetter}
                </span>
                <input
                  type="text"
                  value={siteA.name}
                  onChange={(e) => setSiteA({ name: e.target.value })}
                  placeholder={`Nombre Sitio ${originLetter}`}
                  className="bg-transparent font-semibold text-sky-200 text-xs focus:outline-none border-b border-transparent hover:border-slate-700 focus:border-sky-500"
                />
              </div>

              <button
                type="button"
                onClick={() => openPasteModal('A')}
                className="flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 bg-sky-950/80 border border-sky-800/80 px-2 py-0.5 rounded cursor-pointer"
              >
                <ClipboardPaste className="w-3 h-3" />
                <span>Pegar Coords</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Latitud (°)</label>
                <input
                  type="number"
                  step="0.000001"
                  value={siteA.lat}
                  onChange={(e) => setSiteA({ lat: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 font-mono focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Longitud (°)</label>
                <input
                  type="number"
                  step="0.000001"
                  value={siteA.lon}
                  onChange={(e) => setSiteA({ lon: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 font-mono focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Altura Torre (m)</label>
                <div className="flex items-center">
                  <button
                    type="button"
                    title="Bajar 1 m"
                    onClick={() => setSiteA({ height_m: Math.max(1, (siteA.height_m || 1) - 1) })}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 active:bg-sky-600 text-slate-200 rounded-l border border-slate-700 font-bold text-xs select-none transition-colors cursor-pointer"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    max="300"
                    step="0.5"
                    value={siteA.height_m}
                    onChange={(e) => setSiteA({ height_m: Math.max(1, parseFloat(e.target.value) || 1) })}
                    className="w-full text-center bg-slate-900 border-y border-slate-700 py-1 text-xs text-slate-100 font-mono focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    title="Subir 1 m"
                    onClick={() => setSiteA({ height_m: Math.min(300, (siteA.height_m || 1) + 1) })}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 active:bg-sky-600 text-slate-200 rounded-r border border-slate-700 font-bold text-xs select-none transition-colors cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* SITIO B / DESTINO */}
          <div className="bg-slate-950/70 border border-red-900/50 rounded-xl p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center">
                  {destLetter}
                </span>
                <input
                  type="text"
                  value={siteB.name}
                  onChange={(e) => setSiteB({ name: e.target.value })}
                  placeholder={`Nombre Sitio ${destLetter}`}
                  className="bg-transparent font-semibold text-red-200 text-xs focus:outline-none border-b border-transparent hover:border-slate-700 focus:border-red-500"
                />
              </div>

              <button
                type="button"
                onClick={() => openPasteModal('B')}
                className="flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 bg-red-950/80 border border-red-800/80 px-2 py-0.5 rounded cursor-pointer"
              >
                <ClipboardPaste className="w-3 h-3" />
                <span>Pegar Coords</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Latitud (°)</label>
                <input
                  type="number"
                  step="0.000001"
                  value={siteB.lat}
                  onChange={(e) => setSiteB({ lat: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 font-mono focus:border-red-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Longitud (°)</label>
                <input
                  type="number"
                  step="0.000001"
                  value={siteB.lon}
                  onChange={(e) => setSiteB({ lon: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 font-mono focus:border-red-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Altura Torre (m)</label>
                <div className="flex items-center">
                  <button
                    type="button"
                    title="Bajar 1 m"
                    onClick={() => setSiteB({ height_m: Math.max(1, (siteB.height_m || 1) - 1) })}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 active:bg-red-600 text-slate-200 rounded-l border border-slate-700 font-bold text-xs select-none transition-colors cursor-pointer"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    max="300"
                    step="0.5"
                    value={siteB.height_m}
                    onChange={(e) => setSiteB({ height_m: Math.max(1, parseFloat(e.target.value) || 1) })}
                    className="w-full text-center bg-slate-900 border-y border-slate-700 py-1 text-xs text-slate-100 font-mono focus:border-red-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    title="Subir 1 m"
                    onClick={() => setSiteB({ height_m: Math.min(300, (siteB.height_m || 1) + 1) })}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 active:bg-red-600 text-slate-200 rounded-r border border-slate-700 font-bold text-xs select-none transition-colors cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Inteligente de Pegado de Coordenadas */}
      {pasteModalOpen && (
        <div className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-md w-full p-5 shadow-2xl flex flex-col gap-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <MapPin className="w-4 h-4 text-sky-400" />
                Pegar Coordenadas para Sitio {targetSite}
              </h3>
              <button
                onClick={() => setPasteModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Copia y pega cualquier formato directamente desde Google Earth, LinkPlanner, GPS o mapas:
            </p>

            <textarea
              rows={3}
              value={pasteInput}
              onChange={(e) => setPasteInput(e.target.value)}
              placeholder={'Ejemplos aceptados:\n• 5°46\'22.476"N, 72°52\'56.856"W\n• 5.535280, -73.367780\n• 5 46 22.48 N, 72 52 56.86 W'}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-slate-100 font-mono focus:border-sky-500 focus:outline-none"
            />

            {pasteError && (
              <div className="p-2 bg-rose-950/80 border border-rose-800 rounded text-[11px] text-rose-300">
                {pasteError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPasteModalOpen(false)}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleApplyPaste}
                className="px-4 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-semibold rounded text-xs cursor-pointer shadow"
              >
                Analizar y Aplicar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
