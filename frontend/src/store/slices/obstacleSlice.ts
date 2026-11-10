import {
  ExclusionZone,
  ManualObstacle,
} from '../../types';
import {
  ObstacleSlice,
  StoreGet,
  StoreSet,
} from '../types/linkStoreTypes';
import { recalculateProfileHeights } from '../helpers/linkStoreHelpers';

// Crea el slice para manipulación de árboles, edificios y zonas de exclusión.
export const createObstacleSlice = (set: StoreSet, get: StoreGet): ObstacleSlice => ({
  obstacles: [],
  exclusionZones: [],
  pointTreeOverrides: {},
  pointBuildingOverrides: {},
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

  // Ajusta manualmente la altura del dosel arbóreo en una muestra puntual.
  setPointTreeHeight: (sampleIndex, heightM) => {
    const cleanHeight = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
    set((state) => {
      const nextOverrides = { ...state.pointTreeOverrides, [sampleIndex]: cleanHeight };
      if (!state.profile || !state.profile.puntos) {
        return { pointTreeOverrides: nextOverrides };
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

      return {
        pointTreeOverrides: nextOverrides,
        profile: nextProfile,
      };
    });
  },

  // Aplica múltiples modificaciones de altura arbórea en un solo lote atómico.
  applyBulkPointTreeHeights: (edits) => {
    set((state) => {
      const nextOverrides = { ...state.pointTreeOverrides, ...edits };
      if (!state.profile || !state.profile.puntos) {
        return { pointTreeOverrides: nextOverrides };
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

      return {
        pointTreeOverrides: nextOverrides,
        profile: nextProfile,
      };
    });
  },

  // Restaura la altura arbórea satelital original en una muestra específica.
  restorePointTreeHeight: (sampleIndex) => {
    set((state) => {
      const nextOverrides = { ...state.pointTreeOverrides };
      delete nextOverrides[sampleIndex];

      if (!state.profile || !state.profile.puntos) {
        return { pointTreeOverrides: nextOverrides };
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

      return {
        pointTreeOverrides: nextOverrides,
        profile: nextProfile,
      };
    });
  },

  // Restaura todos los árboles modificados a sus valores satelitales iniciales.
  restoreAllPointTreeHeights: () => {
    set((state) => {
      if (!state.profile || !state.profile.puntos) {
        return { pointTreeOverrides: {} };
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

      return {
        pointTreeOverrides: {},
        profile: nextProfile,
      };
    });
  },

  // Fija una altura uniforme a todos los árboles a lo largo del radioenlace.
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

  // Remueve completamente la vegetación arbórea en todo el enlace.
  clearAllTrees: () => {
    get().setAllTreesHeight(0);
  },

  // Modifica la altura de árboles dentro de un rango de kilometraje específico.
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

  // Asigna o modifica la altura de una edificación en una muestra puntual.
  setPointBuildingHeight: (sampleIndex, heightM) => {
    const cleanHeight = Math.max(0, Number.isFinite(heightM) ? heightM : 0);
    set((state) => {
      const nextOverrides = { ...state.pointBuildingOverrides, [sampleIndex]: cleanHeight };
      if (!state.profile || !state.profile.puntos) {
        return { pointBuildingOverrides: nextOverrides };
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

      return {
        pointBuildingOverrides: nextOverrides,
        profile: nextProfile,
      };
    });
  },

  // Restaura la altura satelital de edificaciones en una muestra puntual.
  restorePointBuildingHeight: (sampleIndex) => {
    set((state) => {
      const nextOverrides = { ...state.pointBuildingOverrides };
      delete nextOverrides[sampleIndex];

      if (!state.profile || !state.profile.puntos) {
        return { pointBuildingOverrides: nextOverrides };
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

      return {
        pointBuildingOverrides: nextOverrides,
        profile: nextProfile,
      };
    });
  },

  // Restaura todas las edificaciones modificadas a sus valores satelitales.
  restoreAllPointBuildingHeights: () => {
    set((state) => {
      if (!state.profile || !state.profile.puntos) {
        return { pointBuildingOverrides: {} };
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

      return {
        pointBuildingOverrides: {},
        profile: nextProfile,
      };
    });
  },

  // Aplica modificaciones masivas de alturas de edificios en un lote atómico.
  applyBulkPointBuildingHeights: (edits) => {
    set((state) => {
      const nextOverrides = { ...state.pointBuildingOverrides, ...edits };
      if (!state.profile || !state.profile.puntos) {
        return { pointBuildingOverrides: nextOverrides };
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

      return {
        pointBuildingOverrides: nextOverrides,
        profile: nextProfile,
      };
    });
  },

  // Fija una altura uniforme a todos los edificios a lo largo de la trayectoria.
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

  // Remueve completamente las edificaciones a lo largo del perfil.
  clearAllBuildings: () => {
    get().setAllBuildingsHeight(0);
  },

  // Modifica la altura de edificios dentro de un rango de distancia en kilómetros.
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

  // Registra un obstáculo puntual manual (tanque, torre, bodega) en la trayectoria.
  addObstacle: (obs) => {
    const newObs: ManualObstacle = {
      ...obs,
      id: `obs_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    };
    set((state) => ({ obstacles: [...state.obstacles, newObs] }));
    get().reapplyCanopyAndObstacles();
  },

  // Elimina un obstáculo manual de la lista por su identificador único.
  removeObstacle: (id) => {
    set((state) => ({ obstacles: state.obstacles.filter((o) => o.id !== id) }));
    get().reapplyCanopyAndObstacles();
  },

  // Alterna el estado activo/inactivo de un obstáculo manual.
  toggleObstacle: (id) => {
    set((state) => ({
      obstacles: state.obstacles.map((o) => (o.id === id ? { ...o, activo: !o.activo } : o)),
    }));
    get().reapplyCanopyAndObstacles();
  },

  // Modifica los parámetros de un obstáculo manual existente.
  updateObstacle: (id, updates) => {
    set((state) => ({
      obstacles: state.obstacles.map((o) => (o.id === id ? { ...o, ...updates } : o)),
    }));
    get().reapplyCanopyAndObstacles();
  },

  // Añade una zona de exclusión de vegetación por tramo en kilómetros.
  addExclusionZone: (zone) => {
    const newZone: ExclusionZone = {
      ...zone,
      id: `ex_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    };
    set((state) => ({ exclusionZones: [...state.exclusionZones, newZone] }));
    get().reapplyCanopyAndObstacles();
  },

  // Remueve una zona de exclusión de vegetación de la lista.
  removeExclusionZone: (id) => {
    set((state) => ({ exclusionZones: state.exclusionZones.filter((z) => z.id !== id) }));
    get().reapplyCanopyAndObstacles();
  },
});

