import React, { useEffect, useRef, useState } from 'react';
import {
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
import { useAuthStore } from '../store/useAuthStore';
import { useThemeStore } from '../store/useThemeStore';
import { useLinkStore } from '../store/useLinkStore';
import { Badge, Button } from './ui';
import { AppViewMode } from '../features/project/hooks/useProjectIO';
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

// Barra de navegación principal con selector de topología, vistas, menú GIS y perfil de usuario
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
  const { theme, setTheme } = useThemeStore();
  const { user, openChangePasswordModal, logout } = useAuthStore();
  const { topologyMode, setTopologyMode, radios, antennas } = useLinkStore();

  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);

  const userMenuRef = useRef<HTMLDivElement>(null);
  const projectMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [user?.foto_url]);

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

  if (!user) return null;

  const isPmpMode = topologyMode === 'PMP';
  const userInitials = (user.nombre || user.email || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <header className="bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 px-4 md:px-6 py-2.5 flex items-center justify-between gap-3 shadow-xs">
      <div className="flex items-center gap-3 shrink-0">
        <div className="h-9 px-2 rounded-lg bg-white border border-gray-200 dark:border-slate-700 flex items-center justify-center shadow-2xs shrink-0">
          <img src={ansLogo} alt="Logo ANS" className="h-6 w-auto object-contain" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-bold text-gray-900 dark:text-white tracking-wide">
              ANSLINKS
            </h1>
            <Badge variant="neutral" size="xs" className="uppercase font-bold tracking-wider rounded font-mono">
              v2.0
            </Badge>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-slate-400 hidden xl:block">
            {isPmpMode
              ? 'Simulador Multipunto Radial (AP → Múltiples CPE)'
              : 'Simulador de Radioenlaces de Microondas Punto a Punto'}
          </p>
        </div>
      </div>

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

      <div className="flex items-center gap-2 sm:gap-2.5">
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

        <div className="relative" ref={projectMenuRef}>
          <Button
            variant={projectMenuOpen ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setProjectMenuOpen((prev) => !prev)}
            leftIcon={<FolderKanban className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />}
            rightIcon={
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  projectMenuOpen ? 'rotate-180' : ''
                }`}
              />
            }
            title="Guardar/Abrir Proyecto (.ansp) e Importar/Exportar Google Earth (KMZ)"
            className={projectMenuOpen ? 'border-blue-500/50 text-blue-700 dark:text-sky-300' : ''}
          >
            <span>Proyecto</span>
          </Button>

          {projectMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop-blur-xl z-50 overflow-hidden ring-1 ring-black/5 dark:ring-white/10 p-1.5 space-y-1 animate-in fade-in zoom-in-95 duration-100">
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Proyecto Nativo (.ansp)
              </div>

              <button
                type="button"
                onClick={() => {
                  setProjectMenuOpen(false);
                  onSaveProjectAnsp();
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
                  onTriggerOpenProject();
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
                  onTriggerImportKmz();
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
                  onQuickExportKmz();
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

        <Button
          variant="primary"
          size="sm"
          onClick={onOpenReportModal}
          disabled={!canExportLink}
          leftIcon={<FileText className="w-3.5 h-3.5" />}
          title={
            canExportLink
              ? 'Generar Reporte Ejecutivo de Instalación en PDF y Lista de Materiales (BOM)'
              : 'Ingresa coordenadas válidas en los nodos para generar el reporte PDF y BOM'
          }
          className="shrink-0"
        >
          Reporte PDF &amp; BOM
        </Button>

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
                    <Badge variant="info" size="xs" className="mt-1 rounded">
                      {user.cargo}
                    </Badge>
                  )}
                </div>
              </div>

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
                    <Badge variant="warning" size="xs">
                      Nuevo
                    </Badge>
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
  );
};

