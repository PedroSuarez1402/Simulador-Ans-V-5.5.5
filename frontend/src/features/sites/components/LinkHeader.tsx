import React from 'react';
import { MapPin, Network } from 'lucide-react';
import { Button, Modal } from '../../../components/ui';
import { useLinkHeader } from '../hooks/useLinkHeader';
import { LinkMetricsBar } from './LinkMetricsBar';
import { MultiHopBar } from './MultiHopBar';
import { PmpSectorPanel } from './PmpSectorPanel';
import { PtpSitesPanel } from './PtpSitesPanel';

// Deck superior CAD de topología, telemetría y coordenadas (PTP Lineal, Multi-Salto y PMP Radial)
export const LinkHeader: React.FC = () => {
  const {
    isPmp,
    siteA,
    siteB,
    setSiteA,
    setSiteB,
    nodes,
    hops,
    activeHopIndex,
    addSite,
    addBranchedHop,
    removeHop,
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
    handleSiteCoordsChange,
    handlePmpApCoordsChange,
    handlePmpCpeCoordsChange,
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
  } = useLinkHeader();

  const metricsCluster = (
    <LinkMetricsBar
      isPmp={isPmp}
      bothActiveValid={bothActiveValid}
      canRecalculatePmp={canRecalculatePmp}
      originLetter={originLetter}
      destLetter={destLetter}
      profile={profile}
      pmpResults={pmpResults}
      hasAnyPtpData={hasAnyPtpData}
      hasAnyPmpData={hasAnyPmpData}
      loadingProfile={loadingProfile}
      loadingPmp={loadingPmp}
      handleClearWorkspace={handleClearWorkspace}
      recalculateProfile={recalculateProfile}
      recalculatePmp={recalculatePmp}
    />
  );

  return (
    <div className="w-full bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 transition-colors duration-150">
      <div className="bg-slate-50/90 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800">
        {!isPmp ? (
          <MultiHopBar
            nodes={nodes}
            hops={hops}
            activeHopIndex={activeHopIndex}
            addSite={addSite}
            addBranchedHop={addBranchedHop}
            removeHop={removeHop}
            setActiveHopIndex={setActiveHopIndex}
            chainBudget={chainBudget}
            chainProfile={chainProfile}
            recalculateChain={recalculateChain}
            loadingChain={loadingChain}
            rightSlot={metricsCluster}
          />
        ) : (
          <div className="max-w-[1920px] mx-auto px-3 py-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Network className="w-3.5 h-3.5 text-slate-500 dark:text-sky-400" />
              <span>Sector Multipunto Radial (AP &rarr; CPE)</span>
            </div>
            {metricsCluster}
          </div>
        )}
      </div>

      {!isPmp ? (
        <PtpSitesPanel
          siteA={siteA}
          siteB={siteB}
          setSiteA={setSiteA}
          setSiteB={setSiteB}
          originLetter={originLetter}
          destLetter={destLetter}
          copiedTarget={copiedTarget}
          handleCopyCoords={handleCopyCoords}
          handleSiteCoordsChange={handleSiteCoordsChange}
          openPasteModal={openPasteModal}
        />
      ) : (
        <PmpSectorPanel
          pmpAp={pmpAp}
          pmpCpes={pmpCpes}
          activeCpeId={activeCpeId}
          pmpResults={pmpResults}
          setPmpAp={setPmpAp}
          addPmpCpe={addPmpCpe}
          updatePmpCpe={updatePmpCpe}
          removePmpCpe={removePmpCpe}
          setActiveCpeId={setActiveCpeId}
          nextCpeLetter={nextCpeLetter}
          copiedTarget={copiedTarget}
          handleCopyCoords={handleCopyCoords}
          handlePmpApCoordsChange={handlePmpApCoordsChange}
          handlePmpCpeCoordsChange={handlePmpCpeCoordsChange}
          openPasteModal={openPasteModal}
        />
      )}

      <Modal
        isOpen={pasteModalOpen}
        onClose={() => setPasteModalOpen(false)}
        title={`Pegar Coordenadas — ${pasteTarget.label}`}
        icon={<MapPin className="w-4 h-4 text-blue-600 dark:text-sky-400" />}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPasteModalOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" size="sm" onClick={handleApplyPaste}>
              Analizar y Aplicar
            </Button>
          </>
        }
      >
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
      </Modal>
    </div>
  );
};
