import { describe, expect, it, vi } from 'vitest';
import {
  estimateCost, costText, generateWorkerSpeech, loadWorkerConfig, normalizeWorkerUrl, saveWorkerConfig, workerBody, workerEngineReady, WORKER_JOBS_KEY,
} from '../workerSpeech.js';
import { openSmartSpeechModal } from '../smartSpeechModal.js';
import { PROVIDER_SETTINGS, speechProviders, speechRequest, ttsMeta } from '../smartSpeech.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };
if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:x';
const on = (storage) => saveWorkerConfig({ enabled: true, token: 'tok', urls: { chatterbox: 'https://cb.example.run', qwen3: 'https://qw.example.run' } }, storage);
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, blob: async () => new Blob([new Uint8Array(100)]) });
const HEALTH = { ok: true, engine: 'chatterbox', maxChars: 500, gpu: 'A10G', usdPerHour: 1.2, coldStartSec: 90, keepWarmSec: 180 };

/** A fake worker: records every call, serves jobs that finish after `polls` status checks. */
function fakeWorker({ health = HEALTH, polls = 1, finalStatus = 'done', error } = {}) {
  const calls = []; let n = 0;
  const fetchImpl = vi.fn(async (url, opts = {}) => {
    const path = new URL(url).pathname; const method = opts.method || 'GET';
    calls.push(`${method} ${path}`);
    expect(opts.headers.Authorization).toBe('Bearer tok');
    if (path === '/v1/health') return json(health);
    if (path === '/v1/jobs' && method === 'POST') return json({ id: 'job1' }, 202);
    if (path === '/v1/jobs/job1' && method === 'GET') { n += 1; return json({ id: 'job1', status: n >= polls ? finalStatus : 'running', ...(error ? { error } : {}) }); }
    if (path === '/v1/jobs/job1/audio') return json({}, 200);
    if (path === '/v1/jobs/job1' && method === 'DELETE') return json({ status: 'done' });
    return json({}, 404);
  });
  return { fetchImpl, calls };
}

