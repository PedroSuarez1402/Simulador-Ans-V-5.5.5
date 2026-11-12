import {
  hasValidSiteCoords,
  ProfileResponse,
} from '../../types';
import {
  computeCanopyProfile,
  computeElevationProfile,
  computeRFBudget,
} from '../../services/api';
import {
  CalculationSlice,
  StoreGet,
  StoreSet,
} from '../types/linkStoreTypes';
import {
  getRadioRxSensitivity,
  radioBObjFallback,
} from '../helpers/linkStoreHelpers';
import { resolveAntennaGainDbi } from '../../utils/rfUtils';

// Crea el slice de ejecución y almacenamiento de perfiles de terreno y balances RF.
export const createCalculationSlice = (set: StoreSet, get: StoreGet): CalculationSlice => ({
  profile: null,
  loadingProfile: false,
  profileError: null,

  budget: null,
  loadingBudget: false,
  budgetError: null,

  // Consulta el perfil topográfico SRTM y aplica vegetación y obstáculos.
  recalculateProfile: async () => {
    if (get().topologyMode === 'PMP') {
      return get().recalculatePmp();
    }

    const {
      siteA,
      siteB,
      freqGhz,
      factorK,
      samples,
      smoothing,
      exclusionZones,
      obstacles,
      pointTreeOverrides,
      pointBuildingOverrides,
      eeProject,
    } = get();

    if (!hasValidSiteCoords(siteA) || !hasValidSiteCoords(siteB)) {
      set({
        profile: null,
        budget: null,
        loadingProfile: false,
        profileError: null,
      });
      return;
    }

    set({ loadingProfile: true, profileError: null });
    try {
      const baseProfile = await computeElevationProfile({
        lat_a: siteA.lat,
        lon_a: siteA.lon,
        altura_a_m: siteA.height_m,
        lat_b: siteB.lat,
        lon_b: siteB.lon,
        altura_b_m: siteB.height_m,
        frecuencia_ghz: freqGhz,
        factor_k: factorK,
        samples: samples,
        suavizado: smoothing,
      });

      const canopyResult = await computeCanopyProfile({
        puntos: baseProfile.puntos,
        exclusiones: exclusionZones.map((z) => ({ inicio_km: z.inicio_km, fin_km: z.fin_km })),
        sobreescrituras_puntuales: pointTreeOverrides,
        sobreescrituras_edificios_puntuales: pointBuildingOverrides,
        obstaculos_manuales: obstacles
          .filter((o) => o.activo)
          .map((o) => ({
            distancia_km: o.distancia_km,
            altura_m: o.altura_m,
            ancho_m: o.ancho_m,
            nombre: o.nombre,
          })),
        ee_project: eeProject,
      });

      const fullProfile: ProfileResponse = {
        ...baseProfile,
        puntos: canopyResult.puntos,
        resumen_despeje: {
          ...baseProfile.resumen_despeje,
          puntos_con_obstruccion: canopyResult.total_obstrucciones_los,
          estado_linea_vista: canopyResult.estado_general,
        },
      };

      set({
        profile: fullProfile,
        loadingProfile: false,
      });

      get().recalculateBudget();
    } catch (err: any) {
      console.error('Error calculando perfil:', err);
      set({
        loadingProfile: false,
        profileError:
          err?.response?.data?.detail ||
          'Error consultando perfil de elevación. Verifica las coordenadas e intenta nuevamente.',
      });
    }
  },

  // Re-aplica sobreescrituras de dosel y obstáculos sobre el perfil topográfico en memoria.
  reapplyCanopyAndObstacles: async () => {
    const {
      profile,
      exclusionZones,
      obstacles,
      pointTreeOverrides,
      pointBuildingOverrides,
      eeProject,
    } = get();
    if (!profile || !profile.puntos || profile.puntos.length === 0) {
      return get().recalculateProfile();
    }

    try {
      const canopyResult = await computeCanopyProfile({
        puntos: profile.puntos,
        exclusiones: exclusionZones.map((z) => ({ inicio_km: z.inicio_km, fin_km: z.fin_km })),
        sobreescrituras_puntuales: pointTreeOverrides,
        sobreescrituras_edificios_puntuales: pointBuildingOverrides,
        obstaculos_manuales: obstacles
          .filter((o) => o.activo)
          .map((o) => ({
            distancia_km: o.distancia_km,
            altura_m: o.altura_m,
            ancho_m: o.ancho_m,
            nombre: o.nombre,
          })),
        ee_project: eeProject,
      });

      set({
        profile: {
          ...profile,
          puntos: canopyResult.puntos,
          resumen_despeje: {
            ...profile.resumen_despeje,
            puntos_con_obstruccion: canopyResult.total_obstrucciones_los,
            estado_linea_vista: canopyResult.estado_general,
          },
        },
      });
      get().recalculateBudget();
    } catch (err) {
      console.error('Error actualizando canopia:', err);
    }
  },

  // Calcula el presupuesto de enlace RF (FSPL, EIRP, RSSI, Margen y Throughput).
  recalculateBudget: async () => {
    const {
      profile,
      freqGhz,
      factorK,
      txPowerDbm,
      channelMhz,
      additionalLossesDb,
      minFadeMarginDb,
      radios,
      antennas,
      selectedRadioAId,
      selectedRadioBId,
      selectedAntennaAId,
      selectedAntennaBId,
    } = get();

    if (!profile || !profile.distancia_total_km || profile.distancia_total_km <= 0) {
      set({ budget: null, loadingBudget: false });
      return;
    }

    const distance = profile.distancia_total_km;

    const rA = radios.find((r) => r.id === selectedRadioAId);
    const rB = radios.find((r) => r.id === selectedRadioBId);
    const aA = antennas.find((a) => a.id === selectedAntennaAId);
    const aB = antennas.find((a) => a.id === selectedAntennaBId);

    const gainA = aA
      ? resolveAntennaGainDbi(aA, freqGhz, rA?.ganancia_integrada_dbi ?? 0)
      : (rA?.ganancia_integrada_dbi ?? 0);
    const gainB = aB
      ? resolveAntennaGainDbi(aB, freqGhz, rB?.ganancia_integrada_dbi ?? 0)
      : (rB?.ganancia_integrada_dbi ?? 0);

    const sensA = getRadioRxSensitivity(rA, channelMhz);
    const sensB = rB ? getRadioRxSensitivity(radioBObjFallback(rB, rA), channelMhz) : sensA;
    const autoRxSens = Math.max(sensA, sensB);

    const tpA = rA?.throughput_gbps ?? null;
    const tpB = rB?.throughput_gbps ?? tpA;
    const effectiveTpGbps = tpA && tpB ? Math.min(tpA, tpB) : tpA || tpB || null;

    const pts = profile.puntos || [];
    const elevA = pts.length > 0 ? Number(pts[0].elevacion_terreno_m || 0) : 632.0;
    const elevB = pts.length > 0 ? Number(pts[pts.length - 1].elevacion_terreno_m || 0) : 265.0;
    const altA = elevA + Number(get().siteA.height_m || 25.0);
    const altB = elevB + Number(get().siteB.height_m || 30.0);

    set({ loadingBudget: true, budgetError: null, rxSensitivityDbm: autoRxSens });
    try {
      const budgetRes = await computeRFBudget({
        distancia_km: distance,
        frecuencia_ghz: freqGhz,
        potencia_tx_dbm: txPowerDbm,
        ganancia_antena_a_dbi: gainA,
        ganancia_antena_b_dbi: gainB,
        perdidas_adicionales_db: additionalLossesDb,
        altitud_a_m: altA,
        altitud_b_m: altB,
        sensibilidad_rx_dbm: autoRxSens,
        margen_disponibilidad_min_db: minFadeMarginDb,
        ancho_canal_mhz: channelMhz,
        factor_k: factorK,
        radio_id: selectedRadioAId,
        sensibilidad_rx_map: rA?.sensibilidad_rx_dbm ?? null,
        throughput_radio_gbps: effectiveTpGbps,
      });

      set({
        budget: budgetRes,
        loadingBudget: false,
      });
    } catch (err: any) {
      console.error('Error calculando presupuesto RF:', err);
      set({
        loadingBudget: false,
        budgetError: err?.response?.data?.detail || 'Error en cálculo de balance RF.',
      });
    }
  },
});

