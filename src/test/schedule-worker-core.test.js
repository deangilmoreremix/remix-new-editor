// The scheduling worker's rules: duplicate prevention, retry policy, leases, time budget, notifications.
// No network and no database: MuAPI and the database are fakes.

import { describe, test, expect, vi } from 'vitest';
import {
  classifyPublishFailure,
  notificationFor,
  processTarget,
  retryDelaySeconds,
  runRecord,
  runWorkerPass,
} from '../../supabase/functions/_shared/scheduleWorkerCore.ts';

const KEY = 'mu_super_secret_key_999';
const T0 = Date.parse('2026-12-11T12:00:00Z');

const row = (o = {}) => ({
  id: 't1', post_id: 'p1', clerk_user_id: 'user_a', platform: 'facebook', account_id: 7,
  payload: { caption: 'hello', placement: 'reel' }, status: 'processing', attempts: 1, max_attempts: 3,
  request_id: null, submit_started_at: null, submitted_at: null, result: null, ...o,
});
const post = (o = {}) => ({ media_url: 'https://cdn.example.com/v.mp4', thumbnail_url: null, title: 'T', ...o });
const res = (status, data = {}, extra = {}) => ({ status, ok: status >= 200 && status < 300, data, ...extra });

// A persist that records patches in order (like the DB would apply them).
function makePersist(allow = () => true) {
  const patches = [];
  const persist = vi.fn(async (patch) => { if (!allow(patch, patches.length)) return false; patches.push(patch); return true; });
  return { persist, patches };
}

function deps(over = {}) {
  const clock = { t: T0 };
  const { persist, patches } = makePersist(over.allow);
  return {
    clock, patches,
    d: {
      muapi: over.muapi ?? vi.fn(async () => res(200, { request_id: 'r1' })),
      persist,
      now: () => clock.t,
      sleep: async (ms) => { clock.t += ms; },
      random: () => 0.5,
      deadline: T0 + 45_000,
      secrets: [KEY],
      ...over.d,
    },
  };
}

describe('failure classification', () => {
  test.each([
    [401, 'authorization_required', 'invalid_key'],
    [404, 'authorization_required', 'account_disconnected'],
    [409, 'authorization_required', 'account_disconnected'],
    [402, 'failed', 'insufficient_credits'],
    [403, 'failed', 'forbidden'],
    [400, 'failed', 'rejected'],
    [422, 'failed', 'rejected'],
  ])('%i is never retried', (status, kind, code) => {
    expect(classifyPublishFailure(status, 1, 3)).toMatchObject({ kind, code });
  });

  test('429 and 503 retry until attempts run out', () => {
    expect(classifyPublishFailure(429, 1, 3).kind).toBe('retry');
    expect(classifyPublishFailure(503, 2, 3).kind).toBe('retry');
    expect(classifyPublishFailure(429, 3, 3).kind).toBe('failed');
  });

  test('other 5xx is an unknown outcome, never a retry', () => {
    for (const s of [500, 502, 504]) expect(classifyPublishFailure(s, 1, 3).kind).toBe('unknown');
  });
});

describe('retry delay', () => {
  test('grows 2, 4, 8 minutes and caps at 30', () => {
    expect([1, 2, 3].map((a) => retryDelaySeconds(a, undefined, () => 0.5))).toEqual([120, 240, 480]);
    expect(retryDelaySeconds(10, undefined, () => 0.5)).toBe(1800);
  });
  test('jitter stays within +/-20%', () => {
    expect(retryDelaySeconds(1, undefined, () => 0)).toBe(96);
    expect(retryDelaySeconds(1, undefined, () => 1)).toBe(144);
  });
  test('honours Retry-After, capped at one hour', () => {
    expect(retryDelaySeconds(1, 900, () => 0.5)).toBe(900);
    expect(retryDelaySeconds(1, 99999, () => 0.5)).toBe(3600);
    expect(retryDelaySeconds(1, 10, () => 0.5)).toBe(120);
  });
});

