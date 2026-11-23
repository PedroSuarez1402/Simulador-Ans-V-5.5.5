import { useMemo, useState } from 'react';
import { useLinkStore, getRadioChannelOptions } from '../../../store/useLinkStore';
import { resolveAntennaGainDbi } from '../../../utils/rfUtils';

// Hook que gestiona la selección de equipos RF, parámetros y presupuesto de enlace
export const useEquipmentPanel = () => {
  const {
    topologyMode,
    radios,
    antennas,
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
    setEquipment,
    setLinkParams,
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
  } = useLinkStore();

  const [showMcsModal, setShowMcsModal] = useState(false);
  const isPmp = topologyMode === 'PMP';

  const radioA = radios.find((r) => r.id === selectedRadioAId);
  const radioB = radios.find((r) => r.id === selectedRadioBId);
  const antennaA = antennas.find((a) => a.id === selectedAntennaAId);
  const antennaB = antennas.find((a) => a.id === selectedAntennaBId);

  const channelOptions = useMemo(() => getRadioChannelOptions(radioA), [radioA]);
  const loFreq = radioA?.frec_min_ghz ?? 4.9;
  const hiFreq = Math.max(loFreq + 0.1, radioA?.frec_max_ghz ?? 7.125);

  const gainA = antennaA
    ? resolveAntennaGainDbi(antennaA, freqGhz, radioA?.ganancia_integrada_dbi ?? 0)
    : (radioA?.ganancia_integrada_dbi ?? 0);
  const gainB = antennaB
    ? resolveAntennaGainDbi(antennaB, freqGhz, radioB?.ganancia_integrada_dbi ?? 0)
    : (radioB?.ganancia_integrada_dbi ?? 0);

  // Calcula el porcentaje visual de nivel RX entre -95 dBm y -30 dBm
  const signalBarPercent = useMemo(() => {
    if (!budget) return 0;
    const pct = ((budget.nivel_rx_dbm - -95) / (-30 - -95)) * 100;
    return Math.max(0, Math.min(100, pct));
  }, [budget]);

  // Ajusta la frecuencia operativa dentro de los límites del radio
  const stepFreq = (delta: number) => {
    const next = Math.min(hiFreq, Math.max(loFreq, Math.round((freqGhz + delta) * 1000) / 1000));
    setLinkParams({ freqGhz: next });
  };

  // Ajusta la potencia de transmisión en pasos de 0.5 dBm
  const stepTxPower = (delta: number) => {
    const next = Math.min(40, Math.max(0, Math.round((txPowerDbm + delta) * 10) / 10));
    setEquipment({ txPower: next });
  };

  // Ajusta las pérdidas adicionales por conectores y línea en pasos de 0.5 dB
  const stepLosses = (delta: number) => {
    const next = Math.min(30, Math.max(0, Math.round((additionalLossesDb + delta) * 10) / 10));
    setEquipment({ losses: next });
  };

  const selectMcsMode = (mode: string | null) => {
    setEquipment({ selectedMcsMode: mode });
  };

  const mcsRows = budget?.tabla_mcs ?? [];
  const reqMargin = budget?.margen_requerido_99_99_db ?? minFadeMarginDb;

  return {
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
  };
};

