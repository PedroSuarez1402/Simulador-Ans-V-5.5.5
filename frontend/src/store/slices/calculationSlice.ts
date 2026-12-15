import {
  hasValidSiteCoords,
  ProfileResponse,
} from '../../types';
import {
  computeCanopyProfile,
  computeElevationProfile,
  computeRFBudget,
  isAbortError,
} from '../../services/api';
import {
  CalculationSlice,
  LinkStoreState,
  StoreGet,
  StoreSet,
} from '../types/linkStoreTypes';
import {
  getRadioRxSensitivity,
  radioBObjFallback,
  recalculateProfileHeights,
  syncActiveHopProfileToChain,
} from '../helpers/linkStoreHelpers';
import { resolveAntennaGainDbi } from '../../utils/rfUtils';

let activeProfileController: AbortController | null = null;
let activeBudgetController: AbortController | null = null;
let activeProfileInFlightPromise: Promise<void> | null = null;

export function getActiveProfilePromise(): Promise<void> | null {
  return activeProfileInFlightPromise;
}

export function formatElevationErrorMessage(err: any, fallback: string): string {
  const status = err?.response?.status;
  const rawDetail = err?.response?.data?.detail;
  const detailStr =
    typeof rawDetail === 'string'
      ? rawDetail
      : rawDetail && typeof rawDetail === 'object'
      ? String(rawDetail.message || rawDetail.code || '')
      : '';
  const headerCode = err?.response?.headers?.['x-error-code'] || rawDetail?.code || '';
  if (
    status === 503 ||
    headerCode === 'ELEVATION_PROVIDER_UNAVAILABLE' ||
    detailStr.includes('ELEVATION_PROVIDER_UNAVAILABLE')
  ) {
    return 'Proveedores topográficos temporalmente ocupados o en límite de tasa (ELEVATION_PROVIDER_UNAVAILABLE). Espera unos segundos y pulsa Reintentar.';
  }
  return detailStr || fallback;
}

export function abortActiveCalculationRequests(): void {
  if (activeProfileController) {
    activeProfileController.abort();
    activeProfileController = null;
  }
  if (activeBudgetController) {
    activeBudgetController.abort();
    activeBudgetController = null;
  }
}

function buildActiveHopProfilePatch(
  state: LinkStoreState,
  targetHopIdx: number,
  targetMode: LinkStoreState['topologyMode'],
  nextProfile: ProfileResponse,
  capturedSiteA: LinkStoreState['siteA'],
  capturedSiteB: LinkStoreState['siteB'],
  extraActiveFields?: Partial<LinkStoreState>,
  updateHopMaps: boolean = true
): Partial<LinkStoreState> {
  const isStillActiveHop =
    state.activeHopIndex === targetHopIdx && state.topologyMode === targetMode;
  const heightsChangedInFlight =
    isStillActiveHop &&
    (state.siteA.height_m !== capturedSiteA.height_m ||
      state.siteB.height_m !== capturedSiteB.height_m);
  const syncedProfile =
    heightsChangedInFlight && nextProfile.puntos?.length
      ? recalculateProfileHeights(
          nextProfile,
          state.siteA.height_m,
          state.siteB.height_m,
          state.factorK,
          state.freqGhz,
          state.obstacles
        )
      : nextProfile;
  const effectiveSiteA = isStillActiveHop ? state.siteA : capturedSiteA;
  const effectiveSiteB = isStillActiveHop ? state.siteB : capturedSiteB;
  return {
    hopProfilesByIndex: updateHopMaps
      ? { ...(state.hopProfilesByIndex || {}), [targetHopIdx]: syncedProfile }
      : state.hopProfilesByIndex,
    chainProfile: updateHopMaps
      ? syncActiveHopProfileToChain(
          state.chainProfile,
          targetHopIdx,
          syncedProfile,
          effectiveSiteA,
          effectiveSiteB
        )
      : state.chainProfile,
    ...(isStillActiveHop ? { profile: syncedProfile, ...extraActiveFields } : {}),
  };
}

