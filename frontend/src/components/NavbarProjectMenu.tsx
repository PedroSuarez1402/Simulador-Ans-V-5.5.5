import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  FolderKanban,
  FolderOpen,
  Globe,
  Save,
  Upload,
} from 'lucide-react';
import { Button } from './ui';

interface NavbarProjectMenuProps {
  canExportLink: boolean;
  canExportReports: boolean;
  downloadingKmz: boolean;
  importingKmz: boolean;
  onSaveProjectAnsp: () => void;
  onTriggerOpenProject: () => void;
  onTriggerImportKmz: () => void;
  onQuickExportKmz: () => void;
}

/**
 * Menú desplegable de operaciones sobre archivo .ansp e interoperabilidad KMZ/KML.
 */
export const NavbarProjectMenu: React.FC<NavbarProjectMenuProps> = ({
  canExportLink,
  canExportReports,
  downloadingKmz,
  importingKmz,
  onSaveProjectAnsp,
  onTriggerOpenProject,
  onTriggerImportKmz,
  onQuickExportKmz,
}) => {
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const projectMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!projectMenuOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (projectMenuRef.current && !projectMenuRef.current.contains(e.target as Node)) {
        setProjectMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProjectMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [projectMenuOpen]);

  const canExportKmz = canExportLink && canExportReports;

  return (
    <div className="relative shrink-0" ref={projectMenuRef}>
      <Button
        variant="ghost"
        size="xs"
        onClick={() => setProjectMenuOpen((prev) => !prev)}
        leftIcon={<FolderKanban className="w-3.5 h-3.5 text-white/90" />}
        rightIcon={
          <ChevronDown
            className={`w-3 h-3 transition-transform duration-150 ${
              projectMenuOpen ? 'rotate-180' : ''
            }`}
          />
        }
        title="Guardar/Abrir Proyecto (.ansp) e Importar/Exportar Google Earth (KMZ)"
        className={`h-7 px-2.5 border text-white ${
          projectMenuOpen
            ? 'bg-white/25 border-white/40 hover:bg-white/25 hover:text-white'
            : 'bg-white/10 hover:bg-white/20 hover:text-white border-white/25'
        }`}
      >
        <span>Proyecto</span>
      </Button>

      {projectMenuOpen && (
        <div className="absolute right-0 top-full mt-1.5 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop-blur-xl z-50 overflow-hidden ring-1 ring-black/5 dark:ring-white/10 p-1.5 space-y-0.5">
          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Proyecto Nativo (.ansp)
          </div>

          <Button
            variant="ghost"
            size="sm"
            align="start"
            onClick={() => {
              setProjectMenuOpen(false);
              onSaveProjectAnsp();
            }}
            className="w-full px-2 py-1.5 rounded-lg font-normal"
          >
            <div className="p-1.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-sky-400 shrink-0">
              <Save className="w-3.5 h-3.5" />
            </div>
            <div className="text-left min-w-0">
              <div className="font-semibold text-xs text-slate-900 dark:text-white">Guardar Proyecto</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                Descarga archivo nativo .ansp
              </div>
            </div>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            align="start"
            onClick={() => {
              setProjectMenuOpen(false);
              onTriggerOpenProject();
            }}
            className="w-full px-2 py-1.5 rounded-lg font-normal"
          >
            <div className="p-1.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 shrink-0">
              <FolderOpen className="w-3.5 h-3.5" />
            </div>
            <div className="text-left min-w-0">
              <div className="font-semibold text-xs text-slate-900 dark:text-white">Abrir Proyecto...</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                Cargar archivo .ansp desde el disco
              </div>
            </div>
          </Button>

          <div className="border-t border-slate-200 dark:border-slate-800/80 my-1" />

          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Interoperabilidad GIS
          </div>

          <Button
            variant="ghost"
            size="sm"
            align="start"
            disabled={importingKmz}
            onClick={() => {
              setProjectMenuOpen(false);
              onTriggerImportKmz();
            }}
            className="w-full px-2 py-1.5 rounded-lg font-normal"
          >
            <div className="p-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Upload className={`w-3.5 h-3.5 ${importingKmz ? 'animate-bounce' : ''}`} />
            </div>
            <div className="text-left min-w-0">
              <div className="font-semibold text-xs text-slate-900 dark:text-white">
                {importingKmz ? 'Leyendo KMZ...' : 'Importar KMZ / KML...'}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                Extraer sitios desde Google Earth
              </div>
            </div>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            align="start"
            disabled={downloadingKmz || !canExportKmz}
            onClick={() => {
              if (!canExportKmz) return;
              setProjectMenuOpen(false);
              onQuickExportKmz();
            }}
            title={
              !canExportReports
                ? 'Tu perfil actual no cuenta con permiso de exportación (radio.reports.export)'
                : canExportLink
                ? 'Exportar Radioenlace, Torres y Elipsoide de Fresnel a KMZ 3D'
                : 'Requiere coordenadas válidas en los nodos'
            }
            className="w-full px-2 py-1.5 rounded-lg font-normal"
          >
            <div className="p-1.5 rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 shrink-0">
              <Globe className={`w-3.5 h-3.5 ${downloadingKmz ? 'animate-spin' : ''}`} />
            </div>
            <div className="text-left min-w-0">
              <div className="font-semibold text-xs text-slate-900 dark:text-white">
                {downloadingKmz ? 'Generando KMZ...' : 'Exportar KMZ 3D'}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {!canExportReports
                  ? 'Sin permiso de exportación (radio.reports.export)'
                  : 'Google Earth con torres y Fresnel'}
              </div>
            </div>
          </Button>
        </div>
      )}
    </div>
  );
};
