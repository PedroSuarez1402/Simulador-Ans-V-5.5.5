import React from 'react';
import { AlertTriangle, Lock, Network, RotateCcw, ShieldCheck, Wifi, XCircle } from 'lucide-react';
import { Badge, Button } from '../../../components/ui';
import { getDualFadeMargin, getRxViabilitySemaphore } from '../../../utils/rfUtils';
import {
  ChainRFBudgetResponse,
  PmpBudgetResponse,
  RFBudgetResponse,
  SiteConfig,
} from '../../../types';

interface EquipmentBudgetSummaryProps {
  isPmp: boolean;
  budget: RFBudgetResponse | null;
  budgetError: string | null;
  reqMargin: number;
  signalBarPercent: number;
  sites: SiteConfig[];
  chainBudget: ChainRFBudgetResponse | null;
  pmpResults: PmpBudgetResponse | null;
  activeCpeId: string;
  setActiveCpeId: (id: string) => void;
  selectedMcsMode?: string | null;
  onResetMcsAuto?: () => void;
}

// Resumen de métricas calculadas, disponibilidad ITU-R, cadena E2E y sector PMP
export const EquipmentBudgetSummary: React.FC<EquipmentBudgetSummaryProps> = ({
  isPmp,
  budget,
  budgetError,
  reqMargin,
  signalBarPercent,
  sites,
  chainBudget,
  pmpResults,
  activeCpeId,
  setActiveCpeId,
  selectedMcsMode = null,
  onResetMcsAuto,
}) => {
  const dualFm = budget ? getDualFadeMargin(budget) : null;
  const rxSemaphore = budget ? getRxViabilitySemaphore(budget.nivel_rx_dbm) : null;
  const deltaLabel = dualFm ? dualFm.lossesDelta.toFixed(1).replace(/\.0$/, '') : '0';
  const noiseFigureDb = budget?.figura_ruido_db ?? 5.0;
  const noiseFloorDbm = budget
    ? (budget.ruido_piso_dbm ??
      -174 + 10 * Math.log10(Math.max(1, budget.ancho_canal_mhz) * 1_000_000) + noiseFigureDb)
    : -89.97;
  const snrDb = budget ? budget.nivel_rx_dbm - noiseFloorDbm : 0;

  return (
    <>
      {budget && dualFm && rxSemaphore && (
        <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-center">
            <div
              className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs"
              title={`Pérdidas de Espacio Libre (ITU-R P.525):\nFSPL = 92.45 + 20·log10(d_km) + 20·log10(f_GHz)\nPara d = ${budget.distancia_km.toFixed(2)} km y f = ${budget.frecuencia_ghz.toFixed(2)} GHz ➔ ${budget.fspl_db.toFixed(1)} dB`}
            >
              <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">
                FSPL
              </span>
              <strong className="text-xs font-mono text-gray-900 dark:text-slate-100 font-bold">
                {budget.fspl_db.toFixed(1)} dB
              </strong>
            </div>

            <div
              className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs"
              title={`Potencia Isotrópica Radiada Equivalente (${isPmp ? 'AP' : 'Sitio A'}):\nEIRP = Potencia TX + Ganancia Antena TX\nEIRP = ${budget.eirp_a_dbm.toFixed(1)} dBm`}
            >
              <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">
                {isPmp ? 'EIRP AP' : 'EIRP A'}
              </span>
              <strong className="text-xs font-mono text-blue-700 dark:text-sky-400 font-bold">
                {budget.eirp_a_dbm.toFixed(1)} dBm
              </strong>
            </div>

            <div
              className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs"
              title={`Nivel de Recepción Estimado en RX (invariante a pérdidas extras):\nRX Estimado = EIRP A + Ganancia Antena B - FSPL\nRX = ${budget.nivel_rx_dbm.toFixed(1)} dBm`}
            >
              <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">
                RX Estimado
              </span>
              <strong
                className={`text-xs font-mono font-bold ${rxSemaphore.rxValueClass}`}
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
              title={`Relación Señal a Ruido (SNR):\nSNR = RX Estimado - Ruido de Piso\nRuido de Piso N = -174 + 10·log10(BW_Hz) + NF = ${noiseFloorDbm.toFixed(2)} dBm (BW = ${budget.ancho_canal_mhz} MHz, NF = ${noiseFigureDb.toFixed(1)} dB)\nSNR = ${budget.nivel_rx_dbm.toFixed(1)} - (${noiseFloorDbm.toFixed(1)}) = ${snrDb.toFixed(1)} dB`}
            >
              <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">
                SNR
              </span>
              <strong
                className={`text-xs font-mono font-bold ${
                  snrDb >= 35
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : snrDb >= 20
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {snrDb.toFixed(1)} dB
              </strong>
            </div>

            <div
              className="bg-gray-50 dark:bg-slate-950 p-2 rounded-lg border border-gray-200 dark:border-slate-800 shadow-2xs"
              title={`Base (RX - Sens) = -${dualFm.base.toFixed(1)} dB | Muy favorable (+${deltaLabel} dB): -${dualFm.favorable.toFixed(1)} dB | Poco favorable (-${deltaLabel} dB): -${dualFm.unfavorable.toFixed(1)} dB (ITU-R evalúa peor caso; mínimo requerido: ${reqMargin} dB)`}
            >
              <span className="text-[10px] text-gray-600 dark:text-slate-400 block font-medium">
                Fade Margin (±{deltaLabel} dB)
              </span>
              <div className="flex flex-col items-center leading-tight mt-0.5">
                <span
                  className="text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-400"
                  title="Caso muy favorable"
                >
                  +{deltaLabel}: -{dualFm.favorable.toFixed(1)} dB
                </span>
                <strong
                  title="Caso poco favorable (peor caso evaluado en ITU-R)"
                  className={`text-[11px] font-mono font-bold ${
                    dualFm.unfavorable >= reqMargin
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : dualFm.unfavorable >= 20
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  -{deltaLabel}: -{dualFm.unfavorable.toFixed(1)} dB
                </strong>
              </div>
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

          <div className="bg-gray-50 dark:bg-slate-950 p-3 rounded-xl border border-gray-200 dark:border-slate-800 flex flex-col gap-2 shadow-sm">
            <div className="flex flex-wrap justify-between items-center gap-2 text-[11px]">
              <span className="text-gray-800 dark:text-slate-300 flex items-center gap-1.5 font-medium flex-wrap">
                <Wifi className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                <span>{selectedMcsMode ? 'Modulación Manual:' : 'Modulación Auto:'}</span>
                <Badge variant={selectedMcsMode ? 'info' : 'success'} size="sm" className="font-mono font-bold">
                  {budget.modo_mcs_alcanzable}
                </Badge>
                <span className="text-gray-500 dark:text-slate-400 font-normal">
                  ({budget.capacidad_util_mbps.toFixed(1)} Mbps netos)
                </span>
                {selectedMcsMode && onResetMcsAuto && (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={onResetMcsAuto}
                    leftIcon={<RotateCcw className="w-3 h-3" />}
                    title="Volver al cálculo automático de modulación"
                  >
                    Auto
                  </Button>
                )}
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
                Meta Fade Margin: &ge; {reqMargin.toFixed(1)} dB (Favorable:{' '}
                {dualFm.favorable.toFixed(1)} / Peor caso: {dualFm.unfavorable.toFixed(1)} dB)
              </span>
              <span>
                Outage anual: {budget.tiempo_fuera_servicio_min_anual.toFixed(2)} min/año (Máx
                99.99%: 52.56 min)
              </span>
            </div>
          </div>

          <div
            className={`p-3 rounded-xl border flex items-center gap-3 transition-colors ${rxSemaphore.containerClass}`}
          >
            {rxSemaphore.tone === 'emerald' ? (
              <ShieldCheck className={`w-5 h-5 ${rxSemaphore.iconClass} shrink-0`} />
            ) : rxSemaphore.tone === 'amber' ? (
              <AlertTriangle className={`w-5 h-5 ${rxSemaphore.iconClass} shrink-0`} />
            ) : (
              <XCircle className={`w-5 h-5 ${rxSemaphore.iconClass} shrink-0`} />
            )}
            <div className="text-xs">
              <h4 className={`font-bold text-[11px] ${rxSemaphore.textClass}`}>
                {rxSemaphore.title}
              </h4>
              <p className="text-gray-600 dark:text-slate-400 text-[10px] leading-relaxed mt-0.5">
                {budget.evaluacion_viabilidad.includes(' | ')
                  ? budget.evaluacion_viabilidad.split(' | ').slice(1).join(' | ')
                  : budget.evaluacion_viabilidad}{' '}
                &bull; Disp. ITU-R P.530-17:{' '}
                <strong className="font-mono">{budget.disponibilidad_estimada_pct.toFixed(4)}%</strong>{' '}
                &bull; Fade Margin: <strong className="font-mono">{dualFm.unfavorable.toFixed(2)} dB</strong>{' '}
                (Favorable: {dualFm.favorable.toFixed(2)} dB / Req: &ge; {reqMargin.toFixed(1)} dB)
              </p>
            </div>
          </div>

          {!isPmp && chainBudget && chainBudget.total_hops > 1 && (
            <div className="bg-slate-50 dark:bg-slate-950/90 border border-slate-200 dark:border-sky-900/60 rounded-xl p-3 flex flex-col gap-2 shadow-sm">
              <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 dark:border-slate-800">
                <span className="text-xs font-bold text-blue-700 dark:text-sky-300">
                  ⛓️ Rendimiento Extremo a Extremo de la Red ({chainBudget.total_hops} Saltos)
                </span>
                <Badge
                  variant={chainBudget.cumple_99_99_global ? 'success' : 'warning'}
                  size="sm"
                  className="font-mono font-bold"
                >
                  {chainBudget.cumple_99_99_global ? '✓ 99.99% E2E OK' : '⚠ Degradado E2E'}
                </Badge>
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

          {isPmp && pmpResults && pmpResults.results.length > 0 && (
            <div className="bg-slate-50 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-2.5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-sky-300">
                  <Network className="w-3.5 h-3.5" />
                  <span>Resumen Simultáneo del Sector Multipunto ({pmpResults.total_cpes} CPEs)</span>
                </div>
                <Badge
                  variant={
                    pmpResults.cpes_cumplen_99_99 === pmpResults.total_cpes &&
                    pmpResults.cpes_despejados_los === pmpResults.total_cpes
                      ? 'success'
                      : 'warning'
                  }
                  size="sm"
                  className="font-mono font-bold"
                >
                  {pmpResults.cpes_despejados_los}/{pmpResults.total_cpes} LOS •{' '}
                  {pmpResults.cpes_cumplen_99_99}/{pmpResults.total_cpes} 99.99% ITU-R
                </Badge>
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
                            <Badge
                              variant={
                                item.estado_los === 'DESPEJADO'
                                  ? 'success'
                                  : item.estado_los === 'ADVERTENCIA_FRESNEL'
                                  ? 'warning'
                                  : 'danger'
                              }
                              size="xs"
                            >
                              {item.estado_los === 'DESPEJADO'
                                ? 'OK'
                                : item.estado_los === 'ADVERTENCIA_FRESNEL'
                                ? 'FRESNEL'
                                : 'OBSTR.'}
                            </Badge>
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
                            title="Muy favorable / Poco favorable (peor caso)"
                          >
                            {(item.fade_margin_favorable_db ?? item.fade_margin_db).toFixed(1)} /{' '}
                            {(item.fade_margin_desfavorable_db ?? item.fade_margin_db).toFixed(1)} dB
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
    </>
  );
};
