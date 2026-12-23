/**
 * Model manager for the free, in-browser speech engines.
 *
 *   - what this browser can run (WebGPU, WebAssembly, SIMD, threads, cores, memory, encoders, storage)
 *   - downloads that ask first, show progress, can be cancelled, retried and RESUMED after an interruption (HTTP Range), refuse a file
 *     whose size or SHA-256 differs from the pinned one, never start twice for the same file, and keep to a storage limit
 *   - what is stored (per model, across Cache Storage and the Piper OPFS folder), delete one model, total usage, a cache limit
 *   - the run mode (low memory / performance / quality) that decides how many heavy models stay loaded and which precision Kokoro uses
 *
 * Nothing here talks to a paid host: the only network use is the pinned download of a model the person agreed to.
 */
import { detectCapabilities } from './speechRegistry.js';
import { SUPERTONIC_BASE, SUPERTONIC_FILES, SUPERTONIC_SHA256, SUPERTONIC_TOTAL_MB } from '../../../features/personalization/shared/personalization/localAI/speech/providers/supertonicCore';

const MB = 1024 * 1024; // browser storage figures
const DMB = 1e6; // model sizes and limits are shown in decimal megabytes, like the download sizes
export const PARTIAL_CACHE = 'remix-model-partials';
export const LIMIT_KEY = 'remix.models.cacheLimitMB';
export const MODE_KEY = 'remix.models.runMode';

const store = (s) => s ?? (typeof localStorage !== 'undefined' ? localStorage : null);

/* ------------------------------------------------------------------ capabilities */

/** Everything the manager shows about this browser. Safe in any environment: each probe fails to "not available". */
export async function detectBrowserCapabilities(g = globalThis) {
  const base = await detectCapabilities(g).catch(() => ({}));
  const nav = g.navigator || {};
  let adapter = null;
  try { const a = nav.gpu ? await nav.gpu.requestAdapter() : null; adapter = a ? { vendor: a.info?.vendor || '', architecture: a.info?.architecture || '' } : null; } catch { adapter = null; }
  const enc = async (cfg) => { try { return !!(g.VideoEncoder && (await g.VideoEncoder.isConfigSupported(cfg)).supported); } catch { return false; } };
  const encoders = {
    h264: await enc({ codec: 'avc1.42001f', width: 1280, height: 720, bitrate: 2_000_000, framerate: 30 }),
    vp9: await enc({ codec: 'vp09.00.10.08', width: 1280, height: 720, bitrate: 2_000_000, framerate: 30 }),
    aac: !!g.AudioEncoder && await (async () => { try { return (await g.AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 })).supported; } catch { return false; } })(),
    mediaRecorder: typeof g.MediaRecorder === 'function',
  };
  let storage = { quotaMB: null, usageMB: null, persisted: null, opfs: typeof nav.storage?.getDirectory === 'function' };
  try {
    const e = await nav.storage?.estimate?.();
    if (e) storage = { ...storage, quotaMB: Math.floor((e.quota || 0) / MB), usageMB: Math.floor((e.usage || 0) / MB) };
    storage.persisted = (await nav.storage?.persisted?.()) ?? null;
  } catch { /* unknown */ }
  const threads = typeof g.SharedArrayBuffer === 'function' && !!g.crossOriginIsolated;
  return {
    webgpu: !!base.webgpu, adapter,
    wasm: !!base.wasm, wasmSimd: !!base.wasmSimd, wasmThreads: threads,
    cpuCores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
    deviceMemoryGB: base.deviceMemoryGB ?? null,
    worker: !!base.worker,
    encoders, storage,
  };
}

/* ------------------------------------------------------------------ run mode */

export const RUN_MODES = {
  'low-memory': { label: 'Low memory', note: 'One heavy model at a time, released as soon as a job ends; the smaller 8-bit Kokoro model.', keepResident: false, kokoroDtype: 'q8' },
  performance: { label: 'Performance', note: 'Keeps the last model loaded so the next line starts fast; the smaller 8-bit Kokoro model.', keepResident: true, kokoroDtype: 'q8' },
  quality: { label: 'Quality', note: 'Keeps the last model loaded and uses the full-precision Kokoro model (larger download).', keepResident: true, kokoroDtype: 'fp32' },
};
export const DEFAULT_MODE = 'performance';
export const getRunMode = (s) => { const v = store(s)?.getItem(MODE_KEY); return RUN_MODES[v] ? v : DEFAULT_MODE; };
export const setRunMode = (mode, s) => { if (!RUN_MODES[mode]) throw new Error(`Unknown mode: ${mode}`); store(s)?.setItem(MODE_KEY, mode); return mode; };
export const runModeConfig = (s) => ({ mode: getRunMode(s), ...RUN_MODES[getRunMode(s)] });

