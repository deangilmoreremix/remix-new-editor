// [remix] Port I2: the browser side of the audio model manager: capability check, Cache Storage inspection / deletion, storage quota and
// the real pipelines (kokoro-js for speech, @huggingface/transformers MusicGen for music). Everything is imported lazily so the app
// bundle does not pay for it until the user opens the feature. Weights are fetched from huggingface.co by the library, never bundled.
import { AudioModelManager, ManagerError, type GenerateRequest, type ModelRuntime, type RawAudio } from './audio-manager';
import { AUDIO_MODELS, type AudioModel } from './models-audio';
import { chunkText, concatSamples } from './wav';
// @ts-ignore -- untyped JS module (plain data)
import { kokoroLanguageOf } from '../../../lib/editor/agent/localVoices.js';

const CACHE_NAME = 'transformers-cache'; // transformers.js default env.cacheKey

let gpuProbe: Promise<boolean> | null = null;
// [remix] Fix Q: once a WebGPU model load has failed in this tab, onnxruntime-web cannot create a WASM session in the same page any more (the retry threw the
// same raw number), so remember it for the tab (sessionStorage): after a reload the capability check reports no WebGPU and the model loads on WASM.
const GPU_FAILED_KEY = 'cinegen.localai.webgpu-failed';
const gpuFailedBefore = () => { try { return sessionStorage.getItem(GPU_FAILED_KEY) === '1'; } catch { return false; } };
export function markWebgpuFailed(): void { try { sessionStorage.setItem(GPU_FAILED_KEY, '1'); } catch { /* not remembered */ } }
/** A readable message for a failed model load: the runtime can throw a bare number (an emscripten exception pointer) that used to be shown as the error. */
export function describeLoadFailure(e: unknown, device: 'webgpu' | 'wasm'): Error {
  if (e instanceof Error) return e;
  const code = typeof e === 'number' || typeof e === 'string' ? String(e) : 'unknown';
  return new Error(device === 'webgpu'
    ? `The WebGPU runtime could not start on this device (internal code ${code}). Reload the page and download or load the model again: it will then run on WASM (CPU).`
    : `The WASM runtime could not start (internal code ${code}). Reload the page and try again.`);
}
/** `navigator.gpu` can exist with no usable adapter (headless Chromium, blocklisted GPUs): ask for an adapter once. */
function hasGpuAdapter(): Promise<boolean> {
  gpuProbe ??= (async () => {
    if (gpuFailedBefore()) return false;
    try {
      const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<{ requestDevice?: () => Promise<{ destroy?: () => void }> } | null> } }).gpu;
      const adapter = gpu ? await gpu.requestAdapter() : null;
      if (!adapter) return false;
      // an adapter is not enough: when requestDevice() fails the runtime cannot start any session in this page (see GPU_FAILED_KEY), so prove a device exists first
      const dev = await adapter.requestDevice?.();
      try { dev?.destroy?.(); } catch { /* probe device only */ }
      return true;
    } catch { return false; }
  })();
  return gpuProbe;
}
export async function detectCapability(): Promise<{ webgpu: boolean; wasm: boolean }> {
  return { webgpu: typeof navigator !== 'undefined' && (await hasGpuAdapter()), wasm: typeof WebAssembly !== 'undefined' };
}

async function cacheKeys(): Promise<{ cache: Cache; keys: readonly Request[] } | null> {
  try {
    if (!globalThis.caches || !(await caches.has(CACHE_NAME))) return null;
    const cache = await caches.open(CACHE_NAME);
    return { cache, keys: await cache.keys() };
  } catch { return null; }
}

export async function isModelCached(m: AudioModel): Promise<boolean> {
  const c = await cacheKeys();
  return !!c && c.keys.some((r) => r.url.toLowerCase().includes(m.loader.cacheFragments[0]));
}

