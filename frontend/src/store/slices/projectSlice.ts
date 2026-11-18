import {
  areAllHopsValid,
  hasValidSiteCoords,
  SiteConfig,
  TopologyMode,
} from '../../types';
import {
  ProjectSlice,
  StoreGet,
  StoreSet,
} from '../types/linkStoreTypes';
import {
  cpeToSiteConfig,
  createBlankCpeNode,
  createBlankSite,
  getHopEndpoints,
  hasValidCpeCoords,
  normalizePtpGraph,
} from '../helpers/linkStoreHelpers';

// Crea el slice de persistencia, exportación/carga nativa (.ansp) e ingesta KMZ.
export const createProjectSlice = (set: StoreSet, get: StoreGet): ProjectSlice => ({
  // Exporta el estado íntegro del enlace o red a un archivo estructurado .ansp.
  exportProjectAnsp: (customProjectName) => {
    const st = get();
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
      version: '2.0',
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
        hopEquipmentByIndex: st.hopEquipmentByIndex,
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

  // Carga e hidrata un archivo de proyecto .ansp restaurando equipos y geometrías.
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

    const snaps = incoming.equipmentSnapshots || {};
    const rAId = resolveRadioId(incoming.selectedRadioAId, snaps.radioA);
    const rBId = resolveRadioId(incoming.selectedRadioBId, snaps.radioB);
    const aAId = resolveAntennaId(incoming.selectedAntennaAId, snaps.antennaA);
    const aBId = resolveAntennaId(incoming.selectedAntennaBId, snaps.antennaB);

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
      freqGhz: Number(incoming.freqGhz) || 6.14,
      factorK: Number(incoming.factorK) || 1.333,
      samples: Number(incoming.samples) || 256,
      smoothing: incoming.smoothing !== undefined ? Boolean(incoming.smoothing) : true,
      selectedRadioAId: rAId,
      selectedRadioBId: rBId,
      selectedAntennaAId: aAId,
      selectedAntennaBId: aBId,
      symmetricEquipment:
        incoming.symmetricEquipment !== undefined ? Boolean(incoming.symmetricEquipment) : true,
      hopEquipmentByIndex:
        incoming.hopEquipmentByIndex && typeof incoming.hopEquipmentByIndex === 'object'
          ? incoming.hopEquipmentByIndex
          : {},
      txPowerDbm: Number.isFinite(Number(incoming.txPowerDbm))
        ? Number(incoming.txPowerDbm)
        : 24.0,
      channelMhz: Number(incoming.channelMhz) || 80,
      requiredCapacityMbps: Number(incoming.requiredCapacityMbps) || 500.0,
      additionalLossesDb: Number.isFinite(Number(incoming.additionalLossesDb))
        ? Number(incoming.additionalLossesDb)
        : 2.0,
      rxSensitivityDbm: Number(incoming.rxSensitivityDbm) || -86.0,
      minFadeMarginDb: Number(incoming.minFadeMarginDb) || 28.0,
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
      if (!incoming.profile && hasValidSiteCoords(activeSiteA) && hasValidSiteCoords(activeSiteB)) {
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

  // Aplica sitios importados desde archivo KMZ/KML a la cadena PTP Multi-Salto.
  applyKmzToPtpSites: (assignedSites) => {
    if (!assignedSites || assignedSites.length === 0) return;
    const state = get();
    let nextSites = [...assignedSites];
    if (nextSites.length === 1) {
      nextSites.push(state.sites[1] || createBlankSite(30.0));
    }

    const kmzGraph = normalizePtpGraph(nextSites);
    set({
      topologyMode: 'PTP_MULTIHOP',
      sites: kmzGraph.sites,
      nodes: kmzGraph.nodes,
      hops: kmzGraph.hops,
      activeHopIndex: 0,
      siteA: kmzGraph.sites[0],
      siteB: kmzGraph.sites[1],
      profile: null,
      budget: null,
      chainProfile: null,
      chainBudget: null,
      profileError: null,
      budgetError: null,
    });

    if (hasValidSiteCoords(kmzGraph.sites[0]) && hasValidSiteCoords(kmzGraph.sites[1])) {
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

