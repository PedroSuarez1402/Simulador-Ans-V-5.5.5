import React from 'react';

// Ilustración vectorial SVG de torres de telecomunicaciones, antenas y enlaces de microondas
export const TelecomTowersIllustration: React.FC = () => (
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
        <filter id="beam-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        <filter id="beacon-glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        <linearGradient id="fresnel-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.0" />
          <stop offset="25%" stopColor="#38bdf8" stopOpacity="0.18" />
          <stop offset="50%" stopColor="#0ea5e9" stopOpacity="0.28" />
          <stop offset="75%" stopColor="#38bdf8" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.0" />
        </linearGradient>

        <linearGradient id="sky-dark" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#080e1e" />
          <stop offset="40%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#14213d" />
        </linearGradient>

        <linearGradient id="hill-distant" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0a1d36" />
          <stop offset="100%" stopColor="#061324" />
        </linearGradient>

        <linearGradient id="hill-mid" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0b284c" />
          <stop offset="100%" stopColor="#05172c" />
        </linearGradient>

        <linearGradient id="hill-fore" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#08203d" />
          <stop offset="100%" stopColor="#031122" />
        </linearGradient>
      </defs>

      <rect width="720" height="900" fill="url(#sky-dark)" />

      <g opacity="0.08" stroke="#38bdf8" strokeWidth="0.8">
        <line x1="0" y1="200" x2="720" y2="200" strokeDasharray="3 9" />
        <line x1="0" y1="350" x2="720" y2="350" strokeDasharray="3 9" />
        <line x1="0" y1="500" x2="720" y2="500" strokeDasharray="3 9" />
        <line x1="200" y1="0" x2="200" y2="900" strokeDasharray="3 9" />
        <line x1="400" y1="0" x2="400" y2="900" strokeDasharray="3 9" />
        <line x1="600" y1="0" x2="600" y2="900" strokeDasharray="3 9" />
      </g>

      <g opacity="0.4" fill="#93c5fd">
        <circle cx="90" cy="120" r="1.5" />
        <circle cx="180" cy="80" r="1.2" />
        <circle cx="320" cy="140" r="1.8" />
        <circle cx="450" cy="95" r="1.3" />
        <circle cx="580" cy="160" r="1.6" />
        <circle cx="660" cy="110" r="1.2" />
      </g>

      <path
        d="M 0 680 Q 220 590 460 620 T 720 590 L 720 900 L 0 900 Z"
        fill="url(#hill-distant)"
      />

      {/* Torre 3: Repetidor en horizonte lejano (Site C) */}
      <g opacity="0.75">
        <line x1="668" y1="640" x2="672" y2="560" stroke="#334e68" strokeWidth="1.8" />
        <line x1="676" y1="640" x2="672" y2="560" stroke="#334e68" strokeWidth="1.8" />
        <line x1="672" y1="560" x2="672" y2="540" stroke="#334e68" strokeWidth="2" />
        <circle cx="672" cy="538" r="2.5" fill="#ef4444" filter="url(#beacon-glow)" />
        <ellipse cx="670" cy="570" rx="6" ry="6" fill="#475569" />
      </g>

      <path
        d="M 120 900 C 260 700 440 600 720 660 L 720 900 Z"
        fill="url(#hill-mid)"
      />

      {/* Torre 2: Secundaria (Site B) */}
      <g opacity="0.95">
        <line x1="520" y1="670" x2="528" y2="520" stroke="#385273" strokeWidth="3" />
        <line x1="540" y1="670" x2="532" y2="520" stroke="#385273" strokeWidth="3" />
        <line x1="530" y1="520" x2="530" y2="495" stroke="#385273" strokeWidth="3.5" />
        <circle cx="530" cy="492" r="3.5" fill="#ef4444" filter="url(#beacon-glow)" />
        <circle cx="530" cy="492" r="1.5" fill="#fecaca" />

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

        <ellipse cx="534" cy="580" rx="15" ry="15" fill="#1e293b" stroke="#38bdf8" strokeWidth="1" />
        <ellipse cx="534" cy="580" rx="11" ry="11" fill="#334155" />
        <ellipse cx="534" cy="580" rx="4" ry="4" fill="#0284c7" />
        <line x1="534" y1="580" x2="520" y2="575" stroke="#94a3b8" strokeWidth="2" />
      </g>

      {/* Enlace principal PTP: Torre A (128, 380) <-> Torre B (534, 580) */}
      <g>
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
        <line
          x1="128"
          y1="380"
          x2="534"
          y2="580"
          stroke="#e0f2fe"
          strokeWidth="1"
          opacity="0.85"
        />

        <circle cx="210" cy="420" r="4" fill="#38bdf8" filter="url(#beam-glow)" />
        <circle cx="210" cy="420" r="2" fill="#ffffff" />
        <circle cx="331" cy="480" r="4.5" fill="#38bdf8" filter="url(#beam-glow)" />
        <circle cx="331" cy="480" r="2.5" fill="#ffffff" />
        <circle cx="450" cy="538" r="4" fill="#38bdf8" filter="url(#beam-glow)" />
        <circle cx="450" cy="538" r="2" fill="#ffffff" />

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

      {/* Enlace secundario Multihop: Torre B <-> Repetidor Site C */}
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

      {/* Enlace Uplink / Red Troncal */}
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

      <path
        d="M 0 540 Q 220 560 480 730 L 720 830 L 720 900 L 0 900 Z"
        fill="url(#hill-fore)"
      />

      {/* Torre 1: Principal en primer plano (Site A) */}
      <g>
        <line x1="88" y1="570" x2="108" y2="280" stroke="#334e68" strokeWidth="4.5" />
        <line x1="136" y1="570" x2="116" y2="280" stroke="#334e68" strokeWidth="4.5" />
        <line x1="112" y1="280" x2="112" y2="250" stroke="#334e68" strokeWidth="5" />

        <circle cx="112" cy="245" r="5" fill="#ef4444" filter="url(#beacon-glow)" />
        <circle cx="112" cy="245" r="2.5" fill="#fecaca" />

        <line x1="92" y1="530" x2="132" y2="530" stroke="#334e68" strokeWidth="3" />
        <line x1="96" y1="475" x2="128" y2="475" stroke="#334e68" strokeWidth="3" />
        <line x1="100" y1="420" x2="124" y2="420" stroke="#334e68" strokeWidth="2.5" />
        <line x1="104" y1="365" x2="120" y2="365" stroke="#334e68" strokeWidth="2.5" />
        <line x1="107" y1="315" x2="117" y2="315" stroke="#334e68" strokeWidth="2" />

        <line x1="92" y1="530" x2="128" y2="475" stroke="#334e68" strokeWidth="2" />
        <line x1="132" y1="530" x2="96" y2="475" stroke="#334e68" strokeWidth="2" />
        <line x1="96" y1="475" x2="124" y2="420" stroke="#334e68" strokeWidth="2" />
        <line x1="128" y1="475" x2="100" y2="420" stroke="#334e68" strokeWidth="2" />
        <line x1="100" y1="420" x2="120" y2="365" stroke="#334e68" strokeWidth="1.8" />
        <line x1="124" y1="420" x2="104" y2="365" stroke="#334e68" strokeWidth="1.8" />
        <line x1="104" y1="365" x2="117" y2="315" stroke="#334e68" strokeWidth="1.5" />
        <line x1="120" y1="365" x2="107" y2="315" stroke="#334e68" strokeWidth="1.5" />

        <ellipse cx="128" cy="380" rx="23" ry="23" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" />
        <ellipse cx="128" cy="380" rx="18" ry="18" fill="#334155" />
        <ellipse cx="128" cy="380" rx="6" ry="6" fill="#0284c7" />
        <line x1="128" y1="380" x2="146" y2="389" stroke="#94a3b8" strokeWidth="2.5" />

        <ellipse cx="94" cy="460" rx="26" ry="26" fill="#0f172a" stroke="#0ea5e9" strokeWidth="1.2" />
        <ellipse cx="94" cy="460" rx="21" ry="21" fill="#1e293b" />
        <ellipse cx="94" cy="460" rx="7" ry="7" fill="#0369a1" />
        <line x1="94" y1="460" x2="78" y2="452" stroke="#64748b" strokeWidth="2.5" />

        <rect x="76" y="380" width="8" height="42" rx="2" fill="#334155" stroke="#475569" strokeWidth="1" />
        <line x1="84" y1="400" x2="98" y2="400" stroke="#475569" strokeWidth="2" />
        <rect x="134" y="330" width="7" height="34" rx="2" fill="#334155" stroke="#475569" strokeWidth="1" />
        <line x1="120" y1="345" x2="134" y2="345" stroke="#475569" strokeWidth="2" />
      </g>
    </svg>
  </div>
);
