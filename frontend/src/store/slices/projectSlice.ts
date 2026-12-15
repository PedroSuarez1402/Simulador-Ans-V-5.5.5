import {
  areAllHopsValid,
  hasValidSiteCoords,
  HopEquipmentConfig,
  HopObstacleConfig,
} from '../../types';
import {
  ProjectSlice,
  StoreGet,
  StoreSet,
} from '../types/linkStoreTypes';
import {
  buildDefaultHopEquipment,
  cpeToSiteConfig,
  createBlankCpeNode,
  createBlankSite,
  createEmptyHopObstacles,
  getHopEndpoints,
  hasValidCpeCoords,
  normalizePtpGraph,
} from '../helpers/linkStoreHelpers';
import { buildHopSelectionPatch } from '../helpers/ptpGraphMutations';
import { abortAllPendingCalculations } from '../helpers/abortCalculations';
import {
  buildBlankCloudProjectMeta,
  buildBlankWorkspacePatch,
} from '../helpers/workspaceResetHelper';
import {
  buildAnspProjectFile,
  computeDesignFingerprint,
  DEFAULT_PROJECT_SCHEMA_VERSION,
  extractPureDesignPayload,
  hydrateDesignPayloadToStatePatch,
} from '../../features/project/utils/designSerializer';

const triggerFreshCalculations = (get: StoreGet) => {
  const latest = get();
  if (latest.topologyMode === 'PMP') {
    if (
      hasValidSiteCoords(latest.pmpAp) &&
      latest.pmpCpes.some((c) => hasValidCpeCoords(c))
    ) {
      void get().recalculatePmp();
    }
    return;
  }

  const anyValidHop = latest.hops.some((_, idx) => {
    const { fromNode, toNode } = getHopEndpoints(latest.nodes, latest.hops, idx);
    return hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode);
  });
  if (latest.hops.length > 1 && anyValidHop) {
    void get().recalculateChain();
    return;
  }
  if (hasValidSiteCoords(latest.siteA) && hasValidSiteCoords(latest.siteB)) {
    void get().recalculateProfile();
  }
};

