// Build helper for the pod's own pages. standalone.js is served beside ./studio/ in the browser, so its imports of ./studio/* are mapped to the studio folder here.
// `external` lists studio files a bundle must not carry (a screen that has its own page).
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const studio = resolve(dirname(fileURLToPath(import.meta.url)), '../../studio');

export function studioPlugin({ external = [] } = {}) {
  return {
    name: 'smartreports-studio',
    setup(b) {
      b.onResolve({ filter: /^\.\/studio\// }, (a) => ({ path: resolve(studio, a.path.slice('./studio/'.length)) }));
      b.onResolve({ filter: /^\.\/[a-z-]+\.(js|jsx)$/ }, (a) => (external.includes(a.path) && a.resolveDir.startsWith(studio) ? { path: a.path, external: true } : null));
    },
  };
}
