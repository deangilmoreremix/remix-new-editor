#!/usr/bin/env node
/**
 * Node side of the voice matrix for the Sherpa-ONNX voices: the SAME WebAssembly engine files the app serves (public/vendor/sherpa-tts),
 * the SAME model files and engine config the app builds (src/lib/editor/agent/sherpaTtsModels.js), mounted the way the worker mounts them
 * (including dropping the big model files from the file system after the engine is created). Used for the bulk run over every voice; the
 * real-browser proof of the same voices is tests/e2e/smart-speech-extra-M-sherpa.spec.js.
 *   NODE_USE_ENV_PROXY=1 node scripts/speech-live/sherpaTtsNode.mjs <cases.json> <outDir> [cacheDir]
 *     cases: [{ id, voice, text, speed? }]  ->  <outDir>/<id>.wav and <outDir>/sherpa-node.json   (model files are cached in cacheDir)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { sherpaDownloadPlan } from '../../src/lib/editor/agent/sherpaTtsSpeech.js';
import { engineConfig } from '../../src/lib/editor/agent/sherpaTtsModels.js';
import { sherpaVoiceInfo } from '../../src/lib/editor/agent/sherpaTtsVoices.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RUNTIME = path.join(ROOT, 'public/vendor/sherpa-tts');
const [casesFile, outDir, cacheArg] = process.argv.slice(2).filter((a) => a !== '--single');
const cacheDir = cacheArg || process.env.SHERPA_TTS_CACHE || path.join(outDir, 'model-cache');
const cases = JSON.parse(fs.readFileSync(casesFile, 'utf8'));
fs.mkdirSync(cacheDir, { recursive: true });

async function fetchFile(f) {
  const dest = path.join(cacheDir, f.url.replace(/[^\w.-]+/g, '_'));
  if (fs.existsSync(dest) && fs.statSync(dest).size === f.size) return fs.readFileSync(dest);
  let lastErr;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(f.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length !== f.size) throw new Error(`size ${bytes.length}, catalogue says ${f.size}`);
      fs.writeFileSync(dest, bytes);
      return bytes;
    } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 5000 * attempt)); }
  }
  throw new Error(`download failed for ${f.name}: ${lastErr.message}`);
}

const require = createRequire(import.meta.url);
global.Module = { locateFile: (p) => path.join(RUNTIME, p), print: () => {}, printErr: () => {} };
// the project is "type": "module", so these two CommonJS files are loaded through a CommonJS wrapper instead of require()
const loadCjs = (file) => { const mod = { exports: {} }; new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(file, 'utf8'))(require, mod, mod.exports, path.dirname(file), file); return mod.exports; };
const M = loadCjs(path.join(RUNTIME, 'sherpa-onnx-wasm-main-tts.js'));
const api = loadCjs(path.join(RUNTIME, 'sherpa-onnx-tts.js'));
await new Promise((resolve) => { if (M.calledRun) resolve(); else M.onRuntimeInitialized = resolve; });

function writeWav(file, s, rate) {
  const b = Buffer.alloc(44 + s.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + s.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(s.length * 2, 40);
  for (let i = 0; i < s.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, b);
}

const out = [];
let tts = null, mounted = [];
const mkdirs = (dir) => { let cur = ''; for (const p of dir.split('/').filter(Boolean)) { try { M.FS_createPath(cur || '/', p, true, true); } catch { /* exists */ } cur += `/${p}`; } };

// group by engine (model + profile) so each engine is built once
const plans = new Map();
for (const c of cases) { const plan = sherpaDownloadPlan(c.voice, { getItem: () => null }); const k = `${plan.model.id}:${plan.profile.id}`; if (!plans.has(k)) plans.set(k, { plan, cases: [] }); plans.get(k).cases.push(c); }

// The engine initialises its espeak-ng phonemiser once per start, so every model + language gets its own process (the app restarts its worker the same way).
if (plans.size > 1 && !process.argv.includes('--single')) {
  const { spawnSync } = await import('node:child_process');
  const merged = [];
  for (const [k, { cases: list }] of plans) {
    const f = path.join(outDir, `cases-${k.replace(/[^\w.-]+/g, '_')}.json`);
    fs.writeFileSync(f, JSON.stringify(list));
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), f, outDir, cacheDir, '--single'], { stdio: 'inherit', env: process.env });
    try { merged.push(...JSON.parse(fs.readFileSync(path.join(outDir, `sherpa-node-${k.replace(/[^\w.-]+/g, '_')}.json`), 'utf8'))); } catch { for (const c of list) merged.push({ id: c.id, error: `engine ${k} process failed (exit ${r.status})` }); }
  }
  fs.writeFileSync(path.join(outDir, 'sherpa-node.json'), JSON.stringify(merged));
  process.exit(0);
}

for (const [k, { plan, cases: list }] of plans) {
  const big = [];
  const tLoad = Date.now();
  try {
    for (const f of plan.files) {
      const bytes = await fetchFile(f);
      const p = `/m/${f.name}`; const i = p.lastIndexOf('/');
      mkdirs(p.slice(0, i)); M.FS_createDataFile(p.slice(0, i), p.slice(i + 1), bytes, true, false, true); mounted.push(p);
      if (bytes.length >= 8 * 1024 * 1024) big.push(p);
    }
    tts = api.createOfflineTts(M, engineConfig(plan.model, plan.profile));
    for (const p of big) { try { M.FS_unlink(p); } catch { /* gone */ } }
  } catch (e) {
    for (const c of list) { out.push({ id: c.id, error: `engine ${k} failed to load: ${String(e.message || e)}` }); console.log('ERR ', c.id, 'load'); }
    continue;
  }
  console.log(`engine ${k} ready in ${((Date.now() - tLoad) / 1000).toFixed(1)}s`);
  for (const c of list) {
    const sid = sherpaVoiceInfo(c.voice).sid;
    const t0 = Date.now();
    const file = `${c.id.replace(/[^\w.-]+/g, '_')}.wav`;
    try {
      const a = tts.generateWithConfig(c.text, { sid, speed: c.speed || 1, silenceScale: 0.2 });
      if (!a.samples.length) throw new Error('no audio');
      writeWav(path.join(outDir, file), a.samples, a.sampleRate);
      out.push({ id: c.id, file, genSec: +((Date.now() - t0) / 1000).toFixed(1), seconds: +(a.samples.length / a.sampleRate).toFixed(2) });
      console.log('ok  ', c.id, out.at(-1).seconds + 's');
    } catch (e) {
      out.push({ id: c.id, file, genSec: +((Date.now() - t0) / 1000).toFixed(1), error: typeof e === 'number' ? 'the engine could not speak this text' : String(e.message || e) });
      console.log('ERR ', c.id, out.at(-1).error);
    }
  }
}
const only = [...plans.keys()][0].replace(/[^\w.-]+/g, '_');
fs.writeFileSync(path.join(outDir, process.argv.includes('--single') ? `sherpa-node-${only}.json` : 'sherpa-node.json'), JSON.stringify(out));
