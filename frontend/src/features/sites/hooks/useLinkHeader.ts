import { useEffect, useRef, useState } from 'react';
import { hasValidCpeCoords, useLinkStore } from '../../../store/useLinkStore';
import { areAllSitesValid, hasValidSiteCoords } from '../../../types';
import { parseCoordinatePair } from '../../../utils/coordinateParser';

export type PasteTarget =
  | { kind: 'PTP_A'; label: string }
  | { kind: 'PTP_B'; label: string }
  | { kind: 'PMP_AP'; label: string }
  | { kind: 'PMP_CPE'; cpeId: string; label: string };

// Hook que administra coordenadas de sitios PTP/PMP, portapapeles y recálculo automático
export const useLinkHeader = () => {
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
  const [pasteTarget, setPasteTarget] = useState<PasteTarget>({
    kind: 'PTP_A',
    label: 'Sitio A',
  });
  const [pasteInput, setPasteInput] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);
  const coordDebounceRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) window.clearTimeout(copyTimeoutRef.current);
      if (coordDebounceRef.current) window.clearTimeout(coordDebounceRef.current);
    };
  }, []);

  // Copia el par latitud/longitud al portapapeles del sistema
  const handleCopyCoords = async (
    lat: number | null | undefined,
    lon: number | null | undefined,
    targetId: string
  ) => {
    if (lat == null || lon == null || Number.isNaN(lat) || Number.isNaN(lon)) return;
    const textToCopy = `${lat}, ${lon}`;

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = textToCopy;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }

      if (copyTimeoutRef.current) window.clearTimeout(copyTimeoutRef.current);
      setCopiedTarget(targetId);
      copyTimeoutRef.current = window.setTimeout(() => setCopiedTarget(null), 2000);
    } catch (err) {
      console.error('Error al copiar coordenadas:', err);
    }
  };

  // Programa un recálculo con debounce tras editar coordenadas manualmente
  const scheduleAutoRecalculate = () => {
    if (coordDebounceRef.current) window.clearTimeout(coordDebounceRef.current);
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

  // Actualiza latitud o longitud de los sitios PTP A o B
  const handleCoordinateInput = (site: 'A' | 'B', field: 'lat' | 'lon', rawValue: string) => {
    const trimmed = rawValue.trim();
    if (trimmed === '' || trimmed === '-') {
      if (site === 'A') setSiteA({ [field]: null });
      else setSiteB({ [field]: null });
      return;
    }
    const parsed = parseFloat(trimmed);
    if (Number.isNaN(parsed)) return;

    if (site === 'A') setSiteA({ [field]: parsed });
    else setSiteB({ [field]: parsed });
    scheduleAutoRecalculate();
  };

  // Actualiza latitud o longitud de la Estación Base AP en modo PMP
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

  // Actualiza latitud o longitud de un suscriptor CPE en modo PMP
  const handlePmpCpeCoordInput = (cpeId: string, field: 'lat' | 'lon', rawValue: string) => {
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

  // Abre el modal de pegado inteligente indicando el nodo destino
  const openPasteModal = (target: PasteTarget) => {
    setPasteTarget(target);
    setPasteInput('');
    setPasteError(null);
    setPasteModalOpen(true);
  };

  // Analiza el texto pegado (DMS o decimal) y aplica las coordenadas al nodo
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
  const hasAnyPtpData = sites.some((s) => s.lat !== null || s.lon !== null || s.name.trim() !== '');
  const hasAnyPmpData =
    pmpAp.lat !== null || pmpAp.lon !== null || pmpCpes.some((c) => c.lat !== null || c.lon !== null);

  // Limpia los sitios activos en el espacio de trabajo actual
  const handleClearWorkspace = () => {
    if (isPmp ? !hasAnyPmpData : !hasAnyPtpData) return;
    clearSites();
  };

  const bothActiveValid = hasValidSiteCoords(siteA) && hasValidSiteCoords(siteB);
  const canRecalculatePmp = hasValidSiteCoords(pmpAp) && pmpCpes.some((c) => hasValidCpeCoords(c));

  const originLetter = isPmp ? 'AP' : String.fromCharCode(65 + activeHopIndex);
  const activeCpeIndex = Math.max(0, pmpCpes.findIndex((c) => c.id === activeCpeId));
  const destLetter = isPmp
    ? String.fromCharCode(66 + activeCpeIndex)
    : String.fromCharCode(65 + activeHopIndex + 1);
  const nextCpeLetter = String.fromCharCode(66 + pmpCpes.length);

  return {
    isPmp,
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
    pasteModalOpen,
    setPasteModalOpen,
    pasteTarget,
    pasteInput,
    setPasteInput,
    pasteError,
    copiedTarget,
    handleCopyCoords,
    handleCoordinateInput,
    handlePmpApCoordInput,
    handlePmpCpeCoordInput,
    openPasteModal,
    handleApplyPaste,
    hasAnyPtpData,
    hasAnyPmpData,
    handleClearWorkspace,
    bothActiveValid,
    canRecalculatePmp,
    originLetter,
    destLetter,
    nextCpeLetter,
  };
};

