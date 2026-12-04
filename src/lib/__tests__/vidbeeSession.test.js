import { describe, it, expect } from 'vitest';
import { openVidbeeSession } from '../vidbeeSession.js';

const clock = () => { let t = 0; return { now: () => t, sleep: async (ms) => { t += ms; } }; };
const reply = (status, body = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('openVidbeeSession', () => {
  it('retries while the gate is starting, then returns the session', async () => {
    const c = clock();
    const seq = [reply(503), new Error('reset'), reply(502), reply(200)];
    let waits = 0;
    const res = await openVidbeeSession({
      base: 'https://gate', token: 't', ...c,
      onWaiting: () => { waits += 1; },
      fetchImpl: async () => { const r = seq.shift(); if (r instanceof Error) throw r; return r; },
    });
    expect(res.status).toBe(200);
    expect(waits).toBe(1);
  });

  it('does not retry a refusal such as 403', async () => {
    const c = clock();
    let calls = 0;
    await expect(openVidbeeSession({
      base: 'https://gate', token: 't', ...c,
      fetchImpl: async () => { calls += 1; return reply(403, { error: 'Refused' }); },
    })).rejects.toThrow('Refused');
    expect(calls).toBe(1);
  });

  it('treats a 403 as a plain refusal: no upgrade offer (SmartVidDownloader is free for signed-in users)', async () => {
    const c = clock();
    const err = await openVidbeeSession({
      base: 'https://gate', token: 't', ...c,
      fetchImpl: async () => reply(403, { error: 'Sign in with your SmartVid account to use SmartVidDownloader.', upgrade: true }),
    }).catch((e) => e);
    expect(err.message).toContain('Sign in');
    expect(err.upgrade).toBeUndefined();
  });

  it('stops at once when the downloader is switched off, instead of waiting for a cold start', async () => {
    const c = clock();
    let calls = 0;
    const off = { ...reply(503, { error: 'SmartVidDownloader is switched off for now.' }), headers: new Headers({ 'x-smartvid-disabled': '1' }) };
    const err = await openVidbeeSession({
      base: 'https://gate', token: 't', ...c,
      fetchImpl: async () => { calls += 1; return off; },
    }).catch((e) => e);
    expect(calls).toBe(1);
    expect(err.disabled).toBe(true);
    expect(err.message).toContain('switched off');
  });

  it('gives up after maxMs with a clear message', async () => {
    const c = clock();
    await expect(openVidbeeSession({
      base: 'https://gate', token: 't', maxMs: 9000, ...c,
      fetchImpl: async () => reply(503),
    })).rejects.toThrow('taking too long to start');
  });

  it('stops retrying once its signal aborts, so a later session keeps the gate cookie', async () => {
    const cookies = [];
    const gate = (who, replies) => async () => {
      const r = replies.shift();
      if (r.ok) cookies.push(who);
      return r;
    };
    let resume;
    const first = new AbortController();
    const firstCalls = [];
    const firstFetch = gate('first', [reply(503), reply(200)]);
    const pendingFirst = openVidbeeSession({
      base: 'https://gate', token: 'a', signal: first.signal,
      sleep: () => new Promise((r) => { resume = r; }),
      fetchImpl: (...a) => { firstCalls.push(a); return firstFetch(...a); },
    }).catch((e) => e);
    await new Promise((r) => setTimeout(r, 0));
    expect(firstCalls).toHaveLength(1);
    expect(firstCalls[0][1].signal).toBeDefined();
    // The page is left (its cleanup aborts), and another person's session completes before the first retry resumes.
    first.abort();
    const c = clock();
    await openVidbeeSession({ base: 'https://gate', token: 'b', ...c, fetchImpl: gate('second', [reply(200)]) });
    resume();
    const err = await pendingFirst;
    expect(err.name).toBe('AbortError');
    expect(firstCalls).toHaveLength(1);
    expect(cookies).toEqual(['second']);
  });

  it('gives up on a request that never answers, at the deadline', async () => {
    // Real clock: the stalled request only ends when the limit aborts it (or when it is dropped, if it ignores the abort).
    const started = Date.now();
    const hang = (url, { signal } = {}) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    await expect(openVidbeeSession({ base: 'https://gate', token: 't', maxMs: 30, stepMs: 5, fetchImpl: hang })).rejects.toThrow('taking too long to start');
    await expect(openVidbeeSession({ base: 'https://gate', token: 't', maxMs: 30, stepMs: 5, fetchImpl: () => new Promise(() => {}) })).rejects.toThrow('taking too long to start');
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
