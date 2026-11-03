import React, { useRef, useState } from 'react';
import { hasValidCpeCoords, useLinkStore } from '../store/useLinkStore';
import { areAllSitesValid, hasValidSiteCoords } from '../types';
import { parseCoordinatePair } from '../utils/coordinateParser';
import {
  AlertTriangle,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Compass,
  Link2,
  MapPin,
  Network,
  Plus,
  RadioTower,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

type PasteTarget =
  | { kind: 'PTP_A'; label: string }
  | { kind: 'PTP_B'; label: string }
  | { kind: 'PMP_AP'; label: string }
  | { kind: 'PMP_CPE'; cpeId: string; label: string };

export const LinkHeader: React.FC = () => {
  const {
    topologyMode,
    siteA,
    siteB,
    setSiteA,
    setSiteB,
    clearSites,
    sites,
    activeHopIndex,
    addSite,
    removeSite,
    setActiveHopIndex,
    chainBudget,
    chainProfile,
    recalculateChain,
    loadingChain,
    profile,
    loadingProfile,
    recalculateProfile,
    pmpAp,
    pmpCpes,
    activeCpeId,
    pmpResults,
    loadingPmp,
    setPmpAp,
    addPmpCpe,
    updatePmpCpe,
    removePmpCpe,
    setActiveCpeId,
    recalculatePmp,
  } = useLinkStore();

  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteTarget, setPasteTarget] = useState<PasteTarget>({ kind: 'PTP_A', label: 'Sitio A' });
  const [pasteInput, setPasteInput] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const coordDebounceRef = useRef<number | null>(null);

  const scheduleAutoRecalculate = () => {
    if (coordDebounceRef.current) {
      window.clearTimeout(coordDebounceRef.current);
    }
    coordDebounceRef.current = window.setTimeout(() => {
      const st = useLinkStore.getState();
      if (st.topologyMode === 'PMP') {
        if (hasValidSiteCoords(st.pmpAp) && st.pmpCpes.some((c) => hasValidCpeCoords(c))) {
          st.recalculatePmp();
        }
        return;
      }
      if (hasValidSiteCoords(st.siteA) && hasValidSiteCoords(st.siteB)) {
        st.recalculateProfile();
      }
      if (st.sites.length > 2 && areAllSitesValid(st.sites)) {
        st.recalculateChain();
      }
    }, 650);
  };

  const handleCoordinateInput = (
    site: 'A' | 'B',
    field: 'lat' | 'lon',
    rawValue: string
  ) => {
    const trimmed = rawValue.trim();
    if (trimmed === '' || trimmed === '-') {
      if (site === 'A') {
        setSiteA({ [field]: null });
      } else {
        setSiteB({ [field]: null });
      }
      return;
    }

    const parsed = parseFloat(trimmed);
    if (Number.isNaN(parsed)) return;

    if (site === 'A') {
      setSiteA({ [field]: parsed });
    } else {
      setSiteB({ [field]: parsed });
    }
    scheduleAutoRecalculate();
  };

  const handlePmpApCoordInput = (field: 'lat' | 'lon', rawValue: string) => {
    const trimmed = rawValue.trim();
    if (trimmed === '' || trimmed === '-') {
      setPmpAp({ [field]: null });
      return;
    }
    const parsed = parseFloat(trimmed);
    if (Number.isNaN(parsed)) return;
    setPmpAp({ [field]: parsed });
    scheduleAutoRecalculate();
  };

  const handlePmpCpeCoordInput = (
    cpeId: string,
    field: 'lat' | 'lon',
    rawValue: string
  ) => {
    const trimmed = rawValue.trim();
    if (trimmed === '' || trimmed === '-') {
      updatePmpCpe(cpeId, { [field]: null });
      return;
    }
    const parsed = parseFloat(trimmed);
    if (Number.isNaN(parsed)) return;
    updatePmpCpe(cpeId, { [field]: parsed });
    scheduleAutoRecalculate();
  };

  const openPasteModal = (target: PasteTarget) => {
    setPasteTarget(target);
    setPasteInput('');
    setPasteError(null);
    setPasteModalOpen(true);
  };

  const handleApplyPaste = () => {
    try {
      const coords = parseCoordinatePair(pasteInput);
      if (pasteTarget.kind === 'PTP_A') {
        setSiteA({ lat: coords.lat, lon: coords.lon });
      } else if (pasteTarget.kind === 'PTP_B') {
        setSiteB({ lat: coords.lat, lon: coords.lon });
      } else if (pasteTarget.kind === 'PMP_AP') {
        setPmpAp({ lat: coords.lat, lon: coords.lon });
      } else if (pasteTarget.kind === 'PMP_CPE') {
        updatePmpCpe(pasteTarget.cpeId, { lat: coords.lat, lon: coords.lon });
      }
      setPasteModalOpen(false);

      const st = useLinkStore.getState();
      if (st.topologyMode === 'PMP') {
        if (hasValidSiteCoords(st.pmpAp) && st.pmpCpes.some((c) => hasValidCpeCoords(c))) {
          st.recalculatePmp();
        }
      } else {
        if (hasValidSiteCoords(st.siteA) && hasValidSiteCoords(st.siteB)) {
          st.recalculateProfile();
        }
        if (st.sites.length > 2 && areAllSitesValid(st.sites)) {
          st.recalculateChain();
        }
      }
    } catch (err: any) {
      setPasteError(err.message || 'Formato de coordenadas no reconocido.');
    }
  };

  const isPmp = topologyMode === 'PMP';

  const hasAnyPtpData = sites.some(
    (s) => s.lat !== null || s.lon !== null || s.name.trim() !== ''
  );
  const hasAnyPmpData =
    pmpAp.lat !== null ||
    pmpAp.lon !== null ||
    pmpCpes.some((c) => c.lat !== null || c.lon !== null);

  const handleClearWorkspace = () => {
    if (isPmp ? !hasAnyPmpData : !hasAnyPtpData) return;
    clearSites();
  };

  const bothActiveValid = hasValidSiteCoords(siteA) && hasValidSiteCoords(siteB);
  const canRecalculatePmp =
    hasValidSiteCoords(pmpAp) && pmpCpes.some((c) => hasValidCpeCoords(c));

  const distanceKm = profile?.distancia_total_km;
  const azimuthAB = profile?.azimut_ab_deg;
  const azimuthBA = profile?.azimut_ba_deg;

  const originLetter = isPmp ? 'AP' : String.fromCharCode(65 + activeHopIndex);
  const activeCpeIndex = Math.max(
    0,
    pmpCpes.findIndex((c) => c.id === activeCpeId)
  );
  const destLetter = isPmp
    ? String.fromCharCode(66 + activeCpeIndex)
    : String.fromCharCode(65 + activeHopIndex + 1);
  const nextCpeLetter = String.fromCharCode(66 + pmpCpes.length);

  return (
    <div className="w-full bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 shadow-sm transition-colors duration-150">
      {/* Barra superior de métricas del enlace / sector */}
      <div className="max-w-7xl mx-auto px-4 py-2.5 border-b border-gray-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-1.5 font-bold text-blue-600 dark:text-sky-400">
            {isPmp ? (
              <Network className="w-4 h-4 text-blue-600 dark:text-sky-400" />
            ) : (
              <RadioTower className="w-4 h-4 text-blue-600 dark:text-sky-400" />
            )}
            <span className="tracking-wide">ANSLINKS</span>
            <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 rounded font-mono">
              {isPmp ? 'PMP RADIAL' : 'PTP PRO'}
            </span>
          </div>

          {!bothActiveValid && (
            <span className="text-[11px] text-slate-400 italic">
              {isPmp
                ? 'Configura las coordenadas de la Estación Base (AP) y al menos un CPE suscriptor para simular el sector'
                : `Ingresa o pega las coordenadas de los sitios ${originLetter} y ${destLetter} para iniciar la simulación`}
            </span>
          )}

          {distanceKm !== undefined && bothActiveValid && (
            <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-mono">
              <span className="text-slate-500">
                {isPmp ? `Enlace Activo (AP→${destLetter}):` : 'Distancia:'}
              </span>
              <strong className="text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-bold">
                {distanceKm.toFixed(3)} km
              </strong>
            </div>
          )}

          {azimuthAB !== undefined && bothActiveValid && (
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 font-mono">
              <Compass className="w-3.5 h-3.5 text-slate-500" />
              <span>
                {originLetter}&rarr;{destLetter}:{' '}
                <strong className="text-slate-900 dark:text-white font-bold">
                  {azimuthAB.toFixed(1)}°
                </strong>
              </span>
              <span className="text-slate-300 dark:text-slate-600">|</span>
              <span>
                {destLetter}&rarr;{originLetter}:{' '}
                <strong className="text-slate-900 dark:text-white font-bold">
                  {azimuthBA?.toFixed(1)}°
                </strong>
              </span>
            </div>
          )}

          {isPmp && pmpResults && pmpResults.total_cpes > 0 && (
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-950 px-2.5 py-0.5 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] font-mono">
              <span className="text-slate-500 font-sans">Sector:</span>
              <strong className="text-blue-700 dark:text-sky-400 font-bold">
                {pmpResults.cpes_despejados_los}/{pmpResults.total_cpes} LOS OK
              </strong>
              <span className="text-slate-300 dark:text-slate-700">&bull;</span>
              <strong
                className={
                  pmpResults.cpes_cumplen_99_99 === pmpResults.total_cpes
                    ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                    : 'text-amber-700 dark:text-amber-400 font-bold'
                }
              >
                {pmpResults.cpes_cumplen_99_99}/{pmpResults.total_cpes} &ge;99.99%
              </strong>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {profile &&
            bothActiveValid &&
            profile.puntos &&
            profile.puntos.length > 0 &&
            (() => {
              const obsCount = profile.puntos.filter(
                (p) =>
                  typeof p.status === 'string' &&
                  (p.status.includes('Obstru') || p.status === 'OBSTRUCTED')
              ).length;
              const warnCount = profile.puntos.filter(
                (p) =>
                  typeof p.status === 'string' &&
                  (p.status.includes('Fresnel') || p.status === 'FRESNEL_WARNING')
              ).length;

              if (obsCount === 0 && warnCount === 0) {
                return (
                  <div className="flex items-center gap-1.5 font-medium">
                    <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border border-transparent text-[11px] font-semibold">
                      <CheckCircle className="w-3.5 h-3.5" /> Línea de Vista Despejada
                    </span>
                  </div>
                );
              }
              if (obsCount === 0 && warnCount > 0) {
                return (
                  <div className="flex items-center gap-1.5 font-medium">
                    <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 border border-transparent text-[11px] font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" /> Intrusión 60% Fresnel ({warnCount})
                    </span>
                  </div>
                );
              }
              return (
                <div className="flex items-center gap-1.5 font-medium">
                  <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200 border border-transparent text-[11px] font-semibold">
                    <XCircle className="w-3.5 h-3.5" /> Obstrucción Directa LOS ({obsCount})
                  </span>
                </div>
              );
            })()}

          {(isPmp ? hasAnyPmpData : hasAnyPtpData) && (
            <button
              type="button"
              onClick={handleClearWorkspace}
              title="Limpiar coordenadas y empezar un proyecto en blanco"
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded text-xs font-medium transition-all cursor-pointer border border-transparent"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpiar</span>
            </button>
          )}

          {isPmp ? (
            <button
              type="button"
              onClick={() => recalculatePmp()}
              disabled={loadingPmp || !canRecalculatePmp}
              title={
                canRecalculatePmp
                  ? 'Recalcular simultáneamente todos los radioenlaces AP → CPE del sector'
                  : 'Ingresa coordenadas válidas en el AP y en al menos un CPE'
              }
              className="flex items-center gap-1.5 px-3 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded text-xs font-semibold shadow-sm transition-all cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingPmp ? 'animate-spin' : ''}`} />
              <span>{loadingPmp ? 'Calculando Sector...' : 'Recalcular Sector'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => recalculateProfile()}
              disabled={loadingProfile || !bothActiveValid}
              title={
                bothActiveValid
                  ? 'Recalcular perfil topográfico y presupuesto RF'
                  : 'Ingresa coordenadas válidas en ambos sitios para calcular'
              }
              className="flex items-center gap-1.5 px-3 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded text-xs font-semibold shadow-sm transition-all cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingProfile ? 'animate-spin' : ''}`} />
              <span>{loadingProfile ? 'Calculando...' : 'Recalcular'}</span>
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* VISTA 1: MODO PTP LINEAL / MULTI-SALTO (A -> B -> C ...) 100% INTACTA */}
      {/* ===================================================================== */}
      {!isPmp ? (
        <>
          {/* BARRA DE NAVEGACIÓN Y GESTIÓN MULTI-SALTO (A -> B -> C ...) */}
          <div className="max-w-7xl mx-auto px-4 pt-2.5 pb-1 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800/60">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1 mr-1">
                <Link2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                <span>Saltos:</span>
              </span>
              {sites.slice(0, sites.length - 1).map((_, idx) => {
                const fromLetter = String.fromCharCode(65 + idx);
                const toLetter = String.fromCharCode(65 + idx + 1);
                const fromName = sites[idx]?.name?.trim() || `Sitio ${fromLetter}`;
                const toName = sites[idx + 1]?.name?.trim() || `Sitio ${toLetter}`;
                const isActive = idx === activeHopIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveHopIndex(idx)}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-all border ${
                      isActive
                        ? 'bg-blue-600 text-white border-blue-500 shadow-sm ring-1 ring-blue-400/50'
                        : 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 border-transparent'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold ${
                        isActive
                          ? 'bg-white text-blue-700'
                          : 'bg-slate-300 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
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
                className="flex items-center gap-1 px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-xs font-semibold cursor-pointer transition-all shadow-sm border border-transparent"
                title="Añadir un nuevo punto consecutivo a la cadena (Salto consecutivo)"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Añadir Salto ({String.fromCharCode(65 + sites.length)})</span>
              </button>

              {sites.length > 2 && (
                <button
                  type="button"
                  onClick={() => removeSite(activeHopIndex + 1)}
                  className="flex items-center gap-1 px-2 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-xs cursor-pointer transition-all border border-transparent"
                  title="Eliminar el extremo destino de este salto y compactar la cadena"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Quitar Salto {activeHopIndex + 1}</span>
                </button>
              )}
            </div>

            {/* Resumen Global E2E si hay más de 1 salto */}
            {sites.length > 2 && (
              <div className="flex items-center gap-3 text-xs flex-wrap bg-slate-50 dark:bg-slate-950/90 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-mono">
                  <span className="text-slate-500 font-sans">Cadena Total:</span>
                  <strong className="text-blue-700 dark:text-sky-300 font-bold">
                    {sites.length - 1} saltos ({sites.length} sitios)
                  </strong>
                </div>
                {chainProfile?.distancia_total_cadena_km !== undefined && (
                  <div className="flex items-center gap-1 font-mono text-slate-700 dark:text-slate-300">
                    <span className="text-slate-500 font-sans">Dist. Acum:</span>
                    <strong className="text-slate-900 dark:text-white font-bold">
                      {chainProfile.distancia_total_cadena_km.toFixed(2)} km
                    </strong>
                  </div>
                )}
                {chainBudget && (
                  <>
                    <div className="flex items-center gap-1 font-mono text-slate-700 dark:text-slate-300">
                      <span className="text-slate-500 font-sans">Disp. E2E:</span>
                      <strong
                        className={
                          chainBudget.cumple_99_99_global
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {chainBudget.disponibilidad_acumulada_pct.toFixed(4)}%
                      </strong>
                    </div>
                    <div className="flex items-center gap-1 font-mono text-slate-700 dark:text-slate-300">
                      <span className="text-slate-500 font-sans">Cuello Botella:</span>
                      <strong className="text-blue-700 dark:text-sky-400 font-bold">
                        {chainBudget.capacidad_cuello_botella_mbps} Mbps
                      </strong>
                    </div>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => recalculateChain()}
                  disabled={loadingChain || !areAllSitesValid(sites)}
                  className="text-[11px] px-2 py-0.5 rounded bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 disabled:opacity-40 cursor-pointer flex items-center gap-1 font-semibold transition-colors border border-transparent"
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
              <div className="bg-white dark:bg-slate-950/70 border border-gray-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 flex-1 mr-2">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      {originLetter}
                    </span>
                    <input
                      type="text"
                      value={siteA.name}
                      onChange={(e) => setSiteA({ name: e.target.value })}
                      placeholder={`Nombre Nodo ${originLetter} (ej. Torre Principal)`}
                      className="w-full bg-transparent font-semibold text-gray-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none border-b border-transparent hover:border-gray-300 dark:hover:border-slate-700 focus:border-blue-600"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openPasteModal({ kind: 'PTP_A', label: `Sitio ${originLetter}` })
                    }
                    className="flex items-center gap-1 text-[11px] text-slate-700 dark:text-slate-100 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 px-2 py-0.5 rounded cursor-pointer shrink-0 transition-colors font-medium border border-transparent"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    <span>Pegar Coords</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                      Latitud (°)
                    </label>
                    <input
                      type="number"
                      step="0.000001"
                      value={siteA.lat ?? ''}
                      placeholder="En blanco"
                      onChange={(e) => handleCoordinateInput('A', 'lat', e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-gray-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                      Longitud (°)
                    </label>
                    <input
                      type="number"
                      step="0.000001"
                      value={siteA.lon ?? ''}
                      placeholder="En blanco"
                      onChange={(e) => handleCoordinateInput('A', 'lon', e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-gray-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                      Altura Torre (m)
                    </label>
                    <div className="flex items-center">
                      <button
                        type="button"
                        title="Bajar 1 m"
                        onClick={() =>
                          setSiteA({ height_m: Math.max(1, (siteA.height_m || 1) - 1) })
                        }
                        className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 active:bg-blue-600 text-slate-700 dark:text-slate-100 rounded-l border border-slate-300 dark:border-slate-600 font-bold text-xs select-none transition-colors cursor-pointer"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min="1"
                        max="300"
                        step="0.5"
                        value={siteA.height_m}
                        onChange={(e) =>
                          setSiteA({ height_m: Math.max(1, parseFloat(e.target.value) || 1) })
                        }
                        className="w-full text-center bg-white dark:bg-slate-900 border-y border-gray-300 dark:border-slate-700 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        title="Subir 1 m"
                        onClick={() =>
                          setSiteA({ height_m: Math.min(300, (siteA.height_m || 1) + 1) })
                        }
                        className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 active:bg-blue-600 text-slate-700 dark:text-slate-100 rounded-r border border-slate-300 dark:border-slate-600 font-bold text-xs select-none transition-colors cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* SITIO B / DESTINO */}
              <div className="bg-white dark:bg-slate-950/70 border border-gray-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 flex-1 mr-2">
                    <span className="w-5 h-5 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      {destLetter}
                    </span>
                    <input
                      type="text"
                      value={siteB.name}
                      onChange={(e) => setSiteB({ name: e.target.value })}
                      placeholder={`Nombre Nodo ${destLetter} (ej. Sede Remota)`}
                      className="w-full bg-transparent font-semibold text-gray-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none border-b border-transparent hover:border-gray-300 dark:hover:border-slate-700 focus:border-rose-600"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openPasteModal({ kind: 'PTP_B', label: `Sitio ${destLetter}` })
                    }
                    className="flex items-center gap-1 text-[11px] text-slate-700 dark:text-slate-100 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 px-2 py-0.5 rounded cursor-pointer shrink-0 transition-colors font-medium border border-transparent"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    <span>Pegar Coords</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                      Latitud (°)
                    </label>
                    <input
                      type="number"
                      step="0.000001"
                      value={siteB.lat ?? ''}
                      placeholder="En blanco"
                      onChange={(e) => handleCoordinateInput('B', 'lat', e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-gray-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                      Longitud (°)
                    </label>
                    <input
                      type="number"
                      step="0.000001"
                      value={siteB.lon ?? ''}
                      placeholder="En blanco"
                      onChange={(e) => handleCoordinateInput('B', 'lon', e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-gray-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                      Altura Torre (m)
                    </label>
                    <div className="flex items-center">
                      <button
                        type="button"
                        title="Bajar 1 m"
                        onClick={() =>
                          setSiteB({ height_m: Math.max(1, (siteB.height_m || 1) - 1) })
                        }
                        className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 active:bg-rose-600 text-slate-700 dark:text-slate-100 rounded-l border border-slate-300 dark:border-slate-600 font-bold text-xs select-none transition-colors cursor-pointer"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min="1"
                        max="300"
                        step="0.5"
                        value={siteB.height_m}
                        onChange={(e) =>
                          setSiteB({ height_m: Math.max(1, parseFloat(e.target.value) || 1) })
                        }
                        className="w-full text-center bg-white dark:bg-slate-900 border-y border-gray-300 dark:border-slate-700 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        title="Subir 1 m"
                        onClick={() =>
                          setSiteB({ height_m: Math.min(300, (siteB.height_m || 1) + 1) })
                        }
                        className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 active:bg-rose-600 text-slate-700 dark:text-slate-100 rounded-r border border-slate-300 dark:border-slate-600 font-bold text-xs select-none transition-colors cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* =================================================================== */
        /* VISTA 2: MODO MULTIPUNTO RADIAL (PMP: AP FIJO -> LISTA DE CPEs)     */
        /* =================================================================== */
        <div className="max-w-7xl mx-auto px-4 py-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* PANEL IZQUIERDO FIJO: ESTACIÓN BASE (AP) */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-col gap-2.5 shadow-sm">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[11px] font-bold tracking-wide shrink-0">
                    AP
                  </span>
                  <div className="flex-1 min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400 block">
                      Estación Base (AP)
                    </span>
                    <input
                      type="text"
                      value={pmpAp.name}
                      onChange={(e) => setPmpAp({ name: e.target.value })}
                      placeholder="Nombre Estación Base (ej. Cerro Principal AP)"
                      className="w-full bg-transparent font-semibold text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none border-b border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-600"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    openPasteModal({ kind: 'PMP_AP', label: 'Estación Base (AP)' })
                  }
                  className="flex items-center gap-1 text-[11px] text-slate-700 dark:text-slate-100 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 px-2 py-1 rounded cursor-pointer shrink-0 transition-colors font-medium"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  <span>Pegar Coords</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                    Latitud AP (°)
                  </label>
                  <input
                    type="number"
                    step="0.000001"
                    value={pmpAp.lat ?? ''}
                    placeholder="En blanco"
                    onChange={(e) => handlePmpApCoordInput('lat', e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-gray-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                    Longitud AP (°)
                  </label>
                  <input
                    type="number"
                    step="0.000001"
                    value={pmpAp.lon ?? ''}
                    placeholder="En blanco"
                    onChange={(e) => handlePmpApCoordInput('lon', e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-gray-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                    Altura Torre AP (m)
                  </label>
                  <div className="flex items-center">
                    <button
                      type="button"
                      title="Bajar 1 m"
                      onClick={() =>
                        setPmpAp({ height_m: Math.max(1, (pmpAp.height_m || 1) - 1) })
                      }
                      className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 active:bg-blue-600 text-slate-700 dark:text-slate-100 rounded-l border border-slate-300 dark:border-slate-600 font-bold text-xs select-none transition-colors cursor-pointer"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min="1"
                      max="300"
                      step="0.5"
                      value={pmpAp.height_m}
                      onChange={(e) =>
                        setPmpAp({ height_m: Math.max(1, parseFloat(e.target.value) || 1) })
                      }
                      className="w-full text-center bg-white dark:bg-slate-900 border-y border-gray-300 dark:border-slate-700 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      title="Subir 1 m"
                      onClick={() =>
                        setPmpAp({ height_m: Math.min(300, (pmpAp.height_m || 1) + 1) })
                      }
                      className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 active:bg-blue-600 text-slate-700 dark:text-slate-100 rounded-r border border-slate-300 dark:border-slate-600 font-bold text-xs select-none transition-colors cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span>Nodo central del sector. Todos los CPEs apuntan hacia este AP.</span>
                {pmpResults && (
                  <span className="font-mono font-semibold text-blue-700 dark:text-sky-400 shrink-0 ml-2">
                    Prom: {pmpResults.capacidad_promedio_mbps.toFixed(0)} Mbps
                  </span>
                )}
              </div>
            </div>

            {/* PANEL DERECHO DINÁMICO (ACORDEÓN / LISTA): CPEs (SUSCRIPTORES) */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-col gap-2.5 shadow-sm">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                    CPEs (Suscriptores)
                  </span>
                  <span className="text-[11px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                    {pmpCpes.length} nodo{pmpCpes.length === 1 ? '' : 's'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => addPmpCpe()}
                  className="flex items-center gap-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer transition-colors shadow-2xs"
                  title="Añadir un nuevo suscriptor remoto CPE apuntando a la Estación Base AP"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar CPE (Nodo {nextCpeLetter})</span>
                </button>
              </div>

              {/* Lista en acordeón de CPEs */}
              <div className="max-h-[260px] overflow-y-auto pr-1 flex flex-col gap-2">
                {pmpCpes.map((cpe, idx) => {
                  const letter = String.fromCharCode(66 + idx); // B, C, D...
                  const isActive = cpe.id === activeCpeId;
                  const cpeMetric = pmpResults?.results.find((r) => r.cpe_id === cpe.id);
                  const validCoords = hasValidCpeCoords(cpe);

                  return (
                    <div
                      key={cpe.id}
                      className={`rounded-xl border transition-colors ${
                        isActive
                          ? 'bg-slate-50 dark:bg-slate-900 border-blue-500 dark:border-sky-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {/* Cabecera del ítem de acordeón */}
                      <div
                        onClick={() => setActiveCpeId(cpe.id)}
                        className="px-3 py-2 flex items-center justify-between gap-2 cursor-pointer select-none"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {isActive ? (
                            <ChevronDown className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span
                            className={`w-5 h-5 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0 ${
                              isActive ? 'bg-rose-600' : 'bg-slate-600 dark:bg-slate-700'
                            }`}
                          >
                            {letter}
                          </span>
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {cpe.name.trim() || `Nodo ${letter}`}
                          </span>
                          <span className="text-[10px] text-slate-400 hidden sm:inline">
                            &rarr; {pmpAp.name.trim() || 'AP'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          {cpeMetric ? (
                            <>
                              <span className="text-[11px] font-mono bg-white dark:bg-slate-950 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                                {cpeMetric.distancia_km.toFixed(2)} km
                              </span>
                              <span
                                className={`text-[11px] font-mono px-1.5 py-0.5 rounded font-semibold ${
                                  cpeMetric.estado_los === 'DESPEJADO'
                                    ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200'
                                    : cpeMetric.estado_los === 'ADVERTENCIA_FRESNEL'
                                    ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200'
                                    : 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200'
                                }`}
                              >
                                {cpeMetric.nivel_rx_dbm.toFixed(1)} dBm
                              </span>
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                                  cpeMetric.cumple_99_99
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {cpeMetric.disponibilidad_itu_pct.toFixed(3)}%
                              </span>
                            </>
                          ) : (
                            <span className="text-[10px] italic text-slate-400">
                              {validCoords ? 'Pendiente cálculo' : 'Sin coordenadas'}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openPasteModal({
                                kind: 'PMP_CPE',
                                cpeId: cpe.id,
                                label: cpe.name.trim() || `CPE Nodo ${letter}`,
                              });
                            }}
                            className="flex items-center gap-1 text-[10px] text-slate-700 dark:text-slate-200 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 px-1.5 py-0.5 rounded cursor-pointer transition-colors font-medium"
                            title="Pegar coordenadas para este CPE"
                          >
                            <ClipboardPaste className="w-3 h-3" />
                            <span className="hidden md:inline">Pegar</span>
                          </button>

                          {pmpCpes.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removePmpCpe(cpe.id);
                              }}
                              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer transition-colors"
                              title="Eliminar este CPE del sector"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Cuerpo desplegable cuando el CPE está activo */}
                      {isActive && (
                        <div className="px-3 pb-3 pt-1.5 border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <div className="sm:col-span-4">
                            <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                              Nombre Suscriptor
                            </label>
                            <input
                              type="text"
                              value={cpe.name}
                              onChange={(e) => updatePmpCpe(cpe.id, { name: e.target.value })}
                              placeholder={`Nodo ${letter} (ej. Sede Cliente)`}
                              className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-gray-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                              Latitud (°)
                            </label>
                            <input
                              type="number"
                              step="0.000001"
                              value={cpe.lat ?? ''}
                              placeholder="En blanco"
                              onChange={(e) =>
                                handlePmpCpeCoordInput(cpe.id, 'lat', e.target.value)
                              }
                              className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                              Longitud (°)
                            </label>
                            <input
                              type="number"
                              step="0.000001"
                              value={cpe.lon ?? ''}
                              placeholder="En blanco"
                              onChange={(e) =>
                                handlePmpCpeCoordInput(cpe.id, 'lon', e.target.value)
                              }
                              className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">
                              Torre (m)
                            </label>
                            <input
                              type="number"
                              min="1"
                              max="300"
                              step="0.5"
                              value={cpe.height_m}
                              onChange={(e) =>
                                updatePmpCpe(cpe.id, {
                                  height_m: Math.max(1, parseFloat(e.target.value) || 1),
                                })
                              }
                              className="w-full text-center bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded px-1.5 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Inteligente de Pegado de Coordenadas (Claro / Oscuro Corporativo) */}
      {pasteModalOpen && (
        <div className="fixed inset-0 z-[9999] bg-slate-950/60 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-md w-full p-5 shadow-2xl flex flex-col gap-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                <span>Pegar Coordenadas — {pasteTarget.label}</span>
              </h3>
              <button
                type="button"
                onClick={() => setPasteModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              Copia y pega cualquier formato directamente desde Google Earth, LinkPlanner, GPS o mapas:
            </p>

            <textarea
              rows={3}
              value={pasteInput}
              onChange={(e) => setPasteInput(e.target.value)}
              placeholder={
                'Ejemplos aceptados:\n• 5°46\'22.476"N, 72°52\'56.856"W\n• 5.535280, -73.367780\n• 5 46 22.48 N, 72 52 56.86 W'
              }
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-xs text-slate-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
            />

            {pasteError && (
              <div className="p-2 bg-rose-50 dark:bg-rose-950/80 border border-rose-200 dark:border-rose-800 rounded text-[11px] text-rose-700 dark:text-rose-300">
                {pasteError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPasteModalOpen(false)}
                className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-medium cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleApplyPaste}
                className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-xs cursor-pointer shadow-sm transition-colors"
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
