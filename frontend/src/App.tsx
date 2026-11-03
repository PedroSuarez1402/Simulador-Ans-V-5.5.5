import React, { useEffect, useRef, useState } from 'react';
import { hasValidCpeCoords, useLinkStore } from './store/useLinkStore';
import { useAuthStore } from './store/useAuthStore';
import { useThemeStore } from './store/useThemeStore';
import { LinkHeader } from './components/LinkHeader';
import { SiteMap } from './components/SiteMap';
import { ProfileChart } from './components/ProfileChart';
import { EquipmentPanel } from './components/EquipmentPanel';
import { ObstacleEditor } from './components/ObstacleEditor';
import { CatalogManager } from './components/CatalogManager';
import { ReportModal } from './components/ReportModal';
import { KmzImportModal } from './components/KmzImportModal';
import { LoginPage } from './components/LoginPage';
import { SetPasswordModal } from './components/SetPasswordModal';
import {
  downloadChainKmz3D,
  downloadLinkKmz3D,
  importKmzPlacemarks,
} from './services/api';
import {
  areAllSitesValid,
  ChainHopReportConfig,
  hasValidSiteCoords,
  KmzPlacemark,
  PmpCpeNode,
} from './types';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Database,
  FileText,
  FolderKanban,
  FolderOpen,
  Globe,
  KeyRound,
  Link2,
  LogOut,
  Moon,
  Network,
  Save,
  Sun,
  Upload,
} from 'lucide-react';
import ansLogo from './assets/ans-logo.png';

