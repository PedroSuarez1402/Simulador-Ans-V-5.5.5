import React, { useEffect, useMemo, useState } from 'react';
import { hasValidCpeCoords, useLinkStore } from '../store/useLinkStore';
import { useAuthStore } from '../store/useAuthStore';
import {
  downloadChainInstallationReportPdf,
  downloadChainKmz3D,
  downloadInstallationReportPdf,
  downloadLinkKmz3D,
  fetchChainBOM,
  fetchDefaultBOM,
} from '../services/api';
import {
  areAllSitesValid,
  BOMItem,
  ChainHopReportConfig,
  hasValidSiteCoords,
  PmpCpeNode,
} from '../types';
import {
  FileText,
  Download,
  Globe,
  X,
  Plus,
  Trash2,
  RotateCcw,
  Compass,
  PackageCheck,
  CheckCircle2,
  AlertTriangle,
  Link2,
} from 'lucide-react';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function toDMS(deg: number | null | undefined, isLat: boolean): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) {
    return '—';
  }
  const hemi = isLat ? (deg >= 0 ? 'N' : 'S') : deg >= 0 ? 'E' : 'W';
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const mFull = (abs - d) * 60;
  const m = Math.floor(mFull);
  const s = (mFull - m) * 60;
  const padD = String(d).padStart(isLat ? 2 : 3, '0');
  const padM = String(m).padStart(2, '0');
  const padS = s.toFixed(2).padStart(5, '0');
  return `${padD}:${padM}:${padS}${hemi}`;
}

function computeTiltDeg(
  elevFrom: number,
  hFrom: number,
  elevTo: number,
  hTo: number,
  distKm: number,
  kFactor: number
): string {
  const dM = Math.max(50, distKm * 1000);
  const deltaH = elevTo + hTo - (elevFrom + hFrom);
  const rEffM = 6371000 * Math.max(0.5, kFactor);
  const rad = Math.atan2(deltaH - (dM * dM) / (2 * rEffM), dM);
  const deg = (rad * 180) / Math.PI;
  if (Math.abs(deg) < 0.05) return '0.0° (horizontal)';
  return deg > 0 ? `+${deg.toFixed(1)}° (uptilt)` : `${deg.toFixed(1)}° (downtilt)`;
}