export async function deleteModelCache(m: AudioModel): Promise<void> {
  const c = await cacheKeys();
  if (!c) return;
  for (const r of c.keys) if (m.loader.cacheFragments.some((f) => r.url.toLowerCase().includes(f))) await c.cache.delete(r);
  // also the repo's small shared files (tokenizer, config, voices) — unless another installed model of the same repo still needs them
  const repo = m.loader.repo?.toLowerCase();
  if (!repo) return;
  const left = await c.cache.keys();
  const needed = AUDIO_MODELS.some((o) => o.id !== m.id && o.loader.repo?.toLowerCase() === repo && left.some((r) => o.loader.cacheFragments.some((f) => r.url.toLowerCase().includes(f))));
  if (needed) return;
  for (const r of left) if (r.url.toLowerCase().includes(`/${repo}/`)) await c.cache.delete(r);
}

export async function storageQuota(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e && e.quota ? { usage: e.usage ?? 0, quota: e.quota } : null;
  } catch { return null; }
}

type Progress = { status?: string; file?: string; loaded?: number; total?: number };
/** Sum of bytes loaded over the known download size: files arrive one after another so a per-file ratio would jump around. */
function progressTracker(m: AudioModel, emit: (message: string, fraction: number) => void) {
  const files = new Map<string, number>();
  return (p: Progress) => {
    if (p.status !== 'progress' || !p.file || typeof p.loaded !== 'number') return;
    files.set(p.file, p.loaded);
    const got = [...files.values()].reduce((a, b) => a + b, 0);
    const f = Math.min(0.99, got / (m.sizeMB * 1e6));
    emit(`Downloading ${m.name} ${Math.round(f * 100)}% (${Math.round(got / 1e6)} of ${m.sizeMB} MB)`, f);
  };
}

/**
 * Make the library's Hugging Face downloads abortable: while a load runs, requests to huggingface.co carry its signal, so Cancel stops the
 * transfer instead of letting it finish in the background. Done on the global fetch because kokoro-js bundles its own copy of
 * transformers.js (a different `env` than the app's) and both fetch through the global. One permanent wrapper + loads run one at a time,
 * so overlapping loads cannot leave a stale (aborted) signal installed.
 */
let activeSignal: AbortSignal | null = null;
let fetchPatched = false;
// kokoro-js leaves an internal promise rejected ("Could not locate file ...") when its download is aborted, and it can surface long after the cancel.
// One permanent, narrow filter: only that error, and only within a minute of a cancelled load.
const underlying: Promise<unknown>[] = [];
let lastAbortAt = 0; let filterInstalled = false;
function installStrayRejectionFilter() {
  if (filterInstalled || typeof globalThis.addEventListener !== 'function') return; filterInstalled = true;
  globalThis.addEventListener('unhandledrejection', ((ev: PromiseRejectionEvent) => {
    const r = ev.reason as { message?: string } | undefined;
    if (Date.now() - lastAbortAt < 60_000 && /Could not locate file/.test(String(r?.message ?? r))) ev.preventDefault();
  }) as EventListener);
}
let loadChain: Promise<unknown> = Promise.resolve();
function patchFetchOnce() {
  if (fetchPatched) return; fetchPatched = true;
  const orig = globalThis.fetch.bind(globalThis);
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return activeSignal && /^https:\/\/([\w-]+\.)?huggingface\.co\//.test(url) ? orig(input, { ...init, signal: activeSignal }) : orig(input, init);
  }) as typeof fetch;
}
function withAbortableFetch<T>(signal: AbortSignal, fn: () => Promise<T>): Promise<T> {
  const run = loadChain.then(async () => {
    if (signal.aborted) throw aborted();
    patchFetchOnce(); activeSignal = signal;
    signal.addEventListener('abort', () => { lastAbortAt = Date.now(); }, { once: true });
    installStrayRejectionFilter();
    try { return await fn(); } finally {
      // a cancelled load returns early (withAbort) while the library keeps running: keep the abort signal on its fetches until it has stopped, or its next file
      // downloads unabortably in the background and fails later with a stray rejection
      const rest = underlying.splice(0);
      if (signal.aborted && rest.length) await Promise.race([Promise.allSettled(rest), new Promise((r) => setTimeout(r, 10_000))]);
      activeSignal = null;
    }
  });
  loadChain = run.catch(() => undefined);
  return run;
}
/**
 * Where the ONNX runtime's wasm comes from, and where it runs. By default Transformers.js loads the runtime from cdn.jsdelivr.net and runs the
 * model on the page's own thread, which froze the page for up to 10 s while the voice model loaded and for the whole of each sentence. Here the
 * runtime files are the ones bundled with the studio (the same copy kokoro.worker.js uses: kokoro-js's nested Transformers.js 3.x runtime, which must be paired with `kokoro-js`'s own `env`, never the app's 4.x one) and
 * `proxy` runs the session in a worker, so the page keeps responding. A browser that cannot start the proxy worker keeps the old behaviour.
 */
