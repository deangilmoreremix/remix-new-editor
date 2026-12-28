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
    // Serves the repo's sandboxed export runner (the library-animation second pass, exportModel) and the sandboxed preview frame
    // (code-preview.html, what the live Personalization player lays over the video) so the harness can run both.
    name: 'harness-export-runner',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const page = ['/export-runner.html', '/code-preview.html'].find((p) => req.url && req.url.startsWith(p))
        if (!page) return next()
        const dir = page === '/export-runner.html' ? '/src/export-runner/' : '/src/code-preview/'
        const html = fs.readFileSync(path.join(repo, page.slice(1)), 'utf8').replace(dir, `/@fs${repo}${dir}`)
        res.setHeader('content-type', 'text/html')
        res.end(await server.transformIndexHtml(page, html))
      })
    },
  }],
  // Optional: serve the app's own /public (the vendored HyperFrames blocks the library animations load from /hyperframes).
  ...(process.env.PZ_PUBLIC === '1' ? { publicDir: path.join(repo, 'public') } : {}),
  server: { cors: true, port: Number(process.env.PORT ?? 5199), strictPort: true, fs: { allow: [repo] } },
  resolve: { dedupe: ['react', 'react-dom', 'remotion'] },
  cacheDir: path.join(process.env.PZ_VITE_CACHE ?? '/tmp', 'pz-harness-vite'),
})
