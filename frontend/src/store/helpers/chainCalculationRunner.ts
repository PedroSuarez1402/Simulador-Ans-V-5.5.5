import {
  areAllHopsValid,
  ChainHopProfile,
  ChainProfileResponse,
  hasValidSiteCoords,
  ProfileResponse,
  RFBudgetResponse,
  ValidatedSiteConfig,
} from '../../types';
import {
  computeCanopyProfile,
  computeChainRFBudget,
  computeElevationProfile,
  isAbortError,
} from '../../services/api';
import { isCorruptedElevationProfile } from '../../features/project/utils/designSerializer';
import { resolveAntennaGainDbi } from '../../utils/rfUtils';
import { StoreGet, StoreSet } from '../types/linkStoreTypes';
import {
  formatElevationErrorMessage,
  getActiveProfilePromise,
} from '../slices/calculationSlice';
import {
  recalculateProfileHeights,
  resolveHopEquipment,
  resolveHopObstacles,
} from './linkStoreHelpers';
import { getHopEndpoints } from './ptpGraphHelpers';
import { snapshotActiveHopState } from './ptpGraphMutations';

let activeChainController: AbortController | null = null;

export function abortActiveChainRequest(): void {
  if (activeChainController) {
    activeChainController.abort();
    activeChainController = null;
  }
}

function assembleChainProfileFromHops(
  totalSites: number,
  hopEntries: ChainHopProfile[]
): ChainProfileResponse {
  let totalDistKm = 0;
  let minGlobalClearance = Number.POSITIVE_INFINITY;
  let anyObstructed = false;
  let anyFresnelWarn = false;

  for (const h of hopEntries) {
    const prof = h.profile;
    totalDistKm += Number(prof.distancia_total_km || 0);
    const clearance = Number(prof.resumen_despeje?.despeje_minimo_terreno_m ?? 0);
    if (Number.isFinite(clearance) && clearance < minGlobalClearance) {
      minGlobalClearance = clearance;
    }
    const obsCount = Number(prof.resumen_despeje?.puntos_con_obstruccion ?? 0);
    if (obsCount > 0) {
      anyObstructed = true;
    } else if (prof.puntos?.some((p) => String(p.status || '').startsWith('🟠'))) {
      anyFresnelWarn = true;
    }
  }

  const estadoGlobal = anyObstructed
    ? 'OBSTRUIDO POR TERRENO'
    : anyFresnelWarn
    ? 'INTRUSIÓN EN PRIMERA ZONA DE FRESNEL'
    : 'DESPEJADO EN TODA LA CADENA';

  return {
    total_sites: totalSites,
    total_hops: hopEntries.length,
    distancia_total_cadena_km: Number(totalDistKm.toFixed(3)),
    hops: hopEntries,
    despeje_minimo_global_m:
      minGlobalClearance !== Number.POSITIVE_INFINITY ? Number(minGlobalClearance.toFixed(2)) : 0,
    estado_global: estadoGlobal,
  };
}

