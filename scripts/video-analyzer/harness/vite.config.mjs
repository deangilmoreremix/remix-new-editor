// Vite config for the video analyzer harness:  node node_modules/vite/bin/vite.js --config scripts/video-analyzer/harness/vite.config.mjs --port 5471
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../../..')
export default defineConfig({
  root: here,
  publicDir: path.join(repo, 'public'),
  cacheDir: path.join(repo, 'node_modules/.vite-video-analyzer'),
  plugins: [react()],
  resolve: { dedupe: ['react', 'react-dom'] },
  server: { host: '127.0.0.1', fs: { allow: [repo, '/home/user/remix-new-editor/node_modules'] } },
  worker: {
    format: 'es',
    plugins: () => [{ name: 'worker-typescript', enforce: 'pre', async transform(code, id) {
      if (!/\.tsx?$/.test(id.split('?')[0]) || id.includes('node_modules')) return null
      const { transform } = await import('esbuild')
      const out = await transform(code, { loader: 'ts', sourcefile: id, sourcemap: true, target: 'esnext' })
      return { code: out.code, map: out.map }
    } }],
  },
  esbuild: { loader: 'tsx', include: /\.(jsx?|tsx?)$/, jsx: 'automatic' },
  optimizeDeps: { esbuildOptions: { loader: { '.js': 'jsx' } }, exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util', 'kokoro-js', 'phonemizer'] },
})