describe('processTarget: submitting', () => {
  test('marks submit_started_at BEFORE calling MuAPI', async () => {
    const order = [];
    const { d, patches } = deps({
      muapi: vi.fn(async (path) => {
        order.push(`muapi:${path}`);
        if (path.startsWith('predictions')) return res(200, { status: 'completed', output: { url: 'https://facebook.com/post/1' } });
        return res(200, { request_id: 'r1' });
      }),
    });
    const origPersist = d.persist;
    d.persist = async (p) => { order.push(`persist:${Object.keys(p).join(',')}`); return origPersist(p); };
    const out = await processTarget(row(), post(), d);
    expect(out.kind).toBe('published');
    expect(order[0]).toMatch(/^persist:submit_started_at/);
    expect(order.findIndex((s) => s.startsWith('muapi:facebook-publish'))).toBeGreaterThan(0);
    expect(patches.at(-1)).toMatchObject({ status: 'published', post_url: 'https://facebook.com/post/1' });
  });

  test('sends exactly the documented body and the owner key never leaves the muapi caller', async () => {
    const muapi = vi.fn(async (path) => (path.startsWith('predictions') ? res(200, { status: 'completed', output: {} }) : res(200, { request_id: 'r1' })));
    const { d } = deps({ muapi });
    await processTarget(row(), post(), d);
    expect(muapi).toHaveBeenCalledWith('facebook-publish', { method: 'POST', body: { caption: 'hello', placement: 'reel', account_id: 7, media_url: 'https://cdn.example.com/v.mp4' } });
  });

  test('a lost lease before sending sends nothing', async () => {
    const muapi = vi.fn();
    const { d } = deps({ muapi, allow: () => false });
    const out = await processTarget(row(), post(), d);
    expect(out.kind).toBe('lease_lost');
    expect(muapi).not.toHaveBeenCalled();
  });

  test('a network error is an unknown outcome and is never retried', async () => {
    const muapi = vi.fn(async () => { throw new Error('socket hang up'); });
    const { d, patches } = deps({ muapi });
    const out = await processTarget(row(), post(), d);
    expect(out).toMatchObject({ kind: 'outcome_unknown', final: true });
    expect(patches.at(-1)).toMatchObject({ status: 'outcome_unknown' });
    expect(muapi).toHaveBeenCalledTimes(1);
  });

  test('a 502 with no request id is an unknown outcome', async () => {
    const { d, patches } = deps({ muapi: vi.fn(async () => res(502, {})) });
    const out = await processTarget(row(), post(), d);
    expect(out.kind).toBe('outcome_unknown');
    expect(patches.at(-1).status).toBe('outcome_unknown');
  });

  test('a 2xx reply without a request id is unknown, not published', async () => {
    const { d } = deps({ muapi: vi.fn(async () => res(200, { hello: 'world' })) });
    expect((await processTarget(row(), post(), d)).kind).toBe('outcome_unknown');
  });

  test('429 schedules a retry that honours Retry-After and clears the send marker', async () => {
    const { d, patches, clock } = deps({ muapi: vi.fn(async () => res(429, {}, { retryAfterSeconds: 600 })) });
    const out = await processTarget(row({ attempts: 1 }), post(), d);
    expect(out).toMatchObject({ kind: 'retry_scheduled', final: false, throttleSeconds: 600 });
    const last = patches.at(-1);
    expect(last).toMatchObject({ status: 'retry_scheduled', error_code: 'rate_limited', submit_started_at: null });
    expect(Date.parse(last.next_attempt_at)).toBe(clock.t + 600_000);
  });

  test('429 on the last attempt fails instead of retrying forever', async () => {
    const { d, patches } = deps({ muapi: vi.fn(async () => res(429, {})) });
    const out = await processTarget(row({ attempts: 3 }), post(), d);
    expect(out).toMatchObject({ kind: 'failed', final: true });
    expect(patches.at(-1).status).toBe('failed');
  });

  test.each([
    [401, 'authorization_required'], [404, 'authorization_required'], [402, 'failed'], [403, 'failed'], [422, 'failed'],
  ])('%i stops without retrying', async (status, kind) => {
    const muapi = vi.fn(async () => res(status, {}));
    const { d } = deps({ muapi });
    const out = await processTarget(row(), post(), d);
    expect(out.kind).toBe(kind);
    expect(muapi).toHaveBeenCalledTimes(1);
  });

  test('a row that already shows a send in progress is never sent again', async () => {
    const muapi = vi.fn();
    const { d } = deps({ muapi });
    const out = await processTarget(row({ submit_started_at: '2026-12-11T11:59:00Z' }), post(), d);
    expect(out.kind).toBe('outcome_unknown');
    expect(muapi).not.toHaveBeenCalled();
  });

  test('a video file that has gone missing fails the destination with a clear reason and sends nothing', async () => {
    const muapi = vi.fn();
    const { d, patches } = deps({ muapi });
    const out = await processTarget(row(), post({ media_url: '' }), d);
    expect(out).toMatchObject({ kind: 'failed', code: 'invalid_media' });
    expect(out.message).toMatch(/no longer available/);
    expect(patches.at(-1).status).toBe('failed');
    expect(muapi).not.toHaveBeenCalled();
  });

  test('Instagram gets the post thumbnail (signed at publish time) as its cover', async () => {
    const muapi = vi.fn(async (p) => (p.startsWith('predictions') ? res(200, { status: 'completed', output: {} }) : res(200, { request_id: 'r1' })));
    const { d } = deps({ muapi });
    await processTarget(row({ platform: 'instagram', payload: { caption: 'c' } }), post({ thumbnail_url: 'https://signed.example/t.jpg?token=fresh' }), d);
    expect(muapi.mock.calls[0][1].body).toMatchObject({ cover_url: 'https://signed.example/t.jpg?token=fresh' });
  });

  test('a non-https media link is refused before any send', async () => {
    const muapi = vi.fn();
    const { d } = deps({ muapi });
    const out = await processTarget(row(), post({ media_url: 'http://x.example/v.mp4' }), d);
    expect(out).toMatchObject({ kind: 'failed', code: 'invalid_media' });
    expect(muapi).not.toHaveBeenCalled();
  });
});

