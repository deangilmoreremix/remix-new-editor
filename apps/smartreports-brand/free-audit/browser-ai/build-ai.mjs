// Builds the Browser AI page's files into src/ui/ (ai.js, ai/engine-*.js, ai/ort/*). Run by the Docker image build (and by the tests); the output is not committed.
// The page is the studio's Browser AI screen (studio/ai.js). The two model libraries are separate files, fetched by the page only when a person starts a download,
// so the page itself stays small. Hosts bundle the same studio/engine-*.js files into their own build instead. Needs the dev dependencies.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { studioPlugin } from './studio-plugin.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ui = resolve(here, '../src/ui');
const studio = resolve(here, '../../studio');
mkdirSync(resolve(ui, 'ai/ort'), { recursive: true });
// The studio folder has no node_modules of its own: the libraries it names (@huggingface/transformers, @mlc-ai/web-llm) resolve from this package.
const common = { nodePaths: [resolve(here, '../node_modules')], bundle: true, platform: 'browser', target: ['chrome113', 'firefox130', 'safari17'], minify: true, sourcemap: false, legalComments: 'none', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' } };
const sizes = [];
for (const [entry, outfile, format, extra] of [
  [resolve(here, 'entry.js'), 'ai.js', 'iife', { plugins: [studioPlugin({ external: ['./video.js', './engine-transformers.js', './engine-webllm.js'] })] }],
  [resolve(studio, 'engine-transformers.js'), 'ai/engine-transformers.js', 'esm', {}],
  [resolve(studio, 'engine-webllm.js'), 'ai/engine-webllm.js', 'esm', {}],
]) {
  await build({ ...common, ...extra, entryPoints: [entry], outfile: resolve(ui, outfile), format });
  sizes.push(`${outfile} ${(statSync(resolve(ui, outfile)).size / 1e6).toFixed(2)} MB`);
}
// ONNX Runtime Web's CPU WebAssembly build, served from this server so no model page reaches a CDN for it.
const ort = resolve(here, '../node_modules/onnxruntime-web/dist');
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) { copyFileSync(resolve(ort, f), resolve(ui, 'ai/ort', f)); sizes.push(`ai/ort/${f} ${(statSync(resolve(ui, 'ai/ort', f)).size / 1e6).toFixed(2)} MB`); }
console.log(`browser ai: ${sizes.join(', ')}`);