export const App: React.FC = () => {
  const { theme, setTheme } = useThemeStore();
  const {
    user,
    isAuthenticated,
    initializing,
    initializeAuth,
    openChangePasswordModal,
    logout,
  } = useAuthStore();

  const {
    topologyMode,
    setTopologyMode,
    initCatalog,
    radios,
    antennas,
    siteA,
    siteB,
    profile,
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
    sites,
    activeHopIndex,
    pmpAp,
    pmpCpes,
    pmpResults,
    exportProjectAnsp,
    loadProjectAnsp,
  } = useLinkStore();

  // Modo de visualización superior: 'split' | 'profile' | 'map' | 'catalog'
  const [viewMode, setViewMode] = useState<'split' | 'profile' | 'map' | 'catalog'>('split');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [downloadingKmz, setDownloadingKmz] = useState(false);
  const [importingKmz, setImportingKmz] = useState(false);
  const [kmzModalOpen, setKmzModalOpen] = useState(false);
  const [kmzPlacemarks, setKmzPlacemarks] = useState<KmzPlacemark[]>([]);
  const [kmzFilename, setKmzFilename] = useState<string>('');
  const [projectBanner, setProjectBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);

  const userMenuRef = useRef<HTMLDivElement>(null);
  const projectMenuRef = useRef<HTMLDivElement>(null);
  const projectFileInputRef = useRef<HTMLInputElement>(null);
  const kmzFileInputRef = useRef<HTMLInputElement>(null);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setProjectBanner({ type, text });
    window.setTimeout(() => {
      setProjectBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  // Cerrar los menús desplegables al hacer clic afuera o presionar Escape
  useEffect(() => {
    if (!userMenuOpen && !projectMenuOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (projectMenuRef.current && !projectMenuRef.current.contains(e.target as Node)) {
        setProjectMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
        setProjectMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen, projectMenuOpen]);

  // 1. Inicializar autenticación híbrida (JWT / Callback OAuth Google) y escuchar 401
  useEffect(() => {
    initializeAuth();

    const handleUnauthorized = () => {
      logout();
    };
    window.addEventListener('anslinks:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('anslinks:unauthorized', handleUnauthorized);
    };
  }, [initializeAuth, logout]);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [user?.foto_url]);

  // 2. Al autenticarse: cargar catálogo RF y recalcular según la topología activa persistida
  useEffect(() => {
    if (!isAuthenticated) return;

    initCatalog();

    const st = useLinkStore.getState();
    if (st.topologyMode === 'PMP') {
      if (hasValidSiteCoords(st.pmpAp) && st.pmpCpes.some((c) => hasValidCpeCoords(c))) {
        st.recalculatePmp();
      }
    } else {
      if (hasValidSiteCoords(st.siteA) && hasValidSiteCoords(st.siteB)) {
        st.recalculateProfile();
      }
      if (st.sites.length > 2 && areAllSitesValid(st.sites)) {
        st.recalculateChain();
      }
    }
  }, [isAuthenticated, initCatalog]);

  const validPmpCpes = pmpCpes.filter(
    (c): c is PmpCpeNode & { lat: number; lon: number } => hasValidCpeCoords(c)
  );
  const isPmpMode = topologyMode === 'PMP';
  const isMultiHop = !isPmpMode && sites.length > 2;
  const canExportLink = isPmpMode
    ? hasValidSiteCoords(pmpAp) && validPmpCpes.length > 0
    : isMultiHop
    ? areAllSitesValid(sites)
    : hasValidSiteCoords(siteA) && hasValidSiteCoords(siteB);

  // Guardar proyecto nativo (.ansp)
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

  // Abrir proyecto nativo (.ansp) mediante FileReader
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
        if (viewMode === 'catalog') {
          setViewMode('split');
        }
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

  // Importar archivo KMZ / KML hacia el backend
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
      if (viewMode === 'catalog') {
        setViewMode('split');
      }
      setKmzFilename(file.name);
      setKmzPlacemarks(points);
      setKmzModalOpen(true);
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail ||
        err?.message ||
        'No se pudo procesar el archivo KMZ.';
      showBanner('error', String(detail));
    } finally {
      setImportingKmz(false);
    }
  };

  const handleQuickExportKmz = async () => {
    if (!canExportLink) return;

    setDownloadingKmz(true);
    try {
      let kmzBlob: Blob;
      let filename = 'Enlace_3D.kmz';

      const engineerName = user?.nombre || 'Ingeniería Grupo ANS';
      const engineerEmail = user?.email || 'soportediseno2@anscomunicaciones.com.co';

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
          phone: '3186687434',
          email: engineerEmail,
          hops: hopsPayload,
        });
        const safeAp = cleanApName.replace(/[^A-Za-z0-9_-]+/g, '_');
        filename = `Sector_PMP_3D_${safeAp}_${validPmpCpes.length}_CPEs.kmz`;
      } else if (isMultiHop && areAllSitesValid(sites)) {
        const hopsPayload: ChainHopReportConfig[] = sites
          .slice(0, sites.length - 1)
          .map((_, i) => ({
            hop_index: i,
            site_from_name: (sites[i].name || '').trim() || `Sitio ${i + 1}`,
            lat_a: sites[i].lat,
            lon_a: sites[i].lon,
            height_a_m: sites[i].height_m,
            site_to_name: (sites[i + 1].name || '').trim() || `Sitio ${i + 2}`,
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

        kmzBlob = await downloadChainKmz3D({
          project_name: `Red Multi-Salto (${sites.length - 1} Saltos)`,
          client_name: 'Proyecto Corporativo',
          engineer_name: engineerName,
          organization: 'ANSCOMUNICACIONES S.A.S',
          phone: '3186687434',
          email: engineerEmail,
          hops: hopsPayload,
        });
        filename = `Red_3D_MultiSalto_${sites.length - 1}_Saltos.kmz`;
      } else if (hasValidSiteCoords(siteA) && hasValidSiteCoords(siteB)) {
        const cleanSiteAName = (siteA.name || '').trim() || 'Nodo_A';
        const cleanSiteBName = (siteB.name || '').trim() || 'Nodo_B';

        kmzBlob = await downloadLinkKmz3D({
          project_name: `Enlace ${cleanSiteAName} a ${cleanSiteBName}`,
          client_name: 'Proyecto Corporativo',
          engineer_name: engineerName,
          organization: 'ANSCOMUNICACIONES S.A.S',
          phone: '3186687434',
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
    } catch (err) {
      console.error('Error exportando KMZ 3D:', err);
      showBanner('error', 'Error al exportar el archivo KMZ 3D.');
    } finally {
      setDownloadingKmz(false);
    }
  };

  // Pantalla de carga inicial mientras se verifica el JWT o retorno de Google OAuth
  if (initializing) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-3 font-sans">
        <div className="w-13 h-13 rounded-2xl bg-white p-2 flex items-center justify-center shadow-xl border border-white/80 animate-pulse">
          <img src={ansLogo} alt="ANS Comunicaciones" className="w-full h-full object-contain" />
        </div>
        <div className="text-sm font-bold tracking-wide text-white">ANSLINKS v2.0</div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="w-3.5 h-3.5 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
          <span>Verificando sesión corporativa...</span>
        </div>
      </div>
    );
  }

  // Guardia de autenticación: si no hay sesión activa, renderizar Login Corporativo
  if (!isAuthenticated || !user) {
    return <LoginPage />;
  }

  const userInitials = (user.nombre || user.email || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-150 selection:bg-blue-600 selection:text-white">
      {/* Inputs ocultos para Abrir Proyecto (.ansp) e Importar KMZ */}
      <input
        ref={projectFileInputRef}
        type="file"
        accept=".ansp,application/json"
        onChange={handleOpenProjectFile}
        className="hidden"
      />
      <input
        ref={kmzFileInputRef}
        type="file"
        accept=".kmz,.kml"
        onChange={handleImportKmzChange}
        className="hidden"
      />

      {/* HEADER PRINCIPAL REORGANIZADO (OPCIÓN 1: MENÚ PROYECTO & GIS) */}
      <header className="bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 px-4 md:px-6 py-2.5 flex items-center justify-between gap-3 shadow-xs">
        {/* BLOQUE IZQUIERDO: LOGO + IDENTIDAD */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="h-9 px-2 rounded-lg bg-white border border-gray-200 dark:border-slate-700 flex items-center justify-center shadow-2xs shrink-0">
            <img src={ansLogo} alt="Logo ANS" className="h-6 w-auto object-contain" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-gray-900 dark:text-white tracking-wide">
                ANSLINKS
              </h1>
              <span className="text-[10px] uppercase font-bold tracking-wider bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 border border-gray-200 dark:border-slate-700 px-1.5 py-0.5 rounded font-mono">
                v2.0
              </span>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-slate-400 hidden xl:block">
              {isPmpMode
                ? 'Simulador Multipunto Radial (AP → Múltiples CPE)'
                : 'Simulador de Radioenlaces de Microondas Punto a Punto'}
            </p>
          </div>
        </div>

        {/* BLOQUE CENTRAL: CONTROL SEGMENTADO DE TOPOLOGÍA */}
        <div className="hidden md:flex items-center bg-slate-100 dark:bg-slate-950 p-0.5 rounded-lg border border-slate-300 dark:border-slate-800 text-xs shadow-2xs">
          <button
            type="button"
            onClick={() => {
              setTopologyMode('PTP_MULTIHOP');
              if (viewMode === 'catalog') setViewMode('split');
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
              topologyMode === 'PTP_MULTIHOP'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
            title="Topología Punto a Punto y Cadena Multi-Salto (A → B → C)"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>PTP Lineal (A&rarr;B&rarr;C)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTopologyMode('PMP');
              if (viewMode === 'catalog') setViewMode('split');
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
              topologyMode === 'PMP'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
            title="Topología Multipunto Radial (Estación Base AP → Múltiples Suscriptores CPE)"
          >
            <Network className="w-3.5 h-3.5" />
            <span>PMP Radial (AP&rarr;CPE)</span>
          </button>
        </div>

        {/* BLOQUE DERECHO: VISTAS + MENÚ PROYECTO & GIS + REPORTE PDF & BOM + PERFIL */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Selector de modo de vista + Biblioteca RF */}
          <div className="flex bg-gray-100 dark:bg-slate-950 p-0.5 rounded-lg border border-gray-300 dark:border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'split'
                  ? 'bg-white dark:bg-slate-800 text-gray-900 dark:text-white font-semibold shadow-xs border border-gray-200 dark:border-slate-700'
                  : 'text-gray-700 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200'
              }`}
              title="Mostrar Mapa 2D y Perfil Topográfico en paralelo"
            >
              Dividida
            </button>
            <button
              type="button"
              onClick={() => setViewMode('profile')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'profile'
                  ? 'bg-white dark:bg-slate-800 text-gray-900 dark:text-white font-semibold shadow-xs border border-gray-200 dark:border-slate-700'
                  : 'text-gray-700 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200'
              }`}
              title="Expandir el gráfico de Perfil Topográfico en pantalla completa"
            >
              Perfil
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'map'
                  ? 'bg-white dark:bg-slate-800 text-gray-900 dark:text-white font-semibold shadow-xs border border-gray-200 dark:border-slate-700'
                  : 'text-gray-700 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200'
              }`}
              title="Expandir el visor de Mapa 2D en pantalla completa"
            >
              Mapa
            </button>
            <button
              type="button"
              onClick={() => setViewMode('catalog')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'catalog'
                  ? 'bg-blue-600 text-white font-semibold shadow-xs'
                  : 'text-gray-700 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400'
              }`}
              title="Biblioteca de Equipos de Radio y Antenas Directivas"
            >
              <Database className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Biblioteca RF ({radios.length + antennas.length})</span>
            </button>
          </div>

          {/* MENÚ DESPLEGABLE "PROYECTO & GIS" */}
          <div className="relative" ref={projectMenuRef}>
            <button
              type="button"
              onClick={() => setProjectMenuOpen((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer shadow-2xs ${
                projectMenuOpen
                  ? 'bg-slate-100 dark:bg-slate-800 text-blue-700 dark:text-sky-300 border-blue-500/50'
                  : 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
              }`}
              title="Gestión de proyecto nativo (.ansp) e interoperabilidad GIS (KMZ/KML)"
              aria-label="Menú de proyecto"
              aria-expanded={projectMenuOpen}
            >
              <FolderKanban className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
              <span>Proyecto</span>
              <ChevronDown
                className={`w-3 h-3 text-slate-400 transition-transform duration-150 ${
                  projectMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {projectMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop-blur-xl z-50 overflow-hidden ring-1 ring-black/5 dark:ring-white/10 p-1.5 space-y-1 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Proyecto Nativo (.ansp)
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setProjectMenuOpen(false);
                    handleSaveProjectAnsp();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer group"
                >
                  <div className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-sky-400 group-hover:scale-105 transition-transform">
                    <Save className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-left min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">Guardar Proyecto</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      Descarga archivo nativo .ansp
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setProjectMenuOpen(false);
                    projectFileInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer group"
                >
                  <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 group-hover:scale-105 transition-transform">
                    <FolderOpen className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-left min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">Abrir Proyecto...</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      Cargar archivo .ansp desde el disco
                    </div>
                  </div>
                </button>

                <div className="border-t border-slate-200 dark:border-slate-800/80 my-1" />

                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Interoperabilidad GIS
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setProjectMenuOpen(false);
                    kmzFileInputRef.current?.click();
                  }}
                  disabled={importingKmz}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer group"
                >
                  <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 group-hover:scale-105 transition-transform">
                    <Upload className={`w-3.5 h-3.5 ${importingKmz ? 'animate-bounce' : ''}`} />
                  </div>
                  <div className="text-left min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {importingKmz ? 'Leyendo KMZ...' : 'Importar KMZ / KML...'}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      Extraer sitios desde Google Earth
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setProjectMenuOpen(false);
                    handleQuickExportKmz();
                  }}
                  disabled={downloadingKmz || !canExportLink}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer group"
                  title={
                    canExportLink
                      ? 'Exportar Radioenlace, Torres y Elipsoide de Fresnel a KMZ 3D'
                      : 'Requiere coordenadas válidas en los nodos'
                  }
                >
                  <div className="p-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 group-hover:scale-105 transition-transform">
                    <Globe className={`w-3.5 h-3.5 ${downloadingKmz ? 'animate-spin' : ''}`} />
                  </div>
                  <div className="text-left min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {downloadingKmz ? 'Generando KMZ...' : 'Exportar KMZ 3D'}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      Google Earth con torres y Fresnel
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* BOTÓN PRINCIPAL DE LLAMADA A LA ACCIÓN: REPORTE PDF & BOM */}
          <button
            type="button"
            onClick={() => setIsReportModalOpen(true)}
            disabled={!canExportLink}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold shadow-sm cursor-pointer transition-colors shrink-0"
            title={
              canExportLink
                ? 'Generar Reporte Ejecutivo de Instalación en PDF y Lista de Materiales (BOM)'
                : 'Ingresa coordenadas válidas en los nodos para generar el reporte PDF y BOM'
            }
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Reporte PDF &amp; BOM</span>
          </button>

          {/* BOTÓN Y DROPDOWN DE USUARIO */}
          <div
            className="relative pl-1.5 border-l border-slate-200 dark:border-slate-800"
            ref={userMenuRef}
          >
            <button
              type="button"
              onClick={() => setUserMenuOpen((prev) => !prev)}
              className={`relative rounded-full p-0.5 transition-all duration-150 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                userMenuOpen ? 'ring-2 ring-blue-500' : 'hover:ring-2 hover:ring-blue-400/50'
              }`}
              title={user.nombre}
              aria-label="Abrir menú de usuario"
              aria-expanded={userMenuOpen}
            >
              {user.foto_url && !avatarLoadError ? (
                <img
                  src={user.foto_url}
                  alt={user.nombre}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarLoadError(true)}
                  className="w-8 h-8 rounded-full object-cover border-2 border-slate-300 dark:border-slate-700 hover:border-blue-500 transition-colors shadow-sm"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-blue-600 text-xs font-bold text-white flex items-center justify-center border-2 border-slate-300 dark:border-slate-700 hover:border-blue-500 transition-colors shadow-sm">
                  {userInitials}
                </div>
              )}

              {!user.has_password && (
                <span
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-950 animate-pulse"
                  title="Configuración de contraseña pendiente"
                />
              )}
            </button>

            {userMenuOpen && (
              <div className="absolute right-0 top-full mt-2.5 w-72 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl backdrop-blur-xl z-50 overflow-hidden ring-1 ring-black/5 dark:ring-white/10">
                <div className="p-4 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800/80 flex items-start gap-3">
                  {user.foto_url && !avatarLoadError ? (
                    <img
                      src={user.foto_url}
                      alt={user.nombre}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarLoadError(true)}
                      className="w-10 h-10 rounded-full object-cover border border-blue-400/40 shrink-0 shadow-sm"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-blue-600 text-sm font-bold text-white flex items-center justify-center shrink-0 shadow-sm">
                      {userInitials}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div
                      className="text-sm font-semibold text-slate-900 dark:text-white truncate"
                      title={user.nombre}
                    >
                      {user.nombre}
                    </div>
                    <div
                      className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5"
                      title={user.email}
                    >
                      {user.email}
                    </div>
                    {user.cargo && (
                      <div className="inline-block mt-1 text-[10px] font-semibold text-blue-700 dark:text-sky-300 bg-blue-50 dark:bg-sky-950/60 border border-blue-200 dark:border-sky-800/60 px-1.5 py-0.5 rounded">
                        {user.cargo}
                      </div>
                    )}
                  </div>
                </div>

                {/* SELECTOR DE TEMA CLARO / OSCURO */}
                <div className="p-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-slate-600 dark:text-slate-400">Apariencia</span>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 capitalize">
                      {theme === 'dark' ? 'Modo Oscuro' : 'Modo Claro'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                    <button
                      type="button"
                      onClick={() => setTheme('light')}
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg font-medium transition-all cursor-pointer ${
                        theme === 'light'
                          ? 'bg-white text-blue-700 shadow-sm font-semibold border border-slate-200'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5 text-amber-500" />
                      <span>Claro</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('dark')}
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg font-medium transition-all cursor-pointer ${
                        theme === 'dark'
                          ? 'bg-slate-800 text-sky-300 shadow-sm font-semibold border border-slate-700'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5 text-sky-400" />
                      <span>Oscuro</span>
                    </button>
                  </div>
                </div>

                <div className="p-2 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      openChangePasswordModal();
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer group ${
                      !user.has_password
                        ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/20'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`p-1.5 rounded-lg transition-colors ${
                          !user.has_password
                            ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : 'bg-slate-100 dark:bg-slate-800 group-hover:bg-blue-50 dark:group-hover:bg-blue-900/30 text-slate-500 dark:text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400'
                        }`}
                      >
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <span className="font-medium">
                        {user.has_password ? 'Cambiar contraseña' : 'Crear contraseña local'}
                      </span>
                    </div>

                    {!user.has_password && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500 text-white">
                        Nuevo
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer group"
                  >
                    <div className="p-1.5 rounded-lg bg-rose-50 dark:bg-slate-800 group-hover:bg-rose-100 dark:group-hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 transition-colors">
                      <LogOut className="w-4 h-4" />
                    </div>
                    <span>Cerrar sesión</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Notificación corporativa no intrusiva para proyectos / KMZ */}
      {projectBanner && (
        <div
          className={`px-4 py-2 text-xs font-medium border-b flex items-center justify-center gap-2 ${
            projectBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
          }`}
        >
          {projectBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{projectBanner.text}</span>
        </div>
      )}

      {/* COMPONENTE 1: PANEL DE COORDENADAS Y ENLACE (LinkHeader) */}
      {viewMode !== 'catalog' && <LinkHeader />}

      {/* CONTENIDO CENTRAL */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-5 flex flex-col gap-5">
        {viewMode === 'catalog' ? (
          <CatalogManager />
        ) : (
          <>
            {/* COMPONENTES 2 Y 3: MAPA 2D (SiteMap) Y PERFIL TOPOGRÁFICO (ProfileChart) */}
            <section>
              {viewMode === 'split' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-5">
                    <SiteMap />
                  </div>
                  <div className="lg:col-span-7">
                    <ProfileChart />
                  </div>
                </div>
              )}

              {viewMode === 'profile' && (
                <div className="w-full">
                  <ProfileChart />
                </div>
              )}

              {viewMode === 'map' && (
                <div className="w-full">
                  <SiteMap />
                </div>
              )}
            </section>

            {/* COMPONENTES 4 Y 5: SELECTORES DE EQUIPOS (EquipmentPanel) Y EDITOR DE VEGETACIÓN (ObstacleEditor) */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <EquipmentPanel />
              <ObstacleEditor />
            </section>
          </>
        )}
      </main>

      {/* PIE DE PÁGINA */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-6 py-3 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between">
        <span className="font-semibold text-slate-700 dark:text-slate-400 tracking-wider">
          ANSLINKS
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-500 font-mono">
          Formato de Proyecto Nativo: .ansp | Interoperabilidad GIS: KMZ / KML
        </span>
      </footer>

      {/* MODAL DE IMPORTACIÓN DE ARCHIVOS KMZ */}
      <KmzImportModal
        isOpen={kmzModalOpen}
        onClose={() => setKmzModalOpen(false)}
        placemarks={kmzPlacemarks}
        filename={kmzFilename}
      />

      {/* MODAL DE REPORTE EJECUTIVO DE INSTALACIÓN PDF Y BOM */}
      <ReportModal isOpen={isReportModalOpen} onClose={() => setIsReportModalOpen(false)} />

      {/* MODAL DE CREACIÓN / ACTUALIZACIÓN DE CONTRASEÑA HÍBRIDA */}
      <SetPasswordModal />
    </div>
  );
};