/* ------------------------------------------------------------------ cache limit and quota */

export const getCacheLimitMB = (s) => { const n = Number(store(s)?.getItem(LIMIT_KEY)); return Number.isFinite(n) && n > 0 ? n : 0; };
export const setCacheLimitMB = (mb, s) => { const n = Math.max(0, Math.floor(Number(mb) || 0)); if (n) store(s)?.setItem(LIMIT_KEY, String(n)); else store(s)?.removeItem(LIMIT_KEY); return n; };

/** May `needBytes` more be stored? `limitMB` 0 means no limit of our own; `quota` is the browser's own estimate. */
export function storageAllowance({ usedBytes, needBytes, limitMB = 0, quota = null, usage = null }) {
  if (limitMB > 0 && usedBytes + needBytes > limitMB * DMB) {
    const left = Math.max(0, Math.floor((limitMB * DMB - usedBytes) / DMB));
    return { ok: false, reason: 'limit', message: `This download needs about ${Math.ceil(needBytes / DMB)} MB but your model storage limit (${limitMB} MB) has only ${left} MB left. Delete a model below or raise the limit.` };
  }
  if (Number.isFinite(quota) && Number.isFinite(usage) && quota - usage < needBytes + 100 * DMB) {
    return { ok: false, reason: 'quota', message: `This download needs about ${Math.ceil(needBytes / DMB)} MB but this browser only has about ${Math.max(0, Math.floor((quota - usage) / DMB))} MB of storage left. Delete a model below and try again.` };
  }
  return { ok: true, reason: '', message: '' };
}

const isQuotaError = (e) => e?.name === 'QuotaExceededError' || /quota/i.test(String(e?.message || ''));

/* ------------------------------------------------------------------ what is stored */

const LABELS = [
  [/kokoro-82m/i, 'Kokoro voice (English)'],
  [/whisper/i, 'Whisper speech recognition'],
  [/opus-mt/i, 'Caption translation (OPUS-MT)'],
  [/m2m100/i, 'Caption translation (M2M100)'],
];
const labelFor = (cacheName, group) => {
  if (cacheName.startsWith('supertonic3-')) return 'Supertonic 3 voice (31 languages)';
  if (cacheName === 'remix-sherpa-models') return 'Sherpa-ONNX speech recognition';
  if (cacheName === 'remix-sherpa-tts-models') return 'Sherpa-ONNX voices';
  if (cacheName === 'kokoro-espeak-v1') return 'Kokoro eSpeak NG phonemizer';
  if (cacheName.startsWith('ctc-')) return 'Word timing model (CTC)';
  if (cacheName === PARTIAL_CACHE) return 'Unfinished downloads';
  const hit = LABELS.find(([re]) => re.test(group));
  return hit ? hit[1] : (group || cacheName);
};
const MODEL_CACHES = (n) => n === 'transformers-cache' || n === PARTIAL_CACHE || /^(supertonic3-|remix-sherpa|kokoro-espeak|ctc)/.test(n);
const groupOf = (cacheName, url) => {
  if (cacheName !== 'transformers-cache') return cacheName;
  const m = /huggingface\.co\/([^/]+\/[^/]+)\//.exec(url);
  return m ? m[1] : 'other';
};

