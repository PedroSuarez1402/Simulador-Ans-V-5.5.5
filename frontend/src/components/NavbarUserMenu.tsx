import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, LayoutGrid, LogOut, Moon, Sun } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useThemeStore } from '../store/useThemeStore';
import { getSuitePortalUrl } from '../config/suiteConfig';
import { Badge, Button, SegmentedControl } from './ui';

/**
 * Menú desplegable de usuario autenticado en Suite ANS (avatar, apariencia Claro/Oscuro, Portal Suite ANS, contraseña y logout).
 */
export const NavbarUserMenu: React.FC = () => {
  const { theme, setTheme } = useThemeStore();
  const { user, openChangePasswordModal, logout } = useAuthStore();

  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [user?.foto_url]);

  useEffect(() => {
    if (!userMenuOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen]);

  if (!user) return null;

  const userInitials = (user.nombre || user.email || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className="relative pl-1.5 border-l border-slate-200 dark:border-slate-800 shrink-0"
      ref={userMenuRef}
    >
      <Button
        variant="ghost"
        size="xs"
        onClick={() => setUserMenuOpen((prev) => !prev)}
        className={`relative p-0.5 rounded-full focus:ring-2 focus:ring-blue-500 ${
          userMenuOpen ? 'ring-2 ring-blue-500' : 'hover:ring-2 hover:ring-slate-300 dark:hover:ring-slate-700'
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
            className="w-7 h-7 rounded-full object-cover border border-slate-300 dark:border-slate-700"
          />
        ) : (
          <div className="w-7 h-7 rounded-full bg-slate-800 dark:bg-slate-700 text-[11px] font-bold text-white flex items-center justify-center border border-slate-300 dark:border-slate-600">
            {userInitials}
          </div>
        )}

        {!user.has_password && (
          <span
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900 animate-pulse"
            title="Configuración de contraseña pendiente"
          />
        )}
      </Button>

      {userMenuOpen && (
        <div className="absolute right-0 top-full mt-1.5 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop-blur-xl z-50 overflow-hidden ring-1 ring-black/5 dark:ring-white/10">
          <div className="p-3.5 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800/80 flex items-start gap-3">
            {user.foto_url && !avatarLoadError ? (
              <img
                src={user.foto_url}
                alt={user.nombre}
                referrerPolicy="no-referrer"
                onError={() => setAvatarLoadError(true)}
                className="w-9 h-9 rounded-full object-cover border border-slate-300 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-slate-800 dark:bg-slate-700 text-xs font-bold text-white flex items-center justify-center shrink-0">
                {userInitials}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div
                className="text-xs font-semibold text-slate-900 dark:text-white truncate"
                title={user.nombre}
              >
                {user.nombre}
              </div>
              <div
                className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5"
                title={user.email}
              >
                {user.email}
              </div>
              {user.cargo && (
                <Badge variant="neutral" size="xs" className="mt-1 rounded">
                  {user.cargo}
                </Badge>
              )}
            </div>
          </div>

          <div className="p-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-[11px] mb-1.5">
              <span className="font-medium text-slate-600 dark:text-slate-400">Apariencia</span>
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                {theme === 'dark' ? 'Modo Oscuro' : 'Modo Claro'}
              </span>
            </div>
            <SegmentedControl<'light' | 'dark'>
              fullWidth
              size="sm"
              ariaLabel="Seleccionar apariencia"
              value={theme}
              onChange={setTheme}
              options={[
                {
                  value: 'light',
                  label: 'Claro',
                  icon: <Sun className="w-3.5 h-3.5 text-amber-500" />,
                },
                {
                  value: 'dark',
                  label: 'Oscuro',
                  icon: <Moon className="w-3.5 h-3.5 text-sky-400" />,
                },
              ]}
            />
          </div>

          <div className="p-1.5 space-y-0.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setUserMenuOpen(false);
                window.location.href = getSuitePortalUrl();
              }}
              className="w-full justify-start px-2.5 py-2 rounded-lg font-medium"
            >
              <div className="p-1 rounded-md bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-sky-400 shrink-0">
                <LayoutGrid className="w-3.5 h-3.5" />
              </div>
              <span>Portal Suite ANS</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setUserMenuOpen(false);
                openChangePasswordModal();
              }}
              className={`w-full justify-between px-2.5 py-2 rounded-lg font-medium ${
                !user.has_password
                  ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/20'
                  : ''
              }`}
            >
              <div className="flex items-center gap-2">
                <div
                  className={`p-1 rounded-md shrink-0 ${
                    !user.has_password
                      ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                </div>
                <span>{user.has_password ? 'Cambiar contraseña' : 'Crear contraseña local'}</span>
              </div>

              {!user.has_password && (
                <Badge variant="warning" size="xs">
                  Nuevo
                </Badge>
              )}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setUserMenuOpen(false);
                void logout();
              }}
              className="w-full justify-start px-2.5 py-2 rounded-lg font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-200"
            >
              <div className="p-1 rounded-md bg-rose-50 dark:bg-slate-800 text-rose-600 dark:text-rose-400 shrink-0">
                <LogOut className="w-3.5 h-3.5" />
              </div>
              <span>Cerrar sesión</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
