import { hasValidSiteCoords } from '../../types';
import {
  fetchAntennas,
  fetchRadios,
  seedCatalog,
} from '../../services/api';
import {
  EquipmentSlice,
  StoreGet,
  StoreSet,
} from '../types/linkStoreTypes';
import {
  getRadioChannelOptions,
  getRadioDefaultFreq,
  getRadioRxSensitivity,
  hasValidCpeCoords,
  recalculateProfileHeights,
} from '../helpers/linkStoreHelpers';

// Crea el slice de catálogo de equipos, selección de antenas/radios y parámetros RF.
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

  // Actualiza parámetros de propagación atmosférica (frecuencia, factor K, resolución).
  setLinkParams: (params) => {
    set((state) => {
      const newFreq = params.freqGhz !== undefined ? params.freqGhz : state.freqGhz;
      const newK = params.factorK !== undefined ? params.factorK : state.factorK;
      const newSamples = params.samples !== undefined ? params.samples : state.samples;
      const newSmoothing = params.smoothing !== undefined ? params.smoothing : state.smoothing;

      let nextProfile = state.profile;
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
      }

      return {
        freqGhz: newFreq,
        factorK: newK,
        samples: newSamples,
        smoothing: newSmoothing,
        profile: nextProfile,
      };
    });
    if (params.freqGhz !== undefined || params.factorK !== undefined) {
      if (get().topologyMode === 'PMP') {
        get().recalculatePmp();
      } else {
        get().recalculateBudget();
      }
    }
  },

  // Selecciona radios, antenas y modula potencias y sensibilidades automáticamente.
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

      let nextProfile = state.profile;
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
      }

      let nextHopEquipmentByIndex = state.hopEquipmentByIndex;
      if (state.topologyMode !== 'PMP' && state.sites.length > 2) {
        const updatedMap = { ...state.hopEquipmentByIndex };
        const hopCount = state.sites.length - 1;
        // Congela en el mapa los saltos aún no editados con la configuración previa antes de alterar el salto activo
        for (let i = 0; i < hopCount; i++) {
          if (!updatedMap[i]) {
            updatedMap[i] = {
              radioAId: state.selectedRadioAId,
              radioBId: state.selectedRadioBId,
              antennaAId: state.selectedAntennaAId,
              antennaBId: state.selectedAntennaBId,
              symmetric: state.symmetricEquipment,
            };
          }
        }
        updatedMap[state.activeHopIndex] = {
          radioAId: rAId,
          radioBId: rBId,
          antennaAId: aAId,
          antennaBId: aBId,
          symmetric: isSymmetric,
        };
        nextHopEquipmentByIndex = updatedMap;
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
        requiredCapacityMbps:
          data.requiredCapacityMbps !== undefined
            ? data.requiredCapacityMbps
            : state.requiredCapacityMbps,
        additionalLossesDb: data.losses !== undefined ? data.losses : state.additionalLossesDb,
        rxSensitivityDbm: autoSensitivity,
        minFadeMarginDb: data.minMargin !== undefined ? data.minMargin : state.minFadeMarginDb,
        profile: nextProfile,
      };
    });

    if (get().topologyMode === 'PMP') {
      get().recalculatePmp();
    } else {
      get().recalculateBudget();
      if (get().sites.length > 2) {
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

      if (rads.length === 0 && ants.length === 0) {
        await seedCatalog();
        rads = await fetchRadios();
        ants = await fetchAntennas();
      }

      const state = get();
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
          : (selectedRadio?.tx_power_dbm ?? 28.0);
      const chOpts = getRadioChannelOptions(selectedRadio);
      const defaultChannel =
        hadSavedRadio && chOpts.includes(state.channelMhz)
          ? state.channelMhz
          : chOpts.includes(80)
          ? 80
          : chOpts[Math.min(2, chOpts.length - 1)] || 80;
      const defaultSens = getRadioRxSensitivity(selectedRadio, defaultChannel);

      set({
        radios: rads,
        antennas: ants,
        selectedRadioAId: initialRadioId,
        selectedRadioBId: state.symmetricEquipment
          ? initialRadioId
          : state.selectedRadioBId ?? initialRadioId,
        selectedAntennaAId: initialAntennaId,
        selectedAntennaBId: state.symmetricEquipment
          ? initialAntennaId
          : state.selectedAntennaBId ?? initialAntennaId,
        freqGhz: defaultFreq,
        txPowerDbm: defaultTx,
        channelMhz: defaultChannel,
        rxSensitivityDbm: defaultSens,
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

