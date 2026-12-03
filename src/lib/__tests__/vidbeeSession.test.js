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

  it('marks a 403 for someone who has not bought, so the page offers the upgrade', async () => {
    const c = clock();
    const err = await openVidbeeSession({
      base: 'https://gate', token: 't', ...c,
      fetchImpl: async () => reply(403, { error: 'Part of full access', upgrade: true }),
    }).catch((e) => e);
    expect(err.upgrade).toBe(true);
    const plain = await openVidbeeSession({
      base: 'https://gate', token: 't', ...c,
      fetchImpl: async () => reply(403, { error: 'Refused' }),
    }).catch((e) => e);
    expect(plain.upgrade).toBeUndefined();
  });

  it('gives up after maxMs with a clear message', async () => {
    const c = clock();
    await expect(openVidbeeSession({
      base: 'https://gate', token: 't', maxMs: 9000, ...c,
      fetchImpl: async () => reply(503),
    })).rejects.toThrow('taking too long to start');
  });
});
