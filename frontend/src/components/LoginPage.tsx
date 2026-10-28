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
        {/* Ilustración Vectorial SVG: Torres de telecomunicaciones, antenas y enlaces de microondas */}
        <div className="absolute inset-0 w-full h-full pointer-events-none">
          <svg
            viewBox="0 0 720 900"
            preserveAspectRatio="xMidYMid slice"
            className="w-full h-full"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <defs>
              {/* Filtro de resplandor para los enlaces de radiofrecuencia (microondas) */}
              <filter id="beam-glow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              {/* Filtro de resplandor para balizas rojas de obstrucción aérea */}
              <filter id="beacon-glow" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              {/* Gradiente para la 1ª Zona de Fresnel (elipsoide de despeje RF) */}
              <linearGradient id="fresnel-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.0" />
                <stop offset="25%" stopColor="#38bdf8" stopOpacity="0.18" />
                <stop offset="50%" stopColor="#0ea5e9" stopOpacity="0.28" />
                <stop offset="75%" stopColor="#38bdf8" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.0" />
              </linearGradient>

              {/* Gradiente del cielo nocturno corporativo */}
              <linearGradient id="sky-dark" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#080e1e" />
                <stop offset="40%" stopColor="#0f172a" />
                <stop offset="100%" stopColor="#14213d" />
              </linearGradient>

              {/* Gradiente colina lejana */}
              <linearGradient id="hill-distant" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#0a1d36" />
                <stop offset="100%" stopColor="#061324" />
              </linearGradient>

              {/* Gradiente colina intermedia */}
              <linearGradient id="hill-mid" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#0b284c" />
                <stop offset="100%" stopColor="#05172c" />
              </linearGradient>

              {/* Gradiente colina en primer plano */}
              <linearGradient id="hill-fore" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#08203d" />
                <stop offset="100%" stopColor="#031122" />
              </linearGradient>
            </defs>

            {/* Cielo base nocturno de ingeniería */}
            <rect width="720" height="900" fill="url(#sky-dark)" />

            {/* Cuadrícula topográfica / Coordenadas tenues de fondo */}
            <g opacity="0.08" stroke="#38bdf8" strokeWidth="0.8">
              <line x1="0" y1="200" x2="720" y2="200" strokeDasharray="3 9" />
              <line x1="0" y1="350" x2="720" y2="350" strokeDasharray="3 9" />
              <line x1="0" y1="500" x2="720" y2="500" strokeDasharray="3 9" />
              <line x1="200" y1="0" x2="200" y2="900" strokeDasharray="3 9" />
              <line x1="400" y1="0" x2="400" y2="900" strokeDasharray="3 9" />
              <line x1="600" y1="0" x2="600" y2="900" strokeDasharray="3 9" />
            </g>

            {/* Estrellas y nodos geodésicos sutiles en el cielo */}
            <g opacity="0.4" fill="#93c5fd">
              <circle cx="90" cy="120" r="1.5" />
              <circle cx="180" cy="80" r="1.2" />
              <circle cx="320" cy="140" r="1.8" />
              <circle cx="450" cy="95" r="1.3" />
              <circle cx="580" cy="160" r="1.6" />
              <circle cx="660" cy="110" r="1.2" />
            </g>

            {/* Colina 3: Horizonte lejano */}
            <path
              d="M 0 680 Q 220 590 460 620 T 720 590 L 720 900 L 0 900 Z"
              fill="url(#hill-distant)"
            />

            {/* Torre 3: Repetidor en el horizonte lejano (Multihop Site C) */}
            <g opacity="0.75">
              <line x1="668" y1="640" x2="672" y2="560" stroke="#334e68" strokeWidth="1.8" />
              <line x1="676" y1="640" x2="672" y2="560" stroke="#334e68" strokeWidth="1.8" />
              <line x1="672" y1="560" x2="672" y2="540" stroke="#334e68" strokeWidth="2" />
              <circle cx="672" cy="538" r="2.5" fill="#ef4444" filter="url(#beacon-glow)" />
              {/* Antena miniatura Site C */}
              <ellipse cx="670" cy="570" rx="6" ry="6" fill="#475569" />
            </g>

            {/* Colina 2: Posterior intermedia con Torre Secundaria */}
            <path
              d="M 120 900 C 260 700 440 600 720 660 L 720 900 Z"
              fill="url(#hill-mid)"
            />

            {/* Torre de Telecomunicaciones Secundaria (Site B - Colina posterior) */}
            <g opacity="0.95">
              {/* Mástil / Celosía */}
              <line x1="520" y1="670" x2="528" y2="520" stroke="#385273" strokeWidth="3" />
              <line x1="540" y1="670" x2="532" y2="520" stroke="#385273" strokeWidth="3" />
              <line x1="530" y1="520" x2="530" y2="495" stroke="#385273" strokeWidth="3.5" />
              {/* Baliza de obstrucción roja en la cúspide */}
              <circle cx="530" cy="492" r="3.5" fill="#ef4444" filter="url(#beacon-glow)" />
              <circle cx="530" cy="492" r="1.5" fill="#fecaca" />

              {/* Travesaños en X */}
              <line x1="522" y1="640" x2="538" y2="640" stroke="#385273" strokeWidth="2" />
              <line x1="524" y1="605" x2="536" y2="605" stroke="#385273" strokeWidth="2" />
              <line x1="526" y1="570" x2="534" y2="570" stroke="#385273" strokeWidth="2" />
              <line x1="527" y1="538" x2="533" y2="538" stroke="#385273" strokeWidth="2" />
              <line x1="522" y1="640" x2="536" y2="605" stroke="#385273" strokeWidth="1.5" />
              <line x1="538" y1="640" x2="524" y2="605" stroke="#385273" strokeWidth="1.5" />
              <line x1="524" y1="605" x2="534" y2="570" stroke="#385273" strokeWidth="1.5" />
              <line x1="536" y1="605" x2="526" y2="570" stroke="#385273" strokeWidth="1.5" />
              <line x1="526" y1="570" x2="533" y2="538" stroke="#385273" strokeWidth="1.5" />
              <line x1="534" y1="570" x2="527" y2="538" stroke="#385273" strokeWidth="1.5" />

              {/* Antena parabólica redonda secundaria orientada hacia la torre principal */}
              <ellipse cx="534" cy="580" rx="15" ry="15" fill="#1e293b" stroke="#38bdf8" strokeWidth="1" />
              <ellipse cx="534" cy="580" rx="11" ry="11" fill="#334155" />
              <ellipse cx="534" cy="580" rx="4" ry="4" fill="#0284c7" />
              {/* Alimentador / Feed horn */}
              <line x1="534" y1="580" x2="520" y2="575" stroke="#94a3b8" strokeWidth="2" />
            </g>

            {/* =========================================================================
                LOS ENLACES DE RADIOFRECUENCIA / MICROONDAS (MICROWAVE LINKS)
                ========================================================================= */}

            {/* 1. ENLACE PRINCIPAL PTP: Torre Principal (128, 380) ⇄ Torre Secundaria (534, 580) */}
            <g>
              {/* 1ª Zona de Fresnel (Elipsoide de despeje electromagnético) */}
              <ellipse
                cx="331"
                cy="480"
                rx="215"
                ry="26"
                transform="rotate(26.2, 331, 480)"
                fill="url(#fresnel-gradient)"
                stroke="#38bdf8"
                strokeWidth="1.2"
                strokeDasharray="5 5"
                opacity="0.65"
              />

              {/* Halo exterior de radiofrecuencia (Línea de Vista - LOS) */}
              <line
                x1="128"
                y1="380"
                x2="534"
                y2="580"
                stroke="#0284c7"
                strokeWidth="7"
                opacity="0.3"
                filter="url(#beam-glow)"
              />

              {/* Haz central de microondas */}
              <line
                x1="128"
                y1="380"
                x2="534"
                y2="580"
                stroke="#38bdf8"
                strokeWidth="2.5"
                strokeDasharray="14 8"
                opacity="0.9"
                filter="url(#beam-glow)"
              />

              {/* Núcleo de alta precisión láser / Línea de vista directa */}
              <line
                x1="128"
                y1="380"
                x2="534"
                y2="580"
                stroke="#e0f2fe"
                strokeWidth="1"
                opacity="0.85"
              />

              {/* Pulsos electromagnéticos en tránsito a lo largo del enlace */}
              <circle cx="210" cy="420" r="4" fill="#38bdf8" filter="url(#beam-glow)" />
              <circle cx="210" cy="420" r="2" fill="#ffffff" />
              <circle cx="331" cy="480" r="4.5" fill="#38bdf8" filter="url(#beam-glow)" />
              <circle cx="331" cy="480" r="2.5" fill="#ffffff" />
              <circle cx="450" cy="538" r="4" fill="#38bdf8" filter="url(#beam-glow)" />
              <circle cx="450" cy="538" r="2" fill="#ffffff" />

              {/* Ondas electromagnéticas emitidas por la Torre A hacia la Torre B */}
              <path
                d="M 152 368 A 28 28 0 0 1 162 402"
                stroke="#38bdf8"
                strokeWidth="2.2"
                fill="none"
                opacity="0.8"
                strokeDasharray="4 3"
              />
              <path
                d="M 170 360 A 48 48 0 0 1 184 416"
                stroke="#38bdf8"
                strokeWidth="1.8"
                fill="none"
                opacity="0.6"
                strokeDasharray="5 4"
              />
              <path
                d="M 190 350 A 70 70 0 0 1 208 430"
                stroke="#38bdf8"
                strokeWidth="1.2"
                fill="none"
                opacity="0.4"
                strokeDasharray="6 5"
              />

              {/* Ondas emitidas por la Torre B hacia la Torre A */}
              <path
                d="M 512 566 A 28 28 0 0 1 502 600"
                stroke="#38bdf8"
                strokeWidth="2.2"
                fill="none"
                opacity="0.8"
                strokeDasharray="4 3"
              />
              <path
                d="M 494 558 A 48 48 0 0 1 480 614"
                stroke="#38bdf8"
                strokeWidth="1.8"
                fill="none"
                opacity="0.6"
                strokeDasharray="5 4"
              />
              <path
                d="M 474 548 A 70 70 0 0 1 456 628"
                stroke="#38bdf8"
                strokeWidth="1.2"
                fill="none"
                opacity="0.4"
                strokeDasharray="6 5"
              />

              {/* Etiqueta telemétrica HUD flotante en el enlace principal */}
              <g transform="translate(268, 442)">
                <rect
                  x="0"
                  y="0"
                  width="126"
                  height="26"
                  rx="6"
                  fill="#0b1329"
                  fillOpacity="0.85"
                  stroke="#38bdf8"
                  strokeWidth="1"
                  strokeOpacity="0.8"
                />
                <circle cx="14" cy="13" r="3" fill="#10b981" />
                <circle cx="14" cy="13" r="6" fill="#10b981" opacity="0.3" filter="url(#beam-glow)" />
                <text
                  x="26"
                  y="16.5"
                  fill="#e0f2fe"
                  fontSize="10"
                  fontFamily="system-ui, -apple-system, sans-serif"
                  fontWeight="700"
                  letterSpacing="0.05em"
                >
                  ENLACE PTP &bull; 14.8 KM
                </text>
              </g>
            </g>

            {/* 2. ENLACE SECUNDARIO MULTIHOP: Torre B (534, 580) ⇄ Repetidor Site C (670, 570) */}
            <g opacity="0.85">
              <line
                x1="534"
                y1="580"
                x2="670"
                y2="570"
                stroke="#0ea5e9"
                strokeWidth="2"
                strokeDasharray="6 4"
                filter="url(#beam-glow)"
              />
              <line
                x1="534"
                y1="580"
                x2="670"
                y2="570"
                stroke="#bae6fd"
                strokeWidth="0.8"
              />
              <circle cx="602" cy="575" r="3" fill="#38bdf8" filter="url(#beam-glow)" />
            </g>

            {/* 3. ENLACE UPLINK / RED TRONCAL: De Torre A Antena Inferior (94, 460) hacia el horizonte */}
            <g opacity="0.7">
              <line
                x1="94"
                y1="460"
                x2="0"
                y2="410"
                stroke="#0ea5e9"
                strokeWidth="2.2"
                strokeDasharray="8 6"
                filter="url(#beam-glow)"
              />
              <line
                x1="94"
                y1="460"
                x2="0"
                y2="410"
                stroke="#e0f2fe"
                strokeWidth="0.8"
              />
              <circle cx="47" cy="435" r="3" fill="#38bdf8" filter="url(#beam-glow)" />
            </g>

            {/* Colina 1: Delantera en primer plano con la Torre Principal */}
            <path
              d="M 0 540 Q 220 560 480 730 L 720 830 L 720 900 L 0 900 Z"
              fill="url(#hill-fore)"
            />

            {/* Torre de Telecomunicaciones Principal (Site A - Primer plano) */}
            <g>
              {/* Patas de la torre de celosía */}
              <line x1="88" y1="570" x2="108" y2="280" stroke="#334e68" strokeWidth="4.5" />
              <line x1="136" y1="570" x2="116" y2="280" stroke="#334e68" strokeWidth="4.5" />
              <line x1="112" y1="280" x2="112" y2="250" stroke="#334e68" strokeWidth="5" />

              {/* Baliza de advertencia aeronáutica en la cúspide (roja brillante con resplandor) */}
              <circle cx="112" cy="245" r="5" fill="#ef4444" filter="url(#beacon-glow)" />
              <circle cx="112" cy="245" r="2.5" fill="#fecaca" />

              {/* Travesaños horizontales */}
              <line x1="92" y1="530" x2="132" y2="530" stroke="#334e68" strokeWidth="3" />
              <line x1="96" y1="475" x2="128" y2="475" stroke="#334e68" strokeWidth="3" />
              <line x1="100" y1="420" x2="124" y2="420" stroke="#334e68" strokeWidth="2.5" />
              <line x1="104" y1="365" x2="120" y2="365" stroke="#334e68" strokeWidth="2.5" />
              <line x1="107" y1="315" x2="117" y2="315" stroke="#334e68" strokeWidth="2" />

              {/* Diagonales en cruz (celosía K-truss reforzada) */}
              <line x1="92" y1="530" x2="128" y2="475" stroke="#334e68" strokeWidth="2" />
              <line x1="132" y1="530" x2="96" y2="475" stroke="#334e68" strokeWidth="2" />
              <line x1="96" y1="475" x2="124" y2="420" stroke="#334e68" strokeWidth="2" />
              <line x1="128" y1="475" x2="100" y2="420" stroke="#334e68" strokeWidth="2" />
              <line x1="100" y1="420" x2="120" y2="365" stroke="#334e68" strokeWidth="1.8" />
              <line x1="124" y1="420" x2="104" y2="365" stroke="#334e68" strokeWidth="1.8" />
              <line x1="104" y1="365" x2="117" y2="315" stroke="#334e68" strokeWidth="1.5" />
              <line x1="120" y1="365" x2="107" y2="315" stroke="#334e68" strokeWidth="1.5" />

              {/* Antena Parabólica de Microondas Superior Derecha (Enlace PTP Principal) */}
              <ellipse cx="128" cy="380" rx="23" ry="23" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" />
              <ellipse cx="128" cy="380" rx="18" ry="18" fill="#334155" />
              <ellipse cx="128" cy="380" rx="6" ry="6" fill="#0284c7" />
              {/* Radomo y alimentador RF */}
              <line x1="128" y1="380" x2="146" y2="389" stroke="#94a3b8" strokeWidth="2.5" />

              {/* Antena Parabólica de Microondas Inferior Izquierda (Enlace Troncal) */}
              <ellipse cx="94" cy="460" rx="26" ry="26" fill="#0f172a" stroke="#0ea5e9" strokeWidth="1.2" />
              <ellipse cx="94" cy="460" rx="21" ry="21" fill="#1e293b" />
              <ellipse cx="94" cy="460" rx="7" ry="7" fill="#0369a1" />
              <line x1="94" y1="460" x2="78" y2="452" stroke="#64748b" strokeWidth="2.5" />

              {/* Antenas de panel sectoriales laterales (Telefonía / Distribución multipunto) */}
              <rect x="76" y="380" width="8" height="42" rx="2" fill="#334155" stroke="#475569" strokeWidth="1" />
              <line x1="84" y1="400" x2="98" y2="400" stroke="#475569" strokeWidth="2" />
              <rect x="134" y="330" width="7" height="34" rx="2" fill="#334155" stroke="#475569" strokeWidth="1" />
              <line x1="120" y1="345" x2="134" y2="345" stroke="#475569" strokeWidth="2" />
            </g>
          </svg>
        </div>

        {/* =========================================================================
            CABECERA SUPERIOR IZQUIERDA: Título de la Aplicación ANSLINK
            ========================================================================= */}
        <div className="relative z-10 p-8 lg:p-12">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 flex items-center justify-center shadow-lg shadow-sky-500/25 border border-sky-400/40 shrink-0">
              <RadioTower className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-3xl lg:text-4xl font-black tracking-tight text-white drop-shadow-sm font-sans">
                ANSLINK
              </h1>
              <p className="text-xs text-slate-300 font-medium tracking-wide mt-0.5">
                Simulador Profesional de Radioenlaces PTP &amp; Multihop
              </p>
            </div>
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
            <svg
              viewBox="0 0 64 64"
              className="w-10 h-10 shrink-0"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <polygon points="18,12 44,12 30,32 4,32" fill="#005BAA" />
              <polygon points="26,32 52,32 38,52 12,52" fill="#063E75" />
            </svg>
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
            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-medium text-gray-600 mb-1.5"
              >
                Correo electrónico
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (authError) clearAuthError();
                }}
                placeholder="Correo electrónico"
                className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3.5 py-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#005BAA] focus:bg-white focus:border-transparent transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-gray-600 mb-1.5"
              >
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (authError) clearAuthError();
                  }}
                  placeholder="Contraseña"
                  className="w-full bg-gray-50 border border-gray-300 rounded-lg pl-3.5 pr-11 py-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#005BAA] focus:bg-white focus:border-transparent transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1 cursor-pointer transition-colors"
                  tabIndex={-1}
                  title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Botón Principal "Iniciar Sesión" (Azul Pizarra Corporativo) */}
            <button
              type="submit"
              disabled={submitting || !email.trim() || !password}
              className="w-full py-3 px-4 rounded-lg bg-[#4A6B82] hover:bg-[#3E5C70] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-sm transition-all shadow-xs cursor-pointer flex items-center justify-center gap-2 mt-2"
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

          {/* Separador con "o" central */}
          <div className="relative my-6 flex items-center justify-center">
            <div className="border-t border-gray-200 w-full" />
            <span className="bg-white px-3 text-xs text-gray-400 font-normal">
              o
            </span>
            <div className="border-t border-gray-200 w-full" />
          </div>

          {/* Botón Oficial "Iniciar sesión con Google" */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting}
            className="w-full py-3 px-4 rounded-lg bg-white hover:bg-gray-50 text-gray-700 font-medium text-sm border border-gray-300 shadow-xs transition-all cursor-pointer flex items-center justify-center gap-3 disabled:opacity-60"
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
            <p className="mt-2 text-xs text-amber-600 text-center">
              Configura <code className="font-mono text-[11px]">GOOGLE_CLIENT_ID</code> en el servidor para habilitar el selector OAuth de Google.
            </p>
          )}

          {/* Enlaces de Ayuda o Recuperación al pie */}
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={() => setShowHelp((prev) => !prev)}
              className="text-sm font-medium text-blue-600 hover:underline cursor-pointer transition-colors inline-flex items-center gap-1.5"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>¿Olvidaste tu contraseña?</span>
            </button>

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