describe('processTarget: following an accepted post', () => {
  test('accepted requests are polled until completed and never re-sent', async () => {
    let polls = 0;
    const muapi = vi.fn(async (path) => {
      if (path.startsWith('predictions')) { polls++; return polls < 3 ? res(200, { status: 'processing' }) : res(200, { status: 'completed', output: { url: 'https://facebook.com/p/9' } }); }
      return res(200, { request_id: 'r1' });
    });
    const { d, patches } = deps({ muapi });
    const out = await processTarget(row(), post(), d);
    expect(out).toMatchObject({ kind: 'published', url: 'https://facebook.com/p/9' });
    expect(muapi.mock.calls.filter(([p]) => p === 'facebook-publish')).toHaveLength(1);
    expect(patches.some((p) => p.status === 'submitted' && p.request_id === 'r1')).toBe(true);
  });

  test('a row that already has a request id only polls', async () => {
    const muapi = vi.fn(async () => res(200, { status: 'completed', output: { url: 'https://facebook.com/p/1' } }));
    const { d } = deps({ muapi });
    const out = await processTarget(row({ status: 'submitted', request_id: 'r9', submitted_at: '2026-12-11T11:59:00Z' }), post(), d);
    expect(out.kind).toBe('published');
    expect(muapi.mock.calls.map(([p]) => p)).toEqual(['predictions/r9/result']);
  });

  test('a rejected post is failed with the platform reason', async () => {
    const muapi = vi.fn(async (p) => (p.startsWith('predictions') ? res(200, { status: 'failed', error: 'video too long' }) : res(200, { request_id: 'r1' })));
    const { d, patches } = deps({ muapi });
    const out = await processTarget(row(), post(), d);
    expect(out).toMatchObject({ kind: 'failed', code: 'platform_rejected' });
    expect(patches.at(-1).last_error).toContain('video too long');
  });

  test('a lookup that cannot succeed (404) is an unknown outcome, never a failure that invites a re-send', async () => {
    const muapi = vi.fn(async (p) => (p.startsWith('predictions') ? res(404, {}) : res(200, { request_id: 'r1' })));
    const { d, patches } = deps({ muapi });
    const out = await processTarget(row(), post(), d);
    expect(out).toMatchObject({ kind: 'outcome_unknown', code: 'lookup_failed' });
    expect(patches.at(-1).status).toBe('outcome_unknown');
  });

  test('transient lookup errors just try again', async () => {
    let n = 0;
    const muapi = vi.fn(async (p) => {
      if (!p.startsWith('predictions')) return res(200, { request_id: 'r1' });
      n++;
      if (n === 1) throw new Error('timeout');
      if (n === 2) return res(503, {});
      return res(200, { status: 'completed', output: {} });
    });
    const { d } = deps({ muapi });
    expect((await processTarget(row(), post(), d)).kind).toBe('published');
  });

  test('out of time keeps the post submitted and short-leases it for the next run', async () => {
    const muapi = vi.fn(async (p) => (p.startsWith('predictions') ? res(200, { status: 'processing' }) : res(200, { request_id: 'r1' })));
    const { d, patches } = deps({ muapi, d: { deadline: T0 + 6_000 } });
    const out = await processTarget(row(), post(), d);
    expect(out).toMatchObject({ kind: 'submitted', final: false });
    expect(patches.at(-1)).toHaveProperty('locked_until');
    expect(patches.every((p) => p.status !== 'failed')).toBe(true);
  });

  test('no final result after two hours becomes unknown', async () => {
    const muapi = vi.fn(async () => res(200, { status: 'processing' }));
    const { d } = deps({ muapi });
    const out = await processTarget(row({ status: 'submitted', request_id: 'r1', submitted_at: new Date(T0 - 3 * 3600_000).toISOString() }), post(), d);
    expect(out).toMatchObject({ kind: 'outcome_unknown', code: 'no_final_result' });
  });

  test('the two-hour cutoff also applies when every lookup keeps failing (429 / 5xx / network)', async () => {
    for (const failing of [async () => res(429, {}), async () => res(503, {}), async () => { throw new Error('network'); }]) {
      const { d } = deps({ muapi: vi.fn(failing) });
      const out = await processTarget(row({ status: 'submitted', request_id: 'r1', submitted_at: new Date(T0 - 3 * 3600_000).toISOString() }), post(), d);
      expect(out).toMatchObject({ kind: 'outcome_unknown', code: 'no_final_result' });
    }
  });

  test('one destination makes a bounded number of lookups per run and is re-leased briefly, not held for the whole run', async () => {
    const muapi = vi.fn(async () => res(200, { status: 'processing' }));
    const { d, patches } = deps({ muapi });
    const out = await processTarget(row({ status: 'submitted', request_id: 'r1', submitted_at: new Date(T0 - 60_000).toISOString() }), post(), d);
    expect(out).toMatchObject({ kind: 'submitted', final: false });
    expect(muapi.mock.calls.length).toBeLessThanOrEqual(4);
    expect(patches.at(-1).locked_until).toBeTruthy();
  });

  test('losing the lease mid-follow stops writing', async () => {
    const muapi = vi.fn(async (p) => (p.startsWith('predictions') ? res(200, { status: 'completed', output: {} }) : res(200, { request_id: 'r1' })));
    const { d } = deps({ muapi, allow: (patch) => !(patch.status === 'published') });
    expect((await processTarget(row(), post(), d)).kind).toBe('lease_lost');
  });
});

