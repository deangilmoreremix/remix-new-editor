import { fileURLToPath } from 'node:url'
const R = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '')
// The same aliases vitest.config.ts uses, so the modal's code resolves exactly as it does in the app.
export default { root: fileURLToPath(new URL('.', import.meta.url)), resolve: { alias: [
  { find: /^@ohb\/(.*)$/, replacement: `${R}/src/features/personalization/$1` },
  { find: /^@vo\/(.*)$/, replacement: `${R}/apps/video-outreach/src/$1` }, { find: /^@cinegen\/(.*)$/, replacement: `${R}/apps/video-outreach/src/cinegen/$1` },
  { find: /^@\/api\/(.*)$/, replacement: `${R}/src/shared/api/$1` }, { find: /^@\/components\/(.*)$/, replacement: `${R}/components/$1` },
  { find: /^@\/shared\/(.*)$/, replacement: `${R}/src/shared/$1` }, { find: /^@\/lib\/(.*)$/, replacement: `${R}/src/lib/$1` },
  { find: /^@\/types\/(.*)$/, replacement: `${R}/src/types/$1` }, { find: /^@\/stores\/(.*)$/, replacement: `${R}/src/stores/$1` },
  { find: /^@\/apps\/(.*)$/, replacement: `${R}/src/apps/$1` }, { find: /^@\/app\/(.*)$/, replacement: `${R}/app/$1` },
  { find: /^@\/packages\/studio\/(.*)$/, replacement: `${R}/packages/studio/$1` }, { find: /^@\/src\/(.*)$/, replacement: `${R}/src/$1` }, { find: /^@\/(.*)$/, replacement: `${R}/src/$1` },
] }, server: { fs: { strict: false } }, define: { 'process.env': {} }, build: { chunkSizeWarningLimit: 99999, outDir: 'dist', emptyOutDir: true, rollupOptions: { input: { index: fileURLToPath(new URL('./index.html', import.meta.url)), product: fileURLToPath(new URL('./product.html', import.meta.url)) } } } }