// Crea el slice de ejecución y almacenamiento de perfiles de terreno y balances RF aislados por salto.
export const createCalculationSlice = (set: StoreSet, get: StoreGet): CalculationSlice => ({
  profile: null,
  loadingProfile: false,
  profileError: null,

  budget: null,
  loadingBudget: false,
  budgetError: null,

  hopProfilesByIndex: {},
  hopBudgetsByIndex: {},

  // Consulta el perfil topográfico SRTM y aplica vegetación y obstáculos del salto activo.
  recalculateProfile: async () => {
    if (get().topologyMode === 'PMP') {
      return get().recalculatePmp();
    }

    const {
      activeHopIndex: targetHopIdx,
      topologyMode: targetMode,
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
      set((state) => {
        const nextProfiles = { ...(state.hopProfilesByIndex || {}) };
        const nextBudgets = { ...(state.hopBudgetsByIndex || {}) };
        delete nextProfiles[targetHopIdx];
        delete nextBudgets[targetHopIdx];
        return {
          profile: null,
          budget: null,
          hopProfilesByIndex: nextProfiles,
          hopBudgetsByIndex: nextBudgets,
          loadingProfile: false,
          profileError: null,
        };
      });
      return;
    }

    if (activeProfileController) {
      activeProfileController.abort();
    }
    const controller = new AbortController();
    activeProfileController = controller;

    const runTask = (async () => {
      set({ loadingProfile: true, profileError: null });
      try {
        const baseProfile = await computeElevationProfile(
          {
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
          },
          controller.signal
        );

        const canopyResult = await computeCanopyProfile(
          {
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
          },
          controller.signal
        );

        if (controller.signal.aborted) return;

        const fullProfile: ProfileResponse = {
          ...baseProfile,
          puntos: canopyResult.puntos,
          resumen_despeje: {
            ...baseProfile.resumen_despeje,
            puntos_con_obstruccion: canopyResult.total_obstrucciones_los,
            estado_linea_vista: canopyResult.estado_general,
          },
        };

        set((state) =>
          buildActiveHopProfilePatch(
            state,
            targetHopIdx,
            targetMode,
            fullProfile,
            siteA,
            siteB,
            { loadingProfile: false },
            true
          )
        );

        if (get().activeHopIndex === targetHopIdx && get().topologyMode === targetMode) {
          await get().recalculateBudget();
        }
      } catch (err: any) {
        if (isAbortError(err) || controller.signal.aborted) return;
        console.error('Error calculando perfil:', err);
        if (get().activeHopIndex === targetHopIdx) {
          set({
            loadingProfile: false,
            profileError: formatElevationErrorMessage(
              err,
              'Error consultando perfil de elevación. Verifica las coordenadas e intenta nuevamente.'
            ),
          });
        }
      } finally {
        if (activeProfileController === controller) {
          activeProfileController = null;
        }
      }
    })();

    activeProfileInFlightPromise = runTask;
    try {
      await runTask;
    } finally {
      if (activeProfileInFlightPromise === runTask) {
        activeProfileInFlightPromise = null;
      }
    }
  },

  // Re-aplica sobreescrituras de dosel y obstáculos sobre el perfil topográfico en memoria del salto activo.
  reapplyCanopyAndObstacles: async () => {
    const {
      activeHopIndex: targetHopIdx,
      topologyMode: targetMode,
      siteA,
      siteB,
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

    if (activeProfileController) {
      activeProfileController.abort();
    }
    const controller = new AbortController();
    activeProfileController = controller;

    try {
      const canopyResult = await computeCanopyProfile(
        {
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
        },
        controller.signal
      );

      if (controller.signal.aborted) return;

      const updatedProfile: ProfileResponse = {
        ...profile,
        puntos: canopyResult.puntos,
        resumen_despeje: {
          ...profile.resumen_despeje,
          puntos_con_obstruccion: canopyResult.total_obstrucciones_los,
          estado_linea_vista: canopyResult.estado_general,
        },
      };

      set((state) =>
        buildActiveHopProfilePatch(
          state,
          targetHopIdx,
          targetMode,
          updatedProfile,
          siteA,
          siteB,
          undefined,
          targetMode !== 'PMP'
        )
      );

      if (get().activeHopIndex === targetHopIdx && get().topologyMode === targetMode) {
        get().recalculateBudget();
      }
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) return;
      console.error('Error actualizando canopia:', err);
    } finally {
      if (activeProfileController === controller) {
        activeProfileController = null;
      }
    }
  },

  // Calcula el presupuesto de enlace RF (FSPL, EIRP, RSSI, Margen y Throughput) del salto activo.
  recalculateBudget: async () => {
    const {
      activeHopIndex: targetHopIdx,
      topologyMode: targetMode,
      profile,
      freqGhz,
      factorK,
      txPowerDbm,
      channelMhz,
      additionalLossesDb,
      minFadeMarginDb,
      selectedMcsMode,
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

    if (activeBudgetController) {
      activeBudgetController.abort();
    }
    const controller = new AbortController();
    activeBudgetController = controller;

    set({ loadingBudget: true, budgetError: null, rxSensitivityDbm: autoRxSens });
    try {
      const budgetRes = await computeRFBudget(
        {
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
          modo_mcs_manual: selectedMcsMode ?? null,
        },
        controller.signal
      );

      if (controller.signal.aborted) return;

      set((state) => {
        const isStillActiveHop =
          state.activeHopIndex === targetHopIdx && state.topologyMode === targetMode;
        const nextHopBudgets =
          targetMode !== 'PMP'
            ? { ...(state.hopBudgetsByIndex || {}), [targetHopIdx]: budgetRes }
            : state.hopBudgetsByIndex;
        return {
          hopBudgetsByIndex: nextHopBudgets,
          ...(isStillActiveHop ? { budget: budgetRes, loadingBudget: false } : {}),
        };
      });
    } catch (err: any) {
      if (isAbortError(err) || controller.signal.aborted) return;
      console.error('Error calculando presupuesto RF:', err);
      if (get().activeHopIndex === targetHopIdx) {
        set({
          loadingBudget: false,
          budgetError: err?.response?.data?.detail || 'Error en cálculo de balance RF.',
        });
      }
    } finally {
      if (activeBudgetController === controller) {
        activeBudgetController = null;
      }
    }
  },
});
