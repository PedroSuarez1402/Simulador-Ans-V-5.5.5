import React, { Suspense, lazy } from 'react';
import { Check, Table2, Zap } from 'lucide-react';
import { Badge, Button } from '../../../components/ui';
import { useEquipmentPanel } from '../hooks/useEquipmentPanel';
import { EquipmentSelectors } from './EquipmentSelectors';
import { EquipmentBudgetSummary } from './EquipmentBudgetSummary';

const EquipmentMcsModal = lazy(() =>
  import('./EquipmentMcsModal').then((m) => ({ default: m.EquipmentMcsModal }))
);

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
    <div className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-2xs flex flex-col gap-3 justify-between transition-colors duration-150">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800 gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-amber-500" />
              <h3 className="font-semibold text-slate-800 dark:text-slate-100 text-xs tracking-wider uppercase">
                {isPmp ? 'Equipos del Sector y Presupuesto RF' : 'Equipo de Radio y Presupuesto RF'}
              </h3>
            </div>
            {!isPmp && hops.length > 1 && (
              <Badge
                variant="neutral"
                size="xs"
                className="font-mono"
                title={`Parámetros independientes del Salto ${activeHopIndex + 1}: radio, antena, potencia TX, frecuencia, canal, pérdidas, factor K y simetría son exclusivos de este salto.`}
              >
                Salto {activeHopIndex + 1}/{hops.length}: {siteA.name || 'Origen'} ➔ {siteB.name || 'Destino'}
              </Badge>
            )}
            {isPmp && (
              <Badge variant="neutral" size="xs" className="font-mono">
                {siteA.name || 'AP'} ➔ {siteB.name || 'CPE'}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant={symmetricEquipment ? 'secondary' : 'outline'}
              size="xs"
              onClick={() => setEquipment({ symmetric: !symmetricEquipment })}
              aria-pressed={symmetricEquipment}
              title={
                !isPmp && hops.length > 1
                  ? 'Aplica el mismo radio y antena en ambos extremos de este salto específico. No modifica los demás saltos.'
                  : 'Usa el mismo modelo de radio y antena en ambos extremos del enlace.'
              }
              className="h-6 px-2 gap-1.5"
            >
              <span
                className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition-colors ${
                  symmetricEquipment
                    ? 'bg-blue-600 dark:bg-sky-500 border-blue-600 dark:border-sky-500 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-transparent'
                }`}
              >
                <Check className="w-2.5 h-2.5" />
              </span>
              <span>
                {isPmp
                  ? 'Simétrico (AP = CPE)'
                  : hops.length > 1
                  ? 'Simétrico en salto (A = B)'
                  : 'Simétrico (A = B)'}
              </span>
            </Button>

            <Button
              variant="outline"
              size="xs"
              onClick={() => setShowMcsModal(true)}
              leftIcon={<Table2 className="w-3.5 h-3.5" />}
              className="h-6 px-2"
            >
              Matriz MCS ({mcsRows.length})
            </Button>
          </div>
        </div>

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

      {showMcsModal && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}
    </div>
  );
};

