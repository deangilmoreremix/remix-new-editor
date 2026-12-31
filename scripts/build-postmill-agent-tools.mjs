#!/usr/bin/env node
// Bundles tools/postmill-agent-tools/entry.ts into ONE ESM file for the Postmill backend (SMARTVIDEO_AGENT_TOOLS_MODULE points at it).
// `pg` stays external (the Postmill process has it). Nothing is deployed or uploaded by this script; it writes only under tools/postmill-agent-tools/dist.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outfile = join(root, 'tools/postmill-agent-tools/dist/smartvideo-agent-tools.mjs');
const result = await build({
  entryPoints: [join(root, 'tools/postmill-agent-tools/entry.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  external: ['pg'],
  sourcemap: false,
  logLevel: 'info',
  metafile: true,
  // A browser-only module reached through the app's source must not be bundled into the backend: the build fails loudly instead.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
const inputs = Object.keys(result.metafile.inputs);
console.log(`postmill-agent-tools: ${inputs.length} modules -> ${outfile}`);
