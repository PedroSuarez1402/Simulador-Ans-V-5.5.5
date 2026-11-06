/** @type {import('tailwindcss').Config} */
// Configuración de Tailwind compilada en el build (antes se cargaba desde cdn.tailwindcss.com).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        ans: {
          primary: '#0B5ED7',
          blue: '#2563eb',
          navy: '#0f172a',
          dark: '#0b1120',
          card: '#1e293b',
        },
      },
    },
  },
  plugins: [],
}