describe('YouTube thumbnail', () => {
  const ytRow = () => row({ platform: 'youtube', payload: { title: 'T' } });
  const thumbPost = () => post({ thumbnail_url: 'https://cdn.example.com/t.jpg' });
  const mk = (thumbReply) => vi.fn(async (path) => {
    if (path === 'youtube-publish') return res(200, { request_id: 'r1' });
    if (path === 'predictions/r1/result') return res(200, { status: 'completed', output: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } });
    if (path === 'youtube-set-thumbnail') return thumbReply;
    return res(200, { status: 'completed' });
  });

  test('sets the thumbnail after the video is live and records it', async () => {
    const muapi = mk(res(200, { request_id: 't1' }));
    const { d, patches } = deps({ muapi });
    const out = await processTarget(ytRow(), thumbPost(), d);
    expect(out.kind).toBe('published');
    expect(muapi).toHaveBeenCalledWith('youtube-set-thumbnail', { method: 'POST', body: { account_id: 7, video_id: 'dQw4w9WgXcQ', thumbnail_url: 'https://cdn.example.com/t.jpg' } });
    expect(patches.some((p) => p.result?.thumb === 'submitting')).toBe(true);
    expect(patches.at(-1).result.thumb).toBe('set');
  });

  test('a thumbnail failure never fails the published video', async () => {
    const { d, patches } = deps({ muapi: mk(res(403, {})) });
    const out = await processTarget(ytRow(), thumbPost(), d);
    expect(out.kind).toBe('published');
    expect(patches.at(-1).result.thumb).toBe('failed');
    expect(patches.filter((p) => p.status).map((p) => p.status).at(-1)).toBe('published');
  });

  test('no thumbnail means no extra call', async () => {
    const muapi = mk(res(200, {}));
    const { d } = deps({ muapi });
    await processTarget(ytRow(), post(), d);
    expect(muapi.mock.calls.some(([p]) => p === 'youtube-set-thumbnail')).toBe(false);
  });
});

