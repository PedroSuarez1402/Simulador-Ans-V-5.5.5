import {
  ExclusionZone,
  HopObstacleConfig,
  ManualObstacle,
  ProfileResponse,
} from '../../types';
import {
  LinkStoreState,
  ObstacleSlice,
  StoreGet,
  StoreSet,
} from '../types/linkStoreTypes';
import {
  recalculateProfileHeights,
  syncActiveHopProfileToChain,
} from '../helpers/linkStoreHelpers';

// Construye un parche atómico que actualiza obstáculos/arborización del salto activo sin alterar otros saltos.
function buildHopObstaclePatch(
  state: LinkStoreState,
  overrides: Partial<HopObstacleConfig>,
  nextProfile?: ProfileResponse | null
): Partial<LinkStoreState> {
  const nextObstacles = overrides.obstacles ?? state.obstacles;
  const nextExclusionZones = overrides.exclusionZones ?? state.exclusionZones;
  const nextTreeOverrides = overrides.pointTreeOverrides ?? state.pointTreeOverrides;
  const nextBuildingOverrides = overrides.pointBuildingOverrides ?? state.pointBuildingOverrides;
  const resolvedProfile = nextProfile !== undefined ? nextProfile : state.profile;

  const patch: Partial<LinkStoreState> = {
    obstacles: nextObstacles,
    exclusionZones: nextExclusionZones,
    pointTreeOverrides: nextTreeOverrides,
    pointBuildingOverrides: nextBuildingOverrides,
    profile: resolvedProfile,
  };

  if (state.topologyMode !== 'PMP') {
    patch.hopObstaclesByIndex = {
      ...(state.hopObstaclesByIndex || {}),
      [state.activeHopIndex]: {
        obstacles: nextObstacles,
        exclusionZones: nextExclusionZones,
        pointTreeOverrides: nextTreeOverrides,
        pointBuildingOverrides: nextBuildingOverrides,
      },
    };
    if (nextProfile !== undefined) {
      patch.hopProfilesByIndex = {
        ...(state.hopProfilesByIndex || {}),
        [state.activeHopIndex]: resolvedProfile,
      };
      patch.chainProfile = syncActiveHopProfileToChain(
        state.chainProfile,
        state.activeHopIndex,
        resolvedProfile,
        state.siteA,
        state.siteB
      );
    }
  }

  return patch;
}

