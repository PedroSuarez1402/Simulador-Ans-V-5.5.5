import React, { useEffect, useState } from 'react';
import { useLinkStore } from './store/useLinkStore';
import { useAuthStore } from './store/useAuthStore';
import { LinkHeader } from './components/LinkHeader';
import { SiteMap } from './components/SiteMap';
import { ProfileChart } from './components/ProfileChart';
import { EquipmentPanel } from './components/EquipmentPanel';
import { ObstacleEditor } from './components/ObstacleEditor';
import { CatalogManager } from './components/CatalogManager';
import { ReportModal } from './components/ReportModal';
import { LoginPage } from './components/LoginPage';
import { SetPasswordModal } from './components/SetPasswordModal';
import { downloadChainKmz3D, downloadLinkKmz3D } from './services/api';
import {
  areAllSitesValid,
  ChainHopReportConfig,
  hasValidSiteCoords,
} from './types';
import {
  Database,
  FileText,
  Globe,
  KeyRound,
  LogOut,
  Radio,
} from 'lucide-react';

export const App: React.FC = () => {
  const {
    user,
    isAuthenticated,
    initializing,
    initializeAuth,
    openChangePasswordModal,
    logout,
  } = useAuthStore();

  const {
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
  } = useLinkStore();

  // Modo de visualización superior: 'split' | 'profile' | 'map' | 'catalog'
  const [viewMode, setViewMode] = useState<'split' | 'profile' | 'map' | 'catalog'>('split');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [downloadingKmz, setDownloadingKmz] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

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

  // 2. Al autenticarse: cargar catálogo RF y recalcular únicamente si existen coordenadas válidas persistidas
  useEffect(() => {
    if (!isAuthenticated) return;

    initCatalog();

    const st = useLinkStore.getState();
    if (hasValidSiteCoords(st.siteA) && hasValidSiteCoords(st.siteB)) {
      st.recalculateProfile();
    }
    if (st.sites.length > 2 && areAllSitesValid(st.sites)) {
      st.recalculateChain();
    }
  }, [isAuthenticated, initCatalog]);

  const isMultiHop = sites.length > 2;
  const canExportLink = isMultiHop
    ? areAllSitesValid(sites)
    : hasValidSiteCoords(siteA) && hasValidSiteCoords(siteB);

  const handleQuickExportKmz = async () => {
    if (!canExportLink) return;

    setDownloadingKmz(true);
    try {
      let kmzBlob: Blob;
      let filename = 'Enlace_3D.kmz';

      const engineerName = user?.nombre || 'Ingeniería Grupo ANS';
      const engineerEmail = user?.email || 'soportediseno2@anscomunicaciones.com.co';

      if (isMultiHop && areAllSitesValid(sites)) {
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
    } finally {
      setDownloadingKmz(false);
    }
  };

  // Pantalla de carga inicial mientras se verifica el JWT o retorno de Google OAuth
  if (initializing) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-3 font-sans">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-sky-600 to-blue-700 flex items-center justify-center shadow-lg">
          <Radio className="w-5 h-5 text-white animate-pulse" />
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
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-sky-500 selection:text-white">
      {/* HEADER PRINCIPAL */}
      <header className="bg-slate-900 border-b border-slate-800 px-4 md:px-6 py-2.5 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-sky-600 to-blue-700 flex items-center justify-center shadow-md">
            <Radio className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-white tracking-wide">ANSLINKS</h1>
              <span className="text-[10px] uppercase font-bold tracking-wider bg-sky-500/10 text-sky-400 border border-sky-500/30 px-1.5 py-0.2 rounded font-mono">
                v2.0 SPA
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              Simulador de Radioenlaces de Microondas Punto a Punto
            </p>
          </div>
        </div>

        {/* Acciones de Cabecera + Perfil Corporativo */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Selector de modo de vista + Módulo de Biblioteca RF / Datasheets */}
          <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
            <button
              onClick={() => setViewMode('split')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'split'
                  ? 'bg-sky-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Vista Dividida
            </button>
            <button
              onClick={() => setViewMode('profile')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'profile'
                  ? 'bg-sky-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Solo Perfil
            </button>
            <button
              onClick={() => setViewMode('map')}
              className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'map'
                  ? 'bg-sky-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Solo Mapa
            </button>
            <button
              onClick={() => setViewMode('catalog')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded cursor-pointer transition-colors ${
                viewMode === 'catalog'
                  ? 'bg-emerald-600 text-white font-semibold shadow'
                  : 'text-emerald-400 hover:text-emerald-300'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Biblioteca RF ({radios.length + antennas.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsReportModalOpen(true)}
            disabled={!canExportLink}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg text-xs font-bold shadow-md cursor-pointer transition-colors"
            title={
              canExportLink
                ? 'Generar Reporte Ejecutivo de Instalación en PDF y Lista de Materiales (BOM)'
                : 'Ingresa coordenadas válidas en los nodos para generar el reporte PDF y BOM'
            }
          >
            <FileText className="w-3.5 h-3.5" />
            <span>📄 Reporte PDF &amp; BOM</span>
          </button>

          <button
            type="button"
            onClick={handleQuickExportKmz}
            disabled={downloadingKmz || !canExportLink}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg text-xs font-bold shadow-md cursor-pointer transition-colors"
            title={
              canExportLink
                ? 'Exportar Radioenlace, Torres y Elipsoide de Fresnel a KMZ 3D para Google Earth'
                : 'Ingresa coordenadas válidas en los nodos para exportar el archivo KMZ 3D'
            }
          >
            <Globe className={`w-3.5 h-3.5 ${downloadingKmz ? 'animate-spin' : ''}`} />
            <span>{downloadingKmz ? 'Generando KMZ...' : '🌍 Exportar KMZ 3D'}</span>
          </button>

          {/* WIDGET DE USUARIO CORPORATIVO AUTENTICADO */}
          <div className="flex items-center gap-2 pl-2 ml-1 border-l border-slate-800">
            <div className="flex items-center gap-2 bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1">
              {user.foto_url && !avatarLoadError ? (
                <img
                  src={user.foto_url}
                  alt={user.nombre}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarLoadError(true)}
                  className="w-7 h-7 rounded-full object-cover border border-sky-500/40 shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-sky-600 to-blue-700 text-[11px] font-bold text-white flex items-center justify-center shrink-0">
                  {userInitials}
                </div>
              )}

              <div className="hidden xl:block leading-tight max-w-[180px]">
                <div className="text-[11px] font-semibold text-slate-100 truncate">
                  {user.nombre}
                </div>
                <div className="text-[10px] text-slate-400 font-mono truncate">
                  {user.email}
                </div>
              </div>

              <button
                type="button"
                onClick={openChangePasswordModal}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  !user.has_password
                    ? 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-500/30'
                    : 'text-slate-400 hover:text-sky-300 hover:bg-slate-800'
                }`}
                title={
                  !user.has_password
                    ? 'Crear contraseña local para inicio de sesión directo'
                    : 'Cambiar contraseña local'
                }
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={logout}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 transition-colors cursor-pointer"
                title="Cerrar sesión"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </header>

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
      <footer className="border-t border-slate-900 bg-slate-950 px-6 py-3 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-400">ANSLINKS v2.0</span>
          <span>&bull;</span>
          <span>FastAPI + React 18 + Zustand + Leaflet + Plotly</span>
        </div>
        <div className="text-[11px] text-slate-600">
          Cálculos de Despeje según ITU-R P.530 &bull; DEM Copernicus 30m &bull; Canopia ETH 10m &bull; Google 2.5D Buildings
        </div>
      </footer>

      {/* MODAL DE REPORTE EJECUTIVO DE INSTALACIÓN PDF Y BOM */}
      <ReportModal isOpen={isReportModalOpen} onClose={() => setIsReportModalOpen(false)} />

      {/* MODAL DE CREACIÓN / ACTUALIZACIÓN DE CONTRASEÑA HÍBRIDA */}
      <SetPasswordModal />
    </div>
  );
};
