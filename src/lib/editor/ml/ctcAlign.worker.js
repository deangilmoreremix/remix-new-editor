/**
 * Forced alignment of a known script to speech, on the user's device: a per-language wav2vec2 CTC model through onnxruntime-web, in its own worker.
 * The model file is fetched from a PINNED revision, checked against its known size and SHA-256, and kept in Cache Storage, so a changed or
 * truncated file is refused instead of run. Nothing is sent anywhere except the one-time download from huggingface.co. Plain JS on purpose
 * (the dev server does not strip TypeScript inside workers).
 *
 * in:  { id, task: 'align', input: { language, script, samples: Float32Array, sampleRate } } | { id, task: 'preload', input: { language } }
 * out: { id, type: 'progress', progress } | { id, type: 'done', result } | { id, type: 'error', message }
 */
import * as ort from 'onnxruntime-web';
import ortMjs from '../../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url';
import ortWasm from '../../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import { ctcModelFor, ctcFileUrl, ctcCacheName, forcedAlign } from '../agent/ctcAlignCore.js';

ort.env.wasm.wasmPaths = { mjs: new URL(ortMjs, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href };
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, self.navigator?.hardwareConcurrency || 1) : 1;

const sessions = new Map();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

let notKept = false;
const PART = 48 * 1048576;
const partUrl = (url, i) => `${url}?part=${i}`;
async function writeParts(cache, url, out) {
  const n = Math.ceil(out.length / PART);
  for (let i = 0; i < n; i++) await cache.put(partUrl(url, i), new Response(out.slice(i * PART, (i + 1) * PART), { headers: { 'content-type': 'application/octet-stream' } }));
  await cache.put(partUrl(url, 'done'), new Response(String(n)));
}
async function readParts(cache, url, bytes) {
  const done = await cache.match(partUrl(url, 'done'));
  if (!done) return null;
  const n = Number(await done.text()); const chunks = [];
  for (let i = 0; i < n; i++) { const r = await cache.match(partUrl(url, i)); if (!r) return null; chunks.push(new Uint8Array(await r.arrayBuffer())); }
  const total = chunks.reduce((a, c) => a + c.length, 0);
  if (bytes && total !== bytes) return null;
  const out = new Uint8Array(total); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out.buffer;
}
async function fetchPinned(m, name, bytes, sha, onBytes) {
  const cache = await caches.open(ctcCacheName(m));
  const url = ctcFileUrl(m, name);
  const hit = await cache.match(url);
  if (hit) { const b = await hit.arrayBuffer(); onBytes(b.byteLength); return b; }
  const kept = await readParts(cache, url, bytes);
  if (kept) { onBytes(kept.byteLength); return kept; }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed for ${name} (HTTP ${res.status}).`);
  const parts = []; let got = 0;
  const reader = res.body.getReader();
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onBytes(value.length); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  if (bytes && got !== bytes) throw new Error(`${name} has the wrong size (${got} bytes, expected ${bytes}). Try the download again.`);
  if (sha) { const h = hex(await crypto.subtle.digest('SHA-256', out)); if (h !== sha) throw new Error(`${name} failed its integrity check. It was not used.`); }
  // A full disk or a small browser quota can refuse to store the file: the checked bytes are still used for this run (and downloaded again next time).
  try { await cache.put(url, new Response(out, { headers: { 'content-type': 'application/octet-stream' } })); } catch {
    // Chromium refuses one very large Cache entry (a 339 MB file failed with "Unexpected internal error" with plenty of quota): keep it in parts.
    try { await writeParts(cache, url, out); } catch { notKept = true; }
  }
  return out.buffer;
}

function load(id, language) {
  const m = ctcModelFor(language);
  if (!m) throw new Error(`No alignment model for ${language}.`);
  if (sessions.has(m.id)) return sessions.get(m.id);
  const p = (async () => {
    let loaded = 0;
    const tick = (n) => { loaded += n; self.postMessage({ id, type: 'progress', stage: 'download', model: m.id, progress: Math.min(1, loaded / m.bytes) }); };
    const buf = await fetchPinned(m, m.file, m.bytes, m.sha256, tick);
    const vocab = JSON.parse(new TextDecoder().decode(await fetchPinned(m, 'vocab.json', 0, null, () => {})));
    const session = await ort.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return { session, vocab };
  })();
  sessions.set(m.id, p);
  p.catch(() => sessions.delete(m.id));
  return p;
}

self.onmessage = async ({ data }) => {
  const { id, task, input = {} } = data || {};
  if (!id) return;
  try {
    const { session, vocab } = await load(id, input.language);
    if (task === 'preload') { self.postMessage({ id, type: 'done', result: { ready: true } }); return; }
    if (task !== 'align') throw new Error(`Unknown task: ${task}`);
    const t0 = Date.now();
    const runModel = async (x) => {
      const res = await session.run({ input_values: new ort.Tensor('float32', x, [1, x.length]) });
      return { logits: res.logits.data, T: res.logits.dims[1], V: res.logits.dims[2] };
    };
    const result = await forcedAlign({ script: input.script, language: input.language, samples: input.samples, sampleRate: input.sampleRate, vocab, runModel });
    self.postMessage({ id, type: 'done', result: { ...result, notKept, ms: Date.now() - t0, model: ctcModelFor(input.language).id } });
  } catch (err) {
    self.postMessage({ id, type: 'error', message: String(err?.message || err) });
  }
};
