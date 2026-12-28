/**
 * AG-01 channel snapshot over the bridge: host side (verifier + runner) and Postmill side (channelSync). Windows, the host's MuAPI read and
 * Postmill's backend are all in-memory stand-ins; nothing here talks to MuAPI or to a network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHANNEL_PLATFORM_IDS, CHANNEL_SYNC_STATUSES, MAX_CHANNEL_ACCOUNTS, buildEnvelope, parseEnvelope, validatePayload,
  type BridgeAppId, type BridgeMessage, type ChannelsSnapshotPayload,
} from '../src/protocol';
import { createRenderBridgeHost, type HostRuntime } from '../src/runner';
import { createHostVerifier } from '../src/verifier';
import {
  CHANNEL_SYNC_MANUAL_INTERVAL_MS, CHANNEL_SYNC_MIN_INTERVAL_MS, CHANNEL_SYNC_STORAGE_KEY, createChannelSync, resetChannelSyncMemory,
  type ChannelSyncOptions, type ChannelSyncSubmission,
} from '../src/channelSync';
import { CHANNEL_PLATFORMS, CHANNEL_SYNC_STATUSES as MUAPI_STATUSES, MAX_CHANNELS } from '../../muapi/src/publish/channelRows';
import { Clock, POSTMILL, POSTMILL_GO, hmacKeys } from './helpers';

const FETCHED = '2026-12-17T10:00:00.000Z'
const snap = (over: Partial<ChannelsSnapshotPayload> = {}): ChannelsSnapshotPayload => ({
  status: 'ok', ignored: 0, fetchedAt: FETCHED,
  accounts: [{ id: '11', platform: 'youtube', name: 'Main', usable: true }, { id: '12', platform: 'x', usable: false }], ...over,
});
const REQ_ID = 'c0123456789abcdef';
const request = (o: { reason?: 'load' | 'refresh'; appId?: BridgeAppId; batchId?: string; now?: number; token?: string } = {}) =>
  buildEnvelope('channels.request', o.appId ?? 'smartvid', o.batchId ?? REQ_ID, { reason: o.reason ?? 'load' }, { now: o.now, token: o.token });

describe('protocol: channels.snapshot validation', () => {
  const ok = (p: unknown) => validatePayload('channels.snapshot', p);
  it('accepts ok, empty and every failure status', () => {
    expect(ok(snap())).toBeNull();
    for (const status of CHANNEL_SYNC_STATUSES.filter((s) => s !== 'ok')) expect(ok(snap({ status, accounts: [] })), status).toBeNull();
  });
  it('rejects malformed snapshots', () => {
    const bad: Array<[string, unknown]> = [
      ['unknown status', snap({ status: 'weird' as never })],
      ['ok with no accounts', snap({ accounts: [] })],
      ['empty with accounts', snap({ status: 'empty' })],
      ['no_key with accounts', snap({ status: 'no_key' })],
      ['too many accounts', snap({ accounts: Array.from({ length: MAX_CHANNEL_ACCOUNTS + 1 }, (_, i) => ({ id: `a${i}`, platform: 'x' as const, usable: true })) })],
      ['duplicate ids', snap({ accounts: [{ id: '1', platform: 'x', usable: true }, { id: '1', platform: 'youtube', usable: true }] })],
      ['unknown platform', snap({ accounts: [{ id: '1', platform: 'bluesky' as never, usable: true }] })],
      ['usable not boolean', snap({ accounts: [{ id: '1', platform: 'x', usable: 'yes' as never }] })],
      ['empty id', snap({ accounts: [{ id: '', platform: 'x', usable: true }] })],
      ['long id', snap({ accounts: [{ id: 'x'.repeat(129), platform: 'x', usable: true }] })],
      ['long name', snap({ accounts: [{ id: '1', platform: 'x', name: 'n'.repeat(121), usable: true }] })],
      ['extra account field', snap({ accounts: [{ id: '1', platform: 'x', usable: true, organizationId: 'org-b' } as never] })],
      ['extra snapshot field', { ...snap(), organizationId: 'org-b' }],
      ['bad ignored', snap({ ignored: -1 })],
      ['bad fetchedAt', snap({ fetchedAt: 'yesterday' })],
      ['accounts not an array', { ...snap(), accounts: 'x' }],
      ['not an object', null],
    ];
    for (const [label, p] of bad) expect(ok(p), label).not.toBeNull();
  });
  it('channels.request takes exactly a reason', () => {
    expect(validatePayload('channels.request', { reason: 'load' })).toBeNull();
    expect(validatePayload('channels.request', { reason: 'refresh' })).toBeNull();
    expect(validatePayload('channels.request', { reason: 'poll' })).not.toBeNull();
    expect(validatePayload('channels.request', {})).not.toBeNull();
    expect(validatePayload('channels.request', { reason: 'load', extra: 1 })).not.toBeNull();
  });
  it('the envelope guard refuses a snapshot that carries a key-shaped value or a non-https URL, in either direction', () => {
    const now = Date.now();
    const to = (payload: unknown) => parseEnvelope(buildEnvelope('channels.snapshot', 'smartvid', REQ_ID, payload as never, { now }), { direction: 'to-postmill', now });
    expect(to(snap()).ok).toBe(true);
    expect(to(snap({ accounts: [{ id: '1', platform: 'x', name: 'sk-abcdefghijklmnopqrstuvwxyz', usable: true }] })).ok).toBe(false);
    expect(to(snap({ accounts: [{ id: '1', platform: 'x', name: 'http://evil.example/a', usable: true }] })).ok).toBe(false);
    expect(to({ ...snap(), apiKey: 'x' }).ok).toBe(false);
    // direction: the host speaks snapshots, Postmill speaks requests
    expect(parseEnvelope(request({ now }), { direction: 'to-postmill', now }).ok).toBe(false);
    expect(parseEnvelope(buildEnvelope('channels.snapshot', 'smartvid', REQ_ID, snap(), { now }), { direction: 'to-host', now }).ok).toBe(false);
  });
  it('the protocol copies of the constants equal the MuAPI package (no drift)', () => {
    expect([...CHANNEL_SYNC_STATUSES]).toEqual([...MUAPI_STATUSES]);
    expect([...CHANNEL_PLATFORM_IDS].sort()).toEqual(Object.keys(CHANNEL_PLATFORMS).sort());
    expect(MAX_CHANNEL_ACCOUNTS).toBe(MAX_CHANNELS);
  });
});

// ---- host side ---------------------------------------------------------------------------------------------------------------------

function hostRig(o: { discover?: HostRuntime<unknown>['discoverChannels'] | null; clock?: Clock } = {}) {
  const clock = o.clock ?? new Clock();
  const keys = hmacKeys();
  const posted: Array<{ origin: string; message: BridgeMessage; to: unknown }> = [];
  const rejected: string[] = [];
  const discover = vi.fn(o.discover === undefined ? async () => snap() : (o.discover ?? undefined) as never);
  const host = createRenderBridgeHost<unknown>({
    verifier: createHostVerifier({ now: clock.now, apps: { smartvid: { origins: [POSTMILL], key: keys.verify }, go: { origins: [POSTMILL_GO], key: keys.verify } } }),
    issueToken: async () => { throw new Error('channels need no token'); },
    masters: [], resolveMaster: async () => null,
    buildProjects: () => ({ projects: [], counts: { rows: 0, ready: 0, invalid: 0, duplicates: 0 } }),
    reshapeAspect: (p) => p, createQueue: () => { throw new Error('unused'); }, exportVideo: async () => { throw new Error('unused'); },
    ...(o.discover === null ? {} : { discoverChannels: discover as never }),
    postTo: (to, message, origin) => { posted.push({ to, origin, message }); },
    now: clock.now,
    onEvent: (e) => { if (e.kind === 'rejected') rejected.push(e.code); },
  });
  const win = { name: 'postmill-window' };
  return {
    host, posted, rejected, discover, clock, win,
    send: (env: unknown, origin = POSTMILL) => host.handleEvent({ origin, data: env, source: win }),
    ofType: <T extends BridgeMessage['type']>(t: T) => posted.filter((p) => p.message.type === t).map((p) => p.message) as Array<Extract<BridgeMessage, { type: T }>>,
  };
}

describe('host: channels.request', () => {
  it('answers an allowed origin with the snapshot, to that origin only, with the request id echoed', async () => {
    const r = hostRig();
    await r.send(request({ now: r.clock.t }));
    expect(r.discover).toHaveBeenCalledTimes(1);
    expect(r.posted).toHaveLength(1);
    expect(r.posted[0].origin).toBe(POSTMILL);
    expect(r.posted[0].to).toBe(r.win);
    const [m] = r.ofType('channels.snapshot');
    expect(m.batchId).toBe(REQ_ID);
    expect(m.appId).toBe('smartvid');
    expect(m.payload).toEqual(snap());
    expect(m.token).toBeUndefined();
  });

  it('does nothing and says nothing for an origin that is not allowed (no MuAPI read)', async () => {
    const r = hostRig();
    for (const origin of ['https://evil.example', 'http://postmill.smartvid.app', 'https://postmill.smartvid.app.evil.example', 'null']) await r.send(request({ now: r.clock.t }), origin);
    expect(r.discover).not.toHaveBeenCalled();
    expect(r.posted).toHaveLength(0);
    expect(r.rejected.every((c) => c === 'bad-origin')).toBe(true);
  });

  it('an origin allowed for the other app cannot speak as this one', async () => {
    const r = hostRig();
    await r.send(request({ now: r.clock.t, appId: 'smartvid' }), POSTMILL_GO);
    expect(r.discover).not.toHaveBeenCalled();
    expect(r.rejected).toEqual(['bad-origin']);
  });

  it('refuses malformed, expired, over-long-lived, token-carrying and replayed requests', async () => {
    const r = hostRig();
    const bad = (e: unknown) => r.send(e);
    await bad({ ...request({ now: r.clock.t }), payload: { reason: 'poll' } });
    await bad({ ...request({ now: r.clock.t }), expiresAt: r.clock.t - 1 });
    await bad({ ...request({ now: r.clock.t }), expiresAt: r.clock.t + 10 * 60_000 });
    await bad(request({ now: r.clock.t, token: 'a.b.c' }));
    await bad({ ...request({ now: r.clock.t }), extra: 1 });
    await bad({ ...request({ now: r.clock.t }), payload: { reason: 'load', apiKey: 'x' } });
    expect(r.discover).not.toHaveBeenCalled();
    const ok = request({ now: r.clock.t });
    await r.send(ok);
    await r.send(ok); // replay
    expect(r.discover).toHaveBeenCalledTimes(1);
    expect(r.rejected).toContain('replay');
  });

  it('shares one MuAPI read between concurrent requests and answers each', async () => {
    let release!: (s: ChannelsSnapshotPayload) => void;
    const r = hostRig({ discover: () => new Promise((res) => { release = res; }) });
    const a = r.send(request({ now: r.clock.t, batchId: 'c0000000000000001' }));
    const b = r.send(request({ now: r.clock.t, batchId: 'c0000000000000002' }));
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    release(snap());
    await Promise.all([a, b]);
    expect(r.discover).toHaveBeenCalledTimes(1);
    expect(r.ofType('channels.snapshot').map((m) => m.batchId).sort()).toEqual(['c0000000000000001', 'c0000000000000002']);
  });

  it('rate-limits one origin to six requests a minute, then allows more', async () => {
    const r = hostRig();
    for (let i = 0; i < 8; i++) await r.send(request({ now: r.clock.t, batchId: `c00000000000000${i}x` }));
    expect(r.discover).toHaveBeenCalledTimes(6);
    expect(r.ofType('error').map((m) => m.payload.code)).toEqual(['rate-limited', 'rate-limited']);
    r.clock.advance(61_000);
    await r.send(request({ now: r.clock.t, batchId: 'c0000000000000009' }));
    expect(r.discover).toHaveBeenCalledTimes(7);
  });

  it('a host without the hook answers channels-unavailable', async () => {
    const r = hostRig({ discover: null });
    await r.send(request({ now: r.clock.t }));
    expect(r.ofType('error')[0].payload).toMatchObject({ code: 'channels-unavailable', fatal: false });
  });

  it('a failing read answers channels-failed without leaking the cause', async () => {
    const r = hostRig({ discover: async () => { throw new Error('boom sk-abcdefghijklmnopqrstuvwxyz'); } });
    await r.send(request({ now: r.clock.t }));
    const [e] = r.ofType('error');
    expect(e.payload.code).toBe('channels-failed');
    expect(JSON.stringify(e)).not.toContain('sk-');
  });

  it('non-ok statuses travel as snapshots (the host reports "no key" and "rate limited" as values)', async () => {
    for (const status of ['no_key', 'rate_limited', 'provider_error', 'unauthorized', 'empty'] as const) {
      const r = hostRig({ discover: async () => snap({ status, accounts: [] }) });
      await r.send(request({ now: r.clock.t }));
      expect(r.ofType('channels.snapshot')[0].payload.status).toBe(status);
    }
  });

  it('an account name that trips the content guard is dropped, not the whole list', async () => {
    const r = hostRig({ discover: async () => snap({ accounts: [{ id: '1', platform: 'youtube', name: 'sk-abcdefghijklmnopqrstuvwxyz', usable: true }, { id: '2', platform: 'x', name: 'http://x.example', usable: true }] }) });
    await r.send(request({ now: r.clock.t }));
    expect(r.ofType('channels.snapshot')[0].payload.accounts).toEqual([{ id: '1', platform: 'youtube', usable: true }, { id: '2', platform: 'x', usable: true }]);
  });

  it('a snapshot that can never be valid is not sent (an `ok` with nothing in it)', async () => {
    const r = hostRig({ discover: async () => snap({ accounts: [] }) });
    await r.send(request({ now: r.clock.t }));
    expect(r.ofType('channels.snapshot')).toHaveLength(0);
    expect(r.ofType('error')[0].payload.code).toBe('channels-failed');
  });

  describe('timeout', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    it('a read that never answers ends in channels-failed and does not block the next request', async () => {
      let calls = 0;
      const r = hostRig({ discover: () => { calls++; return calls === 1 ? new Promise(() => {}) : Promise.resolve(snap()); } });
      const p = r.send(request({ now: r.clock.t, batchId: 'c0000000000000001' }));
      await vi.advanceTimersByTimeAsync(21_000);
      await p;
      expect(r.ofType('error')[0].payload.code).toBe('channels-failed');
      await r.send(request({ now: r.clock.t + 21_000, batchId: 'c0000000000000002' }));
      expect(r.ofType('channels.snapshot')).toHaveLength(1);
    });
  });
});

// ---- Postmill side -----------------------------------------------------------------------------------------------------------------

type Listener = (e: { origin: string; data: unknown; source?: unknown }) => void;
function clientRig(o: Partial<Omit<ChannelSyncOptions, 'storage'>> & { storage?: Map<string, string> | ChannelSyncOptions['storage'] } = {}) {
  const clock = new Clock();
  const listeners = new Set<Listener>();
  const target = { posts: [] as Array<{ message: BridgeMessage; origin: string }>, postMessage(message: unknown, origin: string) { this.posts.push({ message: message as BridgeMessage, origin }); } };
  const otherWindow = { name: 'other' };
  const submitted: ChannelSyncSubmission[] = [];
  const { storage: storageOpt, ...rest } = o;
  const store: Map<string, string> | ChannelSyncOptions['storage'] = storageOpt === undefined ? new Map<string, string>() : storageOpt;
  const submit = vi.fn(async (s: ChannelSyncSubmission) => { submitted.push(s); return true; });
  const sync = createChannelSync({
    hosts: { 'https://smartvid.app': 'smartvid', 'https://go.smartvid.app': 'go' },
    target,
    listen: { addEventListener: (_t, fn) => listeners.add(fn), removeEventListener: (_t, fn) => listeners.delete(fn) },
    submit,
    storage: store instanceof Map ? { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v); } } : store,
    now: clock.now,
    timeoutMs: 1000,
    ...rest,
  });
  const reply = (over: { payload?: unknown; origin?: string; source?: unknown; appId?: BridgeAppId; batchId?: string; type?: 'channels.snapshot' | 'error'; expiresAt?: number; nonce?: string } = {}) => {
    const req = target.posts[target.posts.length - 1].message;
    const env = over.type === 'error'
      ? buildEnvelope('error', over.appId ?? 'smartvid', over.batchId ?? req.batchId, ('payload' in over ? over.payload : { code: 'channels-unavailable', message: 'no', fatal: false }) as never, { now: clock.t })
      : buildEnvelope('channels.snapshot', over.appId ?? 'smartvid', over.batchId ?? req.batchId, ('payload' in over ? over.payload : snap()) as never, { now: clock.t });
    if (over.expiresAt !== undefined) env.expiresAt = over.expiresAt;
    if (over.nonce) env.nonce = over.nonce;
    for (const l of [...listeners]) l({ origin: over.origin ?? 'https://smartvid.app', data: env, source: over.source ?? target });
    return env;
  };
  return { sync, target, listeners, submit, submitted, store, clock, reply, otherWindow };
}

describe('Postmill side: channelSync', () => {
  beforeEach(() => { resetChannelSyncMemory(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('asks every configured host origin once and stores exactly { status, accounts } from a valid snapshot', async () => {
    const c = clientRig();
    const p = c.sync.run('load');
    expect(c.target.posts.map((x) => x.origin).sort()).toEqual(['https://go.smartvid.app', 'https://smartvid.app']);
    expect(c.target.posts.every((x) => x.message.type === 'channels.request')).toBe(true);
    c.reply();
    expect(await p).toEqual({ state: 'synced', status: 'ok' });
    expect(c.submitted).toEqual([{ status: 'ok', accounts: snap().accounts }]);
    expect(Object.keys(c.submitted[0]).sort()).toEqual(['accounts', 'status']);
    expect(c.listeners.size).toBe(0);
  });

  it('ignores a snapshot from another origin, from another window, for another app, another request id, or a replayed one', async () => {
    const c = clientRig();
    const p = c.sync.run();
    c.reply({ origin: 'https://evil.example' });
    c.reply({ origin: 'https://smartvid.app.evil.example' });
    c.reply({ source: c.otherWindow });
    c.reply({ appId: 'go' }); // the smartvid origin cannot answer as `go`
    c.reply({ batchId: 'cdeadbeefdeadbeef' });
    expect(c.submit).not.toHaveBeenCalled();
    const good = c.reply();
    expect(await p).toEqual({ state: 'synced', status: 'ok' });
    expect(c.submit).toHaveBeenCalledTimes(1);
    // late replay of the accepted message: nothing is listening any more
    for (const l of [...c.listeners]) l({ origin: 'https://smartvid.app', data: good, source: c.target });
    expect(c.submit).toHaveBeenCalledTimes(1);
  });

  it('ignores malformed snapshots and times out without storing anything', async () => {
    const bad: unknown[] = [
      snap({ status: 'weird' as never }), snap({ accounts: [] }), snap({ status: 'empty' }),
      snap({ accounts: [{ id: '1', platform: 'x', name: 'sk-abcdefghijklmnopqrstuvwxyz', usable: true }] }),
      snap({ accounts: [{ id: '1', platform: 'x', name: 'https://x.example/?api_key=abc', usable: true }] }),
      { ...snap(), organizationId: 'org-b' }, 'nope', null,
    ];
    for (const payload of bad) {
      resetChannelSyncMemory();
      const c = clientRig();
      const p = c.sync.run();
      c.reply({ payload });
      vi.advanceTimersByTime(1500);
      expect(await p, JSON.stringify(payload)).toEqual({ state: 'timeout' });
      expect(c.submit).not.toHaveBeenCalled();
    }
  });

  it('ignores an expired or far-future envelope', async () => {
    const c = clientRig();
    const p = c.sync.run();
    c.reply({ expiresAt: c.clock.t - 1 });
    c.reply({ expiresAt: c.clock.t + 10 * 60_000 });
    vi.advanceTimersByTime(1500);
    expect(await p).toEqual({ state: 'timeout' });
  });

  it('a host error is reported and nothing is stored (an older host answers with an error)', async () => {
    const c = clientRig();
    const p = c.sync.run();
    c.reply({ type: 'error' });
    expect(await p).toEqual({ state: 'host-error', code: 'channels-unavailable' });
    expect(c.submit).not.toHaveBeenCalled();
  });

  it('non-ok statuses are forwarded as they are (the backend must not treat them as "no accounts")', async () => {
    for (const status of ['no_key', 'provider_error', 'rate_limited', 'unauthorized', 'empty'] as const) {
      resetChannelSyncMemory();
      const c = clientRig();
      const p = c.sync.run();
      c.reply({ payload: snap({ status, accounts: [] }) });
      expect(await p).toEqual({ state: 'synced', status });
      expect(c.submitted).toEqual([{ status, accounts: [] }]);
    }
  });

  it('reports a failed or rejected submit', async () => {
    const c = clientRig({ submit: async () => false });
    const p = c.sync.run();
    c.reply();
    expect(await p).toEqual({ state: 'submit-failed' });
    resetChannelSyncMemory();
    const d = clientRig({ submit: async () => { throw new Error('network'); } });
    const q = d.sync.run();
    d.reply();
    expect(await q).toEqual({ state: 'submit-failed' });
  });

  it('never loops: automatic runs wait five minutes, manual refreshes thirty seconds, a request in flight is never doubled', async () => {
    const c = clientRig();
    const first = c.sync.run('load');
    expect(await c.sync.run('load')).toEqual({ state: 'busy' });
    c.reply();
    await first;
    const again = await c.sync.run('load');
    expect(again).toMatchObject({ state: 'throttled' });
    expect((again as { retryAfterMs: number }).retryAfterMs).toBeLessThanOrEqual(CHANNEL_SYNC_MIN_INTERVAL_MS);
    expect(c.target.posts).toHaveLength(2); // one request per allowed origin, from one attempt
    c.clock.advance(CHANNEL_SYNC_MANUAL_INTERVAL_MS + 1);
    expect(await c.sync.run('load')).toMatchObject({ state: 'throttled' }); // still inside five minutes
    const manual = c.sync.run('refresh');
    expect(c.target.posts).toHaveLength(4);
    c.reply();
    expect(await manual).toMatchObject({ state: 'synced' });
    c.clock.advance(CHANNEL_SYNC_MIN_INTERVAL_MS + 1);
    const later = c.sync.run('load');
    expect(c.target.posts).toHaveLength(6);
    c.reply();
    expect(await later).toMatchObject({ state: 'synced' });
  });

  it('a failing host cannot cause a retry storm: the attempt is recorded when it starts', async () => {
    const c = clientRig();
    const p = c.sync.run();
    vi.advanceTimersByTime(1500);
    expect(await p).toEqual({ state: 'timeout' });
    expect(await c.sync.run()).toMatchObject({ state: 'throttled' });
    expect(c.target.posts).toHaveLength(2);
  });

  it('the throttle survives a reload (storage) and, with no storage, still holds inside one page', async () => {
    const store = new Map<string, string>();
    const a = clientRig({ storage: store });
    const p = a.sync.run();
    a.reply();
    await p;
    expect(JSON.parse(store.get(CHANNEL_SYNC_STORAGE_KEY)!)).toEqual({ at: a.clock.t });
    resetChannelSyncMemory(); // a new page load: only storage remains
    const b = clientRig({ storage: store });
    b.clock.t = a.clock.t + 1000;
    expect(await b.sync.run()).toMatchObject({ state: 'throttled' });
    expect(b.target.posts).toHaveLength(0);

    resetChannelSyncMemory();
    const n = clientRig({ storage: null });
    const q = n.sync.run();
    n.reply();
    await q;
    expect(await n.sync.run()).toMatchObject({ state: 'throttled' });
  });

  it('a recorded time in the future (clock moved back) does not block for good, and unusable storage is tolerated', async () => {
    const store = new Map<string, string>([[CHANNEL_SYNC_STORAGE_KEY, JSON.stringify({ at: Date.now() + 10 * 86_400_000 })]]);
    const c = clientRig({ storage: store });
    const p = c.sync.run();
    expect(c.target.posts).toHaveLength(2);
    c.reply();
    expect(await p).toMatchObject({ state: 'synced' });
    resetChannelSyncMemory();
    const broken = clientRig({ storage: { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } } as never });
    const q = broken.sync.run();
    broken.reply();
    expect(await q).toMatchObject({ state: 'synced' });
  });

  it('with no host window (not embedded) or no configured host it does nothing', async () => {
    const none = clientRig({ target: null });
    expect(await none.sync.run()).toEqual({ state: 'no-host' });
    const noHosts = clientRig({ hosts: {} });
    expect(await noHosts.sync.run()).toEqual({ state: 'no-host' });
    const badOrigin = clientRig({ hosts: { 'https://smartvid.app/': 'smartvid', '*': 'go' } });
    expect(await badOrigin.sync.run()).toEqual({ state: 'no-host' });
  });

  it('dispose stops listening and a late answer is not stored', async () => {
    const c = clientRig();
    const p = c.sync.run();
    c.sync.dispose();
    expect(c.listeners.size).toBe(0);
    expect(await p).toEqual({ state: 'no-host' });
    expect(await c.sync.run()).toEqual({ state: 'no-host' });
    expect(c.submit).not.toHaveBeenCalled();
  });
});
