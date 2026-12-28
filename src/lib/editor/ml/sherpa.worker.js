/* global importScripts, createVad, OfflineRecognizer */
/**
 * Free speech detection and transcription on the user's device with sherpa-onnx (Apache-2.0, WebAssembly, single thread:
 * no COOP/COEP needed). Classic worker on purpose: the runtime is an Emscripten script loaded with importScripts from
 * public/vendor/sherpa. The text and audio stay on the device; models are fetched only after the caller has asked the user.
 *
 * in:  { id, task: 'vad',   input: { base, samples: Float32Array (16 kHz mono), minSilence?, minSpeech?, threshold? } }
 *      { id, task: 'asr',   input: { base, samples, model: { id, files: [{ url, name }], config }, language? } }
 *      { id, task: 'stored' } | { id, task: 'remove', input: { files: [{ url }] } }
 * out: { id, type: 'progress', stage, progress } | { id, type: 'done', result } | { id, type: 'error', message }
 */
const CACHE = 'remix-sherpa-models';
const RATE = 16000;
let booting = null;
let recognizer = null;
let recognizerId = '';

function boot(base) {
  if (booting) return booting;
  booting = new Promise((resolve, reject) => {
    self.Module = {
      locateFile: (p) => `${base}${p}`,
      print: () => {}, // never log: transcripts can be personal
      printErr: () => {},
      onRuntimeInitialized: () => resolve(self.Module),
      onAbort: (what) => reject(new Error(`The speech engine stopped (${String(what).slice(0, 80)}).`)),
    };
    try { importScripts(`${base}sherpa-onnx-wasm-main-vad-asr.js`, `${base}sherpa-onnx-asr.js`, `${base}sherpa-onnx-vad.js`); } catch (e) { reject(e); }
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
    if (!res.ok) throw new Error(`Model download failed (${res.status}).`);
  }
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.clone().body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; onBytes(got, total);
  }
  if (!fromCache) await cache.put(url, res);
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

async function loadRecognizer(M, model, language, post) {
  const key = `${model.id}:${language || 'auto'}`;
  if (recognizer && recognizerId === key) return recognizer;
  if (recognizer) { recognizer.free(); recognizer = null; recognizerId = ''; }
  const names = [];
  let done = 0;
  for (const f of model.files) {
    const bytes = await fetchCached(f.url, (got, total) => post({ type: 'progress', stage: 'download', model: model.id, progress: Math.min(1, (done + got) / (model.totalBytes || (done + total) || 1)) }));
    M.FS_createDataFile('/', f.name, bytes, true, true);
    names.push(f.name); done += bytes.length;
  }
  const config = JSON.parse(JSON.stringify(model.config));
  if (language) for (const k of ['whisper', 'senseVoice']) if (config.modelConfig[k]) config.modelConfig[k].language = String(language).slice(0, 8);
  try { recognizer = new OfflineRecognizer(config, M); } finally {
    for (const n of names) { try { M.FS_unlink(`/${n}`); } catch { /* already gone */ } } // the engine keeps its own copy; free the file copy
  }
  recognizerId = key;
  return recognizer;
}

function runVad(M, samples, o = {}) {
  const vad = createVad(M, {
    sileroVad: { model: './silero_vad.onnx', threshold: o.threshold ?? 0.5, minSilenceDuration: o.minSilence ?? 0.5, minSpeechDuration: o.minSpeech ?? 0.25, maxSpeechDuration: o.maxSpeech ?? 20, windowSize: 512 },
    tenVad: { model: '', threshold: 0.5, minSilenceDuration: 0.5, minSpeechDuration: 0.25, maxSpeechDuration: 20, windowSize: 256 },
    sampleRate: RATE, numThreads: 1, provider: 'cpu', debug: 0, bufferSizeInSeconds: 30,
  });
  const segs = [];
  const drain = () => { while (!vad.isEmpty()) { const s = vad.front(); vad.pop(); segs.push({ start: s.start / RATE, end: (s.start + s.samples.length) / RATE, samples: s.samples }); } };
  try {
    const step = 512; // one VAD window per call: the engine's segment start times are only exact when fed window by window
    for (let i = 0; i < samples.length; i += step) { vad.acceptWaveform(samples.subarray(i, Math.min(samples.length, i + step))); drain(); }
    vad.flush(); drain();
  } finally { vad.free(); }
  return segs;
}

const round = (x) => Math.round(x * 1000) / 1000;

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
    if (task !== 'vad' && task !== 'asr') throw new Error(`Unknown task: ${task}`);
    const M = await boot(input.base);
    const t0 = performance.now();
    if (task === 'vad') {
      const segs = runVad(M, input.samples, input);
      post({ type: 'done', result: { segments: segs.map(({ start, end }) => ({ start: round(start), end: round(end) })), ms: Math.round(performance.now() - t0) } });
      return;
    }
    const rec = await loadRecognizer(M, input.model, input.language, post);
    post({ type: 'progress', stage: 'transcribe', progress: 0 });
    const segs = input.noVad ? [{ start: 0, end: input.samples.length / RATE, samples: input.samples }] : runVad(M, input.samples, input);
    const out = [];
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const stream = rec.createStream();
      stream.acceptWaveform(RATE, s.samples);
      rec.decode(stream);
      const r = rec.getResult(stream);
      stream.free();
      const text = String(r.text || '').trim();
      if (text) {
        const seg = { start: round(s.start), end: round(s.end), text };
        if (r.lang) seg.lang = String(r.lang).replace(/[<|>]/g, '');
        if (Array.isArray(r.tokens) && Array.isArray(r.timestamps) && r.tokens.length === r.timestamps.length && r.tokens.length) {
          seg.tokens = r.tokens.map((t, k) => ({ t, at: round(s.start + r.timestamps[k]) }));
        }
        out.push(seg);
      }
      post({ type: 'progress', stage: 'transcribe', progress: (i + 1) / segs.length });
    }
    post({ type: 'done', result: { segments: out, ms: Math.round(performance.now() - t0) } });
  } catch (err) {
    post({ type: 'error', message: err?.message || 'The speech engine failed' });
  }
});
