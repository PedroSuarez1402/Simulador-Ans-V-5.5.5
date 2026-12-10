import { useState, useEffect, useMemo } from 'react';
import { useLinkStore, hasValidCpeCoords } from '../../../store/useLinkStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { RADIO_PERMISSIONS } from '../../../config/suiteConfig';
import {
  downloadChainInstallationReportPdf,
  downloadChainKmz3D,
  downloadInstallationReportPdf,
  downloadLinkKmz3D,
  fetchChainBOM,
  fetchDefaultBOM,
} from '../../../services/api';
import {
  areAllHopsValid,
  BOMItem,
  ChainHopReportConfig,
  hasValidSiteCoords,
  PmpCpeNode,
  RFBudgetResponse,
  SiteConfig,
} from '../../../types';
import {
  computeBearingDeg,
  computeDistanceKm,
  computeTiltDeg,
} from '../components/reportHelpers';
import { resolveAntennaGainDbi } from '../../../utils/rfUtils';
import { getHopEndpoints, resolveHopEquipment } from '../../../store/helpers/linkStoreHelpers';

export interface GeoPreviewData {
  elevA: number;
  elevB: number;
  distKm: number;
  azAB: number;
  azBA: number;
  tiltAB: string;
  tiltBA: string;
}

export interface MultiHopCardData {
  hopIndex: number;
  label: string;
  siteFrom: SiteConfig;
  siteTo: SiteConfig;
  elevFrom: number;
  elevTo: number;
  distKm: number;
  azAB: number;
  azBA: number;
  tiltAB: string;
  tiltBA: string;
  radioFrom: string;
  radioTo: string;
  antennaFrom: string;
  antennaTo: string;
  budget: RFBudgetResponse | null;
}

export interface MultiHopSummaryData {
  totalHops: number;
  totalSites: number;
  totalDistKm: number;
  disponibilidadAcumuladaPct: number;
  tiempoFueraServicioTotalMin: number;
  capacidadCuelloBotellaMbps: number;
  cumple9999Global: boolean;
  evaluacionGlobal: string;
  hops: MultiHopCardData[];
}

export interface PmpCpeCardData {
  cpe: PmpCpeNode;
  distKm: number;
  azimuth: number;
  tilt: string;
  elevCpe: number;
  radioName: string;
  antennaName: string;
  rxDbm: number | null;
  fadeMargin: number | null;
  statusLos: string;
  throughput: number | null;
  modulation: string;
  cumple9999: boolean;
}

export interface PmpSummaryData {
  ap: SiteConfig;
  elevAp: number;
  radioAp: string;
  antennaAp: string;
  totalCpes: number;
  cpesDespejadosLos: number;
  cpesCumplen9999: number;
  disponibilidadMinimaPct: number;
  capacidadPromedioMbps: number;
  cpes: PmpCpeCardData[];
}

