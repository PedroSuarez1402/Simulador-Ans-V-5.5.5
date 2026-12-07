import React from 'react';
import { ExternalLink } from 'lucide-react';
import { buildPortalLoginRedirectUrl } from '../config/suiteConfig';
import ansLogo from '../assets/ans-logo.png';
import { Button } from './ui';

/**
 * Redirección corporativa hacia el Portal único de acceso Suite ANS (`ans-core`).
 */
export const LoginPage: React.FC = () => {
  const targetUrl =
    typeof window !== 'undefined'
      ? buildPortalLoginRedirectUrl(window.location.href)
      : buildPortalLoginRedirectUrl();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 font-sans">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-5 shadow-2xl">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-white p-2 flex items-center justify-center shadow-lg">
          <img src={ansLogo} alt="ANS Comunicaciones" className="w-full h-full object-contain" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-white">Suite ANS — Acceso Único SSO</h1>
          <p className="text-xs text-slate-400">
            El Simulador de Radio Enlaces utiliza el inicio de sesión corporativo centralizado.
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          leftIcon={<ExternalLink className="w-4 h-4" />}
          onClick={() => {
            window.location.replace(targetUrl);
          }}
          className="w-full"
        >
          Ir al Portal Suite ANS
        </Button>
      </div>
    </div>
  );
};
