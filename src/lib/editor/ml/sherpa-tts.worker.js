/* global importScripts, createOfflineTts */
/**
 * Free voices on the user's device with sherpa-onnx text-to-speech (Apache-2.0, WebAssembly, single thread: no COOP/COEP needed).
 * Classic worker on purpose: the runtime is an Emscripten script loaded with importScripts from public/vendor/sherpa-tts. The text
 * stays on the device; model files are fetched only after the caller has asked the person (sherpaTtsSpeech.js), then kept in the
 * browser's Cache Storage.
 *
 * in:  { id, task: 'speak', input: { base, model: { id }, profile: { id }, files: [{ url, name, size }], config, sid, text, speed } }
 *      { id, task: 'stored' } | { id, task: 'remove', input: { files: [{ url }] } }
 * out: { id, type: 'progress', stage, progress } | { id, type: 'done', result: { wav: Blob, sampleRate, seconds, ms } } | { id, type: 'error', message }
 */
const CACHE = 'remix-sherpa-tts-models';
const BIG = 8 * 1024 * 1024; // files at least this big are dropped from the engine's file system once the engine has read them
let booting = null;
let tts = null;
let ttsKey = '';
let engineStarted = false;
let mounted = [];

function boot(base) {
  if (booting) return booting;
  booting = new Promise((resolve, reject) => {
    self.Module = {
      locateFile: (p) => `${base}${p}`,
      print: () => {}, // never log: the text can be personal
      printErr: () => {},
      onRuntimeInitialized: () => resolve(self.Module),
      onAbort: (what) => reject(new Error(`The voice engine stopped (${String(what).slice(0, 80)}).`)),
    };
    try { importScripts(`${base}sherpa-onnx-wasm-main-tts.js`, `${base}sherpa-onnx-tts.js`); } catch (e) { reject(e); }
  });
  booting.catch(() => { booting = null; });
  return booting;
}

/** Download (or read from the browser cache) one model file as bytes, reporting progress. */
async function fetchCached(url, onBytes) {
  const cache = await caches.open(CACHE);
  let res = await cache.match(url);
  const fromCache = !!res;
  if (!res) {
    res = await fetch(url);
    if (!res.ok) throw new Error(`Voice download failed (${res.status}).`);
  }
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  // Keep memory low: write straight into one buffer when the size is known (no chunk list plus a second copy).
  let out = total ? new Uint8Array(total) : new Uint8Array(1 << 20);
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > out.length) { const bigger = new Uint8Array(Math.max(out.length * 2, got + value.length)); bigger.set(out.subarray(0, got)); out = bigger; }
    out.set(value, got); got += value.length; onBytes(got, total);
  }
  if (out.length !== got) out = out.slice(0, got);
  // A download that ended early is refused before it is stored, so a cut connection can never leave a damaged model in the cache.
  if (!fromCache && total && got !== total && !/\.(json|txt)$/.test(url)) throw new Error(`Voice download incomplete (${got} of ${total} bytes). Try again.`);
  if (!fromCache) { try { await cache.put(url, new Response(out, { headers: { 'content-length': String(got) } })); } catch { /* cache full: still usable this session */ } }
  return out;
}

function mkdirs(M, dir) {
  let cur = '';
  for (const part of dir.split('/').filter(Boolean)) {
    try { M.FS_createPath(cur || '/', part, true, true); } catch { /* exists */ }
    cur += `/${part}`;
  }
}

function unmountAll(M) {
  for (const p of mounted) { try { M.FS_unlink(p); } catch { /* already gone */ } }
  mounted = [];
}

async function loadEngine(M, input, post) {
  const key = `${input.model.id}:${input.profile.id}`;
  if (tts && ttsKey === key) return tts;
  // The WebAssembly engine initialises its espeak-ng phonemiser once per start, so a second language needs a fresh worker: the caller
  // (sherpaTtsSpeech.js) restarts this worker when the engine changes; this guard keeps a missed restart from producing wrong speech.
  if (tts || engineStarted) throw new Error('This voice engine speaks one language per start. Please try again.');
  engineStarted = true;
  unmountAll(M);
  const totalBytes = input.files.reduce((a, f) => a + (f.size || 0), 0) || 1;
  let done = 0;
  const big = [];
  for (const f of input.files) {
    const bytes = await fetchCached(f.url, (got) => post({ type: 'progress', stage: 'download', model: input.model.id, progress: Math.min(1, (done + got) / totalBytes) }));
    const path = `/m/${f.name}`;
    const slash = path.lastIndexOf('/');
    mkdirs(M, path.slice(0, slash));
    M.FS_createDataFile(path.slice(0, slash), path.slice(slash + 1), bytes, true, false, true);
    mounted.push(path);
    if (bytes.length >= BIG) big.push(path);
    done += bytes.length;
  }
  post({ type: 'progress', stage: 'load', model: input.model.id, progress: 0 });
  const created = createOfflineTts(M, input.config);
  // the engine keeps its own copy of the big model files; free the file-system copy (about 140 MB for Kokoro)
  for (const p of big) { try { M.FS_unlink(p); } catch { /* already gone */ } }
  tts = created; ttsKey = key;
  return tts;
}

function wavBlob(samples, rate) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); str(36, 'data'); dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), true);
  return new Blob([buf], { type: 'audio/wav' });
}

// An exception thrown by the WebAssembly engine is a number (a pointer), not an Error: say it in words.
const messageOf = (err) => (err && err.message) || (typeof err === 'number' ? 'The voice engine could not speak this text (try shorter text without unusual symbols).' : 'The voice engine failed.');

self.addEventListener('message', async ({ data }) => {
  const { id, task, input } = data || {};
  const post = (m) => self.postMessage({ id, ...m });
  try {
    if (task === 'stored') {
      const c = await caches.open(CACHE);
      post({ type: 'done', result: (await c.keys()).map((r) => r.url) });
      return;
    }
    if (task === 'remove') {
      const c = await caches.open(CACHE);
      for (const f of input.files) await c.delete(f.url);
      post({ type: 'done', result: true });
      return;
    }
    if (task !== 'speak') throw new Error(`Unknown task: ${task}`);
    const M = await boot(input.base);
    const t0 = performance.now();
    const engine = await loadEngine(M, input, post);
    post({ type: 'progress', stage: 'speak', progress: 0 });
    const audio = engine.generateWithConfig(String(input.text || ''), { sid: input.sid || 0, speed: input.speed || 1, silenceScale: 0.2 });
    if (!audio.samples.length) throw new Error('The voice returned no audio. Try different text or another voice.');
    post({ type: 'done', result: { wav: wavBlob(audio.samples, audio.sampleRate), sampleRate: audio.sampleRate, seconds: audio.samples.length / audio.sampleRate, ms: Math.round(performance.now() - t0) } });
  } catch (err) {
    post({ type: 'error', message: messageOf(err) });
  }
});
