import { useState, useEffect, useMemo } from 'react';
import { useLinkStore, hasValidCpeCoords } from '../../../store/useLinkStore';
import { useAuthStore } from '../../../store/useAuthStore';
import {
  downloadChainInstallationReportPdf,
  downloadChainKmz3D,
  downloadInstallationReportPdf,
  downloadLinkKmz3D,
  fetchChainBOM,
  fetchDefaultBOM,
} from '../../../services/api';
import {
  areAllSitesValid,
  BOMItem,
  ChainHopReportConfig,
  hasValidSiteCoords,
  PmpCpeNode,
} from '../../../types';
import { computeTiltDeg } from '../components/reportHelpers';

export function useReportModal(isOpen: boolean) {
  const {
    topologyMode,
    siteA,
    siteB,
    sites,
    activeHopIndex,
    pmpAp,
    pmpCpes,
    pmpResults,
    profile,
    budget,
    chainProfile,
    selectedRadioAId,
    selectedRadioBId,
    selectedAntennaAId,
    selectedAntennaBId,
    symmetricEquipment,
    freqGhz,
    channelMhz,
    txPowerDbm,
    additionalLossesDb,
    factorK,
    requiredCapacityMbps,
    minFadeMarginDb,
  } = useLinkStore();

  const { user } = useAuthStore();

  const isPmp = topologyMode === 'PMP';
  const validPmpCpes = useMemo(
    () =>
      pmpCpes.filter(
        (c): c is PmpCpeNode & { lat: number; lon: number } => hasValidCpeCoords(c)
      ),
    [pmpCpes]
  );

  const originLetter = isPmp ? 'AP' : String.fromCharCode(65 + activeHopIndex);
  const destLetter = isPmp ? 'CPE' : String.fromCharCode(65 + activeHopIndex + 1);
  const displaySiteAName = siteA.name.trim() || (isPmp ? 'Estación Base (AP)' : `Sitio ${originLetter}`);
  const displaySiteBName = siteB.name.trim() || (isPmp ? 'Suscriptor CPE' : `Sitio ${destLetter}`);

  const hasMultipleLinks = isPmp ? validPmpCpes.length > 1 : sites.length > 2;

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
    new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  );

  const [bomItems, setBomItems] = useState<BOMItem[]>([]);
  const [loadingBom, setLoadingBom] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [generatingKmz, setGeneratingKmz] = useState(false);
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
    } else if (!isPmp && sites.length > 2) {
      setReportScope('chain');
      const firstLabel = sites[0]?.name.trim() || 'Sitio A';
      const lastLabel =
        sites[sites.length - 1]?.name.trim() ||
        `Sitio ${String.fromCharCode(64 + sites.length)}`;
      setProjectName(
        `Red Multi-Salto ${firstLabel} a ${lastLabel} (${sites.length - 1} Saltos)`
      );
    } else {
      setReportScope('single');
      setProjectName(`Enlace ${displaySiteAName} a ${displaySiteBName}`);
    }
  }, [isPmp, validPmpCpes.length, sites.length, displaySiteAName, displaySiteBName]); // eslint-disable-line react-hooks/exhaustive-deps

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

    if (sites.length > 2 && areAllSitesValid(sites)) {
      return sites.slice(0, sites.length - 1).map((_, i) => {
        const chainHopPts =
          chainProfile?.hops?.find((ch) => ch.hop_index === i)?.profile?.puntos || [];
        const hopPts =
          i === activeHopIndex && profile?.puntos && profile.puntos.length > 0
            ? profile.puntos
            : chainHopPts;
        return {
          hop_index: i,
          site_from_name: sites[i].name.trim() || `Sitio ${String.fromCharCode(65 + i)}`,
          lat_a: sites[i].lat,
          lon_a: sites[i].lon,
          height_a_m: sites[i].height_m,
          site_to_name: sites[i + 1].name.trim() || `Sitio ${String.fromCharCode(66 + i)}`,
          lat_b: sites[i + 1].lat,
          lon_b: sites[i + 1].lon,
          height_b_m: sites[i + 1].height_m,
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
        });
        filename = isPmp
          ? `Reporte_Sector_PMP_${hopsPayload.length}_CPEs.pdf`
          : `Reporte_Cadena_MultiSalto_${sites.length - 1}_Saltos.pdf`;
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
          : `Red_3D_MultiSalto_${sites.length - 1}_Saltos.kmz`;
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
        filename = `Enlace_3D_${safeA}_a_${safeB}.kmz`;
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
    isPmp, hasMultipleLinks, validPmpCpes, sites, siteA, siteB, budget, reportScope, setReportScope, projectName, setProjectName, clientName, setClientName, engineerName, setEngineerName, organization, setOrganization, phone, setPhone, email, setEmail, reportDate, setReportDate, bomItems, loadingBom, loadDefaultBom, handleAddBomItem, handleClearBom, handleRemoveBomItem, handleUpdateBomItem, geoPreview, originLetter, destLetter, displaySiteAName, displaySiteBName, errorMsg, generatingPdf, generatingKmz, handleDownloadPdf, handleDownloadKmz,
  };
}

