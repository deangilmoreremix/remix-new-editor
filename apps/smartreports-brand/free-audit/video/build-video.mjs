// Builds the video report page's browser bundle for the pod's own page: video/entry.js -> src/ui/video/video.js (the studio modules, React, Remotion and its web
// renderer in one file). The screen itself is studio/video-app.jsx; hosts bundle the same source into their own build. Run by the Docker image build (and by the
// tests); the output is not committed. Needs the dev dependencies (npm ci, not npm ci --omit=dev).
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { studioPlugin } from '../browser-ai/studio-plugin.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../src/ui/video/video.js');
mkdirSync(dirname(out), { recursive: true });
const r = await build({
  nodePaths: [resolve(here, '../node_modules')], entryPoints: [resolve(here, 'entry.js')], outfile: out, bundle: true, format: 'iife', platform: 'browser', target: ['chrome110', 'firefox130', 'safari17'],
  minify: true, sourcemap: false, jsx: 'automatic', legalComments: 'none', metafile: true, logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.js': 'jsx' },
  // The Browser AI screen is its own page and bundle: it is not carried here.
  plugins: [studioPlugin({ external: ['./ai.js'] })],
});
const bytes = Object.values(r.metafile.outputs)[0].bytes;
console.log(`video bundle: ${(bytes / 1e6).toFixed(2)} MB -> ${out}`);