describe('worker voices', () => {
  it('are hidden until turned on, and never offer cloning or reference audio', () => {
    const s = store();
    expect(speechProviders(s).map(([id]) => id)).not.toContain('chatterbox');
    on(s);
    expect(speechProviders(s).map(([id]) => id)).toEqual(expect.arrayContaining(['chatterbox', 'qwen3']));
    expect(workerEngineReady('qwen3', s)).toBe(true);
    saveWorkerConfig({ ...loadWorkerConfig(s), enabled: false }, s);
    expect(speechProviders(s).map(([id]) => id)).not.toContain('qwen3');
    expect(PROVIDER_SETTINGS.chatterbox.voices).toEqual([['default', expect.any(String)]]);
    expect(PROVIDER_SETTINGS.qwen3.voices.length).toBe(9);
    expect(workerBody({ provider: 'chatterbox', text: 'x', language: 'en', cloneVoiceId: 'abcdefgh1', audio_prompt_path: 'a.wav' })).not.toHaveProperty('audio_prompt_path');
  });
  it('builds requests: Chatterbox expressiveness clamped, Qwen3 speaker and instruction', () => {
    const c = speechRequest({ provider: 'chatterbox', voice: 'x', language: 'fr', exaggeration: 9, cfg: 0.3 }, 'Bonjour');
    expect(c).toMatchObject({ provider: 'chatterbox', voice: 'default', language: 'fr', exaggeration: 2, cfg: 0.3 });
    expect(workerBody(c)).toEqual({ text: 'Bonjour', language: 'fr', exaggeration: 2, cfg: 0.3 });
    const q = speechRequest({ provider: 'qwen3', voice: 'Vivian', language: 'zh', instructions: 'Very happy.' }, '你好');
    expect(workerBody(q)).toEqual({ text: '你好', language: 'zh', speaker: 'Vivian', instruct: 'Very happy.' });
    expect(ttsMeta({ provider: 'chatterbox', voice: 'default', language: 'de', text: 'Hallo', cfg: 0.4 })).toMatchObject({ exaggeration: 0.5, cfg: 0.4 });
  });
  it('accepts only https worker URLs (http for this machine)', () => {
    expect(normalizeWorkerUrl('https://a.b/x/')).toBe('https://a.b/x');
    expect(normalizeWorkerUrl('http://a.b')).toBeNull();
    expect(normalizeWorkerUrl('http://localhost:8000')).toBe('http://localhost:8000');
    expect(normalizeWorkerUrl('javascript:alert(1)')).toBeNull();
  });
  it('shows an explicit estimate, or says there is none', () => {
    const e = estimateCost({ chars: 100, usdPerHour: 1.2, coldStartSec: 90, keepWarmSec: 180 });
    expect(e.known).toBe(true);
    expect(e.coldUsd).toBeGreaterThan(e.warmUsd);
    expect(costText(e)).toMatch(/Estimated compute: about .* up to about .*Beam bills your account/);
    expect(costText(estimateCost({ chars: 100 }))).toMatch(/did not report a price/);
  });
  it('asks before every job, runs it, downloads the audio and deletes the job', async () => {
    const s = store(); on(s); const w = fakeWorker(); const confirmJob = vi.fn(async () => true); const onProgress = vi.fn();
    const url = await generateWorkerSpeech({ provider: 'chatterbox', text: 'Hola', language: 'es', voice: 'default' }, { storage: s, fetchImpl: w.fetchImpl, confirmJob, onProgress, pollMs: 1 });
    expect(url).toBeTruthy();
    expect(confirmJob).toHaveBeenCalledWith(expect.objectContaining({ engineName: 'Chatterbox', host: 'cb.example.run', gpu: 'A10G', chars: 4, estimate: expect.objectContaining({ known: true }) }));
    expect(w.calls).toEqual(['GET /v1/health', 'POST /v1/jobs', 'GET /v1/jobs/job1', 'GET /v1/jobs/job1/audio', 'DELETE /v1/jobs/job1']);
    expect(onProgress).toHaveBeenCalled();
    expect(JSON.parse(s.getItem(WORKER_JOBS_KEY))).toEqual([]);
    await generateWorkerSpeech({ provider: 'chatterbox', text: 'Hola', language: 'es' }, { storage: s, fetchImpl: fakeWorker().fetchImpl, confirmJob, pollMs: 1 });
    expect(confirmJob).toHaveBeenCalledTimes(2); // never remembered
  });
  it('sends nothing when the person says no, and when the worker is off', async () => {
    const s = store(); const w = fakeWorker();
    await expect(generateWorkerSpeech({ provider: 'qwen3', text: 'x' }, { storage: s, fetchImpl: w.fetchImpl })).rejects.toThrow(/is off/);
    on(s);
    await expect(generateWorkerSpeech({ provider: 'chatterbox', text: 'x' }, { storage: s, fetchImpl: w.fetchImpl, confirmJob: async () => false })).rejects.toMatchObject({ name: 'AbortError', message: expect.stringMatching(/Nothing was sent/) });
    expect(w.calls).toEqual(['GET /v1/health']);
  });
  it('refuses a URL that is the other engine, and lines over the worker limit', async () => {
    const s = store(); on(s);
    await expect(generateWorkerSpeech({ provider: 'qwen3', text: 'x' }, { storage: s, fetchImpl: fakeWorker().fetchImpl, confirmJob: async () => true })).rejects.toThrow(/chatterbox worker, not Qwen3-TTS/);
    await expect(generateWorkerSpeech({ provider: 'chatterbox', text: 'x'.repeat(501) }, { storage: s, fetchImpl: fakeWorker().fetchImpl, confirmJob: async () => true })).rejects.toThrow(/up to 500 characters/);
  });
  it('reports a failed job and cleans up; never falls back', async () => {
    const s = store(); on(s); const w = fakeWorker({ finalStatus: 'failed', error: 'CUDA out of memory' });
    await expect(generateWorkerSpeech({ provider: 'chatterbox', text: 'x' }, { storage: s, fetchImpl: w.fetchImpl, confirmJob: async () => true, pollMs: 1 })).rejects.toThrow(/CUDA out of memory/);
    expect(w.calls.at(-1)).toBe('DELETE /v1/jobs/job1');
    expect(w.calls.some((c) => /audio$/.test(c))).toBe(false);
  });
  it('cancel deletes the job and says a running GPU job is still billed', async () => {
    const s = store(); on(s); const w = fakeWorker({ polls: 99 }); const c = new AbortController();
    const p = generateWorkerSpeech({ provider: 'chatterbox', text: 'x' }, { storage: s, fetchImpl: w.fetchImpl, confirmJob: async () => true, signal: c.signal, pollMs: 5, onProgress: () => c.abort() });
    await expect(p).rejects.toMatchObject({ name: 'AbortError', message: expect.stringMatching(/billed/) });
    expect(w.calls.at(-1)).toBe('DELETE /v1/jobs/job1');
    expect(JSON.parse(s.getItem(WORKER_JOBS_KEY))).toEqual([]);
  });
  it('explains an unreachable worker and a rejected token', async () => {
    const s = store(); on(s);
    await expect(generateWorkerSpeech({ provider: 'chatterbox', text: 'x' }, { storage: s, fetchImpl: async () => { throw new TypeError('Failed to fetch'); } })).rejects.toThrow(/Could not reach the worker/);
    await expect(generateWorkerSpeech({ provider: 'chatterbox', text: 'x' }, { storage: s, fetchImpl: async () => json({}, 401) })).rejects.toThrow(/rejected the token/);
  });
  it('removes jobs an earlier window left behind before starting a new one', async () => {
    const s = store(); on(s); s.setItem(WORKER_JOBS_KEY, JSON.stringify([{ id: 'old1', engine: 'chatterbox', at: Date.now() - 3_600_000 }]));
    const w = fakeWorker();
    await generateWorkerSpeech({ provider: 'chatterbox', text: 'x' }, { storage: s, fetchImpl: w.fetchImpl, confirmJob: async () => true, pollMs: 1 });
    expect(w.calls).toContain('DELETE /v1/jobs/old1');
  });

  it('the window hides worker voices by default, turns them on from its panel, and Cancel stops a paid job', async () => {
    const storage = store();
    let m = openSmartSpeechModal({ generate: vi.fn(), storage });
    expect(m.el.querySelector('[data-provider="chatterbox"]')).toBeNull();
    expect(m.el.querySelector('[data-act="worker-toggle"]').textContent).toMatch(/off/);
    m.el.querySelector('[data-act="worker-toggle"]').click();
    m.el.querySelector('[data-w="url-qwen3"]').value = 'http://insecure.example';
    m.el.querySelector('[data-w="token"]').value = 'tok';
    m.el.querySelector('[data-w="enabled"]').checked = true;
    m.el.querySelector('[data-act="worker-save"]').click();
    await vi.waitFor(() => expect(m.el.querySelector('[data-worker-status]').textContent).toMatch(/must start with https/));
    m.el.querySelector('[data-w="url-qwen3"]').value = 'https://qw.example.run';
    m.el.querySelector('[data-act="worker-save"]').click();
    await vi.waitFor(() => expect(m.el.querySelector('[data-provider="qwen3"]')).not.toBeNull());
    expect(m.el.querySelector('[data-provider="chatterbox"]')).toBeNull();
    m.close();
    // Cancel while a worker job is running aborts the signal handed to generate.
    let seen;
    const generate = vi.fn((req, { signal }) => new Promise((_, reject) => { seen = signal; signal.addEventListener('abort', () => reject(Object.assign(new Error('Cancelled'), { name: 'AbortError' }))); }));
    m = openSmartSpeechModal({ generate, storage });
    m.el.querySelector('[data-provider="qwen3"]').click();
    m.el.querySelector('[data-k="text"]').value = 'Hello there';
    m.el.querySelector('[data-k="text"]').dispatchEvent(new Event('input', { bubbles: true }));
    m.el.querySelector('[data-act="preview"]').click();
    await vi.waitFor(() => expect(m.el.querySelector('[data-act="cancel-gen"]')).not.toBeNull());
    expect(generate.mock.calls[0][0]).toMatchObject({ provider: 'qwen3', voice: 'Ryan', language: 'en' });
    m.el.querySelector('[data-act="cancel-gen"]').click();
    expect(seen.aborted).toBe(true);
    await vi.waitFor(() => expect(m.el.querySelector('.speech-modal__errors').textContent).toMatch(/Cancelled/));
    m.close();
  });
});
