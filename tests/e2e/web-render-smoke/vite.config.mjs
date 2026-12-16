import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export default defineConfig({
  root: path.resolve(here, '../../..'),
  plugins: [react()],
  // Without explicit entries Vite scans every *.html in the repo root and fails.
  optimizeDeps: { entries: ['tests/e2e/web-render-smoke/index.html'] },
  cacheDir: path.resolve(here, '.vite-cache'),
  server: { port: Number(process.env.WR_SMOKE_PORT || 3190), strictPort: true, fs: { strict: false } },
})
