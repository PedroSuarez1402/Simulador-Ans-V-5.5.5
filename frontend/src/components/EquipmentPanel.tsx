import React, { useMemo, useState } from 'react';
import {
  useLinkStore,
  getRadioChannelOptions,
} from '../store/useLinkStore';
import { SearchableSelect, SearchableOption } from './SearchableSelect';
import {
  Radio as RadioIcon,
  Wifi,
  Zap,
  XCircle,
  ShieldCheck,
  Minus,
  Plus,
  Lock,
  Table2,
  X,
  Activity,
  Network,
} from 'lucide-react';

export const EquipmentPanel: React.FC = () => {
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
    setEquipment,
    setLinkParams,
    budget,
    budgetError,
    sites,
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

  const gainA = antennaA ? antennaA.ganancia_dbi : (radioA?.ganancia_integrada_dbi ?? 0);
  const gainB = antennaB ? antennaB.ganancia_dbi : (radioB?.ganancia_integrada_dbi ?? 0);

  const radioOptions = useMemo<SearchableOption[]>(
    () =>
      radios.map((r) => ({
        value: r.id,
        label: `${r.fabricante} ${r.modelo}`,
        subLabel: `${r.frec_min_ghz ?? '?'} – ${r.frec_max_ghz ?? '?'} GHz • ${r.modulacion || '4096-QAM'}`,
        badge: r.tx_power_dbm ? `+${r.tx_power_dbm} dBm` : undefined,
        keywords: `${r.fabricante} ${r.modelo} ${r.modulacion || ''}`,
      })),
    [radios]
  );

  const antennaOptions = useMemo<SearchableOption[]>(
    () =>
      antennas.map((a) => ({
        value: a.id,
        label: `${a.fabricante} ${a.modelo}`,
        subLabel: `${a.frec_min_ghz ?? '?'} – ${a.frec_max_ghz ?? '?'} GHz • ${a.diametro_m ? `${a.diametro_m}m` : ''} ${a.polarizacion || ''}`.trim(),
        badge: `${a.ganancia_dbi} dBi`,
        keywords: `${a.fabricante} ${a.modelo} ${a.ganancia_dbi} ${a.polarizacion || ''}`,
      })),
    [antennas]
  );

  // Señal RX para medidor (-95 dBm a -30 dBm)
  const signalBarPercent = (() => {
    if (!budget) return 0;
    const rx = budget.nivel_rx_dbm;
    const pct = ((rx - -95) / (-30 - -95)) * 100;
    return Math.max(0, Math.min(100, pct));
  })();

  const stepFreq = (delta: number) => {
    const next = Math.min(hiFreq, Math.max(loFreq, Math.round((freqGhz + delta) * 1000) / 1000));
    setLinkParams({ freqGhz: next });
  };

  const stepTxPower = (delta: number) => {
    const next = Math.min(40, Math.max(0, Math.round((txPowerDbm + delta) * 10) / 10));
    setEquipment({ txPower: next });
  };

  const stepLosses = (delta: number) => {
    const next = Math.min(30, Math.max(0, Math.round((additionalLossesDb + delta) * 10) / 10));
    setEquipment({ losses: next });
  };

  const mcsRows = budget?.tabla_mcs ?? [];
  const reqMargin = budget?.margen_requerido_99_99_db ?? minFadeMarginDb;

  return (
    <div className="w-full bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-4 shadow-md flex flex-col gap-3.5 justify-between transition-colors duration-150">
      <div className="flex flex-col gap-3.5">
        {/* Encabezado */}
        <div className="flex flex-wrap items-center justify-between pb-2 border-b border-gray-200 dark:border-slate-800 gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-500" />
              <h3 className="font-semibold text-gray-800 dark:text-slate-100 text-xs tracking-wider uppercase">
                {isPmp ? 'Equipos del Sector y Presupuesto RF' : 'Equipo de Radio y Presupuesto RF'}
              </h3>
            </div>
            {!isPmp && sites.length > 2 && (
              <span className="text-[10px] font-bold text-blue-700 dark:text-sky-300 bg-blue-50 dark:bg-sky-950 px-2 py-0.5 rounded border border-blue-200 dark:border-sky-800">
                Salto {activeHopIndex + 1}: {siteA.name || 'Origen'} ➔ {siteB.name || 'Destino'}
              </span>
            )}
            {isPmp && (
              <span className="text-[10px] font-bold text-blue-700 dark:text-sky-300 bg-blue-50 dark:bg-sky-950 px-2 py-0.5 rounded border border-blue-200 dark:border-sky-800">
                Enlace en inspección: {siteA.name || 'AP'} ➔ {siteB.name || 'CPE'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-gray-700 dark:text-slate-300 cursor-pointer bg-white dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-gray-300 dark:border-slate-700 hover:border-gray-400 dark:hover:border-slate-600 transition-colors">
              <input
                type="checkbox"
                checked={symmetricEquipment}
                onChange={(e) => setEquipment({ symmetric: e.target.checked })}
                className="rounded border-gray-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-[11px] font-medium">
                {isPmp ? 'Simétrico (AP = CPE)' : 'Simétrico (A = B)'}
              </span>
            </label>

            <button
              type="button"
              onClick={() => setShowMcsModal(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors border border-transparent"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Matriz MCS ({mcsRows.length})</span>
            </button>
          </div>
        </div>

        {/* Selectores de Radio A/B y Antena A/B */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* EQUIPO SITIO A / ESTACIÓN BASE AP */}
          <div className="bg-white dark:bg-slate-950/80 border border-gray-200 dark:border-slate-800 rounded-xl p-2.5 flex flex-col gap-2 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-blue-600 dark:text-sky-400 flex items-center gap-1">
                <RadioIcon className="w-3.5 h-3.5" />
                <span>{isPmp ? 'Estación Base (AP)' : 'Sitio A'}</span>
              </span>
              <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                Ganancia: {gainA.toFixed(1)} dBi
              </span>
            </div>

            <SearchableSelect
              label={isPmp ? 'Radio Estación Base (AP)' : 'Radio A'}
              options={radioOptions}
              value={selectedRadioAId}
              onChange={(id) => setEquipment({ radioAId: id })}
              placeholder={isPmp ? 'Seleccionar Radio AP...' : 'Seleccionar Radio A...'}
              searchPlaceholder="Buscar radio por modelo o marca..."
              variant="sky"
            />

            <SearchableSelect
              label={isPmp ? 'Antena Sectorial AP' : 'Antena A'}
              options={antennaOptions}
              value={selectedAntennaAId}
              onChange={(id) => setEquipment({ antennaAId: id })}
              placeholder={isPmp ? 'Seleccionar Antena Sectorial...' : 'Seleccionar Antena A...'}
              searchPlaceholder="Buscar antena por modelo o ganancia..."
              variant="sky"
            />
          </div>

          {/* EQUIPO SITIO B / SUSCRIPTORES CPE */}
          <div className="bg-white dark:bg-slate-950/80 border border-gray-200 dark:border-slate-800 rounded-xl p-2.5 flex flex-col gap-2 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rose-600 dark:text-red-400 flex items-center gap-1">
                <RadioIcon className="w-3.5 h-3.5" />
                <span>{isPmp ? 'Suscriptores (CPE)' : 'Sitio B'}</span>
              </span>
              <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                Ganancia: {gainB.toFixed(1)} dBi
              </span>
            </div>

            <SearchableSelect
              label={isPmp ? 'Radio Suscriptor (CPE)' : 'Radio B'}
              disabled={symmetricEquipment}
              options={radioOptions}
              value={selectedRadioBId}
              onChange={(id) => setEquipment({ radioBId: id })}
              placeholder={isPmp ? 'Seleccionar Radio CPE...' : 'Seleccionar Radio B...'}
              searchPlaceholder="Buscar radio por modelo o marca..."
              variant="red"
            />

            <SearchableSelect
              label={isPmp ? 'Antena Directiva CPE' : 'Antena B'}
              disabled={symmetricEquipment}
              options={antennaOptions}
              value={selectedAntennaBId}
              onChange={(id) => setEquipment({ antennaBId: id })}
              placeholder={isPmp ? 'Seleccionar Antena CPE...' : 'Seleccionar Antena B...'}
              searchPlaceholder="Buscar antena por modelo o ganancia..."
              variant="red"
            />
          </div>
        </div>

        {/* CONTROLES DE CONFIGURACIÓN DEL RADIO */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-gray-50 dark:bg-slate-950/70 p-3 rounded-xl border border-gray-200 dark:border-slate-800 text-xs shadow-sm">
          {/* 1. Frecuencia (GHz) */}
          <div>
            <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium">
              Frecuencia (GHz){' '}
              <span className="text-gray-500 font-mono">
                [{loFreq}-{hiFreq}]
              </span>
            </label>
            <div className="flex items-center bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-600 focus-within:border-blue-600">
              <input
                type="number"
                step="0.01"
                min={loFreq}
                max={hiFreq}
                value={freqGhz}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) setLinkParams({ freqGhz: val });
                }}
                className="w-full bg-transparent px-2 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:outline-none"
              />
              <button
                type="button"
                onClick={() => stepFreq(-0.01)}
                className="px-1.5 py-1 text-gray-500 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer transition-colors border-l border-gray-200 dark:border-slate-800"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => stepFreq(0.01)}
                className="px-1.5 py-1 text-gray-500 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer transition-colors border-l border-gray-200 dark:border-slate-800"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* 2. Potencia TX (dBm) */}
          <div>
            <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium">
              {isPmp ? 'Potencia TX AP (dBm)' : 'Potencia TX (dBm)'}
            </label>
            <div className="flex items-center bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-600 focus-within:border-blue-600">
              <input
                type="number"
                step="0.5"
                min="0"
                max="40"
                value={txPowerDbm}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) setEquipment({ txPower: val });
                }}
                className="w-full bg-transparent px-2 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:outline-none"
              />
              <button
                type="button"
                onClick={() => stepTxPower(-0.5)}
                className="px-1.5 py-1 text-gray-500 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer transition-colors border-l border-gray-200 dark:border-slate-800"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => stepTxPower(0.5)}
                className="px-1.5 py-1 text-gray-500 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer transition-colors border-l border-gray-200 dark:border-slate-800"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* 3. Ancho de canal (MHz) */}
          <div>
            <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium">
              Ancho de canal (MHz)
            </label>
            <select
              value={channelMhz}
              onChange={(e) => setEquipment({ channelMhz: Number(e.target.value) })}
              className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
            >
              {channelOptions.map((bw) => (
                <option key={bw} value={bw}>
                  {bw} MHz
                </option>
              ))}
            </select>
          </div>

          {/* 4. Pérdidas adicionales (dB) */}
          <div>
            <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium">
              Pérdidas adicionales (dB)
            </label>
            <div className="flex items-center bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-600 focus-within:border-blue-600">
              <input
                type="number"
                step="0.5"
                min="0"
                max="30"
                value={additionalLossesDb}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) setEquipment({ losses: val });
                }}
                className="w-full bg-transparent px-2 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:outline-none"
              />
              <button
                type="button"
                onClick={() => stepLosses(-0.5)}
                className="px-1.5 py-1 text-gray-500 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer transition-colors border-l border-gray-200 dark:border-slate-800"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => stepLosses(0.5)}
                className="px-1.5 py-1 text-gray-500 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer transition-colors border-l border-gray-200 dark:border-slate-800"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* 5. Factor K (Refracción Atmosférica) */}
          <div>
            <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium">
              Factor K
            </label>
            <select
              value={factorK}
              onChange={(e) => setLinkParams({ factorK: parseFloat(e.target.value) })}
              className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
            >
              <option value="0.667">0.667 (Sub-refractivo)</option>
              <option value="1">1.000 (Tierra plana)</option>
              <option value="1.333">1.333 (Estándar 4/3)</option>
              <option value="2">2.000 (Super-refractivo)</option>
            </select>
          </div>

          {/* 6. Umbral Fade Margin ITU-R 99.99% (28-30 dB) */}
          <div>
            <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-1 font-medium">
              Meta Fade Margin 99.99%
            </label>
            <select
              value={minFadeMarginDb}
              onChange={(e) => setEquipment({ minMargin: parseFloat(e.target.value) })}
              className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-emerald-700 dark:text-emerald-300 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
            >
              <option value="28">28.0 dB (Estándar ITU-R 99.99%)</option>
              <option value="29">29.0 dB (Alta exigencia)</option>
              <option value="30">30.0 dB (Misión crítica 99.99%)</option>
            </select>
          </div>
        </div>

        {/* Métricas Calculadas Automáticamente */}
        {budget && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              <div className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs">
                <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">
                  FSPL
                </span>
                <strong className="text-xs font-mono text-gray-900 dark:text-slate-100 font-bold">
                  {budget.fspl_db.toFixed(1)} dB
                </strong>
              </div>
              <div className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs">
                <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">
                  {isPmp ? 'EIRP AP' : 'EIRP A'}
                </span>
                <strong className="text-xs font-mono text-blue-700 dark:text-sky-400 font-bold">
                  {budget.eirp_a_dbm.toFixed(1)} dBm
                </strong>
              </div>
              <div className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs">
                <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">
                  RX Estimado
                </span>
                <strong
                  className={`text-xs font-mono font-bold ${
                    budget.nivel_rx_dbm >= -62
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : budget.nivel_rx_dbm >= -72
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {budget.nivel_rx_dbm.toFixed(1)} dBm
                </strong>
              </div>
              <div
                className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-emerald-900/50 shadow-2xs"
                title="Sensibilidad umbral provista automáticamente por la matriz rx_sensitivity_dbm del radio en la BD"
              >
                <span className="text-[10px] text-gray-600 dark:text-slate-400 flex items-center justify-center gap-1 font-medium">
                  <span>Sens. RX</span>
                  <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
                </span>
                <strong className="text-xs font-mono text-emerald-700 dark:text-emerald-400 font-bold">
                  {budget.sensibilidad_rx_dbm.toFixed(0)} dBm
                </strong>
              </div>
              <div
                className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs"
                title={`Fade Margin = RX (${budget.nivel_rx_dbm} dBm) - Sensibilidad RX (${budget.sensibilidad_rx_dbm} dBm). Mínimo requerido: ${reqMargin} dB`}
              >
                <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">
                  Fade Margin
                </span>
                <strong
                  className={`text-xs font-mono font-bold ${
                    budget.fade_margin_db >= reqMargin
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : budget.fade_margin_db >= 20
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {budget.fade_margin_db.toFixed(1)} dB
                </strong>
              </div>
              <div
                className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-sky-900/60 shadow-2xs"
                title="Capacidad útil neta asignada automáticamente cruzando RX con la matriz MCS del radio"
              >
                <span className="text-[10px] text-blue-700 dark:text-sky-400 flex items-center justify-center gap-1 font-medium">
                  <span>Throughput Auto</span>
                  <Lock className="w-2.5 h-2.5 text-blue-600 dark:text-sky-400" />
                </span>
                <strong className="text-xs font-mono text-blue-700 dark:text-sky-300 font-bold">
                  {budget.capacidad_util_mbps.toFixed(0)} Mbps
                </strong>
              </div>
            </div>

            {/* Panel de Salida Automática de Modulación (MCS) y Modelo ITU-R P0 */}
            <div className="bg-gray-50 dark:bg-slate-950 p-3 rounded-xl border border-gray-200 dark:border-slate-800 flex flex-col gap-2 shadow-sm">
              <div className="flex flex-wrap justify-between items-center gap-2 text-[11px]">
                <span className="text-gray-800 dark:text-slate-300 flex items-center gap-1.5 font-medium">
                  <Wifi className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                  <span>Modulación Auto:</span>
                  <strong className="text-emerald-800 dark:text-emerald-200 font-mono bg-emerald-100 dark:bg-emerald-900/40 border border-transparent px-2 py-0.5 rounded-md font-bold">
                    {budget.modo_mcs_alcanzable}
                  </strong>
                  <span className="text-gray-500 dark:text-slate-400 font-normal">
                    ({budget.capacidad_util_mbps.toFixed(1)} Mbps netos)
                  </span>
                </span>
                <span className="font-mono text-[11px] text-gray-600 dark:text-slate-400 flex items-center gap-2">
                  <span title="Fórmula ITU-R: P0 = K_geo * d^3 * f * 10^(-A/10)">
                    P₀:{' '}
                    <strong className="text-amber-800 dark:text-amber-300 font-semibold">
                      {budget.probabilidad_desvanecimiento_p0.toExponential(2)}
                    </strong>
                  </span>
                  <span className="text-gray-300 dark:text-slate-700">&bull;</span>
                  <span>
                    Disp. ITU-R:{' '}
                    <strong
                      className={
                        budget.cumple_99_99
                          ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                          : 'text-rose-700 dark:text-rose-400 font-bold'
                      }
                    >
                      {budget.disponibilidad_estimada_pct.toFixed(4)}%
                    </strong>
                  </span>
                </span>
              </div>
              <div className="w-full bg-gray-200 dark:bg-slate-800 rounded-full h-2 overflow-hidden flex">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${
                    budget.cumple_99_99
                      ? 'bg-emerald-600 dark:bg-gradient-to-r dark:from-emerald-500 dark:to-sky-400'
                      : 'bg-rose-600 dark:bg-gradient-to-r dark:from-rose-500 dark:to-amber-400'
                  }`}
                  style={{ width: `${signalBarPercent}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-gray-500 dark:text-slate-400 font-mono">
                <span>
                  Meta Fade Margin: &ge; {reqMargin.toFixed(1)} dB (Actual:{' '}
                  {budget.fade_margin_db.toFixed(1)} dB)
                </span>
                <span>
                  Outage anual: {budget.tiempo_fuera_servicio_min_anual.toFixed(2)} min/año (Máx
                  99.99%: 52.56 min)
                </span>
              </div>
            </div>

            {/* Alerta de Viabilidad Estricta 99.99% */}
            <div
              className={`p-3 rounded-xl border flex items-center gap-3 transition-colors ${
                budget.cumple_99_99
                  ? 'bg-emerald-50 dark:bg-emerald-900/20 border-transparent shadow-sm'
                  : 'bg-red-50 dark:bg-red-900/20 border-transparent shadow-sm'
              }`}
            >
              {budget.cumple_99_99 ? (
                <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0" />
              )}
              <div className="text-xs">
                <h4
                  className={`font-bold text-[11px] ${
                    budget.cumple_99_99
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {budget.cumple_99_99
                    ? `GARANTIZA DISPONIBILIDAD ESTRICTA >= 99.99% ANUAL (FADE MARGIN >= ${reqMargin} dB)`
                    : `NO CUMPLE ESTÁNDAR PROFESIONAL 99.99% ITU-R (REQUIERE >= ${reqMargin} dB)`}
                </h4>
                <p className="text-gray-600 dark:text-slate-400 text-[10px] leading-relaxed mt-0.5">
                  {budget.evaluacion_viabilidad}
                </p>
              </div>
            </div>

            {/* Rendimiento Consolidado de la Cadena Multi-Salto (Solo en modo PTP_MULTIHOP) */}
            {!isPmp && sites.length > 2 && chainBudget && (
              <div className="bg-slate-50 dark:bg-slate-950/90 border border-slate-200 dark:border-sky-900/60 rounded-xl p-3 flex flex-col gap-2 shadow-sm">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-sky-300">
                    <span>
                      ⛓️ Rendimiento Extremo a Extremo de la Cadena ({sites.length - 1} Saltos)
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-bold font-mono px-2 py-0.5 rounded border border-transparent ${
                      chainBudget.cumple_99_99_global
                        ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200'
                        : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    {chainBudget.cumple_99_99_global ? '✓ 99.99% E2E OK' : '⚠ Degradado E2E'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="bg-white dark:bg-slate-900/80 p-2 rounded border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">
                      Disp. Compuesta
                    </span>
                    <strong className="text-emerald-700 dark:text-emerald-400 font-mono font-bold">
                      {chainBudget.disponibilidad_acumulada_pct.toFixed(4)}%
                    </strong>
                  </div>
                  <div className="bg-white dark:bg-slate-900/80 p-2 rounded border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">
                      Cuello de Botella
                    </span>
                    <strong className="text-blue-700 dark:text-sky-400 font-mono font-bold">
                      {chainBudget.capacidad_cuello_botella_mbps} Mbps
                    </strong>
                  </div>
                  <div className="bg-white dark:bg-slate-900/80 p-2 rounded border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">
                      Outage E2E Total
                    </span>
                    <strong className="text-amber-700 dark:text-amber-400 font-mono font-bold">
                      {chainBudget.tiempo_fuera_servicio_total_min_anual.toFixed(1)} min/año
                    </strong>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 italic">
                  {chainBudget.evaluacion_global}
                </p>
              </div>
            )}

            {/* Tabla Resumen Simultánea del Sector Multipunto (Solo en modo PMP) */}
            {isPmp && pmpResults && pmpResults.results.length > 0 && (
              <div className="bg-slate-50 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-2.5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-sky-300">
                    <Network className="w-3.5 h-3.5" />
                    <span>
                      Resumen Simultáneo del Sector Multipunto ({pmpResults.total_cpes} CPEs)
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-bold font-mono px-2 py-0.5 rounded ${
                      pmpResults.cpes_cumplen_99_99 === pmpResults.total_cpes &&
                      pmpResults.cpes_despejados_los === pmpResults.total_cpes
                        ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200'
                        : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    {pmpResults.cpes_despejados_los}/{pmpResults.total_cpes} LOS •{' '}
                    {pmpResults.cpes_cumplen_99_99}/{pmpResults.total_cpes} 99.99% ITU-R
                  </span>
                </div>

                <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-950 text-[10px] text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-1.5 px-2.5">Suscriptor CPE</th>
                        <th className="py-1.5 px-2 text-right">Dist.</th>
                        <th className="py-1.5 px-2 text-right">Azimut</th>
                        <th className="py-1.5 px-2">LOS</th>
                        <th className="py-1.5 px-2 text-right">RX</th>
                        <th className="py-1.5 px-2 text-right">Fade</th>
                        <th className="py-1.5 px-2.5 text-right">ITU-R</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70 font-mono">
                      {pmpResults.results.map((item) => {
                        const isSelected = item.cpe_id === activeCpeId;
                        return (
                          <tr
                            key={item.cpe_id}
                            onClick={() => setActiveCpeId(item.cpe_id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-blue-50/80 dark:bg-sky-950/40 font-semibold'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="py-1.5 px-2.5 font-sans text-slate-900 dark:text-slate-100">
                              {item.cpe_name}
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-700 dark:text-slate-300">
                              {item.distancia_km.toFixed(2)} km
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-600 dark:text-slate-400">
                              {item.azimut_ap_cpe_deg.toFixed(1)}°
                            </td>
                            <td className="py-1.5 px-2 font-sans">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                  item.estado_los === 'DESPEJADO'
                                    ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200'
                                    : item.estado_los === 'ADVERTENCIA_FRESNEL'
                                    ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200'
                                    : 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200'
                                }`}
                              >
                                {item.estado_los === 'DESPEJADO'
                                  ? 'OK'
                                  : item.estado_los === 'ADVERTENCIA_FRESNEL'
                                  ? 'FRESNEL'
                                  : 'OBSTR.'}
                              </span>
                            </td>
                            <td className="py-1.5 px-2 text-right text-blue-700 dark:text-sky-400">
                              {item.nivel_rx_dbm.toFixed(1)}
                            </td>
                            <td
                              className={`py-1.5 px-2 text-right ${
                                item.fade_margin_db >= item.margen_requerido_99_99_db
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {item.fade_margin_db.toFixed(1)} dB
                            </td>
                            <td
                              className={`py-1.5 px-2.5 text-right font-bold ${
                                item.cumple_99_99
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {item.disponibilidad_itu_pct.toFixed(3)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <p className="text-[10px] text-slate-500 dark:text-slate-400 italic">
                  {pmpResults.evaluacion_sector}
                </p>
              </div>
            )}
          </div>
        )}

        {budgetError && (
          <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded text-rose-700 dark:text-rose-300 text-xs">
            {budgetError}
          </div>
        )}
      </div>

      {/* MODAL DE MATRIZ DE MODULACIÓN AUTOMÁTICA Y DISPONIBILIDAD ITU-R */}
      {showMcsModal && (
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/60 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowMcsModal(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-5xl w-full max-h-[85vh] flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Encabezado del modal */}
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5 flex-wrap">
                <Activity className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  📊 Matriz Automática MCS vs. Throughput Real y Multitrayecto ITU-R
                </h3>
                <span className="text-xs font-mono bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-100 px-2 py-0.5 rounded font-semibold border border-transparent">
                  {radioA?.fabricante} {radioA?.modelo} @ {channelMhz} MHz
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowMcsModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 cursor-pointer transition-colors"
                title="Cerrar ventana"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Contenido scrolleable del modal */}
            <div className="p-4 sm:p-5 overflow-y-auto flex flex-col gap-4 bg-slate-100/50 dark:bg-slate-900">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 block font-medium">
                    Nivel RX Estimado
                  </span>
                  <strong className="text-base font-mono text-blue-700 dark:text-sky-400 font-bold">
                    {(budget?.nivel_rx_dbm ?? 0).toFixed(1)} dBm
                  </strong>
                </div>
                <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 block font-medium">
                    Modulación Alcanzable
                  </span>
                  <strong className="text-base font-mono text-emerald-700 dark:text-emerald-400 font-bold">
                    {budget?.modo_mcs_alcanzable ?? 'N/A'}
                  </strong>
                </div>
                <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 block font-medium">
                    Capacidad Útil Neta
                  </span>
                  <strong className="text-base font-mono text-slate-900 dark:text-slate-100 font-bold">
                    {(budget?.capacidad_util_mbps ?? 0).toFixed(1)} Mbps
                  </strong>
                </div>
                <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 block font-medium">
                    Disponibilidad Enlace (P₀)
                  </span>
                  <strong className="text-base font-mono text-emerald-700 dark:text-emerald-400 font-bold">
                    {(budget?.disponibilidad_estimada_pct ?? 0).toFixed(4)}%
                  </strong>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-900/90 text-[11px] text-slate-700 dark:text-slate-300 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">MCS / Modo</th>
                      <th className="py-2.5 px-2">Modulación</th>
                      <th className="py-2.5 px-2 text-right">Umbral RX (dBm)</th>
                      <th className="py-2.5 px-2 text-right">RX Actual (dBm)</th>
                      <th className="py-2.5 px-2 text-right">Fade Margin (dB)</th>
                      <th className="py-2.5 px-2 text-right">Disponibilidad ITU-R (%)</th>
                      <th className="py-2.5 px-2 text-right">Capacidad Neta (Mbps)</th>
                      <th className="py-2.5 px-3">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono text-slate-700 dark:text-slate-200">
                    {mcsRows.map((r) => {
                      const isActive = r.modo === budget?.modo_mcs_alcanzable;
                      return (
                        <tr
                          key={r.modo}
                          className={
                            r.alcanzable
                              ? isActive
                                ? 'bg-blue-50/70 dark:bg-sky-950/40 font-semibold'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors'
                              : 'opacity-40 bg-slate-100/50 dark:bg-slate-950/40 text-slate-400 dark:text-slate-500'
                          }
                        >
                          <td className="py-2 px-3 font-bold text-slate-900 dark:text-slate-100">
                            {r.modo}
                            {isActive && (
                              <span className="ml-2 text-[9px] bg-blue-600 dark:bg-sky-600 text-white px-1.5 py-0.5 rounded font-sans font-bold shadow-sm">
                                ACTIVO
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-slate-800 dark:text-slate-300 font-sans">
                            {r.modulacion}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-600 dark:text-slate-400">
                            {r.umbral_rx_dbm.toFixed(1)}
                          </td>
                          <td className="py-2 px-2 text-right text-blue-700 dark:text-sky-400 font-semibold">
                            {(budget?.nivel_rx_dbm ?? 0).toFixed(1)}
                          </td>
                          <td
                            className={`py-2 px-2 text-right font-bold ${
                              r.fade_margin_db >= 28
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : r.fade_margin_db >= 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {r.fade_margin_db.toFixed(1)}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-300">
                            {r.disponibilidad_pct.toFixed(4)}%
                          </td>
                          <td className="py-2 px-2 text-right font-bold text-amber-800 dark:text-amber-300">
                            {r.capacidad_neta_mbps.toFixed(1)}
                          </td>
                          <td className="py-2 px-3">
                            {r.alcanzable ? (
                              <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border border-transparent px-2 py-0.5 rounded font-sans font-semibold inline-block">
                                ALCANZABLE
                              </span>
                            ) : (
                              <span className="text-[10px] bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200 border border-transparent px-2 py-0.5 rounded font-sans font-semibold inline-block">
                                RX BAJO UMBRAL
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
