// Builds the Browser AI page's files into src/ui/ (ai.js, ai/engine-*.js, ai/ort/*). Run by the Docker image build (and by the tests); the output is not committed.
// The two model libraries are separate files, fetched by the page only when a person starts a download, so the page itself stays small. Needs the dev dependencies.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ui = resolve(here, '../src/ui');
mkdirSync(resolve(ui, 'ai/ort'), { recursive: true });
const common = { bundle: true, platform: 'browser', target: ['chrome113', 'firefox130', 'safari17'], minify: true, sourcemap: false, legalComments: 'none', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' } };
const sizes = [];
for (const [entry, outfile, format] of [['main.js', 'ai.js', 'iife'], ['engine-transformers.mjs', 'ai/engine-transformers.js', 'esm'], ['engine-webllm.mjs', 'ai/engine-webllm.js', 'esm']]) {
  await build({ ...common, entryPoints: [resolve(here, entry)], outfile: resolve(ui, outfile), format });
  sizes.push(`${outfile} ${(statSync(resolve(ui, outfile)).size / 1e6).toFixed(2)} MB`);
}
// ONNX Runtime Web's CPU WebAssembly build, served from this server so no model page reaches a CDN for it.
const ort = resolve(here, '../node_modules/onnxruntime-web/dist');
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) { copyFileSync(resolve(ort, f), resolve(ui, 'ai/ort', f)); sizes.push(`ai/ort/${f} ${(statSync(resolve(ui, 'ai/ort', f)).size / 1e6).toFixed(2)} MB`); }
console.log(`browser ai: ${sizes.join(', ')}`);