export function useReportModal(isOpen: boolean) {
  const {
    topologyMode,
    siteA,
    siteB,
    sites,
    nodes,
    hops,
    activeHopIndex,
    pmpAp,
    pmpCpes,
    pmpResults,
    profile,
    budget,
    hopProfilesByIndex,
    hopBudgetsByIndex,
    chainProfile,
    chainBudget,
    radios,
    antennas,
    selectedRadioAId,
    selectedRadioBId,
    selectedAntennaAId,
    selectedAntennaBId,
    symmetricEquipment,
    hopEquipmentByIndex,
    freqGhz,
    channelMhz,
    txPowerDbm,
    additionalLossesDb,
    factorK,
    requiredCapacityMbps,
    minFadeMarginDb,
  } = useLinkStore();

  const { user, hasPermission } = useAuthStore();

  const isPmp = topologyMode === 'PMP';
  const validPmpCpes = useMemo(
    () =>
      pmpCpes.filter(
        (c): c is PmpCpeNode & { lat: number; lon: number } => hasValidCpeCoords(c)
      ),
    [pmpCpes]
  );

  const activeHopEndpoints = getHopEndpoints(nodes, hops, activeHopIndex);
  const originLetter = isPmp ? 'AP' : activeHopEndpoints.fromLetter;
  const destLetter = isPmp ? 'CPE' : activeHopEndpoints.toLetter;
  const displaySiteAName = siteA.name.trim() || (isPmp ? 'Estación Base (AP)' : `Sitio ${originLetter}`);
  const displaySiteBName = siteB.name.trim() || (isPmp ? 'Suscriptor CPE' : `Sitio ${destLetter}`);

  const hasMultipleLinks = isPmp ? validPmpCpes.length > 1 : hops.length > 1;

  const [reportScope, setReportScope] = useState<'single' | 'chain'>('single');
  const [projectName, setProjectName] = useState(
    `Enlace ${displaySiteAName} a ${displaySiteBName}`
  );
  const [clientName, setClientName] = useState('Proyecto Corporativo');
  const [engineerName, setEngineerName] = useState(
    user?.nombre || 'Ingeniería ANSCOMUNICACIONES'
  );
  const [organization, setOrganization] = useState('ANSCOMUNICACIONES S.A.S');
  const [phone, setPhone] = useState(user?.telefono || user?.phone || '');
  const [email, setEmail] = useState(
    user?.email || 'soportediseno2@anscomunicaciones.com.co'
  );
  const [reportDate, setReportDate] = useState(() =>
    new Date().toLocaleDateString('es-CO', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  );

  const [bomItems, setBomItems] = useState<BOMItem[]>([]);
  const [loadingBom, setLoadingBom] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [generatingKmz, setGeneratingKmz] = useState(false);
  const [includeFresnelFocusChart, setIncludeFresnelFocusChart] = useState(false);
  const [includeGeographicMap, setIncludeGeographicMap] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sincronizar datos del usuario autenticado al abrir
  useEffect(() => {
    if (user?.nombre) setEngineerName(user.nombre);
    if (user?.email) setEmail(user.email);
    if (user?.telefono || user?.phone) setPhone(user.telefono || user.phone || '');
  }, [user?.nombre, user?.email, user?.telefono, user?.phone]);

  // Actualizar nombre de proyecto por defecto según topología y alcance
  useEffect(() => {
    if (isPmp && validPmpCpes.length > 1) {
      setReportScope('chain');
      const apLabel = pmpAp.name.trim() || 'Estación Base AP';
      setProjectName(`Sector Multipunto ${apLabel} (${validPmpCpes.length} CPEs)`);
    } else if (!isPmp && hops.length > 1) {
      setReportScope('chain');
      const firstLabel = nodes[0]?.name.trim() || 'Sitio A';
      const lastLabel =
        nodes[nodes.length - 1]?.name.trim() ||
        `Sitio ${String.fromCharCode(64 + nodes.length)}`;
      setProjectName(
        `Red Multi-Salto ${firstLabel} a ${lastLabel} (${hops.length} Saltos)`
      );
    } else {
      setReportScope('single');
      setProjectName(`Enlace ${displaySiteAName} a ${displaySiteBName}`);
    }
  }, [isPmp, validPmpCpes.length, nodes.length, hops.length, displaySiteAName, displaySiteBName]); // eslint-disable-line react-hooks/exhaustive-deps

  const buildMultiHopsPayload = (): ChainHopReportConfig[] | null => {
    if (isPmp) {
      if (!hasValidSiteCoords(pmpAp) || validPmpCpes.length === 0) return null;
      const apLabel = pmpAp.name.trim() || 'Estación Base AP';
      return validPmpCpes.map((cpe, i) => {
        const cached = pmpResults?.results.find((r) => r.cpe_id === cpe.id);
        return {
          hop_index: i,
          site_from_name: apLabel,
          lat_a: pmpAp.lat,
          lon_a: pmpAp.lon,
          height_a_m: pmpAp.height_m,
          site_to_name: cpe.name.trim() || `CPE ${String.fromCharCode(66 + i)}`,
          lat_b: cpe.lat,
          lon_b: cpe.lon,
          height_b_m: cpe.height_m,
          radio_a_id: selectedRadioAId,
          radio_b_id: cpe.radio_id ?? selectedRadioBId,
          antenna_a_id: selectedAntennaAId,
          antenna_b_id: cpe.antenna_id ?? selectedAntennaBId,
          symmetric: symmetricEquipment,
          frecuencia_ghz: freqGhz,
          ancho_canal_mhz: channelMhz,
          potencia_tx_dbm: txPowerDbm,
          perdidas_adicionales_db: additionalLossesDb,
          factor_k: factorK,
          capacidad_requerida_mbps: requiredCapacityMbps,
          margen_disponibilidad_min_db: minFadeMarginDb,
          puntos: cached?.profile?.puntos || [],
        };
      });
    }

    if (hops.length > 1 && areAllHopsValid(nodes, hops)) {
      return hops.map((_, i) => {
        const { fromNode, toNode, fromLetter, toLetter } = getHopEndpoints(nodes, hops, i);
        const hopEq = resolveHopEquipment(
          {
            hopEquipmentByIndex,
            radios,
            antennas,
            selectedRadioAId,
            selectedRadioBId,
            selectedAntennaAId,
            selectedAntennaBId,
            symmetricEquipment,
            freqGhz,
            factorK,
            txPowerDbm,
            channelMhz,
            requiredCapacityMbps,
            additionalLossesDb,
            minFadeMarginDb,
          },
          i
        );
        const cachedHopPts = hopProfilesByIndex?.[i]?.puntos;
        const chainHopPts =
          chainProfile?.hops?.find((ch) => ch.hop_index === i)?.profile?.puntos || [];
        const hopPts =
          i === activeHopIndex && profile?.puntos && profile.puntos.length > 0
            ? profile.puntos
            : cachedHopPts && cachedHopPts.length > 0
            ? cachedHopPts
            : chainHopPts;
        const hopHeightA = i === activeHopIndex ? (siteA.height_m ?? fromNode.height_m) : fromNode.height_m;
        const hopHeightB = i === activeHopIndex ? (siteB.height_m ?? toNode.height_m) : toNode.height_m;
        return {
          hop_index: i,
          site_from_name: fromNode.name.trim() || `Sitio ${fromLetter}`,
          lat_a: fromNode.lat as number,
          lon_a: fromNode.lon as number,
          height_a_m: hopHeightA,
          site_to_name: toNode.name.trim() || `Sitio ${toLetter}`,
          lat_b: toNode.lat as number,
          lon_b: toNode.lon as number,
          height_b_m: hopHeightB,
          radio_a_id: hopEq.radioAId,
          radio_b_id: hopEq.symmetric ? hopEq.radioAId : hopEq.radioBId,
          antenna_a_id: hopEq.antennaAId,
          antenna_b_id: hopEq.symmetric ? hopEq.antennaAId : hopEq.antennaBId,
          symmetric: hopEq.symmetric,
          frecuencia_ghz: hopEq.freqGhz,
          ancho_canal_mhz: hopEq.channelMhz,
          potencia_tx_dbm: hopEq.txPowerDbm,
          perdidas_adicionales_db: hopEq.additionalLossesDb,
          factor_k: hopEq.factorK,
          capacidad_requerida_mbps: hopEq.requiredCapacityMbps,
          margen_disponibilidad_min_db: hopEq.minFadeMarginDb,
          puntos: hopPts,
        };
      });
    }

    return null;
  };

  const loadDefaultBom = async () => {
    setLoadingBom(true);
    try {
      const hopsPayload = reportScope === 'chain' ? buildMultiHopsPayload() : null;
      if (hopsPayload && hopsPayload.length > 1) {
        const items = await fetchChainBOM({ hops: hopsPayload });
        setBomItems(items);
      } else {
        const items = await fetchDefaultBOM({
          radio_a_id: selectedRadioAId,
          radio_b_id: selectedRadioBId,
          antenna_a_id: selectedAntennaAId,
          antenna_b_id: selectedAntennaBId,
          symmetric: symmetricEquipment,
          height_a_m: siteA.height_m,
          height_b_m: siteB.height_m,
        });
        setBomItems(items);
      }
    } catch (err) {
      console.error('Error cargando BOM por defecto:', err);
    } finally {
      setLoadingBom(false);
    }
  };

  // Al abrir el modal, la lista de materiales inicia vacía
  useEffect(() => {
    if (isOpen) {
      setBomItems([]);
    }
  }, [isOpen]);

  const geoPreview = useMemo(() => {
    const pts = profile?.puntos || [];
    const elevA = pts.length > 0 ? pts[0].elevacion_terreno_m : 0;
    const elevB = pts.length > 0 ? pts[pts.length - 1].elevacion_terreno_m : 0;
    const distKm = profile?.distancia_total_km || budget?.distancia_km || 1;
    const azAB = profile?.azimut_ab_deg ?? 0;
    const azBA = profile?.azimut_ba_deg ?? 0;

    const tiltAB = computeTiltDeg(elevA, siteA.height_m, elevB, siteB.height_m, distKm, factorK);
    const tiltBA = computeTiltDeg(elevB, siteB.height_m, elevA, siteA.height_m, distKm, factorK);

    return {
      elevA,
      elevB,
      distKm,
      azAB,
      azBA,
      tiltAB,
      tiltBA,
    };
  }, [profile, budget, siteA.height_m, siteB.height_m, factorK]);

  const multiHopSummary = useMemo<MultiHopSummaryData | null>(() => {
    if (hops.length < 1 || nodes.length < 2) return null;

    const hopCards: MultiHopCardData[] = [];
    let sumDist = 0;

    for (let i = 0; i < hops.length; i++) {
      const { fromNode: sFrom, toNode: sTo, fromLetter, toLetter } = getHopEndpoints(
        nodes,
        hops,
        i
      );
      const hopEq = resolveHopEquipment(
        {
          hopEquipmentByIndex,
          radios,
          antennas,
          selectedRadioAId,
          selectedRadioBId,
          selectedAntennaAId,
          selectedAntennaBId,
          symmetricEquipment,
          freqGhz,
          factorK,
          txPowerDbm,
          channelMhz,
          requiredCapacityMbps,
          additionalLossesDb,
          minFadeMarginDb,
        },
        i
      );
      const chProfile =
        (i === activeHopIndex && profile ? profile : null) ||
        hopProfilesByIndex?.[i] ||
        chainProfile?.hops?.find((h) => h.hop_index === i)?.profile;
      const chBudget =
        (i === activeHopIndex && budget ? budget : null) ||
        hopBudgetsByIndex?.[i] ||
        chainBudget?.hops?.find((h) => h.hop_index === i)?.budget;

      const pts = chProfile?.puntos || [];
      const elevFrom = pts.length > 0 ? pts[0].elevacion_terreno_m : 0;
      const elevTo = pts.length > 0 ? pts[pts.length - 1].elevacion_terreno_m : 0;

      const distKm =
        chProfile?.distancia_total_km ||
        (hasValidSiteCoords(sFrom) && hasValidSiteCoords(sTo)
          ? computeDistanceKm(sFrom.lat, sFrom.lon, sTo.lat, sTo.lon)
          : 0);

      sumDist += distKm;

      const azAB =
        chProfile?.azimut_ab_deg ??
        (hasValidSiteCoords(sFrom) && hasValidSiteCoords(sTo)
          ? computeBearingDeg(sFrom.lat, sFrom.lon, sTo.lat, sTo.lon)
          : 0);
      const azBA =
        chProfile?.azimut_ba_deg ??
        (hasValidSiteCoords(sFrom) && hasValidSiteCoords(sTo)
          ? computeBearingDeg(sTo.lat, sTo.lon, sFrom.lat, sTo.lat ? sFrom.lon : 0)
          : 0);

      const tiltAB = computeTiltDeg(
        elevFrom,
        sFrom.height_m,
        elevTo,
        sTo.height_m,
        distKm,
        hopEq.factorK
      );
      const tiltBA = computeTiltDeg(
        elevTo,
        sTo.height_m,
        elevFrom,
        sFrom.height_m,
        distKm,
        hopEq.factorK
      );

      const bg = chBudget || null;

      const rAObj = radios.find((r) => r.id === hopEq.radioAId);
      const rBObj = radios.find(
        (r) => r.id === (hopEq.symmetric ? hopEq.radioAId : hopEq.radioBId)
      ) || rAObj;
      const aAObj = antennas.find((a) => a.id === hopEq.antennaAId);
      const aBObj = antennas.find(
        (a) => a.id === (hopEq.symmetric ? hopEq.antennaAId : hopEq.antennaBId)
      ) || aAObj;

      const radioFrom = rAObj
        ? `${rAObj.fabricante} ${rAObj.modelo}`
        : 'Radio Estándar';
      const radioTo = rBObj
        ? `${rBObj.fabricante} ${rBObj.modelo}`
        : radioFrom;
      const antennaFrom = aAObj
        ? `${aAObj.fabricante} ${aAObj.modelo} (${resolveAntennaGainDbi(aAObj, hopEq.freqGhz, aAObj.ganancia_dbi).toFixed(1)} dBi)`
        : 'Antena Parabólica';
      const antennaTo = aBObj
        ? `${aBObj.fabricante} ${aBObj.modelo} (${resolveAntennaGainDbi(aBObj, hopEq.freqGhz, aBObj.ganancia_dbi).toFixed(1)} dBi)`
        : antennaFrom;

      hopCards.push({
        hopIndex: i,
        label: `Salto ${i + 1}: ${sFrom.name.trim() || `Sitio ${fromLetter}`} ➔ ${sTo.name.trim() || `Sitio ${toLetter}`}`,
        siteFrom: sFrom,
        siteTo: sTo,
        elevFrom,
        elevTo,
        distKm,
        azAB,
        azBA,
        tiltAB,
        tiltBA,
        radioFrom,
        radioTo,
        antennaFrom,
        antennaTo,
        budget: bg,
      });
    }

    const totalDist =
      chainBudget?.distancia_total_km ||
      chainProfile?.distancia_total_cadena_km ||
      sumDist;
    const dispPct = chainBudget?.disponibilidad_acumulada_pct ?? 99.99;
    const tFuera = chainBudget?.tiempo_fuera_servicio_total_min_anual ?? 5.25;
    const cuello = chainBudget?.capacidad_cuello_botella_mbps ?? 0;
    const cumpleGlobal = chainBudget?.cumple_99_99_global ?? dispPct >= 99.99;

    return {
      totalHops: hops.length,
      totalSites: nodes.length,
      totalDistKm: totalDist,
      disponibilidadAcumuladaPct: dispPct,
      tiempoFueraServicioTotalMin: tFuera,
      capacidadCuelloBotellaMbps: cuello,
      cumple9999Global: cumpleGlobal,
      evaluacionGlobal:
        chainBudget?.evaluacion_global ||
        (cumpleGlobal ? 'CUMPLE_OBJETIVO' : 'NO_CUMPLE'),
      hops: hopCards,
    };
  }, [
    sites,
    chainProfile,
    chainBudget,
    profile,
    budget,
    hopProfilesByIndex,
    hopBudgetsByIndex,
    activeHopIndex,
    factorK,
    radios,
    antennas,
    selectedRadioAId,
    selectedRadioBId,
    selectedAntennaAId,
    selectedAntennaBId,
    symmetricEquipment,
    hopEquipmentByIndex,
    freqGhz,
    nodes,
    hops,
  ]);

  const pmpSummary = useMemo<PmpSummaryData | null>(() => {
    if (!isPmp || !hasValidSiteCoords(pmpAp)) return null;

    const ptsAp = profile?.puntos || [];
    const elevAp = ptsAp.length > 0 ? ptsAp[0].elevacion_terreno_m : 0;

    const apRadioObj = radios.find((r) => r.id === selectedRadioAId);
    const apAntObj = antennas.find((a) => a.id === selectedAntennaAId);
    const radioAp = apRadioObj
      ? `${apRadioObj.fabricante} ${apRadioObj.modelo}`
      : 'Radio AP';
    const antennaAp = apAntObj
      ? `${apAntObj.fabricante} ${apAntObj.modelo} (${resolveAntennaGainDbi(apAntObj, freqGhz, apAntObj.ganancia_dbi).toFixed(1)} dBi)`
      : 'Antena Sectorial';

    const cpeCards: PmpCpeCardData[] = validPmpCpes.map((cpe) => {
      const res = pmpResults?.results?.find((r) => r.cpe_id === cpe.id);
      const distKm =
        res?.distancia_km ||
        (hasValidCpeCoords(cpe)
          ? computeDistanceKm(pmpAp.lat, pmpAp.lon, cpe.lat, cpe.lon)
          : 0);
      const az =
        res?.azimut_ap_cpe_deg ||
        (hasValidCpeCoords(cpe)
          ? computeBearingDeg(pmpAp.lat, pmpAp.lon, cpe.lat, cpe.lon)
          : 0);

      const elevCpe = res?.profile?.puntos?.length
        ? res.profile.puntos[res.profile.puntos.length - 1].elevacion_terreno_m
        : 0;

      const tiltStr = computeTiltDeg(
        elevAp,
        pmpAp.height_m,
        elevCpe,
        cpe.height_m,
        distKm,
        factorK
      );

      const cpeRadObj = cpe.radio_id
        ? radios.find((r) => r.id === cpe.radio_id)
        : radios.find((r) => r.id === selectedRadioBId) || apRadioObj;
      const cpeAntObj = cpe.antenna_id
        ? antennas.find((a) => a.id === cpe.antenna_id)
        : antennas.find((a) => a.id === selectedAntennaBId) || apAntObj;

      const radioName = cpeRadObj
        ? `${cpeRadObj.fabricante} ${cpeRadObj.modelo}`
        : 'Radio Suscriptor';
      const antennaName = cpeAntObj
        ? `${cpeAntObj.fabricante} ${cpeAntObj.modelo} (${resolveAntennaGainDbi(cpeAntObj, freqGhz, cpeAntObj.ganancia_dbi).toFixed(1)} dBi)`
        : 'Antena CPE';

      return {
        cpe,
        distKm,
        azimuth: az,
        tilt: tiltStr,
        elevCpe,
        radioName,
        antennaName,
        rxDbm: res?.nivel_rx_dbm ?? null,
        fadeMargin: res?.fade_margin_db ?? null,
        statusLos: res?.estado_los || 'DESPEJADO',
        throughput: res?.capacidad_util_mbps ?? null,
        modulation: res?.modo_mcs_alcanzable || '—',
        cumple9999: res?.cumple_99_99 ?? true,
      };
    });

    const totalCpes = validPmpCpes.length;
    const cpesDespejados =
      pmpResults?.cpes_despejados_los ??
      cpeCards.filter((c) => c.statusLos === 'DESPEJADO').length;
    const cpesCumplen =
      pmpResults?.cpes_cumplen_99_99 ??
      cpeCards.filter((c) => c.cumple9999).length;
    const dispMin = pmpResults?.disponibilidad_minima_pct ?? 99.99;
    const capProm = pmpResults?.capacidad_promedio_mbps ?? 0;

    return {
      ap: pmpAp,
      elevAp,
      radioAp,
      antennaAp,
      totalCpes,
      cpesDespejadosLos: cpesDespejados,
      cpesCumplen9999: cpesCumplen,
      disponibilidadMinimaPct: dispMin,
      capacidadPromedioMbps: capProm,
      cpes: cpeCards,
    };
  }, [
    isPmp,
    pmpAp,
    validPmpCpes,
    pmpResults,
    profile,
    factorK,
    radios,
    antennas,
    selectedRadioAId,
    selectedRadioBId,
    selectedAntennaAId,
    selectedAntennaBId,
    freqGhz,
  ]);

  const handleUpdateBomItem = (idx: number, field: keyof BOMItem, value: string | number) => {
    setBomItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleAddBomItem = () => {
    setBomItems((prev) => [
      ...prev,
      {
        part_number: '',
        quantity: 1,
        description: '',
        category: 'Equipos',
      },
    ]);
  };

  const handleClearBom = () => {
    setBomItems([]);
  };

  const handleRemoveBomItem = (idx: number) => {
    setBomItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleDownloadPdf = async () => {
    setErrorMsg(null);
    if (!hasPermission(RADIO_PERMISSIONS.REPORTS_EXPORT)) {
      setErrorMsg('El perfil actual no cuenta con permiso de exportación (radio.reports.export).');
      return;
    }
    const hopsPayload =
      reportScope === 'chain' && hasMultipleLinks ? buildMultiHopsPayload() : null;

    if (reportScope === 'chain' && hasMultipleLinks && !hopsPayload) {
      setErrorMsg('Todos los nodos seleccionados deben tener coordenadas válidas.');
      return;
    }
    if ((!hopsPayload || reportScope === 'single') && (!hasValidSiteCoords(siteA) || !hasValidSiteCoords(siteB))) {
      setErrorMsg('Ambos sitios deben tener coordenadas válidas para generar el reporte.');
      return;
    }

    setGeneratingPdf(true);
    try {
      let pdfBlob: Blob;
      let filename = 'Reporte_Instalacion.pdf';

      if (reportScope === 'chain' && hopsPayload && hopsPayload.length > 1) {
        pdfBlob = await downloadChainInstallationReportPdf({
          project_name: projectName,
          client_name: clientName,
          engineer_name: engineerName,
          organization,
          phone,
          email,
          report_date: reportDate,
          hops: hopsPayload,
          bom_items: bomItems,
          include_fresnel_focus_chart: includeFresnelFocusChart,
          include_geographic_map: includeGeographicMap,
        });
        filename = isPmp
          ? `Reporte_Sector_PMP_${hopsPayload.length}_CPEs.pdf`
          : `Reporte_Cadena_MultiSalto_${hopsPayload.length}_Saltos.pdf`;
      } else if (hasValidSiteCoords(siteA) && hasValidSiteCoords(siteB)) {
        pdfBlob = await downloadInstallationReportPdf({
          project_name: projectName,
          client_name: clientName,
          engineer_name: engineerName,
          organization,
          phone,
          email,
          report_date: reportDate,
          site_a_name: displaySiteAName,
          lat_a: siteA.lat,
          lon_a: siteA.lon,
          height_a_m: siteA.height_m,
          site_b_name: displaySiteBName,
          lat_b: siteB.lat,
          lon_b: siteB.lon,
          height_b_m: siteB.height_m,
          radio_a_id: selectedRadioAId,
          radio_b_id: selectedRadioBId,
          antenna_a_id: selectedAntennaAId,
          antenna_b_id: selectedAntennaBId,
          symmetric: symmetricEquipment,
          frecuencia_ghz: freqGhz,
          ancho_canal_mhz: channelMhz,
          potencia_tx_dbm: txPowerDbm,
          perdidas_adicionales_db: additionalLossesDb,
          factor_k: factorK,
          capacidad_requerida_mbps: requiredCapacityMbps,
          margen_disponibilidad_min_db: minFadeMarginDb,
          puntos: profile?.puntos || [],
          bom_items: bomItems,
          include_fresnel_focus_chart: includeFresnelFocusChart,
          include_geographic_map: includeGeographicMap,
        });
        const safeA = displaySiteAName.replace(/[^A-Za-z0-9_-]+/g, '_');
        const safeB = displaySiteBName.replace(/[^A-Za-z0-9_-]+/g, '_');
        filename = `Reporte_Instalacion_${safeA}_a_${safeB}.pdf`;
      } else {
        return;
      }

      const url = window.URL.createObjectURL(new Blob([pdfBlob], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error('Error generando PDF:', err);
      setErrorMsg('No se pudo generar el PDF. Verifica que el backend esté activo.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleDownloadKmz = async () => {
    setErrorMsg(null);
    if (!hasPermission(RADIO_PERMISSIONS.REPORTS_EXPORT)) {
      setErrorMsg('El perfil actual no cuenta con permiso de exportación (radio.reports.export).');
      return;
    }
    const hopsPayload =
      reportScope === 'chain' && hasMultipleLinks ? buildMultiHopsPayload() : null;

    if (reportScope === 'chain' && hasMultipleLinks && !hopsPayload) {
      setErrorMsg('Todos los nodos seleccionados deben tener coordenadas válidas.');
      return;
    }
    if ((!hopsPayload || reportScope === 'single') && (!hasValidSiteCoords(siteA) || !hasValidSiteCoords(siteB))) {
      setErrorMsg('Ambos sitios deben tener coordenadas válidas para exportar KMZ 3D.');
      return;
    }

    setGeneratingKmz(true);
    try {
      let kmzBlob: Blob;
      let filename = 'Enlace_3D.kmz';

      if (reportScope === 'chain' && hopsPayload && hopsPayload.length > 1) {
        kmzBlob = await downloadChainKmz3D({
          project_name: projectName,
          client_name: clientName,
          engineer_name: engineerName,
          organization,
          phone,
          email,
          report_date: reportDate,
          hops: hopsPayload,
        });
        filename = isPmp
          ? `Sector_PMP_3D_${hopsPayload.length}_CPEs.kmz`
          : `Red_3D_MultiSalto_${hopsPayload.length}_Saltos.kmz`;
      } else if (hasValidSiteCoords(siteA) && hasValidSiteCoords(siteB)) {
        kmzBlob = await downloadLinkKmz3D({
          project_name: projectName,
          client_name: clientName,
          engineer_name: engineerName,
          organization,
          phone,
          email,
          report_date: reportDate,
          site_a_name: displaySiteAName,
          lat_a: siteA.lat,
          lon_a: siteA.lon,
          height_a_m: siteA.height_m,
          site_b_name: displaySiteBName,
          lat_b: siteB.lat,
          lon_b: siteB.lon,
          height_b_m: siteB.height_m,
          radio_a_id: selectedRadioAId,
          radio_b_id: selectedRadioBId,
          antenna_a_id: selectedAntennaAId,
          antenna_b_id: selectedAntennaBId,
          symmetric: symmetricEquipment,
          frecuencia_ghz: freqGhz,
          ancho_canal_mhz: channelMhz,
          potencia_tx_dbm: txPowerDbm,
          perdidas_adicionales_db: additionalLossesDb,
          factor_k: factorK,
          capacidad_requerida_mbps: requiredCapacityMbps,
          margen_disponibilidad_min_db: minFadeMarginDb,
          puntos: profile?.puntos || [],
        });
        const safeA = displaySiteAName.replace(/[^A-Za-z0-9_-]+/g, '_');
        const safeB = displaySiteBName.replace(/[^A-Za-z0-9_-]+/g, '_');
        filename = `Enlace_3D_${safeA}_${Math.round(siteA.height_m)}m_a_${safeB}_${Math.round(siteB.height_m)}m.kmz`;
      } else {
        return;
      }

      const url = window.URL.createObjectURL(new Blob([kmzBlob], { type: 'application/vnd.google-earth.kmz' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error('Error generando KMZ 3D:', err);
      setErrorMsg('No se pudo generar el archivo KMZ 3D. Verifica que el backend esté activo.');
    } finally {
      setGeneratingKmz(false);
    }
  };

  return {
    topologyMode,
    isPmp,
    hasMultipleLinks,
    validPmpCpes,
    sites,
    siteA,
    siteB,
    budget,
    reportScope,
    setReportScope,
    projectName,
    setProjectName,
    clientName,
    setClientName,
    engineerName,
    setEngineerName,
    organization,
    setOrganization,
    phone,
    setPhone,
    email,
    setEmail,
    reportDate,
    setReportDate,
    bomItems,
    loadingBom,
    loadDefaultBom,
    handleAddBomItem,
    handleClearBom,
    handleRemoveBomItem,
    handleUpdateBomItem,
    geoPreview,
    multiHopSummary,
    pmpSummary,
    originLetter,
    destLetter,
    displaySiteAName,
    displaySiteBName,
    errorMsg,
    generatingPdf,
    generatingKmz,
    includeFresnelFocusChart,
    setIncludeFresnelFocusChart,
    includeGeographicMap,
    setIncludeGeographicMap,
    handleDownloadPdf,
    handleDownloadKmz,
  };
}