describe('redaction', () => {
  test('the key never reaches a stored error', async () => {
    const { d, patches } = deps({ muapi: vi.fn(async () => { throw new Error(`failed with ${KEY}`); }) });
    await processTarget(row(), post(), d);
    expect(JSON.stringify(patches)).not.toContain(KEY);
  });
});

describe('notifications', () => {
  test('published and failed have distinct de-duplicated keys', () => {
    const pub = notificationFor(row(), { kind: 'published', final: true, url: 'https://x.example/p' });
    expect(pub).toMatchObject({ type: 'post_published', dedupe_key: 'target:t1:published' });
    const bad = notificationFor(row(), { kind: 'failed', final: true, message: 'nope' });
    expect(bad).toMatchObject({ type: 'post_failed', dedupe_key: 'target:t1:failed' });
    const unk = notificationFor(row(), { kind: 'outcome_unknown', final: true, message: 'check' });
    expect(unk.title).toMatch(/needs your attention/);
  });
  test('non-final outcomes send nothing', () => {
    expect(notificationFor(row(), { kind: 'retry_scheduled', final: false })).toBeNull();
    expect(notificationFor(row(), { kind: 'submitted', final: false })).toBeNull();
  });
});

// ---------------------------------------------------------------- a full pass against a fake database
function fakeDb(rows, over = {}) {
  const store = new Map(rows.map((r) => [r.id, { ...r }]));
  const calls = { release: [], notify: [], refresh: [], claimed: 0 };
  const keys = over.keys ?? { user_a: KEY };
  let paused = over.paused ?? false;
  const claimable = () => [...store.values()].filter((r) => ['scheduled', 'retry_scheduled', 'submitted'].includes(r.status) && !r.claimed);
  return {
    store, calls,
    db: {
      state: async () => ({ paused }),
      recoverStuck: async () => ({ outcome_unknown: 0, released: 0 }),
      claim: async (limit) => {
        const batch = claimable().slice(0, limit);
        for (const r of batch) { r.claimed = true; r.status = r.status === 'submitted' ? 'submitted' : 'processing'; r.attempts = (r.attempts ?? 0) + (r.request_id ? 0 : 1); }
        calls.claimed += batch.length;
        return batch.map((r) => ({ ...r }));
      },
      loadPost: async () => post(),
      readKey: async (u) => keys[u] ?? null,
      update: async (id, _w, patch) => { const r = store.get(id); Object.assign(r, patch); return true; },
      release: async (id, next) => { calls.release.push([id, next]); const r = store.get(id); r.claimed = false; r.status = 'scheduled'; r.attempts -= 1; },
      refreshPost: async (p) => { calls.refresh.push(p); },
      notify: async (n) => { calls.notify.push(n); },
      sweepKeys: async () => 0,
      sweepMedia: async (limit) => { calls.sweeps = (calls.sweeps ?? 0) + 1; return over.mediaToSweep ? Math.min(limit, over.mediaToSweep) : 0; },
    },
    setPaused: (v) => { paused = v; },
  };
}

const passDeps = (muapi, over = {}) => {
  const clock = { t: T0 };
  return {
    clock,
    d: {
      workerId: 'w1', budgetMs: 45_000, now: () => clock.t, sleep: async (ms) => { clock.t += ms; }, random: () => 0.5,
      muapiFor: () => muapi, spacingMs: 0, ...over,
    },
  };
};
const okMuapi = () => vi.fn(async (p) => (p.startsWith('predictions') ? res(200, { status: 'completed', output: { url: 'https://facebook.com/p/1' } }) : res(200, { request_id: `r-${Math.random()}` })));

