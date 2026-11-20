import { useState, useMemo, useEffect } from 'react';
import { useLinkStore } from '../../../store/useLinkStore';

export function useObstacleEditor() {
  const {
    topologyMode,
    hops,
    activeHopIndex,
    activeCpeId,
    siteA,
    siteB,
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
    setAllTreesHeight,
    clearAllTrees,
    setRangeTreeHeight,
    applyBulkPointBuildingHeights,
    setAllBuildingsHeight,
    clearAllBuildings,
    setRangeBuildingHeight,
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
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [lastClickedIndex, setLastClickedIndex] = useState<number | null>(null);
  const [bulkHeight, setBulkHeight] = useState<string>('0');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Formulario nuevo obstáculo / estructura
  const [obsName, setObsName] = useState('Estructura / Bodega');
  const [obsKm, setObsKm] = useState('1.0');
  const [obsHeight, setObsHeight] = useState('15');
  const [obsWidth, setObsWidth] = useState('20');

  // Formulario nueva exclusión
  const [exStart, setExStart] = useState('0.5');
  const [exEnd, setExEnd] = useState('1.5');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Limpia borradores y selección local al cambiar de salto o suscriptor activo.
  useEffect(() => {
    setDraftHeights({});
    setDraftBuildingHeights({});
    setSelectedIndices(new Set());
    setLastClickedIndex(null);
  }, [activeHopIndex, activeCpeId]);

  const handleClearAllTrees = () => {
    setDraftHeights({});
    clearAllTrees();
    showToast('Toda la arborización de este salto fue eliminada (puesta en 0 m).');
  };

  const handleClearAllBuildings = () => {
    setDraftBuildingHeights({});
    clearAllBuildings();
    showToast('Todas las edificaciones de este salto fueron eliminadas (puestas en 0 m).');
  };

  const handleApplyBulkHeightToTrees = (hVal: number) => {
    setDraftHeights({});
    setAllTreesHeight(hVal);
    showToast(`Se asignó ${hVal} m a todos los árboles de este salto.`);
  };

  const handleApplyHeightToSelected = (target: 'trees' | 'buildings') => {
    const h = parseFloat(bulkHeight);
    if (isNaN(h) || h < 0) return;
    if (selectedIndices.size === 0) {
      if (target === 'trees') {
        handleApplyBulkHeightToTrees(h);
      } else {
        setDraftBuildingHeights({});
        setAllBuildingsHeight(h);
        showToast(`Se asignó ${h} m a todos los edificios de este salto.`);
      }
      return;
    }
    const edits: Record<number, number> = {};
    selectedIndices.forEach((idx) => {
      edits[idx] = h;
    });
    if (target === 'trees') {
      setDraftHeights({});
      applyBulkPointTreeHeights(edits);
      showToast(`Se asignó ${h} m a ${selectedIndices.size} punto(s) de árboles seleccionados.`);
    } else {
      setDraftBuildingHeights({});
      applyBulkPointBuildingHeights(edits);
      showToast(`Se asignó ${h} m a ${selectedIndices.size} punto(s) de edificios seleccionados.`);
    }
  };

  const points = profile?.puntos || [];
  const distanceKm = profile?.distancia_total_km || 10;

  // Filtrado de puntos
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

  const handleRowCheckboxToggle = (sampleIndex: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const newSelected = new Set(selectedIndices);
    if (e.shiftKey && lastClickedIndex !== null) {
      const idxA = filteredPoints.findIndex((p) => p.sample_index === lastClickedIndex);
      const idxB = filteredPoints.findIndex((p) => p.sample_index === sampleIndex);
      if (idxA !== -1 && idxB !== -1) {
        const [minIdx, maxIdx] = [Math.min(idxA, idxB), Math.max(idxA, idxB)];
        for (let i = minIdx; i <= maxIdx; i++) {
          newSelected.add(filteredPoints[i].sample_index);
        }
      }
    } else {
      if (newSelected.has(sampleIndex)) {
        newSelected.delete(sampleIndex);
      } else {
        newSelected.add(sampleIndex);
      }
    }
    setLastClickedIndex(sampleIndex);
    setSelectedIndices(newSelected);
  };

  const handleSelectAllFiltered = () => {
    const newSelected = new Set(filteredPoints.map((p) => p.sample_index));
    setSelectedIndices(newSelected);
  };

  const handleDeselectAll = () => {
    setSelectedIndices(new Set());
  };

  // Auto-scroll al seleccionar desde el gráfico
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
  }, [selectedSampleIndex, profile?.puntos]);

  const handleAnalyzeCanopy = async () => {
    setAnalyzingCanopy(true);
    try {
      await reapplyCanopyAndObstacles();
    } finally {
      setAnalyzingCanopy(false);
    }
  };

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

  return {
    topologyMode,
    hops,
    activeHopIndex,
    siteA,
    siteB,
    eeProject,
    setEeProject,
    analyzingCanopy,
    handleAnalyzeCanopy,
    totalVegPoints,
    totalBldgPoints,
    editedCount,
    editedTreeCount,
    editedBldgCount,
    criticalMetrics,
    activeSubTab,
    setActiveSubTab,
    obstacles,
    obsName,
    setObsName,
    obsKm,
    setObsKm,
    obsHeight,
    setObsHeight,
    distanceKm,
    handleCreateObstacle,
    toggleObstacle,
    updateObstacle,
    removeObstacle,
    exclusionZones,
    exStart,
    setExStart,
    exEnd,
    setExEnd,
    handleCreateExclusion,
    removeExclusionZone,
    isTableModalOpen,
    setIsTableModalOpen,
    filterMode,
    setFilterMode,
    searchQuery,
    setSearchQuery,
    toastMessage,
    setToastMessage,
    handleClearAllTrees,
    handleClearAllBuildings,
    restoreAllPointTreeHeights,
    restoreAllPointBuildingHeights,
    bulkHeight,
    setBulkHeight,
    handleApplyBulkHeightToTrees,
    handleApplyHeightToSelected,
    selectedIndices,
    filteredPoints,
    handleSelectAllFiltered,
    handleDeselectAll,
    handleRowCheckboxToggle,
    points,
    selectedSampleIndex,
    setSelectedSampleIndex,
    pointTreeOverrides,
    pointBuildingOverrides,
    draftHeights,
    setDraftHeights,
    draftBuildingHeights,
    setDraftBuildingHeights,
    handleHeightInputChange,
    handleBuildingHeightInputChange,
    setPointTreeHeight,
    setPointBuildingHeight,
    restorePointTreeHeight,
    restorePointBuildingHeight,
    handleApplyAllDrafts,
    appliedToast,
  };
}

