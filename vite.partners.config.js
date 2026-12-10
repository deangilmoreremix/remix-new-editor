// Standalone build of /partners/ (the smartvid.app landing sections + affiliate sections).
//   npx vite build --config vite.partners.config.js     ->  dist-partners/
// Deployed to the separate launch Netlify site, NOT to smartvid.app. Assets referenced by
// absolute path (/landing-videos/..., /thumbnails/...) are proxied to smartvid.app by that
// site's _redirects, so public/ (hundreds of MB) is not copied.
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// Swaps whole app modules (matched by resolved file, however they are imported) for stubs, so the
// landing sections do not drag the entire app (router, every studio) into this small bundle.
const SWAPS = {
  'src/lib/router.js': 'src/partners-standalone/routerShim.js',
  'src/lib/studioPrefill.js': 'src/partners-standalone/appStubs.js',
  'src/features/personalization/mount.jsx': 'src/partners-standalone/appStubs.js',
};
const swapAppModules = () => ({
  name: 'partners-swap-app-modules',
  enforce: 'pre',
  resolveId(source, importer) {
    if (!importer || !source.startsWith('.')) return null;
    const rel = path.relative(__dirname, path.resolve(path.dirname(importer), source)).split(path.sep).join('/');
    const hit = SWAPS[rel];
    return hit ? path.resolve(__dirname, hit) : null;
  },
});

export default defineConfig({
  base: '/partners/',
  publicDir: false,
  plugins: [swapAppModules(), react(), tailwindcss()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      // Same aliases as vite.config.js, for the code the landing sections import.
      { find: 'react-dom/client', replacement: path.resolve(__dirname, 'node_modules/react-dom/client.js') },
      { find: 'react/jsx-runtime', replacement: path.resolve(__dirname, 'node_modules/react/jsx-runtime.js') },
      { find: 'react/jsx-dev-runtime', replacement: path.resolve(__dirname, 'node_modules/react/jsx-dev-runtime.js') },
      { find: 'react-svg-inline', replacement: path.resolve(__dirname, 'src/lib/react-svg-inline.jsx') },
      { find: '@cinegen', replacement: path.resolve(__dirname, 'src/cinegen') },
      { find: '@ohb', replacement: path.resolve(__dirname, 'src/features/personalization') },
      // Click-to-open app features (personalization modal, studio prefill) -> link to smartvid.app.
      { find: /^(\.\.\/)+features\/personalization\/mount\.jsx$/, replacement: path.resolve(__dirname, 'src/partners-standalone/appStubs.js') },
      { find: /^(\.\.\/)+lib\/studioPrefill\.js$/, replacement: path.resolve(__dirname, 'src/partners-standalone/appStubs.js') },
      // No app shell here: in-app navigation becomes a link to smartvid.app.
      { find: /^(\.\.\/)+lib\/router\.js$/, replacement: path.resolve(__dirname, 'src/partners-standalone/routerShim.js') },
    ],
  },
  worker: { format: 'es' },
  build: {
    outDir: 'dist-partners',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: { input: { partners: path.resolve(__dirname, 'partners.html') } },
  },
});
