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
      fetchImpl: async () => { calls += 1; return reply(403, { error: 'Not on the allowlist' }); },
    })).rejects.toThrow('Not on the allowlist');
    expect(calls).toBe(1);
  });

  it('gives up after maxMs with a clear message', async () => {
    const c = clock();
    await expect(openVidbeeSession({
      base: 'https://gate', token: 't', maxMs: 9000, ...c,
      fetchImpl: async () => reply(503),
    })).rejects.toThrow('taking too long to start');
  });
});
