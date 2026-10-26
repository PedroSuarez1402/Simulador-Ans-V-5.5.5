import React, { useMemo, useState } from 'react';
import {
  useLinkStore,
  getRadioChannelOptions,
} from '../store/useLinkStore';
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
} from 'lucide-react';

export const EquipmentPanel: React.FC = () => {
  const {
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
    rxSensitivityDbm,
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
  } = useLinkStore();

  const [showMcsModal, setShowMcsModal] = useState(false);

  const radioA = radios.find((r) => r.id === selectedRadioAId);
  const radioB = radios.find((r) => r.id === selectedRadioBId);
  const antennaA = antennas.find((a) => a.id === selectedAntennaAId);
  const antennaB = antennas.find((a) => a.id === selectedAntennaBId);

  const channelOptions = useMemo(() => getRadioChannelOptions(radioA), [radioA]);
  const loFreq = radioA?.frec_min_ghz ?? 4.9;
  const hiFreq = Math.max(loFreq + 0.1, radioA?.frec_max_ghz ?? 7.125);

  const gainA = antennaA ? antennaA.ganancia_dbi : (radioA?.ganancia_integrada_dbi ?? 0);
  const gainB = antennaB ? antennaB.ganancia_dbi : (radioB?.ganancia_integrada_dbi ?? 0);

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
    <div className="w-full bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-xl flex flex-col gap-3.5 justify-between">
      <div className="flex flex-col gap-3.5">
        {/* Encabezado */}
        <div className="flex flex-wrap items-center justify-between pb-2 border-b border-slate-800 gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              <h3 className="font-bold text-slate-100 text-xs tracking-wider uppercase">
                📡 Equipo de Radio y Presupuesto RF
              </h3>
            </div>
            {sites.length > 2 && (
              <span className="text-[10px] font-bold text-sky-400 bg-sky-950 px-2 py-0.5 rounded border border-sky-800">
                Salto {activeHopIndex + 1}: {siteA.name} ➔ {siteB.name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer bg-slate-800 px-2.5 py-1 rounded border border-slate-700 hover:border-slate-600 transition-colors">
              <input
                type="checkbox"
                checked={symmetricEquipment}
                onChange={(e) => setEquipment({ symmetric: e.target.checked })}
                className="rounded border-slate-700 text-sky-500 focus:ring-sky-500"
              />
              <span className="text-[11px]">Simétrico (A = B)</span>
            </label>

            <button
              type="button"
              onClick={() => setShowMcsModal(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-sky-950/80 hover:bg-sky-900 text-sky-300 border border-sky-800 rounded text-[11px] font-semibold cursor-pointer transition-colors"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Matriz MCS ({mcsRows.length})</span>
            </button>
          </div>
        </div>

        {/* Selectores de Radio A/B y Antena A/B */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* EQUIPO SITIO A */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-sky-400 flex items-center gap-1">
                <RadioIcon className="w-3.5 h-3.5" /> Sitio A
              </span>
              <span className="text-[11px] font-mono text-emerald-400">
                Ganancia: {gainA.toFixed(1)} dBi
              </span>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Radio A</label>
              <select
                value={selectedRadioAId ?? ''}
                onChange={(e) => setEquipment({ radioAId: Number(e.target.value) })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {radios.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fabricante} {r.modelo}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Antena A</label>
              <select
                value={selectedAntennaAId ?? ''}
                onChange={(e) => setEquipment({ antennaAId: Number(e.target.value) })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {antennas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fabricante} {a.modelo} — {a.ganancia_dbi} dBi
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* EQUIPO SITIO B */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-red-400 flex items-center gap-1">
                <RadioIcon className="w-3.5 h-3.5" /> Sitio B
              </span>
              <span className="text-[11px] font-mono text-emerald-400">
                Ganancia: {gainB.toFixed(1)} dBi
              </span>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Radio B</label>
              <select
                disabled={symmetricEquipment}
                value={selectedRadioBId ?? ''}
                onChange={(e) => setEquipment({ radioBId: Number(e.target.value) })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 focus:border-red-500 focus:outline-none disabled:opacity-50"
              >
                {radios.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fabricante} {r.modelo}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Antena B</label>
              <select
                disabled={symmetricEquipment}
                value={selectedAntennaBId ?? ''}
                onChange={(e) => setEquipment({ antennaBId: Number(e.target.value) })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 focus:border-red-500 focus:outline-none disabled:opacity-50"
              >
                {antennas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fabricante} {a.modelo} — {a.ganancia_dbi} dBi
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* CONTROLES DE CONFIGURACIÓN DEL RADIO */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-950/70 p-3 rounded-xl border border-slate-800 text-xs">
          {/* 1. Frecuencia (GHz) */}
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">
              Frecuencia (GHz){' '}
              <span className="text-slate-500 font-mono">
                [{loFreq}-{hiFreq}]
              </span>
            </label>
            <div className="flex items-center bg-slate-900 border border-slate-700 rounded-lg overflow-hidden focus-within:border-sky-500">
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
                className="w-full bg-transparent px-2 py-1 text-xs text-slate-100 font-mono focus:outline-none"
              />
              <button
                type="button"
                onClick={() => stepFreq(-0.01)}
                className="px-1.5 py-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => stepFreq(0.01)}
                className="px-1.5 py-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* 2. Potencia TX (dBm) */}
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Potencia TX (dBm)</label>
            <div className="flex items-center bg-slate-900 border border-slate-700 rounded-lg overflow-hidden focus-within:border-sky-500">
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
                className="w-full bg-transparent px-2 py-1 text-xs text-slate-100 font-mono focus:outline-none"
              />
              <button
                type="button"
                onClick={() => stepTxPower(-0.5)}
                className="px-1.5 py-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => stepTxPower(0.5)}
                className="px-1.5 py-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* 3. Ancho de canal (MHz) */}
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Ancho de canal (MHz)</label>
            <select
              value={channelMhz}
              onChange={(e) => setEquipment({ channelMhz: Number(e.target.value) })}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100 font-mono focus:border-sky-500 focus:outline-none"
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
            <label className="text-[10px] text-slate-400 block mb-1">
              Pérdidas adicionales (dB)
            </label>
            <div className="flex items-center bg-slate-900 border border-slate-700 rounded-lg overflow-hidden focus-within:border-sky-500">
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
                className="w-full bg-transparent px-2 py-1 text-xs text-slate-100 font-mono focus:outline-none"
              />
              <button
                type="button"
                onClick={() => stepLosses(-0.5)}
                className="px-1.5 py-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => stepLosses(0.5)}
                className="px-1.5 py-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* 5. Factor K (Refracción Atmosférica) */}
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Factor K</label>
            <select
              value={factorK}
              onChange={(e) => setLinkParams({ factorK: parseFloat(e.target.value) })}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100 font-mono focus:border-sky-500 focus:outline-none"
            >
              <option value="0.667">0.667 (Sub-refractivo)</option>
              <option value="1">1.000 (Tierra plana)</option>
              <option value="1.333">1.333 (Estándar 4/3)</option>
              <option value="2">2.000 (Super-refractivo)</option>
            </select>
          </div>

          {/* 6. Umbral Fade Margin ITU-R 99.99% (28-30 dB) */}
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">
              Meta Fade Margin 99.99%
            </label>
            <select
              value={minFadeMarginDb}
              onChange={(e) => setEquipment({ minMargin: parseFloat(e.target.value) })}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-emerald-300 font-mono focus:border-sky-500 focus:outline-none"
            >
              <option value="28">28.0 dB (Estándar ITU-R 99.99%)</option>
              <option value="29">29.0 dB (Alta exigencia)</option>
              <option value="30">30.0 dB (Misión crítica 99.99%)</option>
            </select>
          </div>
        </div>

        {/* Métricas Calculadas Automáticamente (Presupuesto RF + MCS Automático + Multitrayecto ITU-R) */}
        {budget && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-400 block">FSPL</span>
                <strong className="text-xs font-mono text-slate-100">
                  {budget.fspl_db.toFixed(1)} dB
                </strong>
              </div>
              <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-400 block">EIRP A</span>
                <strong className="text-xs font-mono text-sky-400">
                  {budget.eirp_a_dbm.toFixed(1)} dBm
                </strong>
              </div>
              <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-400 block">RX Estimado</span>
                <strong
                  className={`text-xs font-mono ${
                    budget.nivel_rx_dbm >= -62
                      ? 'text-emerald-400'
                      : budget.nivel_rx_dbm >= -72
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {budget.nivel_rx_dbm.toFixed(1)} dBm
                </strong>
              </div>
              <div
                className="bg-slate-950 p-2 rounded-lg border border-emerald-900/50"
                title="Sensibilidad umbral provista automáticamente por la matriz rx_sensitivity_dbm del radio en la BD"
              >
                <span className="text-[10px] text-slate-400 flex items-center justify-center gap-1">
                  <span>Sens. RX</span>
                  <Lock className="w-2.5 h-2.5 text-emerald-400" />
                </span>
                <strong className="text-xs font-mono text-emerald-400">
                  {budget.sensibilidad_rx_dbm.toFixed(0)} dBm
                </strong>
              </div>
              <div
                className="bg-slate-950 p-2 rounded-lg border border-slate-800"
                title={`Fade Margin = RX (${budget.nivel_rx_dbm} dBm) - Sensibilidad RX (${budget.sensibilidad_rx_dbm} dBm). Mínimo requerido: ${reqMargin} dB`}
              >
                <span className="text-[10px] text-slate-400 block">Fade Margin</span>
                <strong
                  className={`text-xs font-mono ${
                    budget.fade_margin_db >= reqMargin
                      ? 'text-emerald-400'
                      : budget.fade_margin_db >= 20
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {budget.fade_margin_db.toFixed(1)} dB
                </strong>
              </div>
              <div
                className="bg-slate-950 p-2 rounded-lg border border-sky-900/60"
                title="Capacidad útil neta asignada automáticamente cruzando RX con la matriz MCS del radio"
              >
                <span className="text-[10px] text-sky-400 flex items-center justify-center gap-1">
                  <span>Throughput Auto</span>
                  <Lock className="w-2.5 h-2.5 text-sky-400" />
                </span>
                <strong className="text-xs font-mono text-sky-300">
                  {budget.capacidad_util_mbps.toFixed(0)} Mbps
                </strong>
              </div>
            </div>

            {/* Panel de Salida Automática de Modulación (MCS) y Modelo ITU-R P0 */}
            <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800 flex flex-col gap-1.5">
              <div className="flex flex-wrap justify-between items-center gap-2 text-[11px]">
                <span className="text-slate-300 flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5 text-sky-400" />
                  <span>Modulación Auto:</span>
                  <strong className="text-emerald-300 font-mono bg-emerald-950/60 border border-emerald-800/70 px-1.5 py-0.5 rounded">
                    {budget.modo_mcs_alcanzable}
                  </strong>
                  <span className="text-slate-400">
                    ({budget.capacidad_util_mbps.toFixed(1)} Mbps netos)
                  </span>
                </span>
                <span className="font-mono text-[11px] text-slate-300 flex items-center gap-2">
                  <span title="Fórmula ITU-R: P0 = K_geo * d^3 * f * 10^(-A/10)">
                    P₀: <strong className="text-amber-300">{budget.probabilidad_desvanecimiento_p0.toExponential(2)}</strong>
                  </span>
                  <span>&bull;</span>
                  <span>
                    Disp. ITU-R:{' '}
                    <strong className={budget.cumple_99_99 ? 'text-emerald-400' : 'text-rose-400'}>
                      {budget.disponibilidad_estimada_pct.toFixed(4)}%
                    </strong>
                  </span>
                </span>
              </div>
              <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden flex">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${
                    budget.cumple_99_99
                      ? 'bg-gradient-to-r from-emerald-500 to-sky-400'
                      : 'bg-gradient-to-r from-rose-500 to-amber-400'
                  }`}
                  style={{ width: `${signalBarPercent}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>
                  Meta Fade Margin: &ge; {reqMargin.toFixed(1)} dB (Actual: {budget.fade_margin_db.toFixed(1)} dB)
                </span>
                <span>
                  Outage anual: {budget.tiempo_fuera_servicio_min_anual.toFixed(2)} min/año (Máx 99.99%: 52.56 min)
                </span>
              </div>
            </div>

            {/* Badge de Viabilidad Estricta 99.99% */}
            <div
              className={`p-2.5 rounded-xl border flex items-center gap-2.5 ${
                budget.cumple_99_99
                  ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
                  : 'bg-rose-950/40 border-rose-700/60 text-rose-200'
              }`}
            >
              {budget.cumple_99_99 ? (
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
              )}
              <div className="text-xs">
                <h4 className="font-bold text-[11px]">
                  {budget.cumple_99_99
                    ? `GARANTIZA DISPONIBILIDAD ESTRICTA >= 99.99% ANUAL (FADE MARGIN >= ${reqMargin} dB)`
                    : `NO CUMPLE ESTÁNDAR PROFESIONAL 99.99% ITU-R (REQUIERE >= ${reqMargin} dB)`}
                </h4>
                <p className="opacity-85 text-[10px] leading-relaxed">{budget.evaluacion_viabilidad}</p>
              </div>
            </div>

            {/* Rendimiento Consolidado de la Cadena Multi-Salto */}
            {sites.length > 2 && chainBudget && (
              <div className="bg-slate-950/90 border border-sky-900/60 rounded-xl p-3 flex flex-col gap-2 shadow-inner">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
                    <span>⛓️ Rendimiento Extremo a Extremo de la Cadena ({sites.length - 1} Saltos)</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold font-mono px-2 py-0.5 rounded border ${
                      chainBudget.cumple_99_99_global
                        ? 'bg-emerald-950 text-emerald-400 border-emerald-700'
                        : 'bg-amber-950 text-amber-400 border-amber-700'
                    }`}
                  >
                    {chainBudget.cumple_99_99_global ? '✓ 99.99% E2E OK' : '⚠ Degradado E2E'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">Disp. Compuesta</span>
                    <strong className="text-emerald-400 font-mono">
                      {chainBudget.disponibilidad_acumulada_pct.toFixed(4)}%
                    </strong>
                  </div>
                  <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">Cuello de Botella</span>
                    <strong className="text-sky-400 font-mono">
                      {chainBudget.capacidad_cuello_botella_mbps} Mbps
                    </strong>
                  </div>
                  <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">Outage E2E Total</span>
                    <strong className="text-amber-400 font-mono">
                      {chainBudget.tiempo_fuera_servicio_total_min_anual.toFixed(1)} min/año
                    </strong>
                  </div>
                </div>
                <p className="text-[10px] text-slate-400 italic">
                  {chainBudget.evaluacion_global}
                </p>
              </div>
            )}
          </div>
        )}

        {budgetError && (
          <div className="p-2.5 bg-rose-950/50 border border-rose-800 rounded text-rose-300 text-xs">
            {budgetError}
          </div>
        )}
      </div>

      {/* MODAL DE MATRIZ DE MODULACIÓN AUTOMÁTICA Y DISPONIBILIDAD ITU-R */}
      {showMcsModal && (
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowMcsModal(false)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-5xl w-full max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Activity className="w-4 h-4 text-sky-400" />
                <h3 className="font-bold text-slate-100 text-sm">
                  📊 Matriz Automática MCS vs. Throughput Real y Multitrayecto ITU-R
                </h3>
                <span className="text-xs font-mono bg-sky-950 text-sky-300 border border-sky-800 px-2 py-0.5 rounded">
                  {radioA?.fabricante} {radioA?.modelo} @ {channelMhz} MHz
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowMcsModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex flex-col gap-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <span className="text-[11px] text-slate-400 block">Nivel RX Estimado</span>
                  <strong className="text-base font-mono text-sky-400">
                    {(budget?.nivel_rx_dbm ?? 0).toFixed(1)} dBm
                  </strong>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <span className="text-[11px] text-slate-400 block">Modulación Alcanzable</span>
                  <strong className="text-base font-mono text-emerald-400">
                    {budget?.modo_mcs_alcanzable ?? 'N/A'}
                  </strong>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <span className="text-[11px] text-slate-400 block">Capacidad Útil Neta</span>
                  <strong className="text-base font-mono text-slate-100">
                    {(budget?.capacidad_util_mbps ?? 0).toFixed(1)} Mbps
                  </strong>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <span className="text-[11px] text-slate-400 block">Disponibilidad Enlace (P₀)</span>
                  <strong className="text-base font-mono text-emerald-400">
                    {(budget?.disponibilidad_estimada_pct ?? 0).toFixed(4)}%
                  </strong>
                </div>
              </div>

              <div className="border border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs text-slate-200 border-collapse">
                  <thead className="bg-slate-950 text-[11px] text-slate-400 uppercase border-b border-slate-800">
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
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {mcsRows.map((r) => (
                      <tr
                        key={r.modo}
                        className={
                          r.alcanzable
                            ? r.modo === budget?.modo_mcs_alcanzable
                              ? 'bg-sky-950/40 hover:bg-sky-900/40'
                              : 'hover:bg-slate-800/50'
                            : 'opacity-45 bg-slate-950/40'
                        }
                      >
                        <td className="py-2 px-3 font-bold text-slate-100">
                          {r.modo}
                          {r.modo === budget?.modo_mcs_alcanzable && (
                            <span className="ml-2 text-[9px] bg-sky-600 text-white px-1.5 py-0.5 rounded font-sans">
                              ACTIVO
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-slate-300">{r.modulacion}</td>
                        <td className="py-2 px-2 text-right text-slate-300">
                          {r.umbral_rx_dbm.toFixed(1)}
                        </td>
                        <td className="py-2 px-2 text-right text-sky-400">
                          {(budget?.nivel_rx_dbm ?? 0).toFixed(1)}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-semibold ${
                            r.fade_margin_db >= 28
                              ? 'text-emerald-400'
                              : r.fade_margin_db >= 0
                              ? 'text-amber-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {r.fade_margin_db.toFixed(1)}
                        </td>
                        <td className="py-2 px-2 text-right text-slate-200">
                          {r.disponibilidad_pct.toFixed(4)}%
                        </td>
                        <td className="py-2 px-2 text-right font-bold text-amber-300">
                          {r.capacidad_neta_mbps.toFixed(1)}
                        </td>
                        <td className="py-2 px-3">
                          {r.alcanzable ? (
                            <span className="text-[10px] bg-emerald-950 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded font-sans font-semibold">
                              ALCANZABLE
                            </span>
                          ) : (
                            <span className="text-[10px] bg-rose-950 text-rose-300 border border-rose-800 px-2 py-0.5 rounded font-sans font-semibold">
                              RX BAJO UMBRAL
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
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

