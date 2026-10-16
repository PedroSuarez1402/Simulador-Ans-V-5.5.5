import React from 'react';
import { useLinkStore } from '../store/useLinkStore';
import {
  Radio as RadioIcon,
  Wifi,
  Zap,
  Sliders,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  TrendingUp,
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
    txPowerDbm,
    additionalLossesDb,
    rxSensitivityDbm,
    minFadeMarginDb,
    setEquipment,
    budget,
    loadingBudget,
    budgetError,
  } = useLinkStore();

  const radioA = radios.find((r) => r.id === selectedRadioAId);
  const radioB = radios.find((r) => r.id === selectedRadioBId);
  const antennaA = antennas.find((a) => a.id === selectedAntennaAId);
  const antennaB = antennas.find((a) => a.id === selectedAntennaBId);

  // Señal RX para medidor (-90 dBm a -30 dBm)
  const signalBarPercent = (() => {
    if (!budget) return 0;
    const rx = budget.nivel_rx_dbm;
    const pct = ((rx - -90) / (-30 - -90)) * 100;
    return Math.max(0, Math.min(100, pct));
  })();

  const handleRadioAChange = (id: number) => {
    const rad = radios.find((r) => r.id === id);
    setEquipment({
      radioAId: id,
      txPower: rad?.tx_power_dbm ?? txPowerDbm,
    });
  };

  return (
    <div className="w-full bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-xl flex flex-col gap-4">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between pb-2 border-b border-slate-800 gap-2">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-400" />
          <h3 className="font-bold text-slate-100 text-xs tracking-wider uppercase">
            Equipamiento y Balance de Potencia RF (99.99%)
          </h3>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer bg-slate-800 px-2.5 py-1 rounded border border-slate-700 hover:border-slate-600 transition-colors">
          <input
            type="checkbox"
            checked={symmetricEquipment}
            onChange={(e) => setEquipment({ symmetric: e.target.checked })}
            className="rounded border-slate-700 text-sky-500 focus:ring-sky-500"
          />
          <span className="text-[11px]">Enlace Simétrico (Sitio A = B)</span>
        </label>
      </div>

      {/* Selectores de Radio y Antena */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* EQUIPO SITIO A */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
              <RadioIcon className="w-3.5 h-3.5" /> Equipos Sitio A
            </span>
            {antennaA && (
              <span className="text-[11px] font-mono text-emerald-400">
                Ganancia: {(antennaA.ganancia_dbi + (radioA?.ganancia_integrada_dbi || 0)).toFixed(1)} dBi
              </span>
            )}
          </div>

          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Radio</label>
            <select
              value={selectedRadioAId ?? ''}
              onChange={(e) => handleRadioAChange(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              {radios.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fabricante} {r.modelo} ({r.frec_min_ghz || '?'}-{r.frec_max_ghz || '?'} GHz | {r.tx_power_dbm || '?'} dBm)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Antena</label>
            <select
              value={selectedAntennaAId ?? ''}
              onChange={(e) => setEquipment({ antennaAId: Number(e.target.value) })}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              {antennas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fabricante} {a.modelo} ({a.ganancia_dbi} dBi | {a.diametro_m ? `${a.diametro_m}m` : 'Flat'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* EQUIPO SITIO B */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-red-400 flex items-center gap-1.5">
              <RadioIcon className="w-3.5 h-3.5" /> Equipos Sitio B
            </span>
            {antennaB && (
              <span className="text-[11px] font-mono text-emerald-400">
                Ganancia: {(antennaB.ganancia_dbi + (radioB?.ganancia_integrada_dbi || 0)).toFixed(1)} dBi
              </span>
            )}
          </div>

          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Radio</label>
            <select
              disabled={symmetricEquipment}
              value={selectedRadioBId ?? ''}
              onChange={(e) => setEquipment({ radioBId: Number(e.target.value) })}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-200 focus:border-red-500 focus:outline-none disabled:opacity-50"
            >
              {radios.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fabricante} {r.modelo} ({r.frec_min_ghz || '?'}-{r.frec_max_ghz || '?'} GHz | {r.tx_power_dbm || '?'} dBm)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Antena</label>
            <select
              disabled={symmetricEquipment}
              value={selectedAntennaBId ?? ''}
              onChange={(e) => setEquipment({ antennaBId: Number(e.target.value) })}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-200 focus:border-red-500 focus:outline-none disabled:opacity-50"
            >
              {antennas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fabricante} {a.modelo} ({a.ganancia_dbi} dBi | {a.diametro_m ? `${a.diametro_m}m` : 'Flat'})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Sliders de Potencia y Pérdidas */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800 text-xs">
        <div>
          <div className="flex justify-between items-center mb-1">
            <span className="text-[11px] text-slate-400">Potencia TX</span>
            <span className="font-mono font-bold text-sky-400">{txPowerDbm} dBm</span>
          </div>
          <input
            type="range"
            min="0"
            max="33"
            step="1"
            value={txPowerDbm}
            onChange={(e) => setEquipment({ txPower: Number(e.target.value) })}
            className="w-full accent-sky-500 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between items-center mb-1">
            <span className="text-[11px] text-slate-400">Pérdidas Adic.</span>
            <span className="font-mono font-bold text-amber-400">{additionalLossesDb.toFixed(1)} dB</span>
          </div>
          <input
            type="range"
            min="0"
            max="8"
            step="0.5"
            value={additionalLossesDb}
            onChange={(e) => setEquipment({ losses: Number(e.target.value) })}
            className="w-full accent-amber-500 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between items-center mb-1">
            <span className="text-[11px] text-slate-400">Sensibilidad RX</span>
            <span className="font-mono font-bold text-slate-300">{rxSensitivityDbm} dBm</span>
          </div>
          <input
            type="range"
            min="-95"
            max="-60"
            step="1"
            value={rxSensitivityDbm}
            onChange={(e) => setEquipment({ sensitivity: Number(e.target.value) })}
            className="w-full accent-emerald-500 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between items-center mb-1">
            <span className="text-[11px] text-slate-400">Margen Mín 99.99%</span>
            <span className="font-mono font-bold text-purple-400">{minFadeMarginDb} dB</span>
          </div>
          <input
            type="range"
            min="5"
            max="30"
            step="1"
            value={minFadeMarginDb}
            onChange={(e) => setEquipment({ minMargin: Number(e.target.value) })}
            className="w-full accent-purple-500 cursor-pointer"
          />
        </div>
      </div>

      {/* Métricas Calculadas y Badge 99.99% */}
      {budget && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
              <span className="text-[10px] text-slate-400 block">FSPL</span>
              <strong className="text-sm font-mono text-slate-100">{budget.fspl_db.toFixed(1)} dB</strong>
            </div>
            <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
              <span className="text-[10px] text-slate-400 block">PIRE / EIRP</span>
              <strong className="text-sm font-mono text-sky-400">{budget.eirp_a_dbm.toFixed(1)} dBm</strong>
            </div>
            <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
              <span className="text-[10px] text-slate-400 block">Nivel RX (RSL)</span>
              <strong
                className={`text-sm font-mono ${
                  budget.nivel_rx_dbm >= -65
                    ? 'text-emerald-400'
                    : budget.nivel_rx_dbm >= -75
                    ? 'text-amber-400'
                    : 'text-rose-400'
                }`}
              >
                {budget.nivel_rx_dbm.toFixed(1)} dBm
              </strong>
            </div>
            <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
              <span className="text-[10px] text-slate-400 block">Fade Margin</span>
              <strong
                className={`text-sm font-mono ${
                  budget.fade_margin_db >= 15
                    ? 'text-emerald-400'
                    : budget.fade_margin_db >= 10
                    ? 'text-amber-400'
                    : 'text-rose-400'
                }`}
              >
                {budget.fade_margin_db.toFixed(1)} dB
              </strong>
            </div>
            <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
              <span className="text-[10px] text-slate-400 block">Disponibilidad</span>
              <strong className="text-sm font-mono text-emerald-400">
                {budget.disponibilidad_estimada_pct.toFixed(4)}%
              </strong>
            </div>
          </div>

          {/* Medidor visual de Señal RX */}
          <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800 flex flex-col gap-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400 flex items-center gap-1">
                <Wifi className="w-3 h-3 text-sky-400" /> Intensidad de Señal RX:
              </span>
              <span className="font-mono font-bold text-slate-200">
                {budget.nivel_rx_dbm.toFixed(1)} dBm
              </span>
            </div>
            <div className="w-full bg-slate-800 rounded-full h-2.5 overflow-hidden flex">
              <div
                className={`h-full transition-all duration-300 rounded-full ${
                  budget.cumple_99_99
                    ? 'bg-gradient-to-r from-emerald-500 to-sky-400'
                    : 'bg-gradient-to-r from-rose-500 to-amber-400'
                }`}
                style={{ width: `${signalBarPercent}%` }}
              />
            </div>
          </div>

          {/* Badge 99.99% */}
          <div
            className={`p-3 rounded-xl border flex items-center gap-3 ${
              budget.cumple_99_99
                ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
                : 'bg-rose-950/40 border-rose-700/60 text-rose-200'
            }`}
          >
            {budget.cumple_99_99 ? (
              <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
            ) : (
              <XCircle className="w-6 h-6 text-rose-400 shrink-0" />
            )}
            <div className="text-xs">
              <h4 className="font-bold">
                {budget.cumple_99_99
                  ? 'CUMPLE ESTÁNDAR DE DISPONIBILIDAD 99.99%'
                  : 'NO CUMPLE MARGEN REQUERIDO PARA 99.99%'}
              </h4>
              <p className="opacity-80 text-[11px]">{budget.evaluacion_viabilidad}</p>
            </div>
          </div>
        </div>
      )}

      {budgetError && (
        <div className="p-2.5 bg-rose-950/50 border border-rose-800 rounded text-rose-300 text-xs">
          {budgetError}
        </div>
      )}
    </div>
  );
};