// Crea el slice para manipulación de árboles, edificios y zonas de exclusión aislados por salto.
export const createObstacleSlice = (set: StoreSet, get: StoreGet): ObstacleSlice => ({
  obstacles: [],
  exclusionZones: [],
  pointTreeOverrides: {},
  pointBuildingOverrides: {},
  hopObstaclesByIndex: {},
  selectedSampleIndex: null,
  eeProject: 'proyecto-radio-enlace',

  // Configura el nombre del proyecto de Google Earth Engine para análisis satelital.
  setEeProject: (project) => {
    set({ eeProject: project });
  },

  // Selecciona la muestra topográfica activa para inspección detallada.
  setSelectedSampleIndex: (idx) => {
    set({ selectedSampleIndex: idx });
  },

  // Ajusta manualmente la altura del dosel arbóreo en una muestra puntual del salto activo.
  setPointTreeHeight: (sampleIndex, heightM) => {
    const cleanHeight = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
    set((state) => {
      const nextOverrides = { ...state.pointTreeOverrides, [sampleIndex]: cleanHeight };
      if (!state.profile || !state.profile.puntos) {
        return buildHopObstaclePatch(state, { pointTreeOverrides: nextOverrides });
      }

      const modifiedPoints = state.profile.puntos.map((p) =>
        p.sample_index === sampleIndex ? { ...p, altura_arbol_m: cleanHeight } : p
      );

      const nextProfile = recalculateProfileHeights(
        { ...state.profile, puntos: modifiedPoints },
        state.siteA.height_m,
        state.siteB.height_m,
        state.factorK,
        state.freqGhz,
        state.obstacles
      );

      return buildHopObstaclePatch(state, { pointTreeOverrides: nextOverrides }, nextProfile);
    });
  },

  // Aplica múltiples modificaciones de altura arbórea en un solo lote atómico sobre el salto activo.
  applyBulkPointTreeHeights: (edits) => {
    set((state) => {
      const nextOverrides = { ...state.pointTreeOverrides, ...edits };
      if (!state.profile || !state.profile.puntos) {
        return buildHopObstaclePatch(state, { pointTreeOverrides: nextOverrides });
      }

      const modifiedPoints = state.profile.puntos.map((p) => {
        if (edits[p.sample_index] !== undefined) {
          const h = Math.max(0, Number.isFinite(edits[p.sample_index]) ? edits[p.sample_index] : 0);
          return { ...p, altura_arbol_m: h };
        }
        return p;
      });

      const nextProfile = recalculateProfileHeights(
        { ...state.profile, puntos: modifiedPoints },
        state.siteA.height_m,
        state.siteB.height_m,
        state.factorK,
        state.freqGhz,
        state.obstacles
      );

      return buildHopObstaclePatch(state, { pointTreeOverrides: nextOverrides }, nextProfile);
    });
  },

  // Restaura la altura arbórea satelital original en una muestra específica del salto activo.
  restorePointTreeHeight: (sampleIndex) => {
    set((state) => {
      const nextOverrides = { ...state.pointTreeOverrides };
      delete nextOverrides[sampleIndex];

      if (!state.profile || !state.profile.puntos) {
        return buildHopObstaclePatch(state, { pointTreeOverrides: nextOverrides });
      }

      const modifiedPoints = state.profile.puntos.map((p) =>
        p.sample_index === sampleIndex
          ? { ...p, altura_arbol_m: p.altura_arbol_auto_m ?? 0 }
          : p
      );

      const nextProfile = recalculateProfileHeights(
        { ...state.profile, puntos: modifiedPoints },
        state.siteA.height_m,
        state.siteB.height_m,
        state.factorK,
        state.freqGhz,
        state.obstacles
      );

      return buildHopObstaclePatch(state, { pointTreeOverrides: nextOverrides }, nextProfile);
    });
  },

  // Restaura todos los árboles modificados del salto activo a sus valores satelitales iniciales.
  restoreAllPointTreeHeights: () => {
    set((state) => {
      if (!state.profile || !state.profile.puntos) {
        return buildHopObstaclePatch(state, { pointTreeOverrides: {} });
      }

      const modifiedPoints = state.profile.puntos.map((p) => ({
        ...p,
        altura_arbol_m: p.altura_arbol_auto_m ?? 0,
      }));

      const nextProfile = recalculateProfileHeights(
        { ...state.profile, puntos: modifiedPoints },
        state.siteA.height_m,
        state.siteB.height_m,
        state.factorK,
        state.freqGhz,
        state.obstacles
      );

      return buildHopObstaclePatch(state, { pointTreeOverrides: {} }, nextProfile);
    });
  },

  // Fija una altura uniforme a todos los árboles a lo largo del salto activo.
  setAllTreesHeight: (heightM) => {
    const state = get();
    if (!state.profile || !state.profile.puntos || state.profile.puntos.length === 0) return;
    const cleanH = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
    const edits: Record<number, number> = {};
    state.profile.puntos.forEach((p) => {
      edits[p.sample_index] = cleanH;
    });
    get().applyBulkPointTreeHeights(edits);
  },

  // Remueve completamente la vegetación arbórea únicamente en el salto activo.
  clearAllTrees: () => {
    get().setAllTreesHeight(0);
  },

  // Modifica la altura de árboles dentro de un rango de kilometraje específico del salto activo.
  setRangeTreeHeight: (startKm, endKm, heightM) => {
    const state = get();
    if (!state.profile || !state.profile.puntos || state.profile.puntos.length === 0) return;
    const cleanH = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
    const minK = Math.min(startKm, endKm);
    const maxK = Math.max(startKm, endKm);
    const edits: Record<number, number> = {};
    state.profile.puntos.forEach((p) => {
      if (p.distancia_km >= minK && p.distancia_km <= maxK) {
        edits[p.sample_index] = cleanH;
      }
    });
    get().applyBulkPointTreeHeights(edits);
  },

  // Asigna o modifica la altura de una edificación en una muestra puntual del salto activo.
  setPointBuildingHeight: (sampleIndex, heightM) => {
    const cleanHeight = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
    set((state) => {
      const nextOverrides = { ...state.pointBuildingOverrides, [sampleIndex]: cleanHeight };
      if (!state.profile || !state.profile.puntos) {
        return buildHopObstaclePatch(state, { pointBuildingOverrides: nextOverrides });
      }

      const modifiedPoints = state.profile.puntos.map((p) =>
        p.sample_index === sampleIndex
          ? {
              ...p,
              altura_edificio_m: cleanHeight,
              tipo_estructura: p.tipo_estructura || (cleanHeight > 0 ? 'edificio_manual' : null),
            }
          : p
      );

      const nextProfile = recalculateProfileHeights(
        { ...state.profile, puntos: modifiedPoints },
        state.siteA.height_m,
        state.siteB.height_m,
        state.factorK,
        state.freqGhz,
        state.obstacles
      );

      return buildHopObstaclePatch(state, { pointBuildingOverrides: nextOverrides }, nextProfile);
    });
  },

  // Restaura la altura satelital de edificaciones en una muestra puntual del salto activo.
  restorePointBuildingHeight: (sampleIndex) => {
    set((state) => {
      const nextOverrides = { ...state.pointBuildingOverrides };
      delete nextOverrides[sampleIndex];

      if (!state.profile || !state.profile.puntos) {
        return buildHopObstaclePatch(state, { pointBuildingOverrides: nextOverrides });
      }

      const modifiedPoints = state.profile.puntos.map((p) =>
        p.sample_index === sampleIndex
          ? { ...p, altura_edificio_m: p.altura_edificio_auto_m ?? 0 }
          : p
      );

      const nextProfile = recalculateProfileHeights(
        { ...state.profile, puntos: modifiedPoints },
        state.siteA.height_m,
        state.siteB.height_m,
        state.factorK,
        state.freqGhz,
        state.obstacles
      );

      return buildHopObstaclePatch(state, { pointBuildingOverrides: nextOverrides }, nextProfile);
    });
  },

  // Restaura todas las edificaciones modificadas del salto activo a sus valores satelitales.
  restoreAllPointBuildingHeights: () => {
    set((state) => {
      if (!state.profile || !state.profile.puntos) {
        return buildHopObstaclePatch(state, { pointBuildingOverrides: {} });
      }

      const modifiedPoints = state.profile.puntos.map((p) => ({
        ...p,
        altura_edificio_m: p.altura_edificio_auto_m ?? 0,
      }));

      const nextProfile = recalculateProfileHeights(
        { ...state.profile, puntos: modifiedPoints },
        state.siteA.height_m,
        state.siteB.height_m,
        state.factorK,
        state.freqGhz,
        state.obstacles
      );

      return buildHopObstaclePatch(state, { pointBuildingOverrides: {} }, nextProfile);
    });
  },

  // Aplica modificaciones masivas de alturas de edificios en un lote atómico sobre el salto activo.
  applyBulkPointBuildingHeights: (edits) => {
    set((state) => {
      const nextOverrides = { ...state.pointBuildingOverrides, ...edits };
      if (!state.profile || !state.profile.puntos) {
        return buildHopObstaclePatch(state, { pointBuildingOverrides: nextOverrides });
      }

      const modifiedPoints = state.profile.puntos.map((p) => {
        if (edits[p.sample_index] !== undefined) {
          const h = Math.max(0, Number.isFinite(edits[p.sample_index]) ? edits[p.sample_index] : 0);
          return {
            ...p,
            altura_edificio_m: h,
            tipo_estructura: p.tipo_estructura || (h > 0 ? 'edificio_manual' : null),
          };
        }
        return p;
      });

      const nextProfile = recalculateProfileHeights(
        { ...state.profile, puntos: modifiedPoints },
        state.siteA.height_m,
        state.siteB.height_m,
        state.factorK,
        state.freqGhz,
        state.obstacles
      );

      return buildHopObstaclePatch(state, { pointBuildingOverrides: nextOverrides }, nextProfile);
    });
  },

  // Fija una altura uniforme a todos los edificios a lo largo de la trayectoria del salto activo.
  setAllBuildingsHeight: (heightM) => {
    const state = get();
    if (!state.profile || !state.profile.puntos || state.profile.puntos.length === 0) return;
    const cleanH = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
    const edits: Record<number, number> = {};
    state.profile.puntos.forEach((p) => {
      edits[p.sample_index] = cleanH;
    });
    get().applyBulkPointBuildingHeights(edits);
  },

  // Remueve completamente las edificaciones únicamente en el salto activo.
  clearAllBuildings: () => {
    get().setAllBuildingsHeight(0);
  },

  // Modifica la altura de edificios dentro de un rango de distancia en kilómetros del salto activo.
  setRangeBuildingHeight: (startKm, endKm, heightM) => {
    const state = get();
    if (!state.profile || !state.profile.puntos || state.profile.puntos.length === 0) return;
    const cleanH = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
    const minK = Math.min(startKm, endKm);
    const maxK = Math.max(startKm, endKm);
    const edits: Record<number, number> = {};
    state.profile.puntos.forEach((p) => {
      if (p.distancia_km >= minK && p.distancia_km <= maxK) {
        edits[p.sample_index] = cleanH;
      }
    });
    get().applyBulkPointBuildingHeights(edits);
  },

  // Registra un obstáculo puntual manual (tanque, torre, bodega) en el salto activo.
  addObstacle: (obs) => {
    const newObs: ManualObstacle = {
      ...obs,
      id: `obs_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    };
    set((state) => buildHopObstaclePatch(state, { obstacles: [...state.obstacles, newObs] }));
    get().reapplyCanopyAndObstacles();
  },

  // Elimina un obstáculo manual de la lista del salto activo por su identificador único.
  removeObstacle: (id) => {
    set((state) =>
      buildHopObstaclePatch(state, { obstacles: state.obstacles.filter((o) => o.id !== id) })
    );
    get().reapplyCanopyAndObstacles();
  },

  // Alterna el estado activo/inactivo de un obstáculo manual en el salto activo.
  toggleObstacle: (id) => {
    set((state) =>
      buildHopObstaclePatch(state, {
        obstacles: state.obstacles.map((o) => (o.id === id ? { ...o, activo: !o.activo } : o)),
      })
    );
    get().reapplyCanopyAndObstacles();
  },

  // Modifica los parámetros de un obstáculo manual existente en el salto activo.
  updateObstacle: (id, updates) => {
    set((state) =>
      buildHopObstaclePatch(state, {
        obstacles: state.obstacles.map((o) => (o.id === id ? { ...o, ...updates } : o)),
      })
    );
    get().reapplyCanopyAndObstacles();
  },

  // Añade una zona de exclusión de vegetación por tramo en kilómetros en el salto activo.
  addExclusionZone: (zone) => {
    const newZone: ExclusionZone = {
      ...zone,
      id: `ex_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    };
    set((state) =>
      buildHopObstaclePatch(state, { exclusionZones: [...state.exclusionZones, newZone] })
    );
    get().reapplyCanopyAndObstacles();
  },

  // Remueve una zona de exclusión de vegetación de la lista del salto activo.
  removeExclusionZone: (id) => {
    set((state) =>
      buildHopObstaclePatch(state, {
        exclusionZones: state.exclusionZones.filter((z) => z.id !== id),
      })
    );
    get().reapplyCanopyAndObstacles();
  },
});
