import React, { useEffect, useState } from 'react';
import { useLinkStore } from './store/useLinkStore';
import { LinkHeader } from './components/LinkHeader';
import { SiteMap } from './components/SiteMap';
import { ProfileChart } from './components/ProfileChart';
import { EquipmentPanel } from './components/EquipmentPanel';
import { ObstacleEditor } from './components/ObstacleEditor';
import { CatalogManager } from './components/CatalogManager';
import { ReportModal } from './components/ReportModal';
import { downloadChainKmz3D, downloadLinkKmz3D } from './services/api';
import { ChainHopReportConfig } from './types';
import {
  ExternalLink,
  Database,
  Radio,
  FileText,
  Globe,
} from 'lucide-react';

export const App: React.FC = () => {
  const {
    initCatalog,
    recalculateProfile,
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

  const handleQuickExportKmz = async () => {
    setDownloadingKmz(true);
    try {
      let kmzBlob: Blob;
      let filename = 'Enlace_3D.kmz';

      if (sites.length > 2) {
        const hopsPayload: ChainHopReportConfig[] = sites.slice(0, sites.length - 1).map((_, i) => ({
          hop_index: i,
          site_from_name: sites[i].name,
          lat_a: sites[i].lat,
          lon_a: sites[i].lon,
          height_a_m: sites[i].height_m,
          site_to_name: sites[i + 1].name,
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
          project_name: `TICKET 3755 - Red Multi-Salto (${sites.length - 1} Saltos)`,
          client_name: 'CIRION / Proyecto Corporativo',
          engineer_name: 'Ing. José Alejandro Díaz Guevara',
          organization: 'ANSCOMUNICACIONES S.A.S',
          phone: '3186687434',
          email: 'soportediseno2@anscomunicaciones.com.co',
          hops: hopsPayload,
        });
        filename = `Red_3D_MultiSalto_${sites.length - 1}_Saltos.kmz`;
      } else {
        kmzBlob = await downloadLinkKmz3D({
          project_name: `TICKET 3755 - Enlace ${siteA.name} a ${siteB.name}`,
          client_name: 'CIRION / Proyecto Corporativo',
          engineer_name: 'Ing. José Alejandro Díaz Guevara',
          organization: 'ANSCOMUNICACIONES S.A.S',
          phone: '3186687434',
          email: 'soportediseno2@anscomunicaciones.com.co',
          site_a_name: siteA.name,
          lat_a: siteA.lat,
          lon_a: siteA.lon,
          height_a_m: siteA.height_m,
          site_b_name: siteB.name,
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

        const safeA = siteA.name.replace(/[^A-Za-z0-9_-]+/g, '_');
        const safeB = siteB.name.replace(/[^A-Za-z0-9_-]+/g, '_');
        filename = `Enlace_3D_${safeA}_a_${safeB}.kmz`;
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

  useEffect(() => {
    initCatalog();
    recalculateProfile();
  }, [initCatalog, recalculateProfile]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-sky-500 selection:text-white">
      {/* HEADER PRINCIPAL */}
      <header className="bg-slate-900 border-b border-slate-800 px-4 md:px-6 py-2.5 flex items-center justify-between">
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

        {/* Acciones de Cabecera */}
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
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold shadow-md cursor-pointer transition-colors"
            title="Generar Reporte Ejecutivo de Instalación en PDF y Lista de Materiales (BOM)"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>📄 Reporte PDF &amp; BOM</span>
          </button>

          <button
            type="button"
            onClick={handleQuickExportKmz}
            disabled={downloadingKmz}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-md cursor-pointer transition-colors"
            title="Exportar Radioenlace, Torres y Elipsoide de Fresnel a KMZ 3D para Google Earth"
          >
            <Globe className={`w-3.5 h-3.5 ${downloadingKmz ? 'animate-spin' : ''}`} />
            <span>{downloadingKmz ? 'Generando KMZ...' : '🌍 Exportar KMZ 3D'}</span>
          </button>

          <a
            href="http://127.0.0.1:8000/docs"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 px-2.5 py-1.5 bg-sky-950/70 hover:bg-sky-900 text-sky-300 border border-sky-800 rounded-lg text-xs font-medium transition-colors"
          >
            <span>Swagger API</span>
            <ExternalLink className="w-3 h-3" />
          </a>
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
    </div>
  );
};

