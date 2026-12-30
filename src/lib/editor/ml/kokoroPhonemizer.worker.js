/**
 * Text -> Kokoro phonemes for the non-English Kokoro voices, in its own worker (plain JS: the dev server does not strip types in workers).
 * Uses eSpeak NG compiled to WebAssembly (@echogarden/espeak-ng-emscripten, GPL-3.0). That package, with its 24 MB language data, is imported only
 * from here and only after the person agreed to the download (kokoroPhonemizer.js asks first): it is its own lazy chunk (vendor-espeak) so it can be replaced.
 *
 * The phoneme clean-up follows misaki's EspeakG2P (the text front end Kokoro was trained with): eSpeak IPA, affricates tied, and the few
 * symbols Kokoro's vocabulary does not have mapped to ones it does.
 *
 * in:  { id, task: 'load' } | { id, task: 'phonemize', input: { text, voice } } | { id, task: 'stored' }
 * out: { id, type: 'progress', progress } | { id, type: 'done', result } | { id, type: 'error', message }
 */
import { phonemizeClauses } from '../agent/kokoroPhonemes.js';
import dataUrl from '@echogarden/espeak-ng-emscripten/espeak-ng.data?url';
import { withStallTimeout } from './stallWatchdog.js';

// The 24 MB language data: if no bytes arrive for this long the download is aborted and reported (a partial file is never cached).
const STALL_MS = 60_000;

const CACHE = 'kokoro-espeak-v1';
let loading = null;

async function fetchData(id) {
  const url = new URL(dataUrl, self.location.href).href;
  const cache = await caches.open(CACHE).catch(() => null);
  const hit = cache && await cache.match(url);
  if (hit) return hit.arrayBuffer();
  const ctl = new AbortController();
  const buf = await withStallTimeout(async (touch) => {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`The phonemizer download failed (HTTP ${res.status}).`);
    const total = Number(res.headers.get('content-length')) || 24014553;
    const reader = res.body.getReader(); const parts = []; let got = 0;
    for (;;) {
      touch();
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      self.postMessage({ id, type: 'progress', stage: 'download', model: 'espeak-ng', progress: Math.min(1, got / total) });
    }
    const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    return all;
  }, { ms: STALL_MS, message: 'The phonemizer download stalled (no data for 60 seconds). Check your connection and try again.', onStall: () => ctl.abort() });
  if (cache) await cache.put(url, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return buf.buffer;
}

function load(id) {
  loading ??= (async () => {
    const data = await fetchData(id);
    const { default: Module } = await import('@echogarden/espeak-ng-emscripten/espeak-ng.js');
    const mod = await Module({ getPreloadedPackage: () => data });
    return { mod, worker: new mod.eSpeakNGWorker() };
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

self.onmessage = async ({ data }) => {
  const { id, task, input = {} } = data || {};
  if (!id) return;
  try {
    if (task === 'stored') {
      const c = await caches.open(CACHE).catch(() => null);
      self.postMessage({ id, type: 'done', result: { stored: !!c && !!(await c.keys()).length } });
      return;
    }
    const { mod, worker } = await load(id);
    if (task === 'load') { self.postMessage({ id, type: 'done', result: { ready: true } }); return; }
    if (task !== 'phonemize') throw new Error(`Unknown task: ${task}`);
    const text = String(input.text || '').trim();
    if (!text) throw new Error('Nothing to say');
    // set_voice returns non-zero for a voice this build does not have, and then keeps the previous voice: that must never be spoken as if it were the right language
    const code = worker.set_voice(input.voice);
    if (code !== 0) throw new Error(`The phonemizer has no "${input.voice}" voice, so the line was not spoken.`);
    const file = 'ipa.txt';
    const phonemes = phonemizeClauses(text, (piece) => {
      worker.synth_ipa_(piece, file);
      const ipa = mod.FS.readFile(file, { encoding: 'utf8' });
      mod.FS.unlink(file);
      return ipa;
    });
    self.postMessage({ id, type: 'done', result: { phonemes } });
  } catch (err) {
    self.postMessage({ id, type: 'error', message: String(err?.message || err) });
  }
};
