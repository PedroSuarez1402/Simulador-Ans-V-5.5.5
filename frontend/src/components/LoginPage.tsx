import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  HelpCircle,
  Lock,
  Mail,
  Radio,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { getGoogleLoginRedirectUrl } from '../services/api';

export const LoginPage: React.FC = () => {
  const {
    login,
    submitting,
    authError,
    clearAuthError,
    googleEnabled,
    allowedDomains,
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
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 md:p-8 selection:bg-sky-500 selection:text-white relative overflow-hidden">
      {/* Resplandor ambiental de fondo */}
      <div className="pointer-events-none absolute -top-40 -left-40 w-[520px] h-[520px] rounded-full bg-sky-600/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 w-[520px] h-[520px] rounded-full bg-emerald-600/10 blur-3xl" />

      {/* Contenedor dividido estilo Corporativo Grupo ANS / ANSLINKS */}
      <div className="relative z-10 w-full max-w-5xl bg-slate-900/95 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 backdrop-blur-md">
        {/* PANEL IZQUIERDO: Branding Grupo ANS + Ilustración Ingeniería RF */}
        <div className="lg:col-span-6 bg-gradient-to-br from-slate-900 via-sky-950/60 to-slate-950 p-8 md:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800/80 relative overflow-hidden">
          {/* Cuadrícula técnica sutil */}
          <div
            className="pointer-events-none absolute inset-0 opacity-15"
            style={{
              backgroundImage:
                'radial-gradient(circle at 1px 1px, rgba(56, 189, 248, 0.4) 1px, transparent 0)',
              backgroundSize: '24px 24px',
            }}
          />

          {/* Cabecera Marca */}
          <div className="relative z-10">
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-sky-500/10 border border-sky-500/30 mb-6">
              <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-sky-500 to-blue-600 flex items-center justify-center shadow">
                <Radio className="w-3.5 h-3.5 text-white" />
              </div>
              <span className="text-xs font-bold tracking-wider uppercase text-sky-300">
                GRUPO ANS &bull; ANSCOMUNICACIONES S.A.S.
              </span>
            </div>

            <div className="flex items-baseline gap-2.5">
              <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white">
                ANSLINKS
              </h1>
              <span className="text-xs font-mono font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                v2.0 PROD
              </span>
            </div>

            <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
              Plataforma corporativa de ingeniería para diseño, simulación topográfica y
              certificación de radioenlaces de microondas Punto a Punto y Multi-Salto.
            </p>
          </div>

          {/* Ilustración Vectorial: Torres de Telecomunicaciones + Elipsoide de Fresnel */}
          <div className="relative z-10 my-6 bg-slate-950/70 border border-slate-800/90 rounded-xl p-4 shadow-inner">
            <svg
              viewBox="0 0 420 185"
              className="w-full h-40 md:h-44"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-label="Ilustración Radioenlace Microondas y Zona de Fresnel"
            >
              <defs>
                <linearGradient id="fresnelFill" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.08" />
                  <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.08" />
                </linearGradient>
                <linearGradient id="terrainGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1e293b" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#0f172a" stopOpacity="1" />
                </linearGradient>
              </defs>

              {/* Líneas guía de elevación */}
              <line x1="20" y1="40" x2="400" y2="40" stroke="#1e293b" strokeDasharray="3 3" />
              <line x1="20" y1="85" x2="400" y2="85" stroke="#1e293b" strokeDasharray="3 3" />
              <line x1="20" y1="130" x2="400" y2="130" stroke="#1e293b" strokeDasharray="3 3" />

              {/* Elipsoide de primera Zona de Fresnel */}
              <path
                d="M 62 56 Q 210 14 358 48 Q 210 92 62 56 Z"
                fill="url(#fresnelFill)"
                stroke="#38bdf8"
                strokeWidth="1.2"
                strokeDasharray="4 3"
              />

              {/* Línea de Vista Directa (LOS) */}
              <line
                x1="62"
                y1="56"
                x2="358"
                y2="48"
                stroke="#10b981"
                strokeWidth="2.2"
              />

              {/* Silueta de Terreno y Dosel */}
              <path
                d="M 15 165 L 15 132 Q 70 124 125 140 Q 185 110 235 128 Q 295 142 355 118 L 405 128 L 405 165 Z"
                fill="url(#terrainGrad)"
                stroke="#475569"
                strokeWidth="1.5"
              />

              {/* Torre Nodo A */}
              <g stroke="#e2e8f0" strokeWidth="1.6">
                <line x1="56" y1="130" x2="62" y2="52" />
                <line x1="68" y1="130" x2="62" y2="52" />
                <line x1="58" y1="108" x2="66" y2="108" />
                <line x1="59" y1="88" x2="65" y2="88" />
                <line x1="60" y1="70" x2="64" y2="70" />
              </g>
              <circle cx="62" cy="56" r="4.5" fill="#0ea5e9" stroke="#ffffff" strokeWidth="1.5" />

              {/* Torre Nodo B */}
              <g stroke="#e2e8f0" strokeWidth="1.6">
                <line x1="352" y1="120" x2="358" y2="44" />
                <line x1="364" y1="120" x2="358" y2="44" />
                <line x1="354" y1="100" x2="362" y2="100" />
                <line x1="355" y1="80" x2="361" y2="80" />
                <line x1="356" y1="62" x2="360" y2="62" />
              </g>
              <circle cx="358" cy="48" r="4.5" fill="#10b981" stroke="#ffffff" strokeWidth="1.5" />

              {/* Etiquetas técnicas */}
              <text x="42" y="38" fill="#7dd3fc" fontSize="9.5" fontFamily="monospace" fontWeight="bold">
                NODO A
              </text>
              <text x="336" y="32" fill="#6ee7b7" fontSize="9.5" fontFamily="monospace" fontWeight="bold">
                NODO B
              </text>
              <text x="166" y="34" fill="#bae6fd" fontSize="9" fontFamily="monospace">
                60% FRESNEL CLEARANCE
              </text>
              <text x="172" y="156" fill="#94a3b8" fontSize="8.5" fontFamily="monospace">
                ITU-R P.530-17 &bull; DEM 30m &bull; ETH 10m
              </text>
            </svg>
          </div>

          {/* Pilares Técnicos */}
          <div className="relative z-10 space-y-2.5 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Modelado ITU-R P.530-17, Canopia ETH 10m y Edificaciones 2.5D</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Enlaces Punto a Punto y Cadenas Multi-Salto (A &rarr; B &rarr; C)</span>
            </div>
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Reportes Ejecutivos PDF, BOM automatizado y Exportación KMZ 3D</span>
            </div>
          </div>
        </div>

        {/* PANEL DERECHO: Formulario de Autenticación Híbrida */}
        <div className="lg:col-span-6 p-8 md:p-10 flex flex-col justify-center bg-slate-900">
          <div className="max-w-md w-full mx-auto">
            <div className="mb-6">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-400 uppercase tracking-wider mb-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Acceso Corporativo Seguro</span>
              </div>
              <h2 className="text-2xl font-bold text-white">Iniciar Sesión</h2>
              <p className="text-xs text-slate-400 mt-1">
                Ingresa con tus credenciales corporativas o con tu cuenta de Google Workspace.
              </p>
            </div>

            {/* Banner de Error de Autenticación */}
            {authError && (
              <div className="mb-5 p-3.5 rounded-xl bg-rose-950/70 border border-rose-800/80 text-rose-200 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="flex-1 leading-relaxed">{authError}</div>
              </div>
            )}

            {/* Formulario Tradicional (Correo + Contraseña) */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="corporate-email"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  Correo electrónico corporativo
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="corporate-email"
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (authError) clearAuthError();
                    }}
                    placeholder={`usuario@${allowedDomains[0] || 'anscomunicaciones.com.co'}`}
                    className="w-full bg-slate-950 border border-slate-700/90 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="corporate-password"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  Contraseña
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="corporate-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (authError) clearAuthError();
                    }}
                    placeholder="••••••••••••"
                    className="w-full bg-slate-950 border border-slate-700/90 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                    tabIndex={-1}
                    title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !email.trim() || !password}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm shadow-lg shadow-sky-950/50 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Verificando credenciales...</span>
                  </>
                ) : (
                  <span>Iniciar Sesión</span>
                )}
              </button>
            </form>

            {/* Separador "o" estilo ERP ANS */}
            <div className="relative my-5 flex items-center justify-center">
              <div className="border-t border-slate-800 w-full" />
              <span className="bg-slate-900 px-3 text-xs text-slate-500 font-medium">
                o
              </span>
              <div className="border-t border-slate-800 w-full" />
            </div>

            {/* Botón Oficial Google Workspace OIDC */}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-800 font-semibold text-sm border border-slate-200 shadow-sm transition-all cursor-pointer flex items-center justify-center gap-3 disabled:opacity-60"
            >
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
              <span>Iniciar sesión con Google</span>
            </button>

            {!googleEnabled && (
              <p className="mt-2 text-[11px] text-amber-400/90 text-center">
                Nota: Configura <code className="font-mono">GOOGLE_CLIENT_ID</code> en el servidor para habilitar el selector OAuth de Google.
              </p>
            )}

            {/* Dominios corporativos autorizados */}
            <div className="mt-6 pt-4 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <span className="text-[11px] text-slate-500">Dominios autorizados:</span>
                {allowedDomains.map((dom) => (
                  <span
                    key={dom}
                    className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-950 border border-slate-800 text-sky-300"
                  >
                    @{dom}
                  </span>
                ))}
              </div>

              {/* Ayuda de primer ingreso o recuperación */}
              <div className="mt-3 text-center">
                <button
                  type="button"
                  onClick={() => setShowHelp((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-sky-300 transition-colors cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>¿Primera vez en ANSLINKS o sin contraseña local?</span>
                </button>

                {showHelp && (
                  <div className="mt-2.5 p-3 rounded-xl bg-slate-950/90 border border-slate-800 text-left text-[11px] text-slate-300 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-sky-300">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Activación híbrida en 1 paso</span>
                    </div>
                    <p className="text-slate-400 leading-relaxed">
                      Haz clic en <strong>&ldquo;Iniciar sesión con Google&rdquo;</strong> usando tu correo corporativo. ANSLINKS sincronizará tu perfil del directorio Grupo ANS y te permitirá definir una contraseña local para futuros ingresos directos o restablecerla cuando lo necesites.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
