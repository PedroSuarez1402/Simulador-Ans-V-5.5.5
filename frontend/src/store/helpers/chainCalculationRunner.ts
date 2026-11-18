import {
  areAllHopsValid,
  hasValidSiteCoords,
  ValidatedSiteConfig,
} from '../../types';
import {
  computeCanopyProfile,
  computeChainProfile,
  computeChainRFBudget,
} from '../../services/api';
import { resolveAntennaGainDbi } from '../../utils/rfUtils';
import { StoreGet, StoreSet } from '../types/linkStoreTypes';
import { resolveHopEquipment } from './linkStoreHelpers';
import { getHopEndpoints } from './ptpGraphHelpers';

// Orquestador asíncrono para recalcular perfil topográfico, dosel/edificios y presupuesto RF multi-salto.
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

  const explicitHopsPayload = state.hops.map((_, idx) => {
    const { fromNode, toNode, fromLetter, toLetter } = getHopEndpoints(
      state.nodes,
      state.hops,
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

  set({ loadingChain: true, chainError: null });
  try {
    const chainProf = await computeChainProfile({
      sites:
        validNodes.length >= 2
          ? validNodes
          : [explicitHopsPayload[0].site_from, explicitHopsPayload[0].site_to],
      hops: explicitHopsPayload,
      frecuencia_ghz: state.freqGhz,
      factor_k: state.factorK,
      samples_per_hop: 100,
    });

    const enrichedHops = await Promise.all(
      chainProf.hops.map(async (h) => {
        const pts = h.profile?.puntos || [];
        if (pts.length === 0) return h;
        try {
          const canopyRes = await computeCanopyProfile({
            puntos: pts,
            exclusiones: [],
            sobreescrituras_puntuales: {},
            sobreescrituras_edificios_puntuales: {},
            obstaculos_manuales: [],
            ee_project: state.eeProject,
          });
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
        } catch {
          return h;
        }
      })
    );
    chainProf.hops = enrichedHops;

    const hopInputs = chainProf.hops.map((h) => {
      const hopEq = resolveHopEquipment(state, h.hop_index);
      const aA = state.antennas.find((a) => a.id === hopEq.antennaAId);
      const effAntBId = hopEq.symmetric ? hopEq.antennaAId : hopEq.antennaBId;
      const aB = state.antennas.find((a) => a.id === effAntBId) || aA;

      const pts = h.profile.puntos || [];
      const elevFrom = pts.length > 0 ? Number(pts[0].elevacion_terreno_m || 0) : 0;
      const elevTo = pts.length > 0 ? Number(pts[pts.length - 1].elevacion_terreno_m || 0) : 0;
      return {
        hop_index: h.hop_index,
        site_from_name: h.site_from.name,
        site_to_name: h.site_to.name,
        distancia_km: h.profile.distancia_total_km,
        frecuencia_ghz: state.freqGhz,
        potencia_tx_dbm: state.txPowerDbm,
        ganancia_antena_a_dbi: resolveAntennaGainDbi(aA, state.freqGhz, 30.0),
        ganancia_antena_b_dbi: resolveAntennaGainDbi(aB, state.freqGhz, 30.0),
        perdidas_adicionales_db: state.additionalLossesDb,
        altitud_a_m: elevFrom + Number(h.site_from.height_m || 25),
        altitud_b_m: elevTo + Number(h.site_to.height_m || 25),
        sensibilidad_rx_dbm: state.rxSensitivityDbm,
        margen_disponibilidad_min_db: state.minFadeMarginDb,
        ancho_canal_mhz: state.channelMhz,
        factor_k: state.factorK,
        radio_id: hopEq.radioAId,
      };
    });

    const chainBudg = await computeChainRFBudget({ hops: hopInputs });

    set({
      chainProfile: chainProf,
      chainBudget: chainBudg,
      loadingChain: false,
    });
  } catch (err: any) {
    console.error('Error calculando cadena multi-salto:', err);
    set({
      loadingChain: false,
      chainError: err?.response?.data?.detail || 'Error calculando cadena multi-salto.',
    });
  }
}
