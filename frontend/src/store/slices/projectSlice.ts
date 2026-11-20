import {
  areAllHopsValid,
  hasValidSiteCoords,
  HopEquipmentConfig,
  HopObstacleConfig,
  ProfileResponse,
  RFBudgetResponse,
  SiteConfig,
  TopologyMode,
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
import {
  buildHopSelectionPatch,
  snapshotActiveHopState,
} from '../helpers/ptpGraphMutations';

// Crea el slice de persistencia, exportación/carga nativa (.ansp) e ingesta KMZ con aislamiento por salto.
export const createProjectSlice = (set: StoreSet, get: StoreGet): ProjectSlice => ({
  // Exporta el estado íntegro del enlace o red a un archivo estructurado .ansp.
  exportProjectAnsp: (customProjectName) => {
    const st = get();
    const snapped = snapshotActiveHopState(st);
    const rA = st.radios.find((r) => r.id === st.selectedRadioAId);
    const rB = st.radios.find((r) => r.id === st.selectedRadioBId);
    const aA = st.antennas.find((a) => a.id === st.selectedAntennaAId);
    const aB = st.antennas.find((a) => a.id === st.selectedAntennaBId);

    let defaultName = 'Proyecto_ANSLINKS';
    if (st.topologyMode === 'PMP') {
      const apLabel = (st.pmpAp.name || 'AP').trim();
      defaultName = `Sector_PMP_${apLabel}`;
    } else if (st.hops.length > 1) {
      const first = (st.nodes[0]?.name || 'Sitio_A').trim();
      const last = (st.nodes[st.nodes.length - 1]?.name || 'Destino').trim();
      defaultName = `Red_MultiSalto_${first}_a_${last}`;
    } else {
      const sA = (st.siteA.name || 'Nodo_A').trim();
      const sB = (st.siteB.name || 'Nodo_B').trim();
      defaultName = `Enlace_${sA}_a_${sB}`;
    }

    return {
      format: 'ANSLINKS_PROJECT',
      version: '2.1',
      saved_at: new Date().toISOString(),
      project_name: (customProjectName || defaultName).trim(),
      state: {
        topologyMode: st.topologyMode,
        siteA: st.siteA,
        siteB: st.siteB,
        sites: st.sites,
        nodes: st.nodes,
        hops: st.hops,
        activeHopIndex: st.activeHopIndex,
        pmpAp: st.pmpAp,
        pmpCpes: st.pmpCpes,
        activeCpeId: st.activeCpeId,
        freqGhz: st.freqGhz,
        factorK: st.factorK,
        samples: st.samples,
        smoothing: st.smoothing,
        selectedRadioAId: st.selectedRadioAId,
        selectedRadioBId: st.selectedRadioBId,
        selectedAntennaAId: st.selectedAntennaAId,
        selectedAntennaBId: st.selectedAntennaBId,
        equipmentSnapshots: {
          radioA: rA ? { fabricante: rA.fabricante, modelo: rA.modelo } : null,
          radioB: rB ? { fabricante: rB.fabricante, modelo: rB.modelo } : null,
          antennaA: aA ? { fabricante: aA.fabricante, modelo: aA.modelo } : null,
          antennaB: aB ? { fabricante: aB.fabricante, modelo: aB.modelo } : null,
        },
        symmetricEquipment: st.symmetricEquipment,
        hopEquipmentByIndex: snapped.hopEquipmentByIndex,
        hopObstaclesByIndex: snapped.hopObstaclesByIndex,
        hopProfilesByIndex: snapped.hopProfilesByIndex,
        hopBudgetsByIndex: snapped.hopBudgetsByIndex,
        txPowerDbm: st.txPowerDbm,
        channelMhz: st.channelMhz,
        requiredCapacityMbps: st.requiredCapacityMbps,
        additionalLossesDb: st.additionalLossesDb,
        rxSensitivityDbm: st.rxSensitivityDbm,
        minFadeMarginDb: st.minFadeMarginDb,
        obstacles: st.obstacles,
        exclusionZones: st.exclusionZones,
        pointTreeOverrides: st.pointTreeOverrides,
        pointBuildingOverrides: st.pointBuildingOverrides,
        eeProject: st.eeProject,
        profile: st.profile,
        budget: st.budget,
        chainProfile: st.chainProfile,
        chainBudget: st.chainBudget,
        pmpResults: st.pmpResults,
      },
    };
  },

  // Carga e hidrata un archivo de proyecto .ansp restaurando equipos, alturas y obstáculos por salto.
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

    const current = get();
    const resolveRadioId = (
      savedId: number | null | undefined,
      snap?: { fabricante: string; modelo: string } | null
    ): number | null => {
      if (savedId !== null && savedId !== undefined && current.radios.some((r) => r.id === savedId)) {
        return savedId;
      }
      if (snap) {
        const match = current.radios.find(
          (r) =>
            r.fabricante.toLowerCase() === snap.fabricante.toLowerCase() &&
            r.modelo.toLowerCase() === snap.modelo.toLowerCase()
        );
        if (match) return match.id;
      }
      return savedId ?? current.selectedRadioAId;
    };

    const resolveAntennaId = (
      savedId: number | null | undefined,
      snap?: { fabricante: string; modelo: string } | null
    ): number | null => {
      if (savedId !== null && savedId !== undefined && current.antennas.some((a) => a.id === savedId)) {
        return savedId;
      }
      if (snap) {
        const match = current.antennas.find(
          (a) =>
            a.fabricante.toLowerCase() === snap.fabricante.toLowerCase() &&
            a.modelo.toLowerCase() === snap.modelo.toLowerCase()
        );
        if (match) return match.id;
      }
      return savedId ?? current.selectedAntennaAId;
    };

    const mode: TopologyMode =
      incoming.topologyMode === 'PMP' ? 'PMP' : 'PTP_MULTIHOP';

    const restoredSites: SiteConfig[] =
      Array.isArray(incoming.sites) && incoming.sites.length >= 2
        ? incoming.sites
        : [
            incoming.siteA || createBlankSite(24.0),
            incoming.siteB || createBlankSite(30.0),
          ];

    const restoredGraph = normalizePtpGraph(
      restoredSites,
      incoming.nodes,
      incoming.hops
    );

    const hopIdx = Math.min(
      Math.max(0, Number(incoming.activeHopIndex) || 0),
      Math.max(0, restoredGraph.hops.length - 1)
    );

    const restoredPmpAp: SiteConfig = incoming.pmpAp || {
      name: 'Estación Base (AP)',
      lat: null,
      lon: null,
      height_m: 30.0,
    };
    const restoredPmpCpes =
      Array.isArray(incoming.pmpCpes) && incoming.pmpCpes.length > 0
        ? incoming.pmpCpes
        : [createBlankCpeNode(0), createBlankCpeNode(1)];
    const restoredActiveCpe =
      restoredPmpCpes.find((c: any) => c.id === incoming.activeCpeId) || restoredPmpCpes[0];

    const snaps = incoming.equipmentSnapshots || {};
    const rAId = resolveRadioId(incoming.selectedRadioAId, snaps.radioA);
    const rBId = resolveRadioId(incoming.selectedRadioBId, snaps.radioB);
    const aAId = resolveAntennaId(incoming.selectedAntennaAId, snaps.antennaA);
    const aBId = resolveAntennaId(incoming.selectedAntennaBId, snaps.antennaB);
    const incomingSym =
      incoming.symmetricEquipment !== undefined ? Boolean(incoming.symmetricEquipment) : true;
    const incomingFreq = Number(incoming.freqGhz) || 6.14;
    const incomingK = Number(incoming.factorK) || 1.333;
    const incomingSamples = Number(incoming.samples) || 256;
    const incomingSmoothing = incoming.smoothing !== undefined ? Boolean(incoming.smoothing) : true;
    const incomingTxPower = Number.isFinite(Number(incoming.txPowerDbm))
      ? Number(incoming.txPowerDbm)
      : 24.0;
    const incomingChannel = Number(incoming.channelMhz) || 80;
    const incomingReqCap = Number(incoming.requiredCapacityMbps) || 500.0;
    const incomingLosses = Number.isFinite(Number(incoming.additionalLossesDb))
      ? Number(incoming.additionalLossesDb)
      : 2.0;
    const incomingSens = Number(incoming.rxSensitivityDbm) || -86.0;
    const incomingMinMargin = Number(incoming.minFadeMarginDb) || 28.0;

    const restoredHopEquipment: Record<number, HopEquipmentConfig> =
      incoming.hopEquipmentByIndex && typeof incoming.hopEquipmentByIndex === 'object'
        ? { ...incoming.hopEquipmentByIndex }
        : {};
    if (!restoredHopEquipment[hopIdx]) {
      restoredHopEquipment[hopIdx] = {
        radioAId: rAId,
        radioBId: rBId,
        antennaAId: aAId,
        antennaBId: aBId,
        symmetric: incomingSym,
        freqGhz: incomingFreq,
        factorK: incomingK,
        samples: incomingSamples,
        smoothing: incomingSmoothing,
        txPowerDbm: incomingTxPower,
        channelMhz: incomingChannel,
        requiredCapacityMbps: incomingReqCap,
        additionalLossesDb: incomingLosses,
        rxSensitivityDbm: incomingSens,
        minFadeMarginDb: incomingMinMargin,
      };
    }

    const restoredHopObstacles: Record<number, HopObstacleConfig> =
      incoming.hopObstaclesByIndex && typeof incoming.hopObstaclesByIndex === 'object'
        ? { ...incoming.hopObstaclesByIndex }
        : {
            [hopIdx]: {
              obstacles: Array.isArray(incoming.obstacles) ? incoming.obstacles : [],
              exclusionZones: Array.isArray(incoming.exclusionZones) ? incoming.exclusionZones : [],
              pointTreeOverrides:
                incoming.pointTreeOverrides && typeof incoming.pointTreeOverrides === 'object'
                  ? incoming.pointTreeOverrides
                  : {},
              pointBuildingOverrides:
                incoming.pointBuildingOverrides && typeof incoming.pointBuildingOverrides === 'object'
                  ? incoming.pointBuildingOverrides
                  : {},
            },
          };

    const restoredHopProfiles: Record<number, ProfileResponse | null> =
      incoming.hopProfilesByIndex && typeof incoming.hopProfilesByIndex === 'object'
        ? { ...incoming.hopProfilesByIndex }
        : incoming.profile
        ? { [hopIdx]: incoming.profile }
        : {};

    const restoredHopBudgets: Record<number, RFBudgetResponse | null> =
      incoming.hopBudgetsByIndex && typeof incoming.hopBudgetsByIndex === 'object'
        ? { ...incoming.hopBudgetsByIndex }
        : incoming.budget
        ? { [hopIdx]: incoming.budget }
        : {};

    const hopEnd = getHopEndpoints(restoredGraph.nodes, restoredGraph.hops, hopIdx);
    const activeSiteA =
      mode === 'PMP'
        ? restoredPmpAp
        : {
            name: hopEnd.fromNode.name,
            lat: hopEnd.fromNode.lat,
            lon: hopEnd.fromNode.lon,
            height_m: hopEnd.fromNode.height_m,
          };
    const activeSiteB =
      mode === 'PMP'
        ? cpeToSiteConfig(restoredActiveCpe)
        : {
            name: hopEnd.toNode.name,
            lat: hopEnd.toNode.lat,
            lon: hopEnd.toNode.lon,
            height_m: hopEnd.toNode.height_m,
          };

    const ptpSelectionPatch =
      mode === 'PTP_MULTIHOP'
        ? buildHopSelectionPatch(current, restoredGraph.nodes, restoredGraph.hops, hopIdx, {
            hopEquipmentByIndex: restoredHopEquipment,
            hopObstaclesByIndex: restoredHopObstacles,
            hopProfilesByIndex: restoredHopProfiles,
            hopBudgetsByIndex: restoredHopBudgets,
          })
        : {};

    set({
      topologyMode: mode,
      sites: restoredGraph.sites,
      nodes: restoredGraph.nodes,
      hops: restoredGraph.hops,
      activeHopIndex: hopIdx,
      siteA: activeSiteA,
      siteB: activeSiteB,
      pmpAp: restoredPmpAp,
      pmpCpes: restoredPmpCpes,
      activeCpeId: restoredActiveCpe.id,
      freqGhz: incomingFreq,
      factorK: incomingK,
      samples: incomingSamples,
      smoothing: incomingSmoothing,
      selectedRadioAId: rAId,
      selectedRadioBId: rBId,
      selectedAntennaAId: aAId,
      selectedAntennaBId: aBId,
      symmetricEquipment: incomingSym,
      hopEquipmentByIndex: restoredHopEquipment,
      hopObstaclesByIndex: restoredHopObstacles,
      hopProfilesByIndex: restoredHopProfiles,
      hopBudgetsByIndex: restoredHopBudgets,
      txPowerDbm: incomingTxPower,
      channelMhz: incomingChannel,
      requiredCapacityMbps: incomingReqCap,
      additionalLossesDb: incomingLosses,
      rxSensitivityDbm: incomingSens,
      minFadeMarginDb: incomingMinMargin,
      obstacles: Array.isArray(incoming.obstacles) ? incoming.obstacles : [],
      exclusionZones: Array.isArray(incoming.exclusionZones) ? incoming.exclusionZones : [],
      pointTreeOverrides:
        incoming.pointTreeOverrides && typeof incoming.pointTreeOverrides === 'object'
          ? incoming.pointTreeOverrides
          : {},
      pointBuildingOverrides:
        incoming.pointBuildingOverrides && typeof incoming.pointBuildingOverrides === 'object'
          ? incoming.pointBuildingOverrides
          : {},
      eeProject: incoming.eeProject || 'proyecto-radio-enlace',
      profile: incoming.profile || null,
      budget: incoming.budget || null,
      ...ptpSelectionPatch,
      chainProfile: incoming.chainProfile || null,
      chainBudget: incoming.chainBudget || null,
      pmpResults: incoming.pmpResults || null,
      profileError: null,
      budgetError: null,
      chainError: null,
      pmpError: null,
    });

    if (mode === 'PMP') {
      if (
        !incoming.pmpResults &&
        hasValidSiteCoords(restoredPmpAp) &&
        restoredPmpCpes.some((c: any) => hasValidCpeCoords(c))
      ) {
        get().recalculatePmp();
      }
    } else {
      const latest = get();
      if (!latest.profile && hasValidSiteCoords(latest.siteA) && hasValidSiteCoords(latest.siteB)) {
        get().recalculateProfile();
      }
      if (
        !incoming.chainProfile &&
        restoredGraph.hops.length > 1 &&
        areAllHopsValid(restoredGraph.nodes, restoredGraph.hops)
      ) {
        get().recalculateChain();
      }
    }

    return {
      ok: true,
      projectName: rawPayload.project_name || 'Proyecto Restaurado',
    };
  },

  // Aplica sitios importados desde archivo KMZ/KML a la cadena PTP Multi-Salto inicializando cada salto de forma independiente.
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

    if (hasValidSiteCoords(fromNode) && hasValidSiteCoords(toNode)) {
      get().recalculateProfile();
    }
    if (kmzGraph.hops.length > 1 && areAllHopsValid(kmzGraph.nodes, kmzGraph.hops)) {
      get().recalculateChain();
    }
  },

  // Aplica marcas de posición KMZ al sector multipunto PMP como AP y CPEs.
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
      get().recalculatePmp();
    }
  },
});
