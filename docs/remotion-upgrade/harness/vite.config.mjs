import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../../..')
// Standalone config: the app's own vite.config pulls in the whole product (proxies, studios). This harness only needs the production
// personalization composition, so it serves just that, from the repo's real source.
export default defineConfig({
  root: here,
  plugins: [react()],
  server: { port: Number(process.env.PORT ?? 5199), strictPort: true, fs: { allow: [repo] } },
  resolve: { dedupe: ['react', 'react-dom', 'remotion'] },
  cacheDir: path.join(process.env.PZ_VITE_CACHE ?? '/tmp', 'pz-harness-vite'),
})