describe('runWorkerPass', () => {
  test('paused: nothing is claimed or sent', async () => {
    const f = fakeDb([row({ id: 'a', status: 'scheduled' })], { paused: true });
    const muapi = okMuapi();
    const { d } = passDeps(muapi);
    const s = await runWorkerPass(f.db, d);
    expect(s.paused).toBe(true);
    expect(f.calls.claimed).toBe(0);
    expect(muapi).not.toHaveBeenCalled();
  });

  test('an empty queue makes no MuAPI calls', async () => {
    const f = fakeDb([]);
    const muapi = okMuapi();
    const { d } = passDeps(muapi);
    const s = await runWorkerPass(f.db, d);
    expect(s.claimed).toBe(0);
    expect(muapi).not.toHaveBeenCalled();
  });

  test('publishes every due destination once and notifies each owner', async () => {
    const rows = ['a', 'b', 'c'].map((id) => row({ id, status: 'scheduled', attempts: 0 }));
    const f = fakeDb(rows);
    const muapi = okMuapi();
    const { d } = passDeps(muapi);
    const s = await runWorkerPass(f.db, d);
    expect(s.outcomes.published).toBe(3);
    expect(muapi.mock.calls.filter(([p]) => p === 'facebook-publish')).toHaveLength(3);
    expect(f.calls.notify.map((n) => n.type)).toEqual(['post_published', 'post_published', 'post_published']);
    expect([...f.store.values()].every((r) => r.status === 'published')).toBe(true);
  });

  test('missing key: nothing is sent and the destination asks for authorization', async () => {
    const f = fakeDb([row({ id: 'a', status: 'scheduled', attempts: 0 })], { keys: {} });
    const muapi = okMuapi();
    const { d } = passDeps(muapi);
    const s = await runWorkerPass(f.db, d);
    expect(s.outcomes.authorization_required).toBe(1);
    expect(muapi).not.toHaveBeenCalled();
    expect(f.store.get('a')).toMatchObject({ status: 'authorization_required', error_code: 'no_key' });
  });

  test("one owner's key is never used for another owner's post", async () => {
    const f = fakeDb([row({ id: 'a', clerk_user_id: 'user_a', attempts: 0, status: 'scheduled' }), row({ id: 'b', clerk_user_id: 'user_b', attempts: 0, status: 'scheduled' })], { keys: { user_a: 'key_A_secret', user_b: 'key_B_secret' } });
    const used = [];
    const { d } = passDeps(null, {
      muapiFor: (key) => async (p) => { used.push(key); return p.startsWith('predictions') ? res(200, { status: 'completed', output: {} }) : res(200, { request_id: 'r' }); },
    });
    await runWorkerPass(f.db, d);
    expect(new Set(used)).toEqual(new Set(['key_A_secret', 'key_B_secret']));
    expect(used.slice(0, 2)).toEqual(['key_A_secret', 'key_A_secret']);
  });

  test('429 pauses submissions: untouched destinations are handed back without using an attempt', async () => {
    const f = fakeDb(['a', 'b', 'c'].map((id) => row({ id, status: 'scheduled', attempts: 0 })));
    const muapi = vi.fn(async () => res(429, {}, { retryAfterSeconds: 300 }));
    const { d } = passDeps(muapi);
    const s = await runWorkerPass(f.db, d);
    expect(muapi).toHaveBeenCalledTimes(1);
    expect(s.released).toBe(2);
    expect(f.store.get('a').status).toBe('retry_scheduled');
    expect(f.calls.release).toHaveLength(2);
    expect(f.store.get('b').attempts).toBe(0);
  });

  test('the time budget stops new submissions and releases the rest', async () => {
    const f = fakeDb(['a', 'b', 'c'].map((id) => row({ id, status: 'scheduled', attempts: 0 })));
    const clock = { t: T0 };
    const muapi = vi.fn(async (p) => { clock.t += 30_000; return p.startsWith('predictions') ? res(200, { status: 'completed', output: {} }) : res(200, { request_id: 'r' }); });
    const { d } = passDeps(muapi, { now: () => clock.t, sleep: async (ms) => { clock.t += ms; } });
    const s = await runWorkerPass(f.db, d);
    expect(s.stoppedEarly).toBe(true);
    expect(s.released).toBeGreaterThan(0);
    expect(s.outcomes.published).toBe(1);
  });

  test('a notification failure never changes the publishing result', async () => {
    const f = fakeDb([row({ id: 'a', status: 'scheduled', attempts: 0 })]);
    f.db.notify = async () => { throw new Error('db down'); };
    const { d } = passDeps(okMuapi());
    const s = await runWorkerPass(f.db, d);
    expect(s.outcomes.published).toBe(1);
  });

  test('already-submitted posts are only polled, never sent again', async () => {
    const f = fakeDb([row({ id: 'a', status: 'submitted', request_id: 'r7', submitted_at: new Date(T0 - 60_000).toISOString(), attempts: 1 })]);
    const muapi = okMuapi();
    const { d } = passDeps(muapi);
    await runWorkerPass(f.db, d);
    expect(muapi.mock.calls.map(([p]) => p)).toEqual(['predictions/r7/result']);
  });

  test('stale uploaded files are cleaned up after the posts, in bounded batches', async () => {
    const f = fakeDb([row({ id: 'a', status: 'scheduled', attempts: 0 })], { mediaToSweep: 7 });
    const { d } = passDeps(okMuapi());
    const s = await runWorkerPass(f.db, d);
    expect(s.outcomes.published).toBe(1);
    expect(s.mediaDeleted).toBe(7);
    expect(f.calls.sweeps).toBe(1);
  });

  test('a failing cleanup never affects publishing', async () => {
    const f = fakeDb([row({ id: 'a', status: 'scheduled', attempts: 0 })]);
    f.db.sweepMedia = async () => { throw new Error('storage down'); };
    const { d } = passDeps(okMuapi());
    const s = await runWorkerPass(f.db, d);
    expect(s.outcomes.published).toBe(1);
    expect(s.mediaDeleted).toBe(0);
  });

  test('cleanup is skipped when the time budget is spent', async () => {
    const f = fakeDb([]);
    const clock = { t: T0 };
    const { d } = passDeps(okMuapi(), { now: () => { clock.t += 40_000; return clock.t; } });
    await runWorkerPass(f.db, d);
    expect(f.calls.sweeps ?? 0).toBe(0);
  });

  test('a removed post fails its destination without any send', async () => {
    const f = fakeDb([row({ id: 'a', status: 'scheduled', attempts: 0 })]);
    f.db.loadPost = async () => null;
    const muapi = okMuapi();
    const { d } = passDeps(muapi);
    const s = await runWorkerPass(f.db, d);
    expect(s.outcomes.failed).toBe(1);
    expect(muapi).not.toHaveBeenCalled();
  });
});

