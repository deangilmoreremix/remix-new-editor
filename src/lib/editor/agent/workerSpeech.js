/**
 * Worker voices for Smart Speech ("Chatterbox" and "Qwen3-TTS (worker)"): neither model has a browser build, so a line is sent
 * to a GPU worker the person deployed on their own Beam account (backend/beam/speech_worker). It is OFF until they turn it on, and:
 *  - every job shows an estimated compute cost and needs a fresh yes (never remembered);
 *  - it never falls back to, or from, a local or another paid voice: a failure is an error and the person chooses;
 *  - Cancel stops a queued job; one already running on the GPU finishes (and is billed) but its audio is discarded;
 *  - the job and its audio are deleted on the worker as soon as the audio is here, on cancel, and (as a second line) after the worker's TTL.
 * The contract is documented in backend/beam/speech_worker/service.py.
 */
export const WORKER_KEY = 'remix.smartSpeech.worker';
export const WORKER_JOBS_KEY = 'remix.smartSpeech.workerJobs';
export const WORKER_ENGINES = { chatterbox: 'Chatterbox', qwen3: 'Qwen3-TTS' };
/** Rough generation speed, an assumption used only for the estimate: seconds of GPU time per character once the model is loaded. */
export const EST_SEC_PER_CHAR = 0.12;
const POLL_MS = 1500;
const TIMEOUT_MS = 10 * 60_000;

const abort = (msg = 'Cancelled') => Object.assign(new Error(msg), { name: 'AbortError' });
const read = (storage, key, fallback) => { try { return JSON.parse(storage?.getItem(key) || 'null') ?? fallback; } catch { return fallback; } };
const write = (storage, key, v) => { try { storage?.setItem(key, JSON.stringify(v)); } catch { /* storage blocked */ } };

/** { enabled, token, urls: { chatterbox, qwen3 } }; off by default. */
export function loadWorkerConfig(storage = globalThis.localStorage) {
  const c = read(storage, WORKER_KEY, {});
  return { enabled: c.enabled === true, token: String(c.token || ''), urls: { chatterbox: String(c.urls?.chatterbox || ''), qwen3: String(c.urls?.qwen3 || '') } };
}
export function saveWorkerConfig(cfg, storage = globalThis.localStorage) { write(storage, WORKER_KEY, cfg); return loadWorkerConfig(storage); }
export const workerEnabled = (storage) => { const c = loadWorkerConfig(storage); return c.enabled && !!c.token && (!!c.urls.chatterbox || !!c.urls.qwen3); };
export const workerEngineReady = (engine, storage) => { const c = loadWorkerConfig(storage); return c.enabled && !!c.token && !!c.urls[engine]; };

/** https only (http only for a worker on this machine). Returns the URL without a trailing slash, or null. */
export function normalizeWorkerUrl(raw) {
  try {
    const u = new URL(String(raw).trim());
    const local = ['localhost', '127.0.0.1'].includes(u.hostname);
    if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  } catch { return null; }
}

/**
 * Money estimate for one job. usdPerHour comes from the worker (set by whoever deployed it); without it the cost cannot be
 * computed and the message says so. Worst case assumes a cold GPU start and the keep-warm tail that follows the job.
 */
export function estimateCost({ chars, usdPerHour, coldStartSec = 90, keepWarmSec = 180 }) {
  const genSec = Math.ceil(chars * EST_SEC_PER_CHAR) + 5;
  const warmSec = genSec;
  const coldSec = coldStartSec + genSec + keepWarmSec;
  const usd = (sec) => (Number.isFinite(usdPerHour) && usdPerHour > 0 ? (sec * usdPerHour) / 3600 : null);
  return { genSec, warmUsd: usd(warmSec), coldUsd: usd(coldSec), known: usd(1) !== null, coldSec };
}
export function costText(est) {
  const f = (n) => (n < 0.01 ? '< $0.01' : `$${n.toFixed(2)}`);
  return est.known
    ? `Estimated compute: about ${f(est.warmUsd)} if the GPU is already running, up to about ${f(est.coldUsd)} if it has to start. This is an estimate; Beam bills your account.`
    : 'This worker did not report a price, so no cost estimate is available. Beam bills GPU time to your account.';
}

