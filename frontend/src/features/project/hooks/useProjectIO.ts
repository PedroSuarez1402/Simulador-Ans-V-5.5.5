import React, { useCallback, useRef, useState } from 'react';
import { hasValidCpeCoords, useLinkStore } from '../../../store/useLinkStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { RADIO_PERMISSIONS } from '../../../config/suiteConfig';
import { downloadChainKmz3D, downloadLinkKmz3D, importKmzPlacemarks } from '../../../services/api';
import {
  areAllHopsValid,
  ChainHopReportConfig,
  hasValidSiteCoords,
  KmzPlacemark,
  PmpCpeNode,
} from '../../../types';
import { getHopEndpoints, resolveHopEquipment } from '../../../store/helpers/linkStoreHelpers';

export type AppViewMode = 'split' | 'profile' | 'map' | 'catalog';

// Hook que administra la persistencia de archivos .ansp y la interoperabilidad KMZ 3D
export const useProjectIO = (
  viewMode: AppViewMode,
  setViewMode: (mode: AppViewMode) => void
) => {
  const { user, hasPermission } = useAuthStore();
  const {
    topologyMode,
    siteA,
    siteB,
    profile,
    hopProfilesByIndex,
    chainProfile,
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
    sites,
    nodes,
    hops,
    activeHopIndex,
    pmpAp,
    pmpCpes,
    pmpResults,
    exportProjectAnsp,
    loadProjectAnsp,
  } = useLinkStore();

  const [downloadingKmz, setDownloadingKmz] = useState(false);
  const [importingKmz, setImportingKmz] = useState(false);
  const [kmzModalOpen, setKmzModalOpen] = useState(false);
  const [kmzPlacemarks, setKmzPlacemarks] = useState<KmzPlacemark[]>([]);
  const [kmzFilename, setKmzFilename] = useState<string>('');
  const [projectBanner, setProjectBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const projectFileInputRef = useRef<HTMLInputElement>(null);
  const kmzFileInputRef = useRef<HTMLInputElement>(null);

  // Muestra un aviso temporal en la parte superior de la aplicación
  const showBanner = useCallback((type: 'success' | 'error', text: string) => {
    setProjectBanner({ type, text });
    window.setTimeout(() => {
      setProjectBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const validPmpCpes = pmpCpes.filter(
    (c): c is PmpCpeNode & { lat: number; lon: number } => hasValidCpeCoords(c)
  );
  const isPmpMode = topologyMode === 'PMP';
  const isMultiHop = !isPmpMode && hops.length > 1;
  const canExportLink = isPmpMode
    ? hasValidSiteCoords(pmpAp) && validPmpCpes.length > 0
    : isMultiHop
    ? areAllHopsValid(nodes, hops)
    : hasValidSiteCoords(siteA) && hasValidSiteCoords(siteB);

  // Serializa y descarga el proyecto actual en formato nativo .ansp
  const handleSaveProjectAnsp = () => {
    try {
      const payload = exportProjectAnsp();
      const jsonText = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const safeName = (payload.project_name || 'Proyecto_ANSLINKS')
        .replace(/[^A-Za-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '');
      const filename = `${safeName || 'Proyecto_ANSLINKS'}.ansp`;

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      showBanner('success', `Proyecto guardado exitosamente como "${filename}"`);
    } catch (err) {
      console.error('Error guardando proyecto .ansp:', err);
      showBanner('error', 'No fue posible serializar el archivo de proyecto .ansp.');
    }
  };

  // Lee y restaura un archivo de proyecto .ansp desde el disco local
  const handleOpenProjectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawText = String(reader.result || '');
        const parsed = JSON.parse(rawText);
        const res = loadProjectAnsp(parsed);
        if (!res.ok) {
          showBanner('error', res.error || 'Archivo .ansp inválido.');
          return;
        }
        if (viewMode === 'catalog') setViewMode('split');
        showBanner('success', `Proyecto cargado: ${res.projectName}`);
      } catch {
        showBanner(
          'error',
          'El archivo seleccionado no tiene un formato de proyecto ANSLINKS (.ansp) válido.'
        );
      }
    };
    reader.onerror = () => {
      showBanner('error', 'Error leyendo el archivo .ansp desde el disco.');
    };
    reader.readAsText(file, 'utf-8');
  };

  // Procesa un archivo KMZ/KML y abre el selector de asignación de sitios
  const handleImportKmzChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportingKmz(true);
    try {
      const points = await importKmzPlacemarks(file);
      if (!points || points.length === 0) {
        showBanner(
          'error',
          'El archivo KMZ no contiene marcadores puntuales (<Placemark> con <Point>).'
        );
        return;
      }
      if (viewMode === 'catalog') setViewMode('split');
      setKmzFilename(file.name);
      setKmzPlacemarks(points);
      setKmzModalOpen(true);
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail || err?.message || 'No se pudo procesar el archivo KMZ.';
      showBanner('error', String(detail));
    } finally {
      setImportingKmz(false);
    }
  };

  // Genera y descarga el archivo KMZ 3D con torres y elipsoide de Fresnel
  const handleQuickExportKmz = async () => {
    if (!hasPermission(RADIO_PERMISSIONS.REPORTS_EXPORT)) {
      showBanner('error', 'El perfil actual no cuenta con permiso de exportación (radio.reports.export).');
      return;
    }
    if (!canExportLink) return;

    setDownloadingKmz(true);
    try {
      let kmzBlob: Blob;
      let filename = 'Enlace_3D.kmz';

      const engineerName = user?.nombre || 'Ingeniería Grupo ANS';
      const engineerEmail = user?.email || 'soportediseno2@anscomunicaciones.com.co';
      const engineerPhone = user?.telefono || user?.phone || '';

      if (isPmpMode && hasValidSiteCoords(pmpAp) && validPmpCpes.length > 0) {
        const cleanApName = (pmpAp.name || '').trim() || 'Estacion_Base_AP';
        const hopsPayload: ChainHopReportConfig[] = validPmpCpes.map((cpe, idx) => {
          const cached = pmpResults?.results.find((r) => r.cpe_id === cpe.id);
          return {
            hop_index: idx,
            site_from_name: cleanApName,
            lat_a: pmpAp.lat,
            lon_a: pmpAp.lon,
            height_a_m: pmpAp.height_m,
            site_to_name: (cpe.name || '').trim() || `CPE_${idx + 1}`,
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

        kmzBlob = await downloadChainKmz3D({
          project_name: `Sector PMP ${cleanApName} (${validPmpCpes.length} CPEs)`,
          client_name: 'Proyecto Corporativo',
          engineer_name: engineerName,
          organization: 'ANSCOMUNICACIONES S.A.S',
          phone: engineerPhone,
          email: engineerEmail,
          hops: hopsPayload,
        });
        const safeAp = cleanApName.replace(/[^A-Za-z0-9_-]+/g, '_');
        filename = `Sector_PMP_3D_${safeAp}_${validPmpCpes.length}_CPEs.kmz`;
      } else if (isMultiHop && areAllHopsValid(nodes, hops)) {
        const hopsPayload = hops.map((_, i) => {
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
          const hopHeightA = i === activeHopIndex ? (siteA.height_m ?? fromNode.height_m) : fromNode.height_m;
          const hopHeightB = i === activeHopIndex ? (siteB.height_m ?? toNode.height_m) : toNode.height_m;
          return {
            hop_index: i,
            site_from_name: (fromNode.name || '').trim() || `Sitio ${fromLetter}`,
            lat_a: fromNode.lat as number,
            lon_a: fromNode.lon as number,
            height_a_m: hopHeightA,
            site_to_name: (toNode.name || '').trim() || `Sitio ${toLetter}`,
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
            puntos:
              i === activeHopIndex && profile?.puntos?.length
                ? profile.puntos
                : cachedHopPts?.length
                ? cachedHopPts
                : chainProfile?.hops?.find((h) => h.hop_index === i)?.profile?.puntos || [],
          };
        });

        kmzBlob = await downloadChainKmz3D({
          project_name: `Red Multi-Salto (${hops.length} Saltos)`,
          client_name: 'Proyecto Corporativo',
          engineer_name: engineerName,
          organization: 'ANSCOMUNICACIONES S.A.S',
          phone: engineerPhone,
          email: engineerEmail,
          hops: hopsPayload,
        });
        filename = `Red_3D_MultiSalto_${hops.length}_Saltos.kmz`;
      } else if (hasValidSiteCoords(siteA) && hasValidSiteCoords(siteB)) {
        const cleanSiteAName = (siteA.name || '').trim() || 'Nodo_A';
        const cleanSiteBName = (siteB.name || '').trim() || 'Nodo_B';

        kmzBlob = await downloadLinkKmz3D({
          project_name: `Enlace ${cleanSiteAName} a ${cleanSiteBName}`,
          client_name: 'Proyecto Corporativo',
          engineer_name: engineerName,
          organization: 'ANSCOMUNICACIONES S.A.S',
          phone: engineerPhone,
          email: engineerEmail,
          site_a_name: cleanSiteAName,
          lat_a: siteA.lat,
          lon_a: siteA.lon,
          height_a_m: siteA.height_m,
          site_b_name: cleanSiteBName,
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

        const safeA = cleanSiteAName.replace(/[^A-Za-z0-9_-]+/g, '_');
        const safeB = cleanSiteBName.replace(/[^A-Za-z0-9_-]+/g, '_');
        filename = `Enlace_3D_${safeA}_${Math.round(siteA.height_m)}m_a_${safeB}_${Math.round(siteB.height_m)}m.kmz`;
      } else {
        return;
      }

      const url = window.URL.createObjectURL(
        new Blob([kmzBlob], { type: 'application/vnd.google-earth.kmz' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error exportando KMZ 3D:', err);
      showBanner('error', 'Error al exportar el archivo KMZ 3D.');
    } finally {
      setDownloadingKmz(false);
    }
  };

  return {
    isPmpMode,
    canExportLink,
    downloadingKmz,
    importingKmz,
    kmzModalOpen,
    setKmzModalOpen,
    kmzPlacemarks,
    kmzFilename,
    projectBanner,
    showBanner,
    projectFileInputRef,
    kmzFileInputRef,
    handleSaveProjectAnsp,
    handleOpenProjectFile,
    handleImportKmzChange,
    handleQuickExportKmz,
  };
};

