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
