import React from 'react';
import { LayoutGrid, LogOut, ShieldAlert } from 'lucide-react';
import { AuthUser } from '../types';
import { getSuitePortalUrl } from '../config/suiteConfig';
import { Badge, Button } from './ui';
import ansLogo from '../assets/ans-logo.png';

export interface ModuleAccessDeniedScreenProps {
  user: AuthUser;
  onLogout: () => void;
}

/**
 * Pantalla corporativa mostrada cuando el usuario tiene sesión activa en `ans-core`
 * pero no posee el permiso `radio.module.access`.
 */
export const ModuleAccessDeniedScreen: React.FC<ModuleAccessDeniedScreenProps> = ({
  user,
  onLogout,
}) => {
  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6 font-sans">
      <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-8 text-center space-y-5">
        <div className="flex items-center justify-center gap-3">
          <div className="h-11 px-3 rounded-xl bg-white border border-slate-200 dark:border-slate-700 flex items-center justify-center shadow-xs">
            <img src={ansLogo} alt="ANS Comunicaciones" className="h-7 w-auto object-contain" />
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <ShieldAlert className="w-6 h-6" />
          </div>
        </div>

        <div className="space-y-2">
          <Badge variant="warning" size="xs" className="uppercase tracking-wider">
            Permiso requerido: radio.module.access
          </Badge>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Acceso no habilitado al Simulador de Radio Enlaces
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Tu cuenta corporativa (
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
              {user.email}
            </span>
            ) tiene sesión activa en la Suite ANS, pero tu perfil actual no cuenta con acceso
            habilitado para operar el módulo de Radio Enlaces.
          </p>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Button
            variant="primary"
            size="md"
            leftIcon={<LayoutGrid className="w-4 h-4" />}
            onClick={() => {
              window.location.href = getSuitePortalUrl();
            }}
            className="w-full sm:w-auto"
          >
            Volver al Portal Suite ANS
          </Button>
          <Button
            variant="secondary"
            size="md"
            leftIcon={<LogOut className="w-4 h-4" />}
            onClick={onLogout}
            className="w-full sm:w-auto"
          >
            Cerrar sesión
          </Button>
        </div>
      </div>
    </div>
  );
};