export async function configureOnnxRuntime(t: { env: { backends?: { onnx?: { wasm?: Record<string, unknown> } } } }): Promise<void> {
  const wasm = t.env.backends?.onnx?.wasm;
  if (!wasm) return;
  try {
    const [mjs, bin] = await Promise.all([
      import('../../../../node_modules/kokoro-js/node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url'),
      import('../../../../node_modules/kokoro-js/node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url'),
    ]);
    const abs = (u: string) => new URL(u, globalThis.location?.href ?? 'http://localhost/').href;
    wasm.wasmPaths = { mjs: abs((mjs as { default: string }).default), wasm: abs((bin as { default: string }).default) };
  } catch { /* bundled files not available (tests, other hosts): the library's default CDN location is used */ }
  // the model manager key remix.models.ortProxy = 0 turns the worker off
  let proxyOn = true; try { proxyOn = localStorage.getItem('remix.models.ortProxy') !== '0'; } catch { /* storage blocked */ }
  if (typeof Worker !== 'undefined') wasm.proxy = proxyOn;
}
async function transformers() {
  const t = await import('@huggingface/transformers');
  t.env.useBrowserCache = true;
  t.env.allowLocalModels = false;
  return t;
}

const aborted = () => new ManagerError('cancelled', 'Cancelled.');
const withAbort = <T,>(p: Promise<T>, signal: AbortSignal): Promise<T> => {
  underlying.push(p.catch(() => undefined));
  return new Promise<T>((res, rej) => { if (signal.aborted) { rej(aborted()); return; } const on = () => rej(aborted()); signal.addEventListener('abort', on, { once: true }); p.then(res, rej).finally(() => signal.removeEventListener('abort', on)); });
};

type KokoroAudio = { audio: Float32Array; sampling_rate: number };
type KokoroLike = {
  generate(text: string, o: { voice: string; speed: number }): Promise<KokoroAudio>;
  tokenizer?: (text: string, o: { truncation: boolean }) => { input_ids: unknown } | Promise<{ input_ids: unknown }>;
  generate_from_ids?(ids: unknown, o: { voice: string; speed: number }): Promise<KokoroAudio>;
};

/**
 * Kokoro in its own worker. The ONNX runtime's WebAssembly memory never shrinks while its thread lives (and its proxy worker could not be ended
 * without breaking the next load), so releasing the voice here ENDS the worker: the browser then gives all of it back. The object looks like
 * kokoro-js's KokoroTTS for kokoroRuntime; phonemes are tokenised inside the worker.
 */
