import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const rawBase = (env.VITE_BASE_PATH || process.env.VITE_BASE_PATH || '/').trim() || '/'
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`

  return {
    base: normalizedBase,
    plugins: [react()],
    optimizeDeps: {
      include: ['plotly.js-basic-dist-min', 'react-plotly.js/factory'],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('plotly.js') || id.includes('react-plotly.js')) {
              return 'vendor-plotly';
            }
            if (id.includes('leaflet') || id.includes('react-leaflet')) {
              return 'vendor-leaflet';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
            if (
              id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/zustand/') ||
              id.includes('node_modules\\react\\') ||
              id.includes('node_modules\\react-dom\\') ||
              id.includes('node_modules\\zustand\\')
            ) {
              return 'vendor-react';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
      },
    },
  }
})
