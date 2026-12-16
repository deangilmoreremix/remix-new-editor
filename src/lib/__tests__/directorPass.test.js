import { beforeEach, describe, expect, it } from 'vitest';
import { clearDirectorPass, directorPassHeaders, DirectorPassError } from '../directorPass.js';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('directorPassHeaders: a buyer pass for the videoagent backend', () => {
  beforeEach(() => clearDirectorPass());

  it('asks Netlify once with the Clerk token, then reuses the pass until a minute before it expires', async () => {
    const calls = [];
    let t = 0;
    const opts = {
      now: () => t,
      authHeaders: async () => ({ Authorization: 'Bearer clerk' }),
      onUpgrade: () => { throw new Error('a buyer must not see the upgrade screen'); },
      fetchImpl: async (url, init) => { calls.push({ url, method: init.method, auth: init.headers.Authorization }); return json(200, { token: `pass${calls.length}`, expires_in: 300 }); },
    };
    expect(await directorPassHeaders(opts)).toEqual({ Authorization: 'Bearer pass1' });
    t = 200_000;
    expect(await directorPassHeaders(opts)).toEqual({ Authorization: 'Bearer pass1' });
    t = 241_000; // inside the last minute
    expect(await directorPassHeaders(opts)).toEqual({ Authorization: 'Bearer pass2' });
    expect(calls).toEqual([
      { url: '/api/director-pass', method: 'POST', auth: 'Bearer clerk' },
      { url: '/api/director-pass', method: 'POST', auth: 'Bearer clerk' },
    ]);
  });

  it('shares one request between concurrent callers', async () => {
    let n = 0;
    const opts = { authHeaders: async () => ({}), fetchImpl: async () => { n += 1; return json(200, { token: 'p', expires_in: 300 }); } };
    await Promise.all([directorPassHeaders(opts), directorPassHeaders(opts), directorPassHeaders(opts)]);
    expect(n).toBe(1);
  });

  it('a non-buyer gets the upgrade screen and an error, never a pass', async () => {
    let upgrades = 0;
    const err = await directorPassHeaders({
      authHeaders: async () => ({}),
      onUpgrade: () => { upgrades += 1; },
      fetchImpl: async () => json(403, { error: 'PAYMENT_REQUIRED', upgrade: true }),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(DirectorPassError);
    expect(err.status).toBe(403);
    expect(err.upgrade).toBe(true);
    expect(upgrades).toBe(1);
  });

  it('a failed check is an error without the upgrade screen, and is not cached', async () => {
    let n = 0;
    const opts = {
      authHeaders: async () => ({}),
      onUpgrade: () => { throw new Error('no upgrade screen for an outage'); },
      fetchImpl: async () => { n += 1; return n === 1 ? json(503, { error: 'ACCESS_CHECK_UNAVAILABLE', upgrade: false }) : json(200, { token: 'ok', expires_in: 300 }); },
    };
    await expect(directorPassHeaders(opts)).rejects.toMatchObject({ status: 503, upgrade: false });
    expect(await directorPassHeaders(opts)).toEqual({ Authorization: 'Bearer ok' });
  });

  it('never reuses one account\'s pass after an account switch or sign-out', async () => {
    let session = 'sess_a';
    let n = 0;
    const opts = {
      sessionId: () => session,
      authHeaders: async () => ({ Authorization: `Bearer clerk-${session}` }),
      fetchImpl: async (url, init) => { n += 1; return json(200, { token: `pass-for-${init.headers.Authorization.slice(13)}`, expires_in: 300 }); },
    };
    expect(await directorPassHeaders(opts)).toEqual({ Authorization: 'Bearer pass-for-sess_a' });
    session = 'sess_b';
    expect(await directorPassHeaders(opts)).toEqual({ Authorization: 'Bearer pass-for-sess_b' });
    session = 'sess_b';
    expect(await directorPassHeaders(opts)).toEqual({ Authorization: 'Bearer pass-for-sess_b' });
    expect(n).toBe(2);
  });

  it('drops a pass still being fetched when the account changes meanwhile', async () => {
    let session = 'sess_a';
    let release;
    const gate = new Promise((r) => { release = r; });
    let n = 0;
    const opts = {
      sessionId: () => session,
      authHeaders: async () => ({}),
      fetchImpl: async () => { n += 1; if (n === 1) await gate; return json(200, { token: `p${n}`, expires_in: 300 }); },
    };
    const first = directorPassHeaders(opts);
    session = 'sess_b';
    const second = directorPassHeaders(opts); // must not share the first account's request
    release();
    await expect(first).rejects.toMatchObject({ status: 409 });
    expect(await second).toEqual({ Authorization: 'Bearer p2' });
    expect(await directorPassHeaders(opts)).toEqual({ Authorization: 'Bearer p2' }); // p1 was never cached
  });
});
