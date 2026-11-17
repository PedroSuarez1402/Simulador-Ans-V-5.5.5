import { Antenna, RFBudgetResponse } from '../types';

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Interpola la ganancia efectiva (dBi) de una antena según la frecuencia operativa
 * utilizando las sub-bandas (low / mid / high) cuando están disponibles.
 */
export function resolveAntennaGainDbi(
  antenna: Antenna | null | undefined,
  freqGhz: number,
  fallbackGainDbi = 28.0
): number {
  if (!antenna) {
    return round2(fallbackGainDbi);
  }

  const nominal =
    typeof antenna.ganancia_dbi === 'number' && Number.isFinite(antenna.ganancia_dbi)
      ? antenna.ganancia_dbi
      : fallbackGainDbi;

  const gLow =
    typeof antenna.ganancia_low_dbi === 'number' && Number.isFinite(antenna.ganancia_low_dbi)
      ? antenna.ganancia_low_dbi
      : null;
  const gMid =
    typeof antenna.ganancia_mid_dbi === 'number' && Number.isFinite(antenna.ganancia_mid_dbi)
      ? antenna.ganancia_mid_dbi
      : null;
  const gHigh =
    typeof antenna.ganancia_high_dbi === 'number' && Number.isFinite(antenna.ganancia_high_dbi)
      ? antenna.ganancia_high_dbi
      : null;

  if (gLow === null && gMid === null && gHigh === null) {
    return round2(nominal);
  }

  const low = gLow ?? gMid ?? nominal;
  const high = gHigh ?? nominal;
  const mid = gMid ?? (low + high) / 2.0;

  const fMin =
    typeof antenna.frec_min_ghz === 'number' && Number.isFinite(antenna.frec_min_ghz)
      ? antenna.frec_min_ghz
      : null;
  const fMax =
    typeof antenna.frec_max_ghz === 'number' && Number.isFinite(antenna.frec_max_ghz)
      ? antenna.frec_max_ghz
      : null;

  if (!Number.isFinite(freqGhz) || freqGhz <= 0 || fMin === null || fMax === null || fMax <= fMin) {
    return round2(gMid !== null ? mid : nominal);
  }

  const fMid = (fMin + fMax) / 2.0;
  if (freqGhz <= fMin) return round2(low);
  if (freqGhz >= fMax) return round2(high);
  if (freqGhz <= fMid) {
    const t = (freqGhz - fMin) / (fMid - fMin);
    return round2(low + t * (mid - low));
  }
  const t = (freqGhz - fMid) / (fMax - fMid);
  return round2(mid + t * (high - mid));
}

export interface DualFadeMargin {
  favorable: number;
  unfavorable: number;
  base: number;
  lossesDelta: number;
}

/**
 * Extrae los dos escenarios de Fade Margin (Muy Favorable / Poco Favorable) con respaldo seguro.
 */
export function getDualFadeMargin(
  budget: Pick<
    RFBudgetResponse,
    'nivel_rx_dbm' | 'sensibilidad_rx_dbm' | 'fade_margin_db' | 'fade_margin_favorable_db' | 'fade_margin_desfavorable_db' | 'perdidas_adicionales_db'
  >
): DualFadeMargin {
  const base = round2(budget.nivel_rx_dbm - budget.sensibilidad_rx_dbm);
  const unfavorable =
    typeof budget.fade_margin_desfavorable_db === 'number'
      ? budget.fade_margin_desfavorable_db
      : budget.fade_margin_db;
  const lossesDelta =
    typeof budget.perdidas_adicionales_db === 'number'
      ? budget.perdidas_adicionales_db
      : Math.max(0, round2(base - unfavorable));
  const favorable =
    typeof budget.fade_margin_favorable_db === 'number'
      ? budget.fade_margin_favorable_db
      : round2(base + lossesDelta);

  return { favorable, unfavorable, base, lossesDelta };
}

export type RxSemaphoreTone = 'emerald' | 'amber' | 'red';

export interface RxViabilitySemaphore {
  code: 'SATURADO' | 'ÓPTIMO' | 'REGULAR' | 'NO ACEPTABLE';
  tone: RxSemaphoreTone;
  title: string;
  containerClass: string;
  textClass: string;
  iconClass: string;
  rxValueClass: string;
}

/**
 * Evalúa el semáforo de viabilidad basado en el nivel de recepción (nivel_rx_dbm).
 */
export function getRxViabilitySemaphore(nivelRxDbm: number): RxViabilitySemaphore {
  if (nivelRxDbm > -39.0) {
    return {
      code: 'SATURADO',
      tone: 'red',
      title: 'SATURADO — Nivel RX superior a -39 dBm (Riesgo de saturación en el receptor)',
      containerClass:
        'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-800/70 shadow-sm',
      textClass: 'text-red-700 dark:text-red-400',
      iconClass: 'text-red-700 dark:text-red-400',
      rxValueClass: 'text-rose-700 dark:text-rose-400',
    };
  }
  if (nivelRxDbm >= -49.0) {
    return {
      code: 'ÓPTIMO',
      tone: 'emerald',
      title: 'ÓPTIMO — Nivel RX dentro del rango ideal (-39 a -49 dBm)',
      containerClass:
        'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-300 dark:border-emerald-800/70 shadow-sm',
      textClass: 'text-emerald-700 dark:text-emerald-400',
      iconClass: 'text-emerald-700 dark:text-emerald-400',
      rxValueClass: 'text-emerald-700 dark:text-emerald-400',
    };
  }
  if (nivelRxDbm >= -56.0) {
    return {
      code: 'REGULAR',
      tone: 'amber',
      title: 'REGULAR — Nivel RX marginal (entre -50 y -56 dBm)',
      containerClass:
        'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700/70 shadow-sm',
      textClass: 'text-amber-700 dark:text-amber-400',
      iconClass: 'text-amber-700 dark:text-amber-400',
      rxValueClass: 'text-amber-700 dark:text-amber-400',
    };
  }
  return {
    code: 'NO ACEPTABLE',
    tone: 'red',
    title: 'NO ACEPTABLE — Nivel RX por debajo de -56 dBm (Señal insuficiente)',
    containerClass:
      'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-800/70 shadow-sm',
    textClass: 'text-red-700 dark:text-red-400',
    iconClass: 'text-red-700 dark:text-red-400',
    rxValueClass: 'text-rose-700 dark:text-rose-400',
  };
}
