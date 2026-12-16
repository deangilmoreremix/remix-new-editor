import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../../..')
// Standalone config: the app's own vite.config pulls in the whole product (proxies, studios). This harness only needs the production
// personalization composition, so it serves just that, from the repo's real source.
export default defineConfig({
  root: here,
  plugins: [react(), {
    // Serves the repo's sandboxed export runner so the library-animation second pass (exportModel) can run in the harness.
    name: 'harness-export-runner',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/export-runner.html')) return next()
        const html = fs.readFileSync(path.join(repo, 'export-runner.html'), 'utf8').replace('/src/export-runner/', `/@fs${repo}/src/export-runner/`)
        res.setHeader('content-type', 'text/html')
        res.end(await server.transformIndexHtml('/export-runner.html', html))
      })
    },
  }],
  // Optional: serve the app's own /public (the vendored HyperFrames blocks the library animations load from /hyperframes).
  ...(process.env.PZ_PUBLIC === '1' ? { publicDir: path.join(repo, 'public') } : {}),
  server: { cors: true, port: Number(process.env.PORT ?? 5199), strictPort: true, fs: { allow: [repo] } },
  resolve: { dedupe: ['react', 'react-dom', 'remotion'] },
  cacheDir: path.join(process.env.PZ_VITE_CACHE ?? '/tmp', 'pz-harness-vite'),
})
