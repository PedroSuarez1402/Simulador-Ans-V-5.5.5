import React from 'react';
import { Trees, Building2, Ban } from 'lucide-react';
import { useObstacleEditor } from '../hooks/useObstacleEditor';
import { ObstacleSummaryBar } from './ObstacleSummaryBar';
import { ObstacleCriticalCards } from './ObstacleCriticalCards';
import { ObstacleManualList } from './ObstacleManualList';
import { ObstacleExclusionList } from './ObstacleExclusionList';
import { ObstacleTableModal } from './ObstacleTableModal';
import { Badge, Button } from '../../../components/ui';

export const ObstacleEditor: React.FC = () => {
  const {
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
  } = useObstacleEditor();

  return (
    <div className="w-full bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-4 shadow-md flex flex-col gap-3.5 justify-between transition-colors duration-150">
      <div className="flex flex-col gap-3.5">
        {/* Encabezado */}
        <div className="flex flex-wrap items-center justify-between pb-2 border-b border-gray-200 dark:border-slate-800 gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Trees className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <Building2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <h3 className="font-semibold text-gray-800 dark:text-slate-100 text-xs tracking-wider uppercase">
                Arborización 10m y Edificaciones 2.5D
              </h3>
            </div>
            {topologyMode !== 'PMP' && hops.length > 1 && (
              <Badge variant="info" size="xs" className="font-bold">
                Salto {activeHopIndex + 1} de {hops.length}: {siteA.name || 'Origen'} ➔ {siteB.name || 'Destino'}
              </Badge>
            )}
          </div>
          <span className="text-[10px] text-gray-400 dark:text-slate-400 font-mono">
            ETH 10m (Verde) + Google Open Buildings 2.5D / OSM (Rojo)
          </span>
        </div>

        {/* Barra de Análisis Automático Earth Engine + Botones de Modal de Tabla */}
        <ObstacleSummaryBar
          eeProject={eeProject}
          setEeProject={setEeProject}
          analyzingCanopy={analyzingCanopy}
          handleAnalyzeCanopy={handleAnalyzeCanopy}
          totalVegPoints={totalVegPoints}
          totalBldgPoints={totalBldgPoints}
          editedCount={editedCount}
          onOpenVegetationModal={() => {
            setFilterMode('vegetation');
            setIsTableModalOpen(true);
          }}
          onOpenBuildingsModal={() => {
            setFilterMode(totalBldgPoints > 0 ? 'buildings' : 'all');
            setIsTableModalOpen(true);
          }}
        />

        {/* 4 Tarjetas Compactas de Criticidad (LOS y Fresnel) */}
        <ObstacleCriticalCards criticalMetrics={criticalMetrics} />

        {/* Pestañas Internas Compactas: Obstáculos Manuales vs Tramos de Exclusión */}
        <div className="bg-white dark:bg-slate-950/80 border border-gray-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-2.5 shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 dark:border-slate-800 pb-2">
            <div className="flex gap-1.5">
              <Button
                variant={activeSubTab === 'obstacles' ? 'primary' : 'secondary'}
                size="xs"
                onClick={() => setActiveSubTab('obstacles')}
                leftIcon={<Building2 className="w-3 h-3" />}
                className={activeSubTab === 'obstacles' ? 'bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500' : ''}
              >
                Estructuras Manuales ({obstacles.length})
              </Button>
              <Button
                variant={activeSubTab === 'exclusions' ? 'primary' : 'secondary'}
                size="xs"
                onClick={() => setActiveSubTab('exclusions')}
                leftIcon={<Ban className="w-3 h-3" />}
                className={activeSubTab === 'exclusions' ? 'bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500' : ''}
              >
                Exclusión por Tramo ({exclusionZones.length})
              </Button>
            </div>
          </div>

          {activeSubTab === 'obstacles' ? (
            <ObstacleManualList
              obstacles={obstacles}
              obsName={obsName}
              setObsName={setObsName}
              obsKm={obsKm}
              setObsKm={setObsKm}
              obsHeight={obsHeight}
              setObsHeight={setObsHeight}
              distanceKm={distanceKm}
              handleCreateObstacle={handleCreateObstacle}
              toggleObstacle={toggleObstacle}
              updateObstacle={updateObstacle}
              removeObstacle={removeObstacle}
            />
          ) : (
            <ObstacleExclusionList
              exclusionZones={exclusionZones}
              exStart={exStart}
              setExStart={setExStart}
              exEnd={exEnd}
              setExEnd={setExEnd}
              handleCreateExclusion={handleCreateExclusion}
              removeExclusionZone={removeExclusionZone}
            />
          )}
        </div>
      </div>

      {/* Modal Interactivo */}
      <ObstacleTableModal
        isOpen={isTableModalOpen}
        onClose={() => setIsTableModalOpen(false)}
        toastMessage={toastMessage}
        setToastMessage={setToastMessage}
        handleClearAllTrees={handleClearAllTrees}
        handleClearAllBuildings={handleClearAllBuildings}
        restoreAllPointTreeHeights={restoreAllPointTreeHeights}
        restoreAllPointBuildingHeights={restoreAllPointBuildingHeights}
        editedTreeCount={editedTreeCount}
        editedBldgCount={editedBldgCount}
        editedCount={editedCount}
        bulkHeight={bulkHeight}
        setBulkHeight={setBulkHeight}
        handleApplyBulkHeightToTrees={handleApplyBulkHeightToTrees}
        handleApplyHeightToSelected={handleApplyHeightToSelected}
        selectedIndices={selectedIndices}
        filteredPoints={filteredPoints}
        handleSelectAllFiltered={handleSelectAllFiltered}
        handleDeselectAll={handleDeselectAll}
        handleRowCheckboxToggle={handleRowCheckboxToggle}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        filterMode={filterMode}
        setFilterMode={setFilterMode}
        totalVegPoints={totalVegPoints}
        totalBldgPoints={totalBldgPoints}
        points={points}
        selectedSampleIndex={selectedSampleIndex}
        setSelectedSampleIndex={setSelectedSampleIndex}
        pointTreeOverrides={pointTreeOverrides}
        pointBuildingOverrides={pointBuildingOverrides}
        draftHeights={draftHeights}
        setDraftHeights={setDraftHeights}
        draftBuildingHeights={draftBuildingHeights}
        setDraftBuildingHeights={setDraftBuildingHeights}
        handleHeightInputChange={handleHeightInputChange}
        handleBuildingHeightInputChange={handleBuildingHeightInputChange}
        setPointTreeHeight={setPointTreeHeight}
        setPointBuildingHeight={setPointBuildingHeight}
        restorePointTreeHeight={restorePointTreeHeight}
        restorePointBuildingHeight={restorePointBuildingHeight}
        handleApplyAllDrafts={handleApplyAllDrafts}
        appliedToast={appliedToast}
      />
    </div>
  );
};
