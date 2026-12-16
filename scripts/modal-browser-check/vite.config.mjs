import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
const R = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '')
const S = fileURLToPath(new URL('./shims.tsx', import.meta.url))
// Same aliases as the app's vite.config.js for the personalization code, plus stand-ins for the few app modules that need a logged-in app.
// "@/…" means src/cinegen/… inside the cinegen code and src/… everywhere else (the app's own resolver does the same).
const atAlias = { name: 'at-alias', enforce: 'pre', async resolveId(source, importer) { if (!source.startsWith('@/') || !importer) return null; const base = importer.includes('/src/cinegen/') ? `${R}/src/cinegen/` : `${R}/src/`; return this.resolve(base + source.slice(2), importer, { skipSelf: true }) } }
export default { publicDir: false, plugins: [atAlias, tailwindcss()], root: R, /* the repo root, so the app's style sheet scans the whole source tree for class names */ esbuild: { jsx: 'automatic' }, resolve: { extensions: ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'], alias: [
  { find: /^react-svg-inline$/, replacement: `${R}/src/lib/react-svg-inline.jsx` },
  { find: /^@cinegen\/(.*)$/, replacement: `${R}/src/cinegen/$1` },
  { find: /^@ohb\/lib\/navigation$/, replacement: S }, { find: /^@ohb\/components\/SocialPublishProvider$/, replacement: S }, { find: /^@ohb\/lib\/authConfig$/, replacement: S },
  { find: /^@ohb\/(.*)$/, replacement: `${R}/src/features/personalization/$1` },
] }, worker: { format: 'es' }, server: { fs: { strict: false } }, define: { 'process.env': {} }, build: { rollupOptions: { input: `${R}/scripts/modal-browser-check/index.html`, external: ['konva', /studioStockMedia/] }, chunkSizeWarningLimit: 99999, outDir: `${R}/scripts/modal-browser-check/dist`, emptyOutDir: true, minify: false } }