async function api(cfg, engine, path, { method = 'GET', body, signal, fetchImpl = fetch, raw = false, idempotencyKey } = {}) {
  let res;
  try {
    res = await fetchImpl(`${cfg.urls[engine]}${path}`, { method, signal, headers: { Authorization: `Bearer ${cfg.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new Error('Could not reach the worker. Check its URL, that it is deployed, and that it allows this site (ALLOWED_ORIGINS).', { cause: e });
  }
  if (res.status === 401) throw new Error('The worker rejected the token. Check it in Worker voices.');
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.detail ? `The worker said: ${typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail)}` : `The worker is unavailable (HTTP ${res.status}).`);
  }
  return raw ? res : res.json();
}

/** Capability detection: what this worker deployment is (engine, languages, voices, limits, price). */
export async function checkWorker(engine, { storage, fetchImpl, signal } = {}) {
  const cfg = loadWorkerConfig(storage);
  if (!cfg.urls[engine]) throw new Error(`No ${WORKER_ENGINES[engine]} worker URL is set.`);
  const h = await api(cfg, engine, '/v1/health', { fetchImpl, signal });
  if (h.engine !== engine) throw new Error(`That URL is a ${h.engine || 'different'} worker, not ${WORKER_ENGINES[engine]}.`);
  return h;
}

/** Wire format sent to the worker: only the fields the engine understands (no reference audio, ever). */
export function workerBody(request) {
  const body = { text: String(request.text || ''), language: request.language || 'en' };
  if (request.provider === 'chatterbox') { body.exaggeration = Number(request.exaggeration ?? 0.5); body.cfg = Number(request.cfg ?? 0.5); }
  else { body.speaker = request.voice; if (request.instructions) body.instruct = String(request.instructions).slice(0, 500); }
  return body;
}

/** Delete jobs an earlier (closed) window left on the worker. */
export async function cleanupLeftoverJobs({ storage = globalThis.localStorage, fetchImpl, olderThanMs = TIMEOUT_MS } = {}) {
  const cfg = loadWorkerConfig(storage);
  const jobs = read(storage, WORKER_JOBS_KEY, []);
  const keep = [];
  for (const j of jobs) {
    if (Date.now() - j.at < olderThanMs || !cfg.urls[j.engine]) { keep.push(j); continue; }
    try { await api(cfg, j.engine, `/v1/jobs/${j.id}`, { method: 'DELETE', fetchImpl }); } catch { keep.push(j); }
  }
  write(storage, WORKER_JOBS_KEY, keep);
}

const defaultConfirm = ({ engineName, host, chars, estimate, gpu }) => (typeof globalThis.confirm === 'function'
  ? globalThis.confirm(`Run this line on your ${engineName} worker (${host}${gpu ? `, ${gpu}` : ''})?\n\n${chars} characters leave this device and go to that worker.\n${costText(estimate)}\n\nThis is paid compute and is asked every time.`)
  : false);

/**
 * @param {object} request  { provider: 'chatterbox'|'qwen3', text, voice, language, exaggeration?, cfg?, instructions? }
 * @returns {Promise<string>} a blob: URL of a WAV
 */
export async function generateWorkerSpeech(request, { signal, confirmJob = defaultConfirm, storage = globalThis.localStorage, fetchImpl, onProgress, pollMs = POLL_MS, timeoutMs = TIMEOUT_MS } = {}) {
  if (signal?.aborted) throw abort();
  const engine = request.provider;
  const cfg = loadWorkerConfig(storage);
  if (!WORKER_ENGINES[engine]) throw new Error('Unknown worker voice.');
  if (!cfg.enabled || !cfg.token || !cfg.urls[engine]) throw new Error(`${WORKER_ENGINES[engine]} is off. Turn it on, and set its worker URL and token, in Worker voices.`);
  const call = (path, opts) => api(cfg, engine, path, { fetchImpl, ...opts });

  const health = await call('/v1/health', { signal });
  if (health.engine !== engine) throw new Error(`That URL is a ${health.engine || 'different'} worker, not ${WORKER_ENGINES[engine]}.`);
  const body = workerBody(request);
  if (!body.text.trim()) throw new Error('Type what the voice should say.');
  if (body.text.length > health.maxChars) throw new Error(`This worker takes up to ${health.maxChars} characters per line.`);

  const estimate = estimateCost({ chars: body.text.length, usdPerHour: health.usdPerHour, coldStartSec: health.coldStartSec, keepWarmSec: health.keepWarmSec });
  const ok = await confirmJob({ engine, engineName: WORKER_ENGINES[engine], host: new URL(cfg.urls[engine]).host, gpu: health.gpu, chars: body.text.length, estimate });
  if (!ok) throw abort('Not started. Nothing was sent and nothing was charged.');
  if (signal?.aborted) throw abort();

  await cleanupLeftoverJobs({ storage, fetchImpl }).catch(() => {});
  // One key per request: if the network drops the answer and the call is repeated, the worker returns the same job instead of billing a second one.
  const idempotencyKey = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const { id } = await call('/v1/jobs', { method: 'POST', body, signal, idempotencyKey });
  const jobs = read(storage, WORKER_JOBS_KEY, []);
  write(storage, WORKER_JOBS_KEY, [...jobs, { id, engine, at: Date.now() }]);
  const forget = () => write(storage, WORKER_JOBS_KEY, read(storage, WORKER_JOBS_KEY, []).filter((j) => j.id !== id));
  const drop = async () => { try { await call(`/v1/jobs/${id}`, { method: 'DELETE' }); forget(); } catch { /* stays listed; cleaned up next time and by the worker's TTL */ } };

  const started = Date.now();
  try {
    for (;;) {
      if (signal?.aborted) throw abort();
      if (Date.now() - started > timeoutMs) throw new Error('The worker took too long. The job was cancelled; the GPU may still have been billed for time already used.');
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, pollMs);
        signal?.addEventListener('abort', () => { clearTimeout(t); reject(abort()); }, { once: true });
      });
      const s = await call(`/v1/jobs/${id}`, { signal });
      onProgress?.({ status: s.status, elapsedSec: Math.round((Date.now() - started) / 1000) });
      if (s.status === 'failed') throw new Error(`The worker could not make this line: ${s.error || 'unknown error'}`);
      if (s.status === 'cancelled') throw abort('The job was cancelled on the worker.');
      if (s.status === 'done') break;
    }
    const res = await call(`/v1/jobs/${id}/audio`, { signal, raw: true });
    const wav = await res.blob();
    if (wav.size <= 44) throw new Error('The worker returned no audio. Try different text.');
    await drop();
    return URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
  } catch (err) {
    await drop(); // cancel (if unfinished) and delete the job and its audio on the worker
    if (err?.name === 'AbortError' && !/^Not started|cancelled on the worker/.test(err.message)) {
      throw abort('Cancelled. A job already running on the GPU finishes and is billed, but its audio is discarded.');
    }
    throw err;
  }
}