/** One row per model: { id, label, cacheName, group, bytes, files, kind } across Cache Storage and the Piper OPFS folder. */
export async function listStorage(g = globalThis) {
  const rows = new Map();
  if (g.caches) {
    for (const name of await g.caches.keys()) {
      if (!MODEL_CACHES(name)) continue;
      const cache = await g.caches.open(name);
      for (const req of await cache.keys()) {
        const res = await cache.match(req);
        let size = Number(res?.headers.get('content-length')) || 0;
        if (!size && res) size = (await res.clone().blob()).size;
        const group = groupOf(name, req.url);
        const id = `${name}|${group}`;
        const row = rows.get(id) || { id, kind: 'cache', cacheName: name, group, label: labelFor(name, group), bytes: 0, files: 0 };
        row.bytes += size; row.files += 1; rows.set(id, row);
      }
    }
  }
  try {
    const root = await g.navigator?.storage?.getDirectory?.();
    const dir = root ? await root.getDirectoryHandle('piper').catch(() => null) : null;
    if (dir) {
      let bytes = 0, files = 0;
      for await (const [, h] of dir.entries()) if (h.kind === 'file') { bytes += (await h.getFile()).size; files += 1; }
      if (files) rows.set('opfs|piper', { id: 'opfs|piper', kind: 'opfs', cacheName: 'piper', group: 'piper', label: 'Piper voices', bytes, files });
    }
  } catch { /* no OPFS */ }
  return [...rows.values()].sort((a, b) => b.bytes - a.bytes);
}
export const totalBytes = (rows) => rows.reduce((a, r) => a + r.bytes, 0);

/** Delete one model (every file in its group). Returns the bytes freed. */
export async function deleteModel(row, g = globalThis) {
  let freed = 0;
  if (row.kind === 'opfs') {
    const root = await g.navigator.storage.getDirectory();
    await root.removeEntry('piper', { recursive: true }).catch(() => {});
    return row.bytes;
  }
  const cache = await g.caches.open(row.cacheName);
  for (const req of await cache.keys()) {
    if (groupOf(row.cacheName, req.url) !== row.group) continue;
    const res = await cache.match(req);
    freed += Number(res?.headers.get('content-length')) || 0;
    await cache.delete(req);
  }
  return freed || row.bytes;
}

/* ------------------------------------------------------------------ pinned model packs */

/** The packs the manager can download itself: pinned revision, known size and SHA-256 per file, written under the key the engine reads. */
export const PACKS = {
  supertonic: {
    id: 'supertonic', label: 'Supertonic 3 voice (31 languages)', sizeMB: SUPERTONIC_TOTAL_MB,
    revision: SUPERTONIC_BASE.split('/').pop(), cacheName: 'supertonic3-' + SUPERTONIC_BASE.split('/').pop().slice(0, 12),
    files: SUPERTONIC_FILES.map((f) => ({ url: `${SUPERTONIC_BASE}/${f.path}`, name: f.path, bytes: f.bytes, sha256: SUPERTONIC_SHA256[f.key] })),
  },
};

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const inflight = new Map(); // url -> promise: one download per file, ever (a second click joins the first)

/** Bytes already kept for an interrupted download of this file. */
export async function partialBytes(url, g = globalThis) {
  try { const c = await g.caches.open(PARTIAL_CACHE); const r = await c.match(url); return r ? (await r.blob()).size : 0; } catch { return 0; }
}
export async function isCached(pack, g = globalThis) {
  const c = await g.caches.open(pack.cacheName);
  for (const f of pack.files) if (!(await c.match(f.url))) return false;
  return true;
}

/**
 * Download one pinned file into `cacheName` under its own URL. Resumes from what an earlier attempt kept (Range), checks size and SHA-256,
 * and keeps the part it has if it is cancelled or the connection drops. Returns { reused, resumedFrom, bytes }.
 */
