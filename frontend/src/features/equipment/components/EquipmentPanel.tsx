import React from 'react';
import { Table2, Zap } from 'lucide-react';
import { Badge, Button } from '../../../components/ui';
import { useEquipmentPanel } from '../hooks/useEquipmentPanel';
import { EquipmentSelectors } from './EquipmentSelectors';
import { EquipmentBudgetSummary } from './EquipmentBudgetSummary';
import { EquipmentMcsModal } from './EquipmentMcsModal';

// Panel principal de configuración de radios, antenas y presupuesto de enlace RF
export const EquipmentPanel: React.FC = () => {
  const {
    isPmp,
    radios,
    antennas,
    radioA,
    gainA,
    gainB,
    channelOptions,
    loFreq,
    hiFreq,
    selectedRadioAId,
    selectedRadioBId,
    selectedAntennaAId,
    selectedAntennaBId,
    symmetricEquipment,
    freqGhz,
    factorK,
    txPowerDbm,
    channelMhz,
    additionalLossesDb,
    minFadeMarginDb,
    selectedMcsMode,
    selectMcsMode,
    setEquipment,
    setLinkParams,
    stepFreq,
    stepTxPower,
    stepLosses,
    budget,
    budgetError,
    sites,
    hops,
    activeHopIndex,
    chainBudget,
    siteA,
    siteB,
    pmpResults,
    activeCpeId,
    setActiveCpeId,
    signalBarPercent,
    mcsRows,
    reqMargin,
    showMcsModal,
    setShowMcsModal,
  } = useEquipmentPanel();

  return (
    <div className="w-full bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-4 shadow-md flex flex-col gap-3.5 justify-between transition-colors duration-150">
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between pb-2 border-b border-gray-200 dark:border-slate-800 gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-500" />
              <h3 className="font-semibold text-gray-800 dark:text-slate-100 text-xs tracking-wider uppercase">
                {isPmp ? 'Equipos del Sector y Presupuesto RF' : 'Equipo de Radio y Presupuesto RF'}
              </h3>
            </div>
            {!isPmp && hops.length > 1 && (
              <Badge variant="info" size="xs" className="font-bold">
                Salto {activeHopIndex + 1} de {hops.length}: {siteA.name || 'Origen'} ➔ {siteB.name || 'Destino'}
              </Badge>
            )}
            {isPmp && (
              <Badge variant="info" size="xs" className="font-bold">
                Enlace en inspección: {siteA.name || 'AP'} ➔ {siteB.name || 'CPE'}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label
              className="flex items-center gap-1.5 text-xs text-gray-700 dark:text-slate-300 cursor-pointer bg-white dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-gray-300 dark:border-slate-700 hover:border-gray-400 dark:hover:border-slate-600 transition-colors"
              title={
                !isPmp && hops.length > 1
                  ? 'Aplica el mismo radio y antena en ambos extremos de este salto específico. No modifica los demás saltos.'
                  : 'Usa el mismo modelo de radio y antena en ambos extremos del enlace.'
              }
            >
              <input
                type="checkbox"
                checked={symmetricEquipment}
                onChange={(e) => setEquipment({ symmetric: e.target.checked })}
                className="rounded border-gray-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-[11px] font-medium">
                {isPmp
                  ? 'Simétrico (AP = CPE)'
                  : hops.length > 1
                  ? 'Mismo equipo en este salto (A = B)'
                  : 'Simétrico (A = B)'}
              </span>
            </label>

            <Button
              variant="secondary"
              size="xs"
              onClick={() => setShowMcsModal(true)}
              leftIcon={<Table2 className="w-3.5 h-3.5" />}
            >
              Matriz MCS ({mcsRows.length})
            </Button>
          </div>
        </div>

        {!isPmp && hops.length > 1 && (
          <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-blue-50/70 dark:bg-sky-950/30 border border-blue-200/80 dark:border-sky-900/60 rounded-lg px-3 py-1.5 flex items-center justify-between gap-2 flex-wrap">
            <span>
              Configuración independiente del <strong>Salto {activeHopIndex + 1}</strong>: radio, antena, potencia TX, frecuencia, canal, pérdidas, factor K y simetría son exclusivos de este salto.
            </span>
          </div>
        )}

        <EquipmentSelectors
          isPmp={isPmp}
          siteALabel={siteA.name?.trim() || (isPmp ? 'Estación Base (AP)' : 'Sitio A')}
          siteBLabel={siteB.name?.trim() || (isPmp ? 'Suscriptores (CPE)' : 'Sitio B')}
          gainA={gainA}
          gainB={gainB}
          radios={radios}
          antennas={antennas}
          channelOptions={channelOptions}
          loFreq={loFreq}
          hiFreq={hiFreq}
          selectedRadioAId={selectedRadioAId}
          selectedRadioBId={selectedRadioBId}
          selectedAntennaAId={selectedAntennaAId}
          selectedAntennaBId={selectedAntennaBId}
          symmetricEquipment={symmetricEquipment}
          freqGhz={freqGhz}
          factorK={factorK}
          txPowerDbm={txPowerDbm}
          channelMhz={channelMhz}
          additionalLossesDb={additionalLossesDb}
          minFadeMarginDb={minFadeMarginDb}
          setEquipment={setEquipment}
          setLinkParams={setLinkParams}
          stepFreq={stepFreq}
          stepTxPower={stepTxPower}
          stepLosses={stepLosses}
        />

        <EquipmentBudgetSummary
          isPmp={isPmp}
          budget={budget}
          budgetError={budgetError}
          reqMargin={reqMargin}
          signalBarPercent={signalBarPercent}
          sites={sites}
          chainBudget={chainBudget}
          pmpResults={pmpResults}
          activeCpeId={activeCpeId}
          setActiveCpeId={setActiveCpeId}
          selectedMcsMode={selectedMcsMode}
          onResetMcsAuto={() => selectMcsMode(null)}
        />
      </div>

      <EquipmentMcsModal
        isOpen={showMcsModal}
        onClose={() => setShowMcsModal(false)}
        radioA={radioA}
        channelMhz={channelMhz}
        budget={budget}
        mcsRows={mcsRows}
        selectedMcsMode={selectedMcsMode}
        onSelectMcsMode={selectMcsMode}
      />
    </div>
  );
};

