import React, { useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Eye,
  EyeOff,
  HelpCircle,
  RadioTower,
  Sparkles,
} from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { getGoogleLoginRedirectUrl } from '../services/api';
import ansLogo from '../assets/ans-logo.png';
import { Button, Input } from './ui';
import { TelecomTowersIllustration } from './TelecomTowersIllustration';

export const LoginPage: React.FC = () => {
  const {
    login,
    submitting,
    authError,
    clearAuthError,
    googleEnabled,
  } = useAuthStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    await login(email.trim(), password);
  };

  const handleGoogleSignIn = () => {
    clearAuthError();
    window.location.href = getGoogleLoginRedirectUrl();
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-white font-sans selection:bg-blue-600 selection:text-white">
      {/* =========================================================================
          PANEL IZQUIERDO: Identidad de Marca y Arte Telecom (ANSLINK - Radioenlaces)
          Visible únicamente en pantallas grandes (desktop lg: 50%)
         ========================================================================= */}
      <div className="hidden lg:relative lg:flex flex-col justify-between bg-[#0f172a] overflow-hidden select-none">
        <TelecomTowersIllustration />

        {/* =========================================================================
            CABECERA SUPERIOR IZQUIERDA: Título de la Aplicación ANSLINK
            ========================================================================= */}
        <div className="relative z-10 p-8 lg:p-12">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white p-2 flex items-center justify-center shadow-xl shadow-black/30 border border-white/90 shrink-0">
              <img src={ansLogo} alt="Logo ANS" className="w-full h-full object-contain" />
            </div>
            <h1 className="text-3xl lg:text-4xl font-black tracking-tight text-white drop-shadow-sm font-sans">
              ANSLINK
            </h1>
          </div>
        </div>
      </div>

      {/* =========================================================================
          PANEL DERECHO: Formulario de Autenticación (Fondo Blanco Limpio)
          Ocupa el 100% en pantallas móviles y el 50% en escritorio
         ========================================================================= */}
      <div className="w-full flex flex-col justify-between bg-white px-6 sm:px-12 lg:px-16 py-8 min-h-screen">
        {/* Cabecera derecha: Selector de Idioma estilo ERP */}
        <div className="w-full flex justify-end items-center">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gray-200 text-xs text-gray-700 bg-white shadow-xs cursor-pointer hover:bg-gray-50 transition-colors">
            <span role="img" aria-label="Colombia" className="text-sm">
              🇨🇴
            </span>
            <span className="font-medium">Español (CO)</span>
            <ChevronDown className="w-3.5 h-3.5 text-gray-400 ml-0.5" />
          </div>
        </div>

        {/* Contenido Central: Formulario de Login */}
        <div className="max-w-md w-full mx-auto my-auto py-8">
          {/* Cabecera móvil (muestra logotipo si el panel izquierdo está oculto) */}
          <div className="lg:hidden flex items-center gap-3 mb-8 pb-4 border-b border-gray-100">
            <div className="w-12 h-12 rounded-xl bg-white p-1.5 flex items-center justify-center shadow-sm border border-gray-200 shrink-0">
              <img src={ansLogo} alt="Logo ANS Comunicaciones" className="w-full h-full object-contain" />
            </div>
            <div>
              <div className="flex items-baseline gap-1 leading-none">
                <span className="text-xl font-bold text-gray-700">Grupo</span>
                <span className="text-xl font-extrabold text-[#005BAA]">ANS</span>
              </div>
              <span className="text-[10px] tracking-wider text-gray-400 font-semibold uppercase">
                ANSLINKS v2.0
              </span>
            </div>
          </div>

          {/* Título y Subtítulo Corporativo */}
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 tracking-tight mb-2">
            Iniciar Sesión
          </h1>
          <p className="text-gray-500 text-sm mb-8 font-normal">
            ¡Bienvenido a ANSLINK! Accede y sigamos trabajando juntos.
          </p>

          {/* Banner de alerta en caso de error de autenticación */}
          {authError && (
            <div className="mb-6 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed text-xs sm:text-sm">{authError}</div>
            </div>
          )}

          {/* Formulario Tradicional (Correo + Contraseña) */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              id="login-email"
              type="email"
              autoComplete="username"
              required
              label="Correo electrónico"
              labelClassName="block text-sm font-medium text-gray-600 mb-1.5"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (authError) clearAuthError();
              }}
              placeholder="Correo electrónico"
              className="bg-gray-50 border-gray-300 px-3.5 py-3 text-sm text-gray-900 focus:ring-[#005BAA] focus:bg-white"
            />

            <Input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              label="Contraseña"
              labelClassName="block text-sm font-medium text-gray-600 mb-1.5"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (authError) clearAuthError();
              }}
              placeholder="Contraseña"
              rightElement={
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="p-1 text-gray-400 hover:text-gray-600"
                  tabIndex={-1}
                  title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </Button>
              }
              className="bg-gray-50 border-gray-300 pl-3.5 pr-11 py-3 text-sm text-gray-900 focus:ring-[#005BAA] focus:bg-white"
            />

            {/* Botón Principal "Iniciar Sesión" (Azul Pizarra Corporativo) */}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={!email.trim() || !password}
              isLoading={submitting}
              loadingText="Verificando credenciales..."
              className="w-full bg-[#4A6B82] hover:bg-[#3E5C70] py-3 text-sm mt-2"
            >
              Iniciar Sesión
            </Button>
          </form>

          {/* Separador con "o" central */}
          <div className="relative my-6 flex items-center justify-center">
            <div className="border-t border-gray-200 w-full" />
            <span className="bg-white px-3 text-xs text-gray-400 font-normal">
              o
            </span>
            <div className="border-t border-gray-200 w-full" />
          </div>

          {/* Botón Oficial "Iniciar sesión con Google" */}
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={handleGoogleSignIn}
            disabled={submitting}
            leftIcon={
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z"
                />
                <path
                  fill="#34A853"
                  d="M3.2 7.3l3.2 2.4C7.3 7.6 9.5 5.9 12 5.9c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 8.1 2 4.8 4.2 3.2 7.3z"
                />
                <path
                  fill="#FBBC05"
                  d="M12 22c2.6 0 4.8-.9 6.4-2.4l-3-2.5c-.8.6-1.9 1-3.4 1-2.5 0-4.7-1.7-5.5-4l-3.3 2.5C4.8 19.8 8.1 22 12 22z"
                />
                <path
                  fill="#4285F4"
                  d="M21.6 12.2c0-.7-.1-1.2-.2-1.7H12v3.9h5.5c-.3 1.3-1.1 2.4-2.1 3.1l3 2.5c1.8-1.6 3.2-4.1 3.2-7.8z"
                />
              </svg>
            }
            className="w-full bg-white hover:bg-gray-50 text-gray-700 border-gray-300 py-3 text-sm shadow-xs"
          >
            Iniciar sesión con Google
          </Button>

          {!googleEnabled && (
            <p className="mt-2 text-xs text-amber-600 text-center">
              Configura <code className="font-mono text-[11px]">GOOGLE_CLIENT_ID</code> en el servidor para habilitar el selector OAuth de Google.
            </p>
          )}

          {/* Enlaces de Ayuda o Recuperación al pie */}
          <div className="mt-6 text-center">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowHelp((prev) => !prev)}
              leftIcon={<HelpCircle className="w-3.5 h-3.5" />}
              className="text-blue-600 hover:underline font-medium"
            >
              ¿Olvidaste tu contraseña?
            </Button>

            {showHelp && (
              <div className="mt-3 p-3.5 rounded-lg bg-blue-50/70 border border-blue-100 text-left text-xs text-gray-600 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-blue-800">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Activación directa con Google Workspace</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