export function downloadFile({ url, bytes, sha256, cacheName, signal, onProgress, fetchFn, g = globalThis }) {
  if (inflight.has(url)) return inflight.get(url);
  const p = (async () => {
    const f = fetchFn || g.fetch.bind(g);
    const cache = await g.caches.open(cacheName);
    if (await cache.match(url)) { onProgress?.({ loaded: bytes, total: bytes }); return { reused: true, resumedFrom: 0, bytes }; }
    const part = await g.caches.open(PARTIAL_CACHE);
    const have = await partialBytes(url, g);
    const parts = [];
    let loaded = 0, resumedFrom = 0;
    if (have && have < bytes) { parts.push(await (await part.match(url)).blob()); loaded = have; resumedFrom = have; }
    const keep = async () => { if (loaded > 0 && loaded < bytes) await part.put(url, new Response(new Blob(parts), { headers: { 'content-length': String(loaded) } })).catch(() => {}); };
    let res;
    try { res = await f(url, { signal, headers: loaded ? { Range: `bytes=${loaded}-` } : {} }); } catch (e) { await keep(); throw e; }
    if (loaded && res.status === 200) { parts.length = 0; loaded = 0; resumedFrom = 0; } // the server ignored Range: start again
    else if (loaded && res.status !== 206) throw new Error(`Download failed (HTTP ${res.status}).`);
    if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status}).`);
    const reader = res.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value); loaded += value.length;
        onProgress?.({ loaded, total: bytes });
      }
    } catch (e) { await keep(); throw e; }
    if (loaded !== bytes) { await keep(); throw Object.assign(new Error(`The download stopped at ${Math.round(loaded / DMB)} of ${Math.round(bytes / DMB)} MB. Try again to continue from there.`), { code: 'interrupted' }); }
    const blob = new Blob(parts);
    if (sha256) {
      const h = hex(await g.crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
      if (h !== sha256) { await part.delete(url); throw Object.assign(new Error(`${url.split('/').pop()} failed its integrity check, so it was not kept. Try the download again.`), { code: 'integrity' }); }
    }
    try { await cache.put(url, new Response(blob, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(blob.size) } })); }
    catch (e) { if (isQuotaError(e)) throw Object.assign(new Error('The browser has no storage left for this model. Delete a model below and try again.'), { code: 'quota' }); throw e; }
    await part.delete(url);
    return { reused: false, resumedFrom, bytes: loaded };
  })();
  inflight.set(url, p);
  p.then(() => inflight.delete(url), () => inflight.delete(url));
  return p;
}

/** Download every file of a pack, in order, with one overall progress. Checks the storage limit first. */
export async function downloadPack(pack, { signal, onProgress, fetchFn, limitMB = getCacheLimitMB(), g = globalThis } = {}) {
  const total = pack.files.reduce((a, f) => a + f.bytes, 0);
  const rows = await listStorage(g);
  const est = await g.navigator?.storage?.estimate?.().catch(() => null);
  const need = total - (await Promise.all(pack.files.map(async (f) => ((await (await g.caches.open(pack.cacheName)).match(f.url)) ? f.bytes : 0)))).reduce((a, b) => a + b, 0);
  const ok = storageAllowance({ usedBytes: totalBytes(rows), needBytes: Math.max(0, need), limitMB, quota: est?.quota ?? null, usage: est?.usage ?? null });
  if (!ok.ok) throw Object.assign(new Error(ok.message), { code: ok.reason });
  let done = 0, resumedFrom = 0, reused = 0;
  for (const f of pack.files) {
    const r = await downloadFile({ ...f, cacheName: pack.cacheName, signal, fetchFn, g, onProgress: ({ loaded }) => onProgress?.({ loaded: done + loaded, total, file: f.name }) });
    done += f.bytes; resumedFrom += r.resumedFrom; if (r.reused) reused += 1;
  }
  return { bytes: total, resumedFrom, reused };
}

export { createHeavyGate } from '../ml/heavyGate.js';

/* ------------------------------------------------------------------ WebGPU device loss -> WASM */

export const isDeviceLoss = (e) => /device.{0,20}(lost|destroyed)|GPUDevice|webgpu.{0,40}(fail|error|lost)|context lost/i.test(String(e?.message || e || ''));

/** Run `fn(device)` on 'webgpu'; if the GPU device is lost (or WebGPU fails), tell `onFallback` and run it again on 'wasm'. */
export async function runWithDeviceFallback(fn, { device = 'webgpu', onFallback } = {}) {
  if (device !== 'webgpu') return { result: await fn('wasm'), device: 'wasm', fellBack: false };
  try { return { result: await fn('webgpu'), device: 'webgpu', fellBack: false }; } catch (e) {
    if (!isDeviceLoss(e)) throw e;
    onFallback?.(e);
    return { result: await fn('wasm'), device: 'wasm', fellBack: true, reason: String(e?.message || e) };
  }
}

export const fmtBytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= DMB ? `${(n / DMB).toFixed(n >= 100 * DMB ? 0 : 1)} MB` : `${Math.round(n / 1000)} KB`);
