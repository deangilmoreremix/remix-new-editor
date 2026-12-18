// src/lib/outreach/rnnoise.js
//
// Background noise removal with RNNoise, run in this browser (nothing is uploaded). Off by default; the first use downloads the
// 149 KB model file from this site (after the user agrees), keeps it in the browser's Cache API and reuses it. Nothing here runs
// unless someone turns the option on. Two uses share one engine (rnnoiseEngine.js):
//   live while recording      src/lib/recorder/rnnoiseStream.js (an AudioWorklet)
//   after recording (Edit > Audio)  finishVideo in mediaTools.js, and the before/after listen below
import { browserStorage } from './safeStorage.js';
import { encodeWav } from './voiceSample.js';
import { RnnoiseEngine, denoiseSamples, cleanAmount, RATE } from './rnnoiseEngine.js';

export { cleanAmount, RATE };
export const RNNOISE = Object.freeze({
  file: 'models/rnnoise/rnnoise.wasm',
  bytes: 152656,
  label: 'RNNoise (Xiph.Org)',
  licence: 'BSD-3-Clause (RNNoise); Apache-2.0 (the WebAssembly build); MIT (the package it was taken from)',
});
export const CACHE_NAME = 'outreach-rnnoise-v1';
const CONSENT_KEY = 'remix-rnnoise-consent';
export const PREVIEW_SECONDS = 12;

export const sizeNote = () => `The noise model is a one-time download of about ${Math.round(RNNOISE.bytes / 1000)} KB. Your browser keeps it, and your sound never leaves this device.`;

export const agreedToDownload = (storage = browserStorage()) => { try { return storage?.getItem(CONSENT_KEY) === '1'; } catch { return false; } };
export const rememberAgreement = (storage = browserStorage()) => { try { storage?.setItem(CONSENT_KEY, '1'); return true; } catch { return false; } };

const baseUrl = () => String((typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/');
export const modelUrl = () => `${baseUrl().replace(/\/?$/, '/')}${RNNOISE.file}`;

/** Can this browser run the model at all? (WebAssembly; the live option also needs AudioWorklet, checked there.) */
export const canRunLocally = (g = globalThis) => typeof g.WebAssembly?.instantiate === 'function';

/** Is the model file already stored on this device? */
export async function isCached({ cacheStorage = globalThis.caches } = {}) {
  try { return !!(cacheStorage && await (await cacheStorage.open(CACHE_NAME)).match(modelUrl())); } catch { return false; }
}

/** Remove the stored model and the remembered agreement. */
export async function clearModel({ cacheStorage = globalThis.caches, storage = browserStorage() } = {}) {
  let removed = false;
  try { if (cacheStorage) removed = await cacheStorage.delete(CACHE_NAME); } catch { /* ignore */ }
  try { storage?.removeItem(CONSENT_KEY); } catch { /* ignore */ }
  return { removed };
}

/**
 * The model file's bytes: from this device when stored, else downloaded once and stored.
 * Throws when the user has not agreed to the download (pass `agreed: true` after asking) or the download fails.
 */
export async function loadModelBytes({ agreed = agreedToDownload(), cacheStorage = globalThis.caches, fetchFn = globalThis.fetch?.bind(globalThis), signal } = {}) {
  const url = modelUrl();
  let cache;
  try { cache = cacheStorage ? await cacheStorage.open(CACHE_NAME) : null; } catch { cache = null; }
  const hit = cache ? await cache.match(url).catch(() => null) : null;
  if (hit) return hit.arrayBuffer();
  if (!agreed) throw new Error('The noise model has not been downloaded yet. It is about 149 KB, so it asks first.');
  if (!fetchFn) throw new Error('This browser cannot download the noise model.');
  const res = await fetchFn(url, { signal });
  if (!res?.ok) throw new Error('The noise model could not be downloaded.');
  const copy = res.clone();
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength < 1000 || bytes.byteLength > 5e6) throw new Error('The noise model file looked wrong, so it was not used.');
  try { await cache?.put(url, copy); } catch { /* storage full or blocked: works this time, downloads next time */ }
  return bytes;
}

/** A ready engine, or throws (no WebAssembly, not agreed, offline, bad file). */
export async function createEngine(opts = {}) {
  if (!canRunLocally()) throw new Error('This browser cannot run the noise remover.');
  return RnnoiseEngine.create(await loadModelBytes(opts));
}

/** Clean mono 48 kHz samples. */
export async function cleanSamples(samples, { amount = 0.8, engine = null, onProgress, ...opts } = {}) {
  const e = engine || await createEngine(opts);
  try { return denoiseSamples(samples, e, { amount, onProgress }); } finally { if (!engine) e.destroy(); }
}

/** Decode any audio/video blob to mono 48 kHz samples with the browser's own decoder (first `maxSeconds` only when given). */
export async function decodeMono48k(blob, { maxSeconds = Infinity, Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext } = {}) {
  if (!Ctx) throw new Error('This browser cannot read the sound of this video.');
  const ctx = new Ctx(1, 1, RATE); // decodeAudioData resamples to the context's rate
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  const n = Math.min(buf.length, Number.isFinite(maxSeconds) ? Math.round(maxSeconds * RATE) : buf.length);
  const out = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c += 1) { const d = buf.getChannelData(c); for (let i = 0; i < n; i += 1) out[i] += d[i] / buf.numberOfChannels; }
  return out;
}

/**
 * Before/after listen: the first seconds of the video's sound, as it is and cleaned.
 * @returns {Promise<{ before: Blob, after: Blob, seconds: number }>} two WAV blobs
 */
export async function previewClean(blob, { amount = 0.8, seconds = PREVIEW_SECONDS, decode = decodeMono48k, ...opts } = {}) {
  const dry = await decode(blob, { maxSeconds: seconds });
  if (!dry.length) throw new Error('There is no sound to clean in this video.');
  const wet = await cleanSamples(dry, { amount, ...opts });
  return { before: encodeWav(dry, RATE), after: encodeWav(wet, RATE), seconds: dry.length / RATE };
}

/** Plain 16-bit mono PCM WAV bytes -> Float32 samples (what FFmpeg writes with `-ac 1 -c:a pcm_s16le`). Finds the data chunk. */
export function parseWav16(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 12;
  while (p + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
    const size = v.getUint32(p + 4, true);
    if (id === 'data') {
      const end = Math.min(bytes.length, p + 8 + size);
      const n = (end - p - 8) >> 1; const out = new Float32Array(n);
      for (let i = 0; i < n; i += 1) out[i] = v.getInt16(p + 8 + i * 2, true) / 32768;
      return out;
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('The extracted sound could not be read.');
}
