// Builds the video report maker's browser bundle: video/main.jsx -> src/ui/video/video.js (React, Remotion and its web renderer in one file).
// Run by the Docker image build (and by the tests); the output is not committed. Needs the dev dependencies (npm ci, not npm ci --omit=dev).
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../src/ui/video/video.js');
mkdirSync(dirname(out), { recursive: true });
const r = await build({
  entryPoints: [resolve(here, 'main.jsx')], outfile: out, bundle: true, format: 'iife', platform: 'browser', target: ['chrome110', 'firefox130', 'safari17'],
  minify: true, sourcemap: false, jsx: 'automatic', legalComments: 'none', metafile: true, logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.js': 'jsx' },
});
const bytes = Object.values(r.metafile.outputs)[0].bytes;
console.log(`video bundle: ${(bytes / 1e6).toFixed(2)} MB -> ${out}`);
