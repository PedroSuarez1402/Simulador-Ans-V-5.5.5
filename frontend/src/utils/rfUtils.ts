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