describe('run record', () => {
  const summary = (o = {}) => ({
    paused: false, recovered: { outcome_unknown: 1, released: 2 }, claimed: 5, outcomes: { published: 4, failed: 1 }, released: 3,
    keysDeleted: 1, mediaDeleted: 2, stoppedEarly: true, ...o,
  });

  test('a finished run is recorded with its numbers and no error', () => {
    const r = runRecord(T0, T0 + 1234, { summary: summary() });
    expect(r).toEqual({
      started_at: '2026-12-11T12:00:00.000Z', duration_ms: 1234, ok: true, paused: false, claimed: 5, recovered_unknown: 1,
      recovered_released: 2, released: 3, keys_deleted: 1, media_deleted: 2, stopped_early: true, outcomes: { published: 4, failed: 1 }, error: null,
    });
  });

  test('a post that failed inside a finished run does not make the run itself a failure', () => {
    expect(runRecord(T0, T0 + 10, { summary: summary({ outcomes: { failed: 5 } }) }).ok).toBe(true);
  });

  test('a run that threw is recorded as failed with a short message', () => {
    const r = runRecord(T0, T0 + 50, { error: new Error('connection refused') });
    expect(r).toMatchObject({ ok: false, error: 'connection refused', claimed: 0, duration_ms: 50 });
  });

  test('the error is cut, and a customer key in it is redacted', () => {
    const r = runRecord(T0, T0 + 5, { error: new Error(`failed with ${KEY} ${'x'.repeat(500)}`) }, [KEY]);
    expect(r.error).not.toContain(KEY);
    expect(r.error).toContain('[redacted]');
    expect(r.error.length).toBeLessThanOrEqual(200);
  });

  test('an error with no message is still recorded as a failure', () => {
    expect(runRecord(T0, T0 + 5, { error: undefined }).error).toBe('run_failed');
    expect(runRecord(T0, T0 + 5, { error: new Error('') }).ok).toBe(false);
  });

  test('a clock that went backwards never gives a negative duration', () => {
    expect(runRecord(T0, T0 - 500, { summary: summary() }).duration_ms).toBe(0);
  });

  test('the record carries only numbers and a short error: no field a caption, address or key could be in', () => {
    const r = runRecord(T0, T0 + 5, { summary: summary() });
    expect(Object.keys(r).sort()).toEqual([
      'claimed', 'duration_ms', 'error', 'keys_deleted', 'media_deleted', 'ok', 'outcomes', 'paused', 'recovered_released',
      'recovered_unknown', 'released', 'started_at', 'stopped_early',
    ]);
  });
});