// Cola secuencial (concurrencia = 1) para PTP_MULTIHOP: prioriza activeHopIndex y calcula los demás saltos uno por uno en segundo plano.
export async function executeChainRecalculation(
  set: StoreSet,
  get: StoreGet
): Promise<void> {
  const initial = get();
  if (initial.topologyMode === 'PMP' || initial.hops.length === 0) {
    set({
      chainProfile: null,
      chainBudget: null,
      loadingChain: false,
      chainError: null,
      pendingHopsProgress: null,
    });
    return;
  }

  const anyValidHop = initial.hops.some((_, idx) => {
    const { fromNode, toNode } = getHopEndpoints(initial.nodes, initial.hops, idx);
    return hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode);
  });
  if (!anyValidHop) {
    set({
      chainProfile: null,
      chainBudget: null,
      loadingChain: false,
      chainError: null,
      pendingHopsProgress: null,
    });
    return;
  }

  if (activeChainController) {
    activeChainController.abort();
  }
  const controller = new AbortController();
  activeChainController = controller;

  try {
    // 1) Priorizar exclusivamente activeHopIndex primero para renderizar el gráfico activo en < 3 s
    const inFlightActive = getActiveProfilePromise();
    if (inFlightActive) {
      await inFlightActive;
    }
    if (controller.signal.aborted) return;

    const afterActiveWait = get();
    if (afterActiveWait.topologyMode === 'PMP') return;
    const activeIdx = afterActiveWait.activeHopIndex;
    const activeEndpoints = getHopEndpoints(
      afterActiveWait.nodes,
      afterActiveWait.hops,
      activeIdx
    );
    const activeCoordsOk =
      hasValidSiteCoords(activeEndpoints.fromNode) && hasValidSiteCoords(activeEndpoints.toNode);
    const activeProfileReady =
      (afterActiveWait.profile && !isCorruptedElevationProfile(afterActiveWait.profile)) ||
      (afterActiveWait.hopProfilesByIndex?.[activeIdx] &&
        !isCorruptedElevationProfile(afterActiveWait.hopProfilesByIndex[activeIdx]));

    if (activeCoordsOk && !activeProfileReady) {
      await get().recalculateProfile();
      if (controller.signal.aborted) return;
    } else if (activeCoordsOk && activeProfileReady && !afterActiveWait.budget) {
      await get().recalculateBudget();
      if (controller.signal.aborted) return;
    }

    // 2) Identificar saltos pendientes sin perfil válido y procesarlos de uno en uno (concurrencia = 1)
    const preQueueState = get();
    const preQueueSnap = snapshotActiveHopState(preQueueState);
    const pendingHopIndices: number[] = [];

    for (let idx = 0; idx < preQueueState.hops.length; idx++) {
      const { fromNode, toNode } = getHopEndpoints(preQueueState.nodes, preQueueState.hops, idx);
      if (!hasValidSiteCoords(fromNode) || !hasValidSiteCoords(toNode)) continue;
      const existing = preQueueSnap.hopProfilesByIndex[idx];
      if (!existing || isCorruptedElevationProfile(existing)) {
        pendingHopIndices.push(idx);
      }
    }

    set({
      loadingChain: true,
      chainError: null,
      pendingHopsProgress:
        pendingHopIndices.length > 0
          ? { current: 1, total: pendingHopIndices.length }
          : null,
    });

    for (let step = 0; step < pendingHopIndices.length; step++) {
      if (controller.signal.aborted) return;
      const hopIdx = pendingHopIndices[step];

      set({
        pendingHopsProgress: {
          current: step + 1,
          total: pendingHopIndices.length,
        },
      });

      const currentInFlight = getActiveProfilePromise();
      if (currentInFlight && get().activeHopIndex === hopIdx) {
        await currentInFlight;
        if (controller.signal.aborted) return;
      }

      const liveState = get();
      if (liveState.topologyMode === 'PMP' || hopIdx >= liveState.hops.length) break;

      const liveSnap = snapshotActiveHopState(liveState);
      const alreadyCached = liveSnap.hopProfilesByIndex[hopIdx];
      if (alreadyCached && !isCorruptedElevationProfile(alreadyCached)) {
        continue;
      }

      const { fromNode, toNode } = getHopEndpoints(liveState.nodes, liveState.hops, hopIdx);
      if (!hasValidSiteCoords(fromNode) || !hasValidSiteCoords(toNode)) continue;

      const hopEq = resolveHopEquipment(
        { ...liveState, hopEquipmentByIndex: liveSnap.hopEquipmentByIndex },
        hopIdx
      );
      const hopObs = resolveHopObstacles(
        { hopObstaclesByIndex: liveSnap.hopObstaclesByIndex },
        hopIdx
      );

      const baseProf = await computeElevationProfile(
        {
          lat_a: fromNode.lat,
          lon_a: fromNode.lon,
          altura_a_m: fromNode.height_m,
          lat_b: toNode.lat,
          lon_b: toNode.lon,
          altura_b_m: toNode.height_m,
          frecuencia_ghz: hopEq.freqGhz,
          factor_k: hopEq.factorK,
          samples: hopEq.samples,
          suavizado: hopEq.smoothing,
        },
        controller.signal
      );
      if (controller.signal.aborted) return;

      let fullHopProfile: ProfileResponse = baseProf;
      if (baseProf.puntos && baseProf.puntos.length > 0) {
        const canopyRes = await computeCanopyProfile(
          {
            puntos: baseProf.puntos,
            exclusiones: hopObs.exclusionZones.map((z) => ({
              inicio_km: z.inicio_km,
              fin_km: z.fin_km,
            })),
            sobreescrituras_puntuales: hopObs.pointTreeOverrides,
            sobreescrituras_edificios_puntuales: hopObs.pointBuildingOverrides,
            obstaculos_manuales: hopObs.obstacles
              .filter((o) => o.activo)
              .map((o) => ({
                distancia_km: o.distancia_km,
                altura_m: o.altura_m,
                ancho_m: o.ancho_m,
                nombre: o.nombre,
              })),
            ee_project: liveState.eeProject,
          },
          controller.signal
        );
        if (controller.signal.aborted) return;
        fullHopProfile = {
          ...baseProf,
          puntos: canopyRes.puntos,
          resumen_despeje: {
            ...baseProf.resumen_despeje,
            puntos_con_obstruccion: canopyRes.total_obstrucciones_los,
            estado_linea_vista: canopyRes.estado_general,
          },
        };
      }

      set((s) => {
        const isCurrentActive = s.topologyMode !== 'PMP' && s.activeHopIndex === hopIdx;
        return {
          hopProfilesByIndex: {
            ...(s.hopProfilesByIndex || {}),
            [hopIdx]: fullHopProfile,
          },
          ...(isCurrentActive && !s.profile
            ? { profile: fullHopProfile, loadingProfile: false, profileError: null }
            : {}),
        };
      });

      if (get().topologyMode !== 'PMP' && get().activeHopIndex === hopIdx && !get().budget) {
        await get().recalculateBudget();
        if (controller.signal.aborted) return;
      }
    }

    if (controller.signal.aborted) return;

    // 3) Consolidar chainProfile y chainBudget sincronizando todos los saltos 0..N-1 en hopProfilesByIndex / hopBudgetsByIndex
    const finalState = get();
    if (
      finalState.topologyMode === 'PMP' ||
      finalState.hops.length === 0 ||
      !areAllHopsValid(finalState.nodes, finalState.hops)
    ) {
      set({ loadingChain: false, pendingHopsProgress: null });
      return;
    }

    const finalSnap = snapshotActiveHopState(finalState);
    const syncedProfilesMap: Record<number, ProfileResponse | null> = {
      ...finalSnap.hopProfilesByIndex,
    };
    const hopEntries: ChainHopProfile[] = [];

    for (let idx = 0; idx < finalState.hops.length; idx++) {
      const cachedProf = finalSnap.hopProfilesByIndex[idx];
      if (!cachedProf || isCorruptedElevationProfile(cachedProf)) {
        set({ loadingChain: false, pendingHopsProgress: null });
        return;
      }
      const { fromNode, toNode, fromLetter, toLetter } = getHopEndpoints(
        finalState.nodes,
        finalState.hops,
        idx
      );
      const hopEq = resolveHopEquipment(
        { ...finalState, hopEquipmentByIndex: finalSnap.hopEquipmentByIndex },
        idx
      );
      const hopObs = resolveHopObstacles(
        { hopObstaclesByIndex: finalSnap.hopObstaclesByIndex },
        idx
      );
      const syncedProf = recalculateProfileHeights(
        cachedProf,
        fromNode.height_m,
        toNode.height_m,
        hopEq.factorK,
        hopEq.freqGhz,
        hopObs.obstacles
      );
      syncedProfilesMap[idx] = syncedProf;
      hopEntries.push({
        hop_index: idx,
        site_from: {
          name: fromNode.name.trim() || `Sitio ${fromLetter}`,
          lat: fromNode.lat as number,
          lon: fromNode.lon as number,
          height_m: fromNode.height_m,
        },
        site_to: {
          name: toNode.name.trim() || `Sitio ${toLetter}`,
          lat: toNode.lat as number,
          lon: toNode.lon as number,
          height_m: toNode.height_m,
        },
        profile: syncedProf,
      });
    }

    const validNodes: ValidatedSiteConfig[] = finalState.nodes
      .filter((n): n is typeof n & { lat: number; lon: number } => hasValidSiteCoords(n))
      .map((n, idx) => ({
        name: n.name.trim() || `Sitio ${String.fromCharCode(65 + idx)}`,
        lat: n.lat,
        lon: n.lon,
        height_m: n.height_m,
      }));

    const chainProf = assembleChainProfileFromHops(validNodes.length, hopEntries);

    const hopInputs = hopEntries.map((h) => {
      const hopEq = resolveHopEquipment(
        { ...finalState, hopEquipmentByIndex: finalSnap.hopEquipmentByIndex },
        h.hop_index
      );
      const rA = finalState.radios.find((r) => r.id === hopEq.radioAId);
      const effRadioBId = hopEq.symmetric ? hopEq.radioAId : hopEq.radioBId;
      const rB = finalState.radios.find((r) => r.id === effRadioBId) || rA;

      const aA = finalState.antennas.find((a) => a.id === hopEq.antennaAId);
      const effAntBId = hopEq.symmetric ? hopEq.antennaAId : hopEq.antennaBId;
      const aB = finalState.antennas.find((a) => a.id === effAntBId) || aA;

      const gainA = aA
        ? resolveAntennaGainDbi(aA, hopEq.freqGhz, rA?.ganancia_integrada_dbi ?? 0)
        : (rA?.ganancia_integrada_dbi ?? 0);
      const gainB = aB
        ? resolveAntennaGainDbi(aB, hopEq.freqGhz, rB?.ganancia_integrada_dbi ?? 0)
        : (rB?.ganancia_integrada_dbi ?? 0);

      const tpA = rA?.throughput_gbps ?? null;
      const tpB = rB?.throughput_gbps ?? tpA;
      const effectiveTpGbps = tpA && tpB ? Math.min(tpA, tpB) : tpA || tpB || null;

      const pts = h.profile.puntos || [];
      const elevFrom = pts.length > 0 ? Number(pts[0].elevacion_terreno_m || 0) : 0;
      const elevTo = pts.length > 0 ? Number(pts[pts.length - 1].elevacion_terreno_m || 0) : 0;
      return {
        hop_index: h.hop_index,
        site_from_name: h.site_from.name,
        site_to_name: h.site_to.name,
        distancia_km: h.profile.distancia_total_km,
        frecuencia_ghz: hopEq.freqGhz,
        potencia_tx_dbm: hopEq.txPowerDbm,
        ganancia_antena_a_dbi: gainA,
        ganancia_antena_b_dbi: gainB,
        perdidas_adicionales_db: hopEq.additionalLossesDb,
        altitud_a_m: elevFrom + Number(h.site_from.height_m || 25),
        altitud_b_m: elevTo + Number(h.site_to.height_m || 25),
        sensibilidad_rx_dbm: hopEq.rxSensitivityDbm,
        margen_disponibilidad_min_db: hopEq.minFadeMarginDb,
        ancho_canal_mhz: hopEq.channelMhz,
        factor_k: hopEq.factorK,
        radio_id: hopEq.radioAId,
        sensibilidad_rx_map: rA?.sensibilidad_rx_dbm ?? null,
        throughput_radio_gbps: effectiveTpGbps,
        modo_mcs_manual: hopEq.selectedMcsMode ?? null,
      };
    });

    const chainBudg = await computeChainRFBudget({ hops: hopInputs }, controller.signal);
    if (controller.signal.aborted) return;

    const syncedBudgetsMap: Record<number, RFBudgetResponse | null> = {
      ...finalSnap.hopBudgetsByIndex,
    };
    for (const hb of chainBudg.hops || []) {
      if (hb && typeof hb.hop_index === 'number' && hb.budget) {
        syncedBudgetsMap[hb.hop_index] = hb.budget;
      }
    }

    set((s) => ({
      hopProfilesByIndex: {
        ...(s.hopProfilesByIndex || {}),
        ...syncedProfilesMap,
      },
      hopBudgetsByIndex: {
        ...(s.hopBudgetsByIndex || {}),
        ...syncedBudgetsMap,
      },
      ...(s.topologyMode !== 'PMP' && !s.budget && syncedBudgetsMap[s.activeHopIndex]
        ? { budget: syncedBudgetsMap[s.activeHopIndex] }
        : {}),
      chainProfile: chainProf,
      chainBudget: chainBudg,
      loadingChain: false,
      pendingHopsProgress: null,
    }));
  } catch (err: any) {
    if (isAbortError(err) || controller.signal.aborted) return;
    console.error('Error calculando saltos multi-salto:', err);
    set({
      loadingChain: false,
      pendingHopsProgress: null,
      chainError: formatElevationErrorMessage(err, 'Error calculando saltos pendientes de la red.'),
    });
  } finally {
    if (activeChainController === controller) {
      activeChainController = null;
      set({ loadingChain: false, pendingHopsProgress: null });
    }
  }
}
