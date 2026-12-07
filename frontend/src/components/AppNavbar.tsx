import React from 'react';
import { Database, FileText, Link2, Network } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useLinkStore } from '../store/useLinkStore';
import { RADIO_PERMISSIONS } from '../config/suiteConfig';
import { Badge, Button, SegmentedControl } from './ui';
import { NavbarProjectMenu } from './NavbarProjectMenu';
import { NavbarUserMenu } from './NavbarUserMenu';
import { AppViewMode } from '../features/project/hooks/useProjectIO';
import { TopologyMode } from '../types';
import ansLogo from '../assets/ans-logo.png';

interface AppNavbarProps {
  viewMode: AppViewMode;
  setViewMode: (mode: AppViewMode) => void;
  canExportLink: boolean;
  downloadingKmz: boolean;
  importingKmz: boolean;
  onOpenReportModal: () => void;
  onSaveProjectAnsp: () => void;
  onTriggerOpenProject: () => void;
  onTriggerImportKmz: () => void;
  onQuickExportKmz: () => void;
}

/**
 * Barra superior CAD ultra-delgada (44px) con identidad, topología, vistas, proyecto y perfil.
 * Sin botones duplicados (Suite ANS y Apariencia viven únicamente en NavbarUserMenu).
 */
export const AppNavbar: React.FC<AppNavbarProps> = ({
  viewMode,
  setViewMode,
  canExportLink,
  downloadingKmz,
  importingKmz,
  onOpenReportModal,
  onSaveProjectAnsp,
  onTriggerOpenProject,
  onTriggerImportKmz,
  onQuickExportKmz,
}) => {
  const { user, hasPermission } = useAuthStore();
  const { topologyMode, setTopologyMode, radios, antennas } = useLinkStore();

  if (!user) return null;

  const canExportReports = hasPermission(RADIO_PERMISSIONS.REPORTS_EXPORT);
  const canGeneratePdf = canExportLink && canExportReports;

  const handleTopologyChange = (nextMode: TopologyMode) => {
    setTopologyMode(nextMode);
    if (viewMode === 'catalog') setViewMode('split');
  };

  return (
    <header className="h-11 bg-[#00529B] dark:bg-[#0B3566] border-b border-[#00417D] dark:border-sky-900/70 text-white px-3 flex items-center justify-between gap-2 shrink-0 shadow-xs">
      <div className="flex items-center gap-2 shrink-0">
        <div className="h-7 px-1.5 rounded-md bg-white border border-white/80 flex items-center justify-center shrink-0 shadow-2xs">
          <img src={ansLogo} alt="Logo ANS" className="h-5 w-auto object-contain" />
        </div>
        <div className="flex items-center gap-1.5">
          <h1 className="text-xs font-bold text-white tracking-wider">
            ANSLINKS
          </h1>
          <Badge variant="onBrand" size="xs" className="font-mono uppercase rounded">
            v2.0
          </Badge>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
        <div className="hidden md:flex items-center">
          <SegmentedControl<TopologyMode>
            size="xs"
            tone="onBrand"
            ariaLabel="Selector de topología"
            value={topologyMode}
            onChange={handleTopologyChange}
            options={[
              {
                value: 'PTP_MULTIHOP',
                label: 'PTP Lineal',
                icon: <Link2 className="w-3.5 h-3.5" />,
                title: 'Topología Punto a Punto y Cadena Multi-Salto (A → B → C)',
              },
              {
                value: 'PMP',
                label: 'PMP Radial',
                icon: <Network className="w-3.5 h-3.5" />,
                title: 'Topología Multipunto Radial (Estación Base AP → Múltiples CPE)',
              },
            ]}
          />
        </div>

        <div className="h-4 w-px bg-white/20 hidden md:block shrink-0" />

        <SegmentedControl<AppViewMode>
          size="xs"
          tone="onBrand"
          ariaLabel="Selector de vista de trabajo"
          value={viewMode}
          onChange={setViewMode}
          options={[
            {
              value: 'split',
              label: 'Dividida',
              title: 'Mostrar Mapa 2D y Perfil Topográfico en paralelo',
            },
            {
              value: 'profile',
              label: 'Perfil',
              title: 'Expandir el gráfico de Perfil Topográfico',
            },
            {
              value: 'map',
              label: 'Mapa',
              title: 'Expandir el visor de Mapa 2D',
            },
            {
              value: 'catalog',
              label: (
                <span className="hidden sm:inline">
                  Biblioteca ({radios.length + antennas.length})
                </span>
              ),
              icon: <Database className="w-3.5 h-3.5" />,
              title: 'Biblioteca de Equipos de Radio y Antenas Directivas',
            },
          ]}
        />
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <NavbarProjectMenu
          canExportLink={canExportLink}
          canExportReports={canExportReports}
          downloadingKmz={downloadingKmz}
          importingKmz={importingKmz}
          onSaveProjectAnsp={onSaveProjectAnsp}
          onTriggerOpenProject={onTriggerOpenProject}
          onTriggerImportKmz={onTriggerImportKmz}
          onQuickExportKmz={onQuickExportKmz}
        />

        <Button
          variant="inverted"
          size="xs"
          onClick={onOpenReportModal}
          disabled={!canGeneratePdf}
          leftIcon={<FileText className="w-3.5 h-3.5" />}
          title={
            !canExportReports
              ? 'Tu perfil actual no cuenta con permiso de exportación (radio.reports.export)'
              : canExportLink
              ? 'Generar Reporte Ejecutivo de Instalación en PDF y Lista de Materiales (BOM)'
              : 'Ingresa coordenadas válidas en los nodos para generar el reporte PDF y BOM'
          }
          className="h-7 px-2.5 shrink-0"
        >
          <span className="hidden sm:inline">Reporte PDF</span>
        </Button>

        <NavbarUserMenu />
      </div>
    </header>
  );
};