// Crea el slice de persistencia Cloud-First, exportación/carga portátil (.ansp) e ingesta KMZ.
export const createProjectSlice = (set: StoreSet, get: StoreGet): ProjectSlice => ({
  cloudProject: buildBlankCloudProjectMeta(),

  exportProjectAnsp: (customProjectName) => {
    const st = get();
    const effectiveName = customProjectName || st.cloudProject?.nombre || undefined;
    return buildAnspProjectFile(st, effectiveName);
  },

  loadProjectAnsp: (rawPayload) => {
    if (!rawPayload || typeof rawPayload !== 'object') {
      return { ok: false, projectName: '', error: 'El archivo .ansp no contiene un JSON válido.' };
    }

    const incoming =
      rawPayload.format === 'ANSLINKS_PROJECT' && rawPayload.state
        ? rawPayload.state
        : rawPayload;

    if (
      typeof incoming !== 'object' ||
      (!Array.isArray(incoming.sites) && !incoming.siteA && !incoming.pmpAp)
    ) {
      return {
        ok: false,
        projectName: '',
        error: 'Estructura de proyecto .ansp no reconocida o incompleta.',
      };
    }

    abortAllPendingCalculations();
    const current = get();
    const defaultEq = buildDefaultHopEquipment(current.radios, current.antennas);
    const patch = hydrateDesignPayloadToStatePatch(
      incoming,
      {
        radios: current.radios,
        antennas: current.antennas,
        fallbackRadioId: defaultEq.radioAId,
        fallbackAntennaId: defaultEq.antennaAId,
      },
      { clearDerived: false }
    );

    const projectName = String(rawPayload.project_name || 'Proyecto Restaurado').trim();
    set({
      ...patch,
      cloudProject: {
        uuid: null,
        nombre: projectName,
        descripcion: '',
        version: null,
        schemaVersion: String(rawPayload.version || DEFAULT_PROJECT_SCHEMA_VERSION),
        lastSavedAt: null,
        lastSyncedFingerprint: null,
      },
    });

    const latest = get();
    if (latest.topologyMode === 'PMP') {
      if (
        !latest.pmpResults &&
        hasValidSiteCoords(latest.pmpAp) &&
        latest.pmpCpes.some((c) => hasValidCpeCoords(c))
      ) {
        void get().recalculatePmp();
      }
    } else {
      const hasPendingValidHops = latest.hops.some((_, idx) => {
        const { fromNode, toNode } = getHopEndpoints(latest.nodes, latest.hops, idx);
        if (!hasValidSiteCoords(fromNode) || !hasValidSiteCoords(toNode)) return false;
        return !latest.hopProfilesByIndex?.[idx]?.puntos?.length || !latest.hopBudgetsByIndex?.[idx];
      });
      const needsChainCalc =
        latest.hops.length > 1 &&
        (hasPendingValidHops ||
          ((!latest.chainProfile || !latest.chainBudget) &&
            areAllHopsValid(latest.nodes, latest.hops)));

      if (needsChainCalc) {
        // recalculateChain prioriza activeHopIndex primero y encola los demás saltos de uno en uno (concurrencia = 1)
        void get().recalculateChain();
      } else if (hasValidSiteCoords(latest.siteA) && hasValidSiteCoords(latest.siteB)) {
        if (!latest.profile) {
          void get().recalculateProfile();
        } else if (!latest.budget) {
          void get().recalculateBudget();
        }
      }
    }

    return { ok: true, projectName };
  },

  loadCloudProject: (project) => {
    abortAllPendingCalculations();
    const current = get();
    const defaultEq = buildDefaultHopEquipment(current.radios, current.antennas);
    const patch = hydrateDesignPayloadToStatePatch(
      project.design_payload,
      {
        radios: current.radios,
        antennas: current.antennas,
        fallbackRadioId: defaultEq.radioAId,
        fallbackAntennaId: defaultEq.antennaAId,
      },
      { clearDerived: true }
    );

    const nextStateForFingerprint = { ...current, ...patch };
    const fingerprint = computeDesignFingerprint(extractPureDesignPayload(nextStateForFingerprint));

    set({
      ...patch,
      cloudProject: {
        uuid: project.uuid,
        nombre: project.nombre,
        descripcion: project.descripcion || '',
        version: project.version,
        schemaVersion: project.schema_version || DEFAULT_PROJECT_SCHEMA_VERSION,
        lastSavedAt: project.updated_at || new Date().toISOString(),
        lastSyncedFingerprint: fingerprint,
      },
    });

    triggerFreshCalculations(get);
  },

  markCloudProjectSaved: (project, savedPayload) => {
    const st = get();
    const pureDesign = savedPayload || extractPureDesignPayload(st);
    const fingerprint = computeDesignFingerprint(pureDesign);
    set({
      cloudProject: {
        uuid: project.uuid,
        nombre: project.nombre,
        descripcion: project.descripcion || '',
        version: project.version,
        schemaVersion: project.schema_version || DEFAULT_PROJECT_SCHEMA_VERSION,
        lastSavedAt: project.updated_at || new Date().toISOString(),
        lastSyncedFingerprint: fingerprint,
      },
    });
  },

  updateCloudProjectMetadata: (updates) => {
    set((state) => ({
      cloudProject: {
        ...state.cloudProject,
        ...(updates.nombre !== undefined ? { nombre: updates.nombre } : {}),
        ...(updates.descripcion !== undefined ? { descripcion: updates.descripcion } : {}),
        ...(updates.version !== undefined ? { version: updates.version } : {}),
        ...(updates.lastSavedAt !== undefined ? { lastSavedAt: updates.lastSavedAt } : {}),
      },
    }));
  },

  unlinkCloudProject: (nextName) => {
    set((state) => ({
      cloudProject: {
        ...state.cloudProject,
        uuid: null,
        version: null,
        lastSavedAt: null,
        lastSyncedFingerprint: null,
        ...(nextName !== undefined ? { nombre: nextName } : {}),
      },
    }));
  },

  startNewProject: () => {
    abortAllPendingCalculations();
    const current = get();
    const blankPatch = buildBlankWorkspacePatch(current.radios, current.antennas);
    const baselineFingerprint = computeDesignFingerprint(
      extractPureDesignPayload({ ...current, ...blankPatch })
    );

    set({
      ...blankPatch,
      cloudProject: {
        ...buildBlankCloudProjectMeta(),
        lastSyncedFingerprint: baselineFingerprint,
      },
    });
  },

  syncCleanDraftBaseline: () => {
    const st = get();
    if (st.cloudProject?.uuid || st.cloudProject?.lastSyncedFingerprint) {
      return;
    }
    const isBlankWorkspace =
      !hasValidSiteCoords(st.siteA) &&
      !hasValidSiteCoords(st.siteB) &&
      !hasValidSiteCoords(st.pmpAp) &&
      st.hops.length <= 1 &&
      st.obstacles.length === 0 &&
      st.exclusionZones.length === 0;
    if (!isBlankWorkspace) return;

    const baselineFingerprint = computeDesignFingerprint(extractPureDesignPayload(st));
    set((state) => ({
      cloudProject: {
        ...state.cloudProject,
        lastSyncedFingerprint: baselineFingerprint,
      },
    }));
  },

  applyKmzToPtpSites: (assignedSites) => {
    if (!assignedSites || assignedSites.length === 0) return;
    const state = get();
    const nextSites = [...assignedSites];
    if (nextSites.length === 1) {
      nextSites.push(state.sites[1] || createBlankSite(30.0));
    }

    const kmzGraph = normalizePtpGraph(nextSites);
    const defaultEq = buildDefaultHopEquipment(state.radios, state.antennas);
    const freshEquipmentMap: Record<number, HopEquipmentConfig> = {};
    const freshObstaclesMap: Record<number, HopObstacleConfig> = {};
    kmzGraph.hops.forEach((_, idx) => {
      freshEquipmentMap[idx] = { ...defaultEq };
      freshObstaclesMap[idx] = createEmptyHopObstacles();
    });

    const { fromNode, toNode, ...selectionPatch } = buildHopSelectionPatch(
      state,
      kmzGraph.nodes,
      kmzGraph.hops,
      0,
      {
        hopEquipmentByIndex: freshEquipmentMap,
        hopObstaclesByIndex: freshObstaclesMap,
        hopProfilesByIndex: {},
        hopBudgetsByIndex: {},
      }
    );

    set({
      topologyMode: 'PTP_MULTIHOP',
      sites: kmzGraph.sites,
      nodes: kmzGraph.nodes,
      hops: kmzGraph.hops,
      ...selectionPatch,
      chainProfile: null,
      chainBudget: null,
      profileError: null,
      budgetError: null,
    });

    if (kmzGraph.hops.length > 1 && areAllHopsValid(kmzGraph.nodes, kmzGraph.hops)) {
      void get().recalculateChain();
    } else if (hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode)) {
      void get().recalculateProfile();
    }
  },

  applyKmzToPmp: (apSite, newCpes, replaceExistingCpes = true) => {
    const state = get();
    const nextAp = apSite || state.pmpAp;
    const baseCpes = replaceExistingCpes
      ? []
      : state.pmpCpes.filter((c) => hasValidCpeCoords(c));
    const mergedCpes = [...baseCpes, ...newCpes];
    const finalCpes =
      mergedCpes.length > 0 ? mergedCpes : [createBlankCpeNode(0)];
    const firstActive = finalCpes[0];

    set({
      topologyMode: 'PMP',
      pmpAp: nextAp,
      pmpCpes: finalCpes,
      activeCpeId: firstActive.id,
      siteA: nextAp,
      siteB: cpeToSiteConfig(firstActive),
      pmpResults: null,
      profile: null,
      budget: null,
      pmpError: null,
      profileError: null,
    });

    if (hasValidSiteCoords(nextAp) && finalCpes.some((c) => hasValidCpeCoords(c))) {
      void get().recalculatePmp();
    }
  },
});
