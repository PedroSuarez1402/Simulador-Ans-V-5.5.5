import { hasValidSiteCoords, HopEquipmentConfig } from '../../types';
import {
  fetchAntennas,
  fetchRadios,
  seedCatalog,
} from '../../services/api';
import { RADIO_PERMISSIONS } from '../../config/suiteConfig';
import { useAuthStore } from '../useAuthStore';
import {
  EquipmentSlice,
  StoreGet,
  StoreSet,
} from '../types/linkStoreTypes';
import {
  buildDefaultHopEquipment,
  getRadioChannelOptions,
  getRadioDefaultFreq,
  getRadioRxSensitivity,
  hasValidCpeCoords,
  recalculateProfileHeights,
  resolveHopEquipment,
  syncActiveHopProfileToChain,
} from '../helpers/linkStoreHelpers';

// Crea el slice de catálogo de equipos, selección de antenas/radios y parámetros RF aislados por salto.
export const createEquipmentSlice = (set: StoreSet, get: StoreGet): EquipmentSlice => ({
  freqGhz: 6.14,
  factorK: 1.333,
  samples: 256,
  smoothing: true,

  radios: [],
  antennas: [],
  loadingCatalog: false,

  selectedRadioAId: null,
  selectedRadioBId: null,
  selectedAntennaAId: null,
  selectedAntennaBId: null,
  symmetricEquipment: true,
  hopEquipmentByIndex: {},
  txPowerDbm: 24.0,
  channelMhz: 80,
  requiredCapacityMbps: 500.0,
  additionalLossesDb: 2.0,
  rxSensitivityDbm: -90.0,
  minFadeMarginDb: 28.0,
  selectedMcsMode: null,

  // Actualiza parámetros de propagación (frecuencia, factor K, resolución) exclusivamente en el salto activo.
  setLinkParams: (params) => {
    set((state) => {
      const newFreq = params.freqGhz !== undefined ? params.freqGhz : state.freqGhz;
      const newK = params.factorK !== undefined ? params.factorK : state.factorK;
      const newSamples = params.samples !== undefined ? params.samples : state.samples;
      const newSmoothing = params.smoothing !== undefined ? params.smoothing : state.smoothing;

      let nextProfile = state.profile;
      let nextHopProfiles = state.hopProfilesByIndex || {};
      let nextChainProfile = state.chainProfile;

      if (
        (params.factorK !== undefined || params.freqGhz !== undefined) &&
        state.profile &&
        state.profile.puntos &&
        state.profile.puntos.length > 0
      ) {
        nextProfile = recalculateProfileHeights(
          state.profile,
          state.siteA.height_m,
          state.siteB.height_m,
          newK,
          newFreq,
          state.obstacles
        );
        if (state.topologyMode !== 'PMP') {
          nextHopProfiles = {
            ...nextHopProfiles,
            [state.activeHopIndex]: nextProfile,
          };
          nextChainProfile = syncActiveHopProfileToChain(
            state.chainProfile,
            state.activeHopIndex,
            nextProfile,
            state.siteA,
            state.siteB
          );
        }
      }

      let nextHopEquipmentByIndex = state.hopEquipmentByIndex;
      if (state.topologyMode !== 'PMP') {
        nextHopEquipmentByIndex = {
          ...(state.hopEquipmentByIndex || {}),
          [state.activeHopIndex]: {
            radioAId: state.selectedRadioAId,
            radioBId: state.symmetricEquipment ? state.selectedRadioAId : state.selectedRadioBId,
            antennaAId: state.selectedAntennaAId,
            antennaBId: state.symmetricEquipment ? state.selectedAntennaAId : state.selectedAntennaBId,
            symmetric: state.symmetricEquipment,
            freqGhz: newFreq,
            factorK: newK,
            samples: newSamples,
            smoothing: newSmoothing,
            txPowerDbm: state.txPowerDbm,
            channelMhz: state.channelMhz,
            requiredCapacityMbps: state.requiredCapacityMbps,
            additionalLossesDb: state.additionalLossesDb,
            rxSensitivityDbm: state.rxSensitivityDbm,
            minFadeMarginDb: state.minFadeMarginDb,
            selectedMcsMode: state.selectedMcsMode,
          },
        };
      }

      return {
        freqGhz: newFreq,
        factorK: newK,
        samples: newSamples,
        smoothing: newSmoothing,
        hopEquipmentByIndex: nextHopEquipmentByIndex,
        profile: nextProfile,
        hopProfilesByIndex: nextHopProfiles,
        chainProfile: nextChainProfile,
      };
    });

    if (params.freqGhz !== undefined || params.factorK !== undefined) {
      if (get().topologyMode === 'PMP') {
        get().recalculatePmp();
      } else {
        get().recalculateBudget();
        if (get().hops.length > 1) {
          get().recalculateChain();
        }
      }
    }
  },

  // Selecciona radios, antenas y parámetros RF guardándolos de forma independiente en el salto activo.
  setEquipment: (data) => {
    set((state) => {
      const isSymmetric = data.symmetric !== undefined ? data.symmetric : state.symmetricEquipment;
      const rAId = data.radioAId !== undefined ? data.radioAId : state.selectedRadioAId;
      const rBId = isSymmetric ? rAId : (data.radioBId !== undefined ? data.radioBId : state.selectedRadioBId);
      const aAId = data.antennaAId !== undefined ? data.antennaAId : state.selectedAntennaAId;
      const aBId = isSymmetric ? aAId : (data.antennaBId !== undefined ? data.antennaBId : state.selectedAntennaBId);

      const radioAObj = state.radios.find((r) => r.id === rAId);
      const radioBObj = state.radios.find((r) => r.id === rBId);

      let nextFreq = state.freqGhz;
      let nextTxPower = data.txPower !== undefined ? data.txPower : state.txPowerDbm;
      let nextChannel = data.channelMhz !== undefined ? data.channelMhz : state.channelMhz;

      if (data.radioAId !== undefined && radioAObj) {
        nextFreq = getRadioDefaultFreq(radioAObj);
        if (data.txPower === undefined) {
          nextTxPower = radioAObj.tx_power_dbm ?? 24.0;
        }
        const chOpts = getRadioChannelOptions(radioAObj);
        if (!chOpts.includes(nextChannel)) {
          nextChannel = chOpts[Math.min(2, chOpts.length - 1)] || 80;
        }
      }

      const sensA = getRadioRxSensitivity(radioAObj, nextChannel);
      const sensB = radioBObj ? getRadioRxSensitivity(radioBObj, nextChannel) : sensA;
      const autoSensitivity = Math.max(sensA, sensB);

      const nextReqCapacity =
        data.requiredCapacityMbps !== undefined
          ? data.requiredCapacityMbps
          : state.requiredCapacityMbps;
      const nextLosses = data.losses !== undefined ? data.losses : state.additionalLossesDb;
      const nextMinMargin = data.minMargin !== undefined ? data.minMargin : state.minFadeMarginDb;
      const radioOrChannelChanged =
        (data.radioAId !== undefined && data.radioAId !== state.selectedRadioAId) ||
        (data.channelMhz !== undefined && data.channelMhz !== state.channelMhz);
      const nextSelectedMcsMode =
        data.selectedMcsMode !== undefined
          ? data.selectedMcsMode
          : radioOrChannelChanged
          ? null
          : state.selectedMcsMode;

      let nextProfile = state.profile;
      let nextHopProfiles = state.hopProfilesByIndex || {};
      let nextChainProfile = state.chainProfile;

      if (
        nextFreq !== state.freqGhz &&
        state.profile &&
        state.profile.puntos &&
        state.profile.puntos.length > 0
      ) {
        nextProfile = recalculateProfileHeights(
          state.profile,
          state.siteA.height_m,
          state.siteB.height_m,
          state.factorK,
          nextFreq,
          state.obstacles
        );
        if (state.topologyMode !== 'PMP') {
          nextHopProfiles = {
            ...nextHopProfiles,
            [state.activeHopIndex]: nextProfile,
          };
          nextChainProfile = syncActiveHopProfileToChain(
            state.chainProfile,
            state.activeHopIndex,
            nextProfile,
            state.siteA,
            state.siteB
          );
        }
      }

      let nextHopEquipmentByIndex = state.hopEquipmentByIndex;
      if (state.topologyMode !== 'PMP') {
        nextHopEquipmentByIndex = {
          ...(state.hopEquipmentByIndex || {}),
          [state.activeHopIndex]: {
            radioAId: rAId,
            radioBId: rBId,
            antennaAId: aAId,
            antennaBId: aBId,
            symmetric: isSymmetric,
            freqGhz: nextFreq,
            factorK: state.factorK,
            samples: state.samples,
            smoothing: state.smoothing,
            txPowerDbm: nextTxPower,
            channelMhz: nextChannel,
            requiredCapacityMbps: nextReqCapacity,
            additionalLossesDb: nextLosses,
            rxSensitivityDbm: autoSensitivity,
            minFadeMarginDb: nextMinMargin,
            selectedMcsMode: nextSelectedMcsMode,
          },
        };
      }

      return {
        selectedRadioAId: rAId,
        selectedRadioBId: rBId,
        selectedAntennaAId: aAId,
        selectedAntennaBId: aBId,
        symmetricEquipment: isSymmetric,
        hopEquipmentByIndex: nextHopEquipmentByIndex,
        freqGhz: nextFreq,
        txPowerDbm: nextTxPower,
        channelMhz: nextChannel,
        requiredCapacityMbps: nextReqCapacity,
        additionalLossesDb: nextLosses,
        rxSensitivityDbm: autoSensitivity,
        minFadeMarginDb: nextMinMargin,
        selectedMcsMode: nextSelectedMcsMode,
        profile: nextProfile,
        hopProfilesByIndex: nextHopProfiles,
        chainProfile: nextChainProfile,
      };
    });

    if (get().topologyMode === 'PMP') {
      get().recalculatePmp();
    } else {
      get().recalculateBudget();
      if (get().hops.length > 1) {
        get().recalculateChain();
      }
    }
  },

  // Inicializa o sincroniza el catálogo de radios y antenas desde la base de datos.
  initCatalog: async () => {
    set({ loadingCatalog: true });
    try {
      let rads = await fetchRadios();
      let ants = await fetchAntennas();

      if (
        rads.length === 0 &&
        ants.length === 0 &&
        useAuthStore.getState().hasPermission(RADIO_PERMISSIONS.CATALOG_MANAGE)
      ) {
        try {
          await seedCatalog();
          rads = await fetchRadios();
          ants = await fetchAntennas();
        } catch {
          // Si falla la siembra automática, continuar con el catálogo disponible
        }
      }

      const state = get();
      const defaultEq = buildDefaultHopEquipment(rads, ants);
      const currentRadioAId = state.selectedRadioAId;
      const currentAntennaAId = state.selectedAntennaAId;

      const selectedRadio =
        rads.find((r) => r.id === currentRadioAId) || (rads.length > 0 ? rads[0] : undefined);
      const selectedAntenna =
        ants.find((a) => a.id === currentAntennaAId) || (ants.length > 0 ? ants[0] : undefined);

      const initialRadioId = selectedRadio ? selectedRadio.id : null;
      const initialAntennaId = selectedAntenna ? selectedAntenna.id : null;

      const hadSavedRadio =
        currentRadioAId !== null && rads.some((r) => r.id === currentRadioAId);
      const defaultFreq = hadSavedRadio ? state.freqGhz : getRadioDefaultFreq(selectedRadio);
      const defaultTx =
        hadSavedRadio && typeof state.txPowerDbm === 'number'
          ? state.txPowerDbm
          : (selectedRadio?.tx_power_dbm ?? defaultEq.txPowerDbm);
      const chOpts = getRadioChannelOptions(selectedRadio);
      const defaultChannel =
        hadSavedRadio && chOpts.includes(state.channelMhz)
          ? state.channelMhz
          : chOpts.includes(80)
          ? 80
          : chOpts[Math.min(2, chOpts.length - 1)] || 80;
      const defaultSens = getRadioRxSensitivity(selectedRadio, defaultChannel);

      const resolvedRadioBId = state.symmetricEquipment
        ? initialRadioId
        : state.selectedRadioBId && rads.some((r) => r.id === state.selectedRadioBId)
        ? state.selectedRadioBId
        : initialRadioId;
      const resolvedAntennaBId = state.symmetricEquipment
        ? initialAntennaId
        : state.selectedAntennaBId && ants.some((a) => a.id === state.selectedAntennaBId)
        ? state.selectedAntennaBId
        : initialAntennaId;

      const nextHopEquipment: Record<number, HopEquipmentConfig> = {};
      Object.keys(state.hopEquipmentByIndex || {}).forEach((k) => {
        const idx = Number(k);
        nextHopEquipment[idx] = resolveHopEquipment(
          {
            ...state,
            radios: rads,
            antennas: ants,
          },
          idx
        );
      });

      if (state.topologyMode !== 'PMP') {
        const activeCustom = nextHopEquipment[state.activeHopIndex];
        nextHopEquipment[state.activeHopIndex] = activeCustom || {
          radioAId: initialRadioId,
          radioBId: resolvedRadioBId,
          antennaAId: initialAntennaId,
          antennaBId: resolvedAntennaBId,
          symmetric: state.symmetricEquipment,
          freqGhz: defaultFreq,
          factorK: state.factorK,
          samples: state.samples,
          smoothing: state.smoothing,
          txPowerDbm: defaultTx,
          channelMhz: defaultChannel,
          requiredCapacityMbps: state.requiredCapacityMbps,
          additionalLossesDb: state.additionalLossesDb,
          rxSensitivityDbm: defaultSens,
          minFadeMarginDb: state.minFadeMarginDb,
        };
      }

      const activeEq =
        state.topologyMode !== 'PMP'
          ? resolveHopEquipment(
              { ...state, radios: rads, antennas: ants, hopEquipmentByIndex: nextHopEquipment },
              state.activeHopIndex
            )
          : null;

      set({
        radios: rads,
        antennas: ants,
        selectedRadioAId: activeEq ? activeEq.radioAId : initialRadioId,
        selectedRadioBId: activeEq ? activeEq.radioBId : resolvedRadioBId,
        selectedAntennaAId: activeEq ? activeEq.antennaAId : initialAntennaId,
        selectedAntennaBId: activeEq ? activeEq.antennaBId : resolvedAntennaBId,
        symmetricEquipment: activeEq ? activeEq.symmetric : state.symmetricEquipment,
        freqGhz: activeEq ? activeEq.freqGhz : defaultFreq,
        factorK: activeEq ? activeEq.factorK : state.factorK,
        samples: activeEq ? activeEq.samples : state.samples,
        smoothing: activeEq ? activeEq.smoothing : state.smoothing,
        txPowerDbm: activeEq ? activeEq.txPowerDbm : defaultTx,
        channelMhz: activeEq ? activeEq.channelMhz : defaultChannel,
        requiredCapacityMbps: activeEq ? activeEq.requiredCapacityMbps : state.requiredCapacityMbps,
        additionalLossesDb: activeEq ? activeEq.additionalLossesDb : state.additionalLossesDb,
        rxSensitivityDbm: activeEq ? activeEq.rxSensitivityDbm : defaultSens,
        minFadeMarginDb: activeEq ? activeEq.minFadeMarginDb : state.minFadeMarginDb,
        hopEquipmentByIndex: nextHopEquipment,
        loadingCatalog: false,
      });

      const latest = get();
      if (latest.topologyMode === 'PMP') {
        if (hasValidSiteCoords(latest.pmpAp) && latest.pmpCpes.some((c) => hasValidCpeCoords(c))) {
          latest.recalculatePmp();
        }
      } else if (latest.profile) {
        latest.recalculateBudget();
      }
    } catch (err: any) {
      console.error('Error cargando catálogo:', err);
      set({ loadingCatalog: false });
    }
  },
});
