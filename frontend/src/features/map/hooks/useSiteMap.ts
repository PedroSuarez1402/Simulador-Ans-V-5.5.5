import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { hasValidCpeCoords, useLinkStore } from '../../../store/useLinkStore';
import { getHopEndpoints } from '../../../store/helpers/linkStoreHelpers';
import {
  areAllHopsValid,
  hasValidSiteCoords,
  PmpCpeBudgetResult,
  PmpCpeNode,
} from '../../../types';
import {
  buildPtpHopLines,
  buildPtpSiteMarkers,
  ResolvedPtpHopLine,
  ResolvedPtpMarker,
  ValidIndexedSite,
} from '../utils/mapGraphUtils';
import { roundLatLng } from '../utils/mapStyles';

export type WheelMode = 'auto' | 'A' | 'B';
export type WheelTarget = 'A' | 'B';
export type ValidIndexedCpe = { cpe: PmpCpeNode & { lat: number; lon: number }; idx: number };
export type { ResolvedPtpHopLine, ResolvedPtpMarker, ValidIndexedSite };

const TOAST_DURATION_MS = 2500;
const RECALC_DEBOUNCE_MS = 450;

// Controlador del mapa: estado de la rueda, deshacer, arrastre de pines y recálculo
export const useSiteMap = () => {
  const {
    topologyMode,
    setSiteA,
    setSiteB,
    sites,
    nodes,
    hops,
    activeHopIndex,
    setActiveHopIndex,
    updateSite,
    profile,
    pmpAp,
    pmpCpes,
    activeCpeId,
    pmpResults,
    setPmpAp,
    updatePmpCpe,
    setActiveCpeId,
    removeSite,
    removePmpCpe,
    undoMapAction,
  } = useLinkStore();

  const [wheelMode, setWheelMode] = useState<WheelMode>('auto');
  const [nextSite, setNextSite] = useState<WheelTarget>('A');
  const [wheelToast, setWheelToast] = useState<string | null>(null);

  const debounceTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);

  // Muestra un aviso flotante temporal sobre el mapa
  const showToast = useCallback((text: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setWheelToast(text);
    toastTimer.current = window.setTimeout(() => setWheelToast(null), TOAST_DURATION_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (debounceTimer.current) window.clearTimeout(debounceTimer.current);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  // Atajo global Ctrl/Cmd + Z para deshacer acciones del mapa (ignora campos de texto)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (undoMapAction()) showToast('Acción deshecha (Ctrl+Z)');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undoMapAction, showToast]);

  const isPmp = topologyMode === 'PMP';
  const activeCpeIndex = Math.max(0, pmpCpes.findIndex((c) => c.id === activeCpeId));
  const activeHopEndpoints = getHopEndpoints(nodes, hops, activeHopIndex);
  const originLetter = isPmp ? 'AP' : activeHopEndpoints.fromLetter;
  const destLetter = isPmp
    ? `CPE ${String.fromCharCode(66 + activeCpeIndex)}`
    : activeHopEndpoints.toLetter;

  // Recalcula perfil, cadena o sector con debounce tras mover nodos
  const triggerDebouncedRecalculate = useCallback(() => {
    if (debounceTimer.current) window.clearTimeout(debounceTimer.current);
    debounceTimer.current = window.setTimeout(() => {
      const st = useLinkStore.getState();
      if (st.topologyMode === 'PMP') {
        if (hasValidSiteCoords(st.pmpAp) && st.pmpCpes.some((c) => hasValidCpeCoords(c))) {
          st.recalculatePmp();
        }
        return;
      }
      if (hasValidSiteCoords(st.siteA) && hasValidSiteCoords(st.siteB)) st.recalculateProfile();
      if (st.hops.length > 1 && areAllHopsValid(st.nodes, st.hops)) st.recalculateChain();
    }, RECALC_DEBOUNCE_MS);
  }, []);

  // Ubica el origen o destino activo en las coordenadas del clic con la rueda
  const handlePlaceWithWheel = useCallback(
    (site: WheelTarget, coords: { lat: number; lon: number }) => {
      const where = `${coords.lat}, ${coords.lon}`;
      if (site === 'A') {
        if (isPmp) {
          setPmpAp(coords);
          showToast(`Estación Base (AP) ubicada en ${where}`);
        } else {
          setSiteA(coords);
          showToast(`Sitio ${originLetter} colocado en ${where}`);
        }
        setNextSite('B');
      } else {
        if (isPmp) {
          const targetId = activeCpeId || pmpCpes[0]?.id;
          if (targetId) {
            updatePmpCpe(targetId, coords);
            showToast(`${destLetter} ubicado en ${where}`);
          }
        } else {
          setSiteB(coords);
          showToast(`Sitio ${destLetter} colocado en ${where}`);
        }
        setNextSite('A');
      }
      triggerDebouncedRecalculate();
    },
    [isPmp, activeCpeId, pmpCpes, setPmpAp, updatePmpCpe, setSiteA, setSiteB,
      originLetter, destLetter, showToast, triggerDebouncedRecalculate]
  );

  // Actualiza un sitio PTP tras arrastrar su pin
  const handleSiteDragEnd = useCallback(
    (idx: number, latlng: L.LatLng) => {
      updateSite(idx, roundLatLng(latlng));
      triggerDebouncedRecalculate();
    },
    [updateSite, triggerDebouncedRecalculate]
  );

  // Actualiza la Estación Base AP tras arrastrar su pin
  const handleApDragEnd = useCallback(
    (latlng: L.LatLng) => {
      setPmpAp(roundLatLng(latlng));
      triggerDebouncedRecalculate();
    },
    [setPmpAp, triggerDebouncedRecalculate]
  );

  // Actualiza un CPE tras arrastrar su pin
  const handleCpeDragEnd = useCallback(
    (cpeId: string, latlng: L.LatLng) => {
      updatePmpCpe(cpeId, roundLatLng(latlng));
      triggerDebouncedRecalculate();
    },
    [updatePmpCpe, triggerDebouncedRecalculate]
  );

  // Nodos PTP únicos con coordenadas válidas, conservando su índice en nodes[]
  const validIndexedSites = useMemo<ValidIndexedSite[]>(
    () =>
      nodes
        .map((site, idx) => ({ site, idx }))
        .filter((e): e is ValidIndexedSite => hasValidSiteCoords(e.site)),
    [nodes]
  );

  // CPEs con coordenadas válidas, conservando su índice original
  const validIndexedCpes = useMemo<ValidIndexedCpe[]>(
    () =>
      pmpCpes
        .map((cpe, idx) => ({ cpe, idx }))
        .filter((e): e is ValidIndexedCpe => hasValidCpeCoords(e.cpe)),
    [pmpCpes]
  );

  // Índice de métricas RF por CPE para búsquedas O(1) al renderizar
  const cpeMetricsById = useMemo(() => {
    const map = new Map<string, PmpCpeBudgetResult>();
    pmpResults?.results.forEach((r) => map.set(r.cpe_id, r));
    return map;
  }, [pmpResults]);

  const validAp = hasValidSiteCoords(pmpAp) ? pmpAp : null;

  // Coordenadas de todos los nodos visibles, usadas para encuadrar el mapa
  const validPositions = useMemo<[number, number][]>(() => {
    if (isPmp) {
      const pts: [number, number][] = validAp ? [[validAp.lat, validAp.lon]] : [];
      validIndexedCpes.forEach(({ cpe }) => pts.push([cpe.lat, cpe.lon]));
      return pts;
    }
    return validIndexedSites.map(({ site }) => [site.lat, site.lon]);
  }, [isPmp, validAp, validIndexedCpes, validIndexedSites]);

  // Marcadores de nodos PTP únicos pre-resueltos con rol e índice
  const ptpSiteMarkers = useMemo<ResolvedPtpMarker[]>(
    () => buildPtpSiteMarkers(nodes, hops, activeHopIndex, validIndexedSites),
    [nodes, hops, activeHopIndex, validIndexedSites]
  );

  // Polilíneas explícitas de saltos PTP pre-resueltas para trazado en el mapa
  const ptpHopLines = useMemo<ResolvedPtpHopLine[]>(
    () => buildPtpHopLines(nodes, hops, activeHopIndex),
    [nodes, hops, activeHopIndex]
  );

  return {
    isPmp,
    sites,
    nodes,
    hops,
    activeHopIndex,
    setActiveHopIndex,
    removeSite,
    profile,
    pmpAp,
    validAp,
    pmpCpes,
    activeCpeId,
    setActiveCpeId,
    removePmpCpe,
    cpeMetricsById,
    wheelMode,
    setWheelMode,
    nextSite,
    wheelToast,
    originLetter,
    destLetter,
    validIndexedSites,
    validIndexedCpes,
    validPositions,
    ptpSiteMarkers,
    ptpHopLines,
    handlePlaceWithWheel,
    handleSiteDragEnd,
    handleApDragEnd,
    handleCpeDragEnd,
  };
};

