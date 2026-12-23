import { defineConfig, mergeConfig } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import base from './vite.config.mjs'
const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../../..')
// The layers harness mounts the REAL OverlayEditor inside the REAL DemoPersonalizeProvider, so it needs the app's own import aliases.
export default mergeConfig(base, defineConfig({
  resolve: { alias: { '@ohb': path.join(repo, 'src/features/personalization'), '@cinegen': path.join(repo, 'src/cinegen'), '@': repo } },
  define: { 'process.env': {} },
  // Serves the app's own public/ (vendored HyperFrames blocks at /hyperframes, motion graphics at /occ-templates) so the sandboxed library-animation runner finds them.
  publicDir: path.join(repo, 'public'),
}))