export const ReportModal: React.FC<ReportModalProps> = ({ isOpen, onClose }) => {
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
  const [phone, setPhone] = useState('3186687434');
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

  // Sincronizar nombre y correo del usuario autenticado al abrir
  useEffect(() => {
    if (user?.nombre) setEngineerName(user.nombre);
    if (user?.email) setEmail(user.email);
  }, [user?.nombre, user?.email]);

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
      return sites.slice(0, sites.length - 1).map((_, i) => ({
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
        puntos: i === activeHopIndex && profile ? profile.puntos : [],
      }));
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

  // Al abrir el modal, la lista de materiales inicia vacía según requerimiento del usuario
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
    } catch (err: any) {
      console.error('Error generando KMZ 3D:', err);
      setErrorMsg('No se pudo generar el archivo KMZ 3D. Verifica que el backend esté activo.');
    } finally {
      setGeneratingKmz(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/60 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera del Modal */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-sky-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                Reporte Ejecutivo de Instalación en PDF y Lista de Materiales (BOM)
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 cursor-pointer transition-colors"
            title="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contenido Principal Desplazable */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-100/50 dark:bg-slate-900">
          {hasMultipleLinks && (
            <div className="bg-blue-50/70 dark:bg-sky-950/40 border border-blue-200 dark:border-sky-800/80 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-2.5">
                <Link2 className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                <span className="text-xs font-bold text-blue-900 dark:text-sky-300">
                  Alcance de Generación:
                </span>
                <div className="flex bg-slate-100 dark:bg-slate-900 p-0.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">
                  <button
                    type="button"
                    onClick={() => setReportScope('chain')}
                    className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                      reportScope === 'chain'
                        ? 'bg-blue-600 dark:bg-sky-600 text-white font-bold shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {isPmp
                      ? `Todo el Sector PMP (${validPmpCpes.length} CPEs)`
                      : `Toda la Cadena (${sites.length - 1} Saltos)`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportScope('single')}
                    className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                      reportScope === 'single'
                        ? 'bg-blue-600 dark:bg-sky-600 text-white font-bold shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Solo Enlace Activo ({displaySiteAName} ➔ {displaySiteBName})
                  </button>
                </div>
              </div>
              <span className="text-[11px] text-slate-600 dark:text-slate-400 hidden md:inline">
                {reportScope === 'chain'
                  ? isPmp
                    ? 'Genera perfiles individuales para todos los radioenlaces AP → CPE del sector'
                    : 'Genera resumen E2E, perfiles individuales de todos los saltos y BOM consolidado'
                  : 'Genera el informe técnico de ingeniería para este vano específico'}
              </span>
            </div>
          )}

          {/* 1. Datos del Cliente, Proyecto e Ingeniero */}
          <div className="bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shadow-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400 flex items-center gap-2">
              <FileText className="w-3.5 h-3.5" />
              1. Datos del Proyecto, Cliente e Ingeniería Responsable (Portada)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
                  Nombre del Proyecto / Ticket
                </label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
                  Cliente
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
                  Ingeniero de Diseño
                </label>
                <input
                  type="text"
                  value={engineerName}
                  onChange={(e) => setEngineerName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
                  Organización
                </label>
                <input
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
                  Fecha del Reporte
                </label>
                <input
                  type="text"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
                  Teléfono
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
                  Correo Electrónico
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                />
              </div>
            </div>
          </div>

          {/* 2. Resumen Técnico de Instalación en Campo */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-sky-900/50 rounded-xl p-3.5 space-y-1.5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                <span className="font-bold text-blue-700 dark:text-sky-400 flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5" />
                  Master: {displaySiteAName}
                </span>
                <span className="text-[10px] font-mono bg-blue-50 dark:bg-sky-950 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-sky-800 px-2 py-0.5 rounded font-semibold">
                  Torre {siteA.height_m}m AGL
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
                <span className="text-slate-600 dark:text-slate-400 font-medium">Coord. DMS:</span>
                <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
                  {toDMS(siteA.lat, true)}, {toDMS(siteA.lon, false)}
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Elevación Sitio:
                </span>
                <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
                  {geoPreview.elevA.toFixed(0)} msnm
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Azimut A → B:
                </span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-right">
                  {geoPreview.azAB.toFixed(2)}° N
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Ángulo Tilt Antena:
                </span>
                <span className="font-mono text-amber-700 dark:text-amber-300 font-bold text-right">
                  {geoPreview.tiltAB}
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-rose-900/50 rounded-xl p-3.5 space-y-1.5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                <span className="font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5" />
                  Slave: {displaySiteBName}
                </span>
                <span className="text-[10px] font-mono bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 px-2 py-0.5 rounded font-semibold">
                  Torre {siteB.height_m}m AGL
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
                <span className="text-slate-600 dark:text-slate-400 font-medium">Coord. DMS:</span>
                <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
                  {toDMS(siteB.lat, true)}, {toDMS(siteB.lon, false)}
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Elevación Sitio:
                </span>
                <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
                  {geoPreview.elevB.toFixed(0)} msnm
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Azimut B → A:
                </span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-right">
                  {geoPreview.azBA.toFixed(2)}° N
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Ángulo Tilt Antena:
                </span>
                <span className="font-mono text-amber-700 dark:text-amber-300 font-bold text-right">
                  {geoPreview.tiltBA}
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-emerald-900/50 rounded-xl p-3.5 space-y-1.5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                <span className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  {budget?.cumple_99_99 ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  )}
                  Disponibilidad ITU-R
                </span>
                <span className="text-[10px] font-mono bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border border-transparent px-2 py-0.5 rounded font-semibold">
                  {budget?.disponibilidad_estimada_pct?.toFixed(4) ?? '99.9950'}%
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Distancia Enlace:
                </span>
                <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-semibold">
                  {geoPreview.distKm.toFixed(3)} km
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Nivel RX / Fade Margin:
                </span>
                <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-semibold">
                  {budget?.nivel_rx_dbm?.toFixed(1) ?? '-50.0'} dBm (
                  {budget?.fade_margin_db?.toFixed(1) ?? '30.0'} dB)
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Modulación Garantizada:
                </span>
                <span className="font-mono text-blue-700 dark:text-sky-300 font-bold text-right">
                  {budget?.modo_mcs_alcanzable ?? '1024-QAM 5/6'}
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Throughput Neto:
                </span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-right">
                  {budget?.capacidad_util_mbps?.toFixed(1) ?? '238.0'} Mbps
                </span>
              </div>
            </div>
          </div>

          {/* 3. Lista de Materiales (BOM) editable */}
          <div className="bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-400 flex items-center gap-2">
                  <PackageCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  2. Bill of Materials (BOM) — Lista de Equipos para Logística y Compras
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Lista editable (opcional). Inicia en blanco para que puedas agregar o quitar libremente los ítems deseados.
                </p>
              </div>

              <div className="flex items-center gap-2">
                {bomItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearBom}
                    className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-xs font-semibold cursor-pointer transition-colors border border-transparent shadow-sm"
                    title="Vaciar toda la lista de materiales"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Vaciar lista</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={loadDefaultBom}
                  disabled={loadingBom}
                  className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-xs font-semibold cursor-pointer transition-colors border border-transparent shadow-sm"
                  title="Cargar lista sugerida según radios, antenas y alturas de torre"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${loadingBom ? 'animate-spin' : ''}`} />
                  <span>Autogenerar según equipos</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddBomItem}
                  className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Añadir Ítem</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-200/80 dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-400 uppercase font-semibold border-b border-slate-300 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 w-44">Part Number (Código)</th>
                    <th className="py-2.5 px-2 w-20 text-center">Cant.</th>
                    <th className="py-2.5 px-3">
                      Descripción Técnica (Radio, Antena, Montaje, Conectores)
                    </th>
                    <th className="py-2.5 px-2 w-12 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                  {bomItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-8 px-4 text-center bg-slate-50/60 dark:bg-slate-950/40 text-slate-600 dark:text-slate-400"
                      >
                        <PackageCheck className="w-7 h-7 mx-auto mb-1.5 text-slate-400 dark:text-slate-600 opacity-70" />
                        <span className="block text-xs font-semibold text-slate-800 dark:text-slate-300">
                          Lista de materiales vacía
                        </span>
                        <span className="block text-[11px] text-slate-500 mt-1">
                          No se incluirán materiales en el reporte, salvo que pulses{' '}
                          <button
                            type="button"
                            className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline inline cursor-pointer"
                            onClick={handleAddBomItem}
                          >
                            + Añadir Ítem
                          </button>{' '}
                          o desees sugerirlos con{' '}
                          <button
                            type="button"
                            className="text-blue-700 dark:text-sky-400 font-semibold hover:underline inline cursor-pointer"
                            onClick={loadDefaultBom}
                          >
                            Autogenerar según equipos
                          </button>
                          .
                        </span>
                      </td>
                    </tr>
                  ) : (
                    bomItems.map((item, idx) => (
                      <tr
                        key={idx}
                        className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                      >
                        <td className="p-2">
                          <input
                            type="text"
                            placeholder="Código / Part Number"
                            value={item.part_number}
                            onChange={(e) =>
                              handleUpdateBomItem(idx, 'part_number', e.target.value)
                            }
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono text-xs text-blue-700 dark:text-sky-300 font-bold focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={(e) =>
                              handleUpdateBomItem(
                                idx,
                                'quantity',
                                Math.max(1, parseInt(e.target.value, 10) || 1)
                              )
                            }
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono text-xs text-center text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            placeholder="Descripción técnica del equipo o accesorio..."
                            value={item.description}
                            onChange={(e) =>
                              handleUpdateBomItem(idx, 'description', e.target.value)
                            }
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1 text-xs text-slate-900 dark:text-slate-200 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveBomItem(idx)}
                            className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition-colors"
                            title="Eliminar fila"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/80 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-medium">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Pie del Modal */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">
            Incluye 5 páginas: Portada + Summary, Gráfico Path Profile 300 DPI + BOM, Instalación Física A/B, Comisionamiento e ITU-R P.530-17 MCS.
          </span>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold cursor-pointer transition-colors shadow-sm"
            >
              Cancelar
            </button>

            <button
              type="button"
              onClick={handleDownloadKmz}
              disabled={generatingKmz}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer transition-all"
            >
              <Globe className={`w-4 h-4 ${generatingKmz ? 'animate-spin' : ''}`} />
              <span>
                {generatingKmz
                  ? 'Empaquetando KMZ 3D...'
                  : '🌍 Descargar KMZ 3D (Google Earth)'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={generatingPdf}
              className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer transition-all"
            >
              <Download className={`w-4 h-4 ${generatingPdf ? 'animate-bounce' : ''}`} />
              <span>
                {generatingPdf
                  ? 'Generando PDF de Alta Resolución...'
                  : '📥 Descargar Reporte de Instalación PDF + BOM'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
