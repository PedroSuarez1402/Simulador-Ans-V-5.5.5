import {
  areAllHopsValid,
  hasValidSiteCoords,
  ValidatedSiteConfig,
} from '../../types';
import {
  computeCanopyProfile,
  computeChainProfile,
  computeChainRFBudget,
  isAbortError,
} from '../../services/api';
import { resolveAntennaGainDbi } from '../../utils/rfUtils';
import { StoreGet, StoreSet } from '../types/linkStoreTypes';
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

async function runWithConcurrencyLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const workerCount = Math.min(limit, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < items.length) {
        const currentIdx = nextIdx++;
        results[currentIdx] = await worker(items[currentIdx], currentIdx);
      }
    })
  );
  return results;
}

// Orquestador asíncrono para recalcular perfil topográfico, dosel/edificios y presupuesto RF multi-salto usando la configuración propia de cada salto.
export async function executeChainRecalculation(
  set: StoreSet,
  get: StoreGet
): Promise<void> {
  const state = get();
  if (state.hops.length === 0 || !areAllHopsValid(state.nodes, state.hops)) {
    set({
      chainProfile: null,
      chainBudget: null,
      loadingChain: false,
      chainError: null,
    });
    return;
  }

  const snapped = snapshotActiveHopState(state);

  const explicitHopsPayload = state.hops.map((_, idx) => {
    const { fromNode, toNode, fromLetter, toLetter } = getHopEndpoints(
      state.nodes,
      state.hops,
      idx
    );
    const hopEq = resolveHopEquipment(
      { ...state, hopEquipmentByIndex: snapped.hopEquipmentByIndex },
      idx
    );
    return {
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
      frecuencia_ghz: hopEq.freqGhz,
      factor_k: hopEq.factorK,
    };
  });

  const validNodes: ValidatedSiteConfig[] = state.nodes
    .filter((n): n is typeof n & { lat: number; lon: number } => hasValidSiteCoords(n))
    .map((n, idx) => ({
      name: n.name.trim() || `Sitio ${String.fromCharCode(65 + idx)}`,
      lat: n.lat,
      lon: n.lon,
      height_m: n.height_m,
    }));

  if (activeChainController) {
    activeChainController.abort();
  }
  const controller = new AbortController();
  activeChainController = controller;

  set({ loadingChain: true, chainError: null });
  try {
    const chainProf = await computeChainProfile(
      {
        sites:
          validNodes.length >= 2
            ? validNodes
            : [explicitHopsPayload[0].site_from, explicitHopsPayload[0].site_to],
        hops: explicitHopsPayload,
        frecuencia_ghz: state.freqGhz,
        factor_k: state.factorK,
        samples_per_hop: 100,
      },
      controller.signal
    );

    if (controller.signal.aborted) return;

    const enrichedHops = await runWithConcurrencyLimit(
      chainProf.hops,
      4,
      async (h) => {
        if (controller.signal.aborted) return h;
        const hopEq = resolveHopEquipment(
          { ...state, hopEquipmentByIndex: snapped.hopEquipmentByIndex },
          h.hop_index
        );
        const hopObs = resolveHopObstacles(
          { hopObstaclesByIndex: snapped.hopObstaclesByIndex },
          h.hop_index
        );
        const cachedProf = snapped.hopProfilesByIndex[h.hop_index];

        if (cachedProf && cachedProf.puntos && cachedProf.puntos.length > 0) {
          const recalculatedCached = recalculateProfileHeights(
            cachedProf,
            h.site_from.height_m,
            h.site_to.height_m,
            hopEq.factorK,
            hopEq.freqGhz,
            hopObs.obstacles
          );
          return {
            ...h,
            profile: recalculatedCached,
          };
        }

        const pts = h.profile?.puntos || [];
        if (pts.length === 0) return h;
        try {
          const canopyRes = await computeCanopyProfile(
            {
              puntos: pts,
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
              ee_project: state.eeProject,
            },
            controller.signal
          );
          return {
            ...h,
            profile: {
              ...h.profile,
              puntos: canopyRes.puntos,
              resumen_despeje: {
                ...h.profile.resumen_despeje,
                puntos_con_obstruccion: canopyRes.total_obstrucciones_los,
                estado_linea_vista: canopyRes.estado_general,
              },
            },
          };
        } catch (innerErr) {
          if (isAbortError(innerErr)) throw innerErr;
          return h;
        }
      }
    );
    if (controller.signal.aborted) return;
    chainProf.hops = enrichedHops;

    const hopInputs = chainProf.hops.map((h) => {
      const hopEq = resolveHopEquipment(
        { ...state, hopEquipmentByIndex: snapped.hopEquipmentByIndex },
        h.hop_index
      );
      const rA = state.radios.find((r) => r.id === hopEq.radioAId);
      const effRadioBId = hopEq.symmetric ? hopEq.radioAId : hopEq.radioBId;
      const rB = state.radios.find((r) => r.id === effRadioBId) || rA;

      const aA = state.antennas.find((a) => a.id === hopEq.antennaAId);
      const effAntBId = hopEq.symmetric ? hopEq.antennaAId : hopEq.antennaBId;
      const aB = state.antennas.find((a) => a.id === effAntBId) || aA;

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

    set({
      chainProfile: chainProf,
      chainBudget: chainBudg,
      loadingChain: false,
    });
  } catch (err: any) {
    if (isAbortError(err) || controller.signal.aborted) return;
    console.error('Error calculando cadena multi-salto:', err);
    set({
      loadingChain: false,
      chainError: err?.response?.data?.detail || 'Error calculando cadena multi-salto.',
    });
  } finally {
    if (activeChainController === controller) {
      activeChainController = null;
    }
  }
}
