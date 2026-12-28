// SEC: worker timeouts and cancellation, on the real client every local-AI call goes through (mlClient.js createWorkerClient).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createWorkerClient, WORKER_STALL_MS } from '../mlClient.js';

/** A worker object with the same surface the client uses (addEventListener, postMessage, terminate); the test plays the worker's side. */
function fakeWorker() {
  const handlers = { message: [], error: [] };
  const w = {
    terminated: false, posted: [],
    addEventListener: (t, f) => handlers[t]?.push(f),
    postMessage: (m) => w.posted.push(m),
    terminate: () => { w.terminated = true; },
    reply: (data) => handlers.message.forEach((f) => f({ data })),
    crash: (message) => handlers.error.forEach((f) => f({ message })),
  };
  return w;
}

afterEach(() => { vi.useRealTimers(); });

describe('worker timeouts', () => {
  it('stops a worker that goes silent, with a plain message, and starts a fresh one for the next call', async () => {
    vi.useFakeTimers();
    const made = [];
    const c = createWorkerClient(() => { const w = fakeWorker(); made.push(w); return w; });
    const p = c.run('tts', { text: 'x' }, { stallMs: 1000 });
    const out = p.catch((e) => e);
    await vi.advanceTimersByTimeAsync(1001);
    const err = await out;
    expect(err.name).toBe('TimeoutError');
    expect(err.code).toBe('worker-timeout');
    expect(err.message).toMatch(/stopped responding/);
    expect(made[0].terminated).toBe(true);
    expect(c.pendingCount).toBe(0);
    const next = c.run('tts', { text: 'y' }, { stallMs: 1000 });
    expect(made.length).toBe(2);
    made[1].reply({ id: made[1].posted[0].id, type: 'result', result: 'ok' });
    await expect(next).resolves.toBe('ok');
  });
  it('does not cut off a job that keeps reporting progress (a model download)', async () => {
    vi.useFakeTimers();
    let w;
    const c = createWorkerClient(() => (w = fakeWorker()));
    const seen = [];
    const p = c.run('load', {}, { stallMs: 1000, onProgress: (d) => seen.push(d.pct) });
    const id = w.posted[0].id;
    for (let i = 1; i <= 5; i++) { await vi.advanceTimersByTimeAsync(800); w.reply({ id, type: 'progress', pct: i * 20 }); }
    w.reply({ id, type: 'result', result: 'done' });
    await expect(p).resolves.toBe('done');
    expect(seen).toEqual([20, 40, 60, 80, 100]);
    expect(w.terminated).toBe(false);
  });
  it('has a default limit', () => { expect(WORKER_STALL_MS).toBeGreaterThanOrEqual(60_000); });
});

describe('worker cancellation', () => {
  it('terminates the worker on abort and rejects with an AbortError, and nothing is left pending', async () => {
    let w;
    const c = createWorkerClient(() => (w = fakeWorker()));
    const ctl = new AbortController();
    const p = c.run('tts', { text: 'x' }, { signal: ctl.signal });
    ctl.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(w.terminated).toBe(true);
    expect(c.pendingCount).toBe(0);
  });
  it('an already cancelled call never starts a worker', async () => {
    let made = 0;
    const c = createWorkerClient(() => { made++; return fakeWorker(); });
    const ctl = new AbortController(); ctl.abort();
    await expect(c.run('tts', {}, { signal: ctl.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(made).toBe(0);
  });
  it('a worker crash fails the call with a message instead of hanging', async () => {
    let w;
    const c = createWorkerClient(() => (w = fakeWorker()));
    const p = c.run('tts', {});
    w.crash('out of memory');
    await expect(p).rejects.toThrow(/out of memory/);
    expect(w.terminated).toBe(true);
  });
});