function kokoroInWorker(repo: string, dtype: string, device: string, track: (e: unknown) => void, signal: AbortSignal): Promise<KokoroLike & { model: { dispose: () => Promise<void> } }> {
  const worker = new Worker(new URL('../../../lib/editor/ml/kokoroSession.worker.js', import.meta.url), { type: 'module' });
  let seq = 0; const pending = new Map<number, { ok: (v: never) => void; fail: (e: unknown) => void; on?: (e: unknown) => void }>();
  const end = (why: unknown) => { worker.terminate(); for (const p of pending.values()) p.fail(why); pending.clear(); };
  worker.onmessage = ({ data }: MessageEvent) => {
    const p = pending.get(data.id); if (!p) return;
    if (data.type === 'progress') { p.on?.(data.event); return; }
    pending.delete(data.id);
    if (data.type === 'done') p.ok(data.result); else p.fail(data.bare ? data.message : new Error(data.message));
  };
  worker.onerror = (e) => end(new Error(e.message || 'The voice worker stopped.'));
  const call = <T,>(msg: Record<string, unknown>, on?: (e: unknown) => void) => new Promise<T>((ok, fail) => { const id = ++seq; pending.set(id, { ok: ok as never, fail, on }); worker.postMessage({ id, ...msg }); });
  const onAbort = () => end(aborted());
  if (signal.aborted) { end(aborted()); return Promise.reject(aborted()); }
  signal.addEventListener('abort', onAbort, { once: true });
  const spoken = (r: { audio: Float32Array; sampling_rate: number }) => r;
  return call({ op: 'load', repo, dtype, device }, track).then(() => { signal.removeEventListener('abort', onAbort); return {
    generate: (text: string, o: { voice: string; speed: number }) => call<KokoroAudio>({ op: 'generate', text, voice: o.voice, speed: o.speed }).then(spoken),
    // the phonemes travel instead of the token ids (a tensor cannot cross threads); generate_from_ids tokenises them in the worker
    tokenizer: (phonemes: string) => ({ input_ids: phonemes }),
    generate_from_ids: (phonemes: unknown, o: { voice: string; speed: number }) => call<KokoroAudio>({ op: 'generateFromPhonemes', phonemes, voice: o.voice, speed: o.speed }).then(spoken),
    model: { dispose: async () => { end(new Error('The voice was released.')); } },
  }; }, (e) => { signal.removeEventListener('abort', onAbort); worker.terminate(); throw e; });
}
const kokoroWorkerOn = () => { try { return typeof Worker !== 'undefined' && localStorage.getItem('remix.models.kokoroWorker') !== '0'; } catch { return typeof Worker !== 'undefined'; } };
export function kokoroRuntime(tts: KokoroLike & { model?: { dispose?: () => Promise<void> } }): ModelRuntime {
  return {
    async generate(req: GenerateRequest, io): Promise<RawAudio> {
      if (req.kind !== 'tts') throw new ManagerError('failed', 'Kokoro makes speech only.');
      const parts = chunkText(req.text); const out: Float32Array[] = []; let sr = 24000;
      if (!parts.length) throw new ManagerError('failed', 'Type the narration text first.');
      for (const [i, part] of parts.entries()) {
        if (io.signal.aborted) throw aborted();
        io.onProgress(`Speaking part ${i + 1} of ${parts.length}…`, i / parts.length);
        let a: KokoroAudio;
        if (kokoroLanguageOf(req.voice) === 'en') a = await tts.generate(part, { voice: req.voice, speed: req.speed });
        else if (!/^[jz][fm]_/.test(req.voice)) {
          // es / fr / hi / it / pt voice: kokoro-js only knows English text, so the eSpeak NG phonemizer (lazy chunk, asked before its download) makes the phonemes and the model runs from them
          if (!tts.tokenizer || !tts.generate_from_ids) throw new ManagerError('failed', 'This Kokoro build cannot speak from phonemes.');
          const { phonemize } = await import('../../../lib/editor/agent/kokoroPhonemizer.js');
          const ph = await phonemize(part, req.voice, { signal: io.signal });
          a = await tts.generate_from_ids((await tts.tokenizer(ph, { truncation: true })).input_ids, { voice: req.voice, speed: req.speed });
        } else {
          // Japanese / Mandarin voice: the JavaScript front end (lazy worker + dictionary, asked before its download) makes the phonemes
          if (!tts.tokenizer || !tts.generate_from_ids) throw new ManagerError('failed', 'This Kokoro build cannot speak from phonemes.');
          const { phonemizeJaZh } = await import('../../../lib/editor/agent/kokoroJaZh.js');
          const pieces: Float32Array[] = []; let rate = 24000;
          for (const ph of await phonemizeJaZh(part, req.voice, { signal: io.signal })) {
            if (io.signal.aborted) throw aborted();
            const r = await tts.generate_from_ids((await tts.tokenizer(ph, { truncation: true })).input_ids, { voice: req.voice, speed: req.speed });
            rate = r.sampling_rate; pieces.push(r.audio, new Float32Array(Math.round(rate * 0.12)));
          }
          a = { audio: concatSamples(pieces), sampling_rate: rate };
        }
        if (!a.audio?.length) throw new ManagerError('failed', 'The voice returned no audio for part ' + (i + 1) + '.');
        sr = a.sampling_rate; out.push(a.audio);
        out.push(new Float32Array(Math.round(sr * 0.12))); // short gap between sentences
      }
      return { samples: concatSamples(out), sampleRate: sr };
    },
    async dispose() { await tts.model?.dispose?.(); },
  };
}

