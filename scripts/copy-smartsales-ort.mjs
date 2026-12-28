// Copies the ONNX Runtime web files the SmartSales browser AI loads into public/smartsales-ort/<onnxruntime-web version>/ so they are
// served from this origin instead of cdn.jsdelivr.net. The output is git-ignored. The folder name carries the runtime version, so
// netlify.toml can serve it with a one-year immutable cache: a runtime upgrade changes the URL, it never mixes an old .mjs with a new .wasm.
//
// Two runtimes are involved: transformers.js (local LLM and Whisper) uses the root onnxruntime-web, while kokoro-js (voices) ships its own
// older copy. Each is copied into its own version folder.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const base = path.join(root, 'public/smartsales-ort');
export const RUNTIMES = {
  transformers: 'node_modules/onnxruntime-web',
  kokoro: 'node_modules/kokoro-js/node_modules/onnxruntime-web',
};

export function ortVersion(pkgDir, rootDir = root) {
  try { return JSON.parse(readFileSync(path.join(rootDir, pkgDir, 'package.json'), 'utf8')).version || null; } catch { return null; }
}
/** { transformers: '1.31.0-dev…', kokoro: '1.22.0-dev…' } for vite.config.js (`__SMARTSALES_ORT__`). */
export function ortVersions(rootDir = root) {
  const out = {};
  for (const [name, dir] of Object.entries(RUNTIMES)) { const v = ortVersion(dir, rootDir); if (v) out[name] = v; }
  return out;
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) {
  rmSync(base, { recursive: true, force: true });
  let n = 0;
  for (const [name, dir] of Object.entries(RUNTIMES)) {
    const version = ortVersion(dir);
    const from = path.join(root, dir, 'dist');
    if (!version || !existsSync(from)) { console.warn(`copy-smartsales-ort: ${name} runtime (${dir}) is not installed; it falls back to the CDN.`); continue; }
    const to = path.join(base, version);
    mkdirSync(to, { recursive: true });
    for (const f of readdirSync(from).filter((x) => /^ort-wasm-simd-threaded.*\.(mjs|wasm)$/.test(x))) { copyFileSync(path.join(from, f), path.join(to, f)); n++; }
    console.log(`copy-smartsales-ort: ${name} -> public/smartsales-ort/${version}/`);
  }
  console.log(`copy-smartsales-ort: ${n} files`);
}
