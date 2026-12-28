import { describe, expect, it, vi } from 'vitest';
import { withStallTimeout } from '../../ml/stallWatchdog.js';
import { createHeavyGate, LOG_MAX } from '../../ml/heavyGate.js';
import { generateWorkerSpeech, saveWorkerConfig } from '../workerSpeech.js';

describe('stall watchdog (Piper synthesis, eSpeak NG download)', () => {
  it('rejects with the message when no sign of life arrives, and aborts the underlying work', async () => {
    vi.useFakeTimers();
    const onStall = vi.fn();
    const p = withStallTimeout(() => new Promise(() => {}), { ms: 1000, message: 'stalled for a minute', onStall });
    const caught = p.catch((e) => e.message);
    await vi.advanceTimersByTimeAsync(1001);
    expect(await caught).toBe('stalled for a minute');
    expect(onStall).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('is never cut off while progress keeps arriving, and resolves with the result', async () => {
    vi.useFakeTimers();
    const p = withStallTimeout(async (touch) => {
      for (let i = 0; i < 5; i += 1) { await new Promise((r) => setTimeout(r, 800)); touch(); }
      return 'done';
    }, { ms: 1000, message: 'stalled' });
    await vi.advanceTimersByTimeAsync(4100);
    await expect(p).resolves.toBe('done');
    vi.useRealTimers();
  });

  it('passes the real error through, and a late stall never fires after the work finished', async () => {
    vi.useFakeTimers();
    const onStall = vi.fn();
    await expect(withStallTimeout(async () => { throw new Error('HTTP 503'); }, { ms: 1000, message: 'stalled', onStall })).rejects.toThrow('HTTP 503');
    await vi.advanceTimersByTimeAsync(5000);
    expect(onStall).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('heavy gate log', () => {
  it('keeps only the newest events however long the tab lives', async () => {
    const gate = createHeavyGate({ getMode: () => 'performance' });
    const engine = { name: 'e', isLoaded: () => false, release() {} };
    for (let i = 0; i < LOG_MAX + 150; i += 1) { const done = await gate.acquire(engine); done(); }
    expect(gate.log.length).toBe(LOG_MAX);
    expect(gate.log.at(-1).event).toBe('start');
    expect(gate.states()).toHaveLength(1); // one engine, however many jobs
  });
});

describe('worker job creation', () => {
  const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
  it('sends one Idempotency-Key on the job POST only, new for each request', async () => {
    const s = store();
    saveWorkerConfig({ enabled: true, token: 'tok', urls: { chatterbox: 'https://cb.example.run' } }, s);
    if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:x';
    const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, blob: async () => new Blob([new Uint8Array(100)]) });
    const fetchImpl = vi.fn(async (url, opts = {}) => {
      const path = new URL(url).pathname; const method = opts.method || 'GET';
      if (path === '/v1/health') return json({ ok: true, engine: 'chatterbox', maxChars: 500, usdPerHour: 1, coldStartSec: 1, keepWarmSec: 1 });
      if (path === '/v1/jobs' && method === 'POST') return json({ id: 'j' }, 202);
      if (path === '/v1/jobs/j' && method === 'GET') return json({ id: 'j', status: 'done' });
      if (path === '/v1/jobs/j/audio') return json({});
      return json({ status: 'done' });
    });
    const run = () => generateWorkerSpeech({ provider: 'chatterbox', text: 'Hola', language: 'es' }, { storage: s, fetchImpl, confirmJob: async () => true, pollMs: 1 });
    await run(); await run();
    const keyed = fetchImpl.mock.calls.filter(([u, o]) => new URL(u).pathname === '/v1/jobs' && (o?.method === 'POST')).map(([, o]) => o.headers['Idempotency-Key']);
    expect(keyed).toHaveLength(2);
    expect(keyed[0]).toBeTruthy();
    expect(keyed[0]).not.toBe(keyed[1]);
    const others = fetchImpl.mock.calls.filter(([, o]) => o?.method !== 'POST').map(([, o]) => o.headers['Idempotency-Key']);
    expect(others.every((k) => k === undefined)).toBe(true);
  });
});
