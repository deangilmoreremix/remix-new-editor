/**
 * Free text-to-speech on the user's device with Piper voices (MIT) through @diffusionstudio/vits-web, in its own worker.
 * 124 voices in 34 languages; each voice is a one-time download (about 15-110 MB) kept in the browser's private file system.
 * The espeak phonemiser runtime (piper_phonemize.wasm/.data, @diffusionstudio/piper-wasm 1.0.0, the version vits-web pins) is the app's own copy under
 * vendor/piper/runtime (see NOTICE.md there); onnxruntime-web is the app's own copy too. No runtime file is requested from a CDN unless the app's own copy cannot be fetched.
 *
 * in:  { id, task: 'speak', input: { text, voice, speed } } | { id, task: 'stored' } | { id, task: 'remove', input: { voice } }
 * out: { id, type: 'progress', progress } | { id, type: 'done', result } | { id, type: 'error', message }
 */
import ortMjs from '../../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url';
import ortWasm from '../../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import phonemizeWasm from './vendor/piper/runtime/piper_phonemize.wasm?url';
import phonemizeData from './vendor/piper/runtime/piper_phonemize.data?url';
import * as tts from './vendor/piper/vits-web.js';
import { withStallTimeout } from './stallWatchdog.js';

// A voice download or synthesis that stays silent this long is reported as an error (progress resets the clock), so a hung model load never leaves the caller waiting forever.
const STALL_MS = 180_000;

// the app's own onnxruntime-web files (the vendored runtime would otherwise fetch another version from a CDN)
globalThis.__ortPaths = { mjs: new URL(ortMjs, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href };
// the phonemiser's own files (same origin as the app, so no CORS, no third-party challenge page; the browser's HTTP cache and OPFS keep them)
globalThis.__piperRuntime = { wasm: new URL(phonemizeWasm, self.location.href).href, data: new URL(phonemizeData, self.location.href).href };

self.addEventListener('message', async ({ data }) => {
  const { id, task, input } = data || {};
  try {
    if (task === 'stored') { self.postMessage({ id, type: 'done', result: await tts.stored() }); return; }
    if (task === 'remove') { await tts.remove(input.voice); self.postMessage({ id, type: 'done', result: true }); return; }
    if (task !== 'speak') throw new Error(`Unknown task: ${task}`);
    const wav = await withStallTimeout((touch) => tts.predict({ text: String(input.text || ''), voiceId: input.voice, speed: Number(input.speed) || 1 }, (p) => {
      touch();
      if (p?.total) self.postMessage({ id, type: 'progress', stage: 'download', model: input.voice, progress: Math.min(1, p.loaded / p.total) });
    }), { ms: STALL_MS, message: 'Piper stopped responding (no progress for 3 minutes). Check your connection and try again; a downloaded voice is kept.' });
    self.postMessage({ id, type: 'done', result: { wav } });
  } catch (err) {
    self.postMessage({ id, type: 'error', message: err?.message || 'Piper failed' });
  }
});