export async function loadAudioModel(m: AudioModel, device: 'webgpu' | 'wasm', io: { signal: AbortSignal; onProgress: (message: string, fraction: number) => void }): Promise<ModelRuntime> {
  return loadAudioModelOn(m, device, io).catch((e) => {
    // a bare (non-Error) throw is the runtime failing to start, not a download problem: a failed WebGPU start is remembered for this tab
    if (device === 'webgpu' && !io.signal.aborted && !(e instanceof Error)) markWebgpuFailed();
    throw describeLoadFailure(e, device);
  });
}
function loadAudioModelOn(m: AudioModel, device: 'webgpu' | 'wasm', io: { signal: AbortSignal; onProgress: (message: string, fraction: number) => void }): Promise<ModelRuntime> {
  return withAbortableFetch(io.signal, async () => {
    const track = progressTracker(m, io.onProgress);
    if (m.loader.kind === 'kokoro') {
      if (kokoroWorkerOn()) return kokoroRuntime(await kokoroInWorker(m.loader.repo, m.loader.dtype as string, device, track as never, io.signal));
      const { KokoroTTS } = await import('kokoro-js');
      await transformers();
      // kokoro-js runs on its own nested Transformers.js 3.x (its own ONNX runtime), not the app's 4.x copy, and its exported `env` only has `wasmPaths`:
      // configure the nested copy itself (the same file kokoro-js imports, and the one kokoro.worker.js takes its runtime files from)
      try { await configureOnnxRuntime(await import('../../../../node_modules/kokoro-js/node_modules/@huggingface/transformers') as never); } catch { /* not installed at that path: the library's own defaults apply */ }
      const tts = await withAbort(KokoroTTS.from_pretrained(m.loader.repo, { dtype: m.loader.dtype as 'q8', device, progress_callback: track as never }), io.signal);
      return kokoroRuntime(tts as unknown as Parameters<typeof kokoroRuntime>[0]);
    }
    const t = await transformers();
    const tokenizer = await withAbort(t.AutoTokenizer.from_pretrained(m.loader.repo, { progress_callback: track as never }), io.signal);
    const model = await withAbort(t.MusicgenForConditionalGeneration.from_pretrained(m.loader.repo, { device, dtype: m.loader.dtype as never, progress_callback: track as never }), io.signal);
    return {
      async generate(req, gio): Promise<RawAudio> {
        if (req.kind !== 'music') throw new ManagerError('failed', 'MusicGen makes music only.');
        const lim = m.durationSeconds!; const seconds = Math.min(lim.max, Math.max(lim.min, req.seconds));
        const maxNew = Math.max(1, Math.round(seconds * 50));
        let n = 0;
        const streamer = { put: () => { if (gio.signal.aborted) throw aborted(); n++; gio.onProgress(`Composing… ${Math.round(Math.min(1, n / maxNew) * 100)}%`, Math.min(1, n / maxNew)); }, end: () => undefined };
        const values = await model.generate({ ...tokenizer(req.prompt), max_new_tokens: maxNew, do_sample: true, guidance_scale: 3, streamer: streamer as never });
        const sr = (model.config as { audio_encoder?: { sampling_rate?: number } }).audio_encoder?.sampling_rate ?? 32000;
        const data = (values as unknown as { data: Float32Array }).data;
        return { samples: data instanceof Float32Array ? data : new Float32Array(data as ArrayLike<number>), sampleRate: sr };
      },
      async dispose() { await (model as unknown as { dispose?: () => Promise<void> }).dispose?.(); },
    };
  });
}

let shared: AudioModelManager | null = null;
/** The app-wide manager (browser dependencies). */
export function getAudioModelManager(): AudioModelManager {
  if (!shared) shared = new AudioModelManager({
    capability: detectCapability, isCached: isModelCached, deleteCache: deleteModelCache, quota: storageQuota, load: loadAudioModel,
    storage: typeof localStorage !== 'undefined' ? localStorage : undefined,
    runMode: () => { try { return localStorage.getItem('remix.models.runMode'); } catch { return null; } },
    onDeviceLost: markWebgpuFailed,
  });
  (globalThis as unknown as { __audioModelManager?: AudioModelManager }).__audioModelManager = shared; // read by the real-browser checks
  return shared;
}
