/**
 * PUB-02 native Publish Now over the bridge: protocol, host side (verifier + runner) and Postmill side (nativePublish). The host dialog,
 * the signer and Postmill's backend are in-memory stand-ins. Nothing here publishes, signs or touches a network.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  buildEnvelope, parseEnvelope, validatePayload, type BridgeAppId, type BridgeMessage, type PublishApprovalPayload, type PublishRequestPayload,
} from '../src/protocol';
import { createRenderBridgeHost, type HostRuntime } from '../src/runner';
import { createHostVerifier } from '../src/verifier';
import { createNativePublishAsk } from '../src/nativePublish';
import { Clock, POSTMILL, POSTMILL_GO, hmacKeys } from './helpers';

const HASH = 'a'.repeat(64);
const content = { v: 1, tenantId: 'user_alice', organizationId: 'org_1', provider: 'bluesky', integrationId: 'int_1', postId: 'post_1', content: '<p>Hello</p>', media: [], settings: '{}' };
const reqPayload = (over: Partial<PublishRequestPayload> = {}): PublishRequestPayload => ({ content, contentHash: HASH, display: { accountName: 'Alice', accountHandle: 'alice.bsky.social' }, ...over } as PublishRequestPayload);
const approval = { postId: 'post_1', provider: 'bluesky', integrationId: 'int_1', organizationId: 'org_1', platforms: ['bluesky'], contentHash: HASH, approvedBy: 'user_alice', approvedAt: '2026-12-17T10:00:00.000Z', expiresAt: '2026-12-17T10:10:00.000Z', action: 'publish_now_native', signature: 'A'.repeat(86) };
const REQ = 'p0123456789abcdef';

describe('protocol: publish.request / publish.approval', () => {
  const okReq = (p: unknown) => validatePayload('publish.request', p);
  const okAns = (p: unknown) => validatePayload('publish.approval', p);
  it('accepts a well formed request and every answer shape', () => {
    expect(okReq(reqPayload())).toBeNull();
    expect(okAns({ outcome: 'approved', approval })).toBeNull();
    expect(okAns({ outcome: 'declined' })).toBeNull();
    expect(okAns({ outcome: 'failed', code: 'timeout', message: 'x' })).toBeNull();
  });
  it('rejects malformed requests (bad hash, extra keys, non-object, long names)', () => {
    for (const [label, p] of [
      ['bad hash', reqPayload({ contentHash: 'xyz' })], ['short hash', reqPayload({ contentHash: 'a'.repeat(63) })], ['no content', { contentHash: HASH }],
      ['extra field', { ...reqPayload(), apiKey: 'x' }], ['null', null], ['long handle', reqPayload({ display: { accountHandle: 'h'.repeat(201) } })],
      ['extra display key', reqPayload({ display: { accountName: 'a', token: 'x' } as never })], ['extra content key', reqPayload({ content: { ...content, extra: 1 } as never })],
    ] as Array<[string, unknown]>) expect(okReq(p), label).not.toBeNull();
  });
  it('rejects malformed answers (two platforms, extra keys, unknown outcome, non-string approval fields)', () => {
    for (const [label, p] of [
      ['two platforms', { outcome: 'approved', approval: { ...approval, platforms: ['bluesky', 'x'] } }], ['unknown outcome', { outcome: 'maybe' }],
      ['extra on approved', { outcome: 'approved', approval, extra: 1 }], ['non-string field', { outcome: 'approved', approval: { ...approval, postId: 1 } }],
      ['no approval', { outcome: 'approved' }], ['failed without code', { outcome: 'failed' }],
    ] as Array<[string, unknown]>) expect(okAns(p), label).not.toBeNull();
  });
  it('the envelope guard refuses secret-like values and non-https URLs, and enforces the direction', () => {
    const now = Date.now();
    const toHost = (payload: unknown) => parseEnvelope(buildEnvelope('publish.request', 'smartvid', REQ, payload as never, { now }), { direction: 'to-host', now });
    expect(toHost(reqPayload()).ok).toBe(true);
    expect(toHost(reqPayload({ content: { ...content, content: 'sk-abcdefghijklmnopqrstuvwxyz' } as never })).ok).toBe(false);
    expect(toHost(reqPayload({ content: { ...content, media: [{ path: 'http://x.example/a.png', alt: '' }] } as never })).ok).toBe(false);
    expect(parseEnvelope(buildEnvelope('publish.request', 'smartvid', REQ, reqPayload(), { now }), { direction: 'to-postmill', now }).ok).toBe(false);
    expect(parseEnvelope(buildEnvelope('publish.approval', 'smartvid', REQ, { outcome: 'declined' }, { now }), { direction: 'to-host', now }).ok).toBe(false);
  });
});

describe('protocol: thread publish (PORT-FIX-02 phase 2b)', () => {
  const okReq = (p: unknown) => validatePayload('publish.request', p);
  const okAns = (p: unknown) => validatePayload('publish.approval', p);
  const part = (id: string, over: Record<string, unknown> = {}) => ({ id, content: '<p>x</p>', media: [], settings: '{}', ...over });
  const thread = (over: Record<string, unknown> = {}) => ({
    v: 1, kind: 'thread', tenantId: 'user_alice', organizationId: 'org_1', provider: 'mastodon', integrationId: 'int_1', postId: 'post_1', targetId: 'post_1',
    items: [part('post_1'), part('post_2', { media: [{ path: 'https://cdn.example.com/a.png', alt: 'a' }] })], ...over,
  });
  const threadApproval = { action: 'thread_native', provider: 'mastodon', integrationId: 'int_1', organizationId: 'org_1', postId: 'post_1', targetId: 'post_1', itemCount: 2, contentHash: HASH, approvedBy: 'user_alice', approvedAt: '2026-12-17T10:00:00.000Z', expiresAt: '2026-12-17T10:10:00.000Z', signature: 'A'.repeat(86) };
  it('accepts a thread request and a thread approval', () => {
    expect(okReq({ content: thread(), contentHash: HASH })).toBeNull();
    expect(okAns({ outcome: 'approved', approval: threadApproval })).toBeNull();
  });
  it('rejects malformed thread content (one part, 26 parts, extra keys, bad media, non-string parts)', () => {
    const items26 = Array.from({ length: 26 }, (_, i) => part(`p${i}`));
    for (const [label, c] of [
      ['one part', thread({ items: [part('post_1')] })], ['26 parts', thread({ items: items26 })], ['extra top key', thread({ extra: 1 })],
      ['extra item key', thread({ items: [part('a'), part('b', { delay: 5 })] })], ['media extra key', thread({ items: [part('a'), part('b', { media: [{ path: 'https://x.example/a', alt: '', w: 1 }] })] })],
      ['no items', thread({ items: undefined })], ['numeric content', thread({ items: [part('a'), part('b', { content: 5 })] })],
    ] as Array<[string, unknown]>) expect(okReq({ content: c, contentHash: HASH }), label).not.toBeNull();
  });
  it('rejects malformed thread approvals (no itemCount, huge or fractional itemCount, platforms, extra keys)', () => {
    for (const [label, a] of [
      ['no itemCount', { ...threadApproval, itemCount: undefined }], ['one item', { ...threadApproval, itemCount: 1 }], ['26 items', { ...threadApproval, itemCount: 26 }],
      ['fractional', { ...threadApproval, itemCount: 2.5 }], ['platforms', { ...threadApproval, platforms: ['mastodon'] }], ['extra key', { ...threadApproval, extra: 'x' }],
      ['no targetId', { ...threadApproval, targetId: undefined }],
    ] as Array<[string, unknown]>) expect(okAns({ outcome: 'approved', approval: a }), label).not.toBeNull();
  });
  it('the single publish content and approval shapes are unchanged', () => {
    expect(okReq(reqPayload({ content: { ...content, kind: 'thread' } as never }))).not.toBeNull();
    expect(okAns({ outcome: 'approved', approval: { ...approval, itemCount: 2 } })).not.toBeNull();
  });
  it('the envelope guard still refuses secret-like text and non-https media inside a thread', () => {
    const now = Date.now();
    const toHost = (payload: unknown) => parseEnvelope(buildEnvelope('publish.request', 'smartvid', REQ, payload as never, { now }), { direction: 'to-host', now });
    expect(toHost({ content: thread(), contentHash: HASH }).ok).toBe(true);
    expect(toHost({ content: thread({ items: [part('a'), part('b', { content: 'sk-abcdefghijklmnopqrstuvwxyz' })] }), contentHash: HASH }).ok).toBe(false);
    expect(toHost({ content: thread({ items: [part('a'), part('b', { media: [{ path: 'http://x.example/a.png', alt: '' }] })] }), contentHash: HASH }).ok).toBe(false);
  });
});

function hostRig(o: { publish?: HostRuntime<unknown>['requestNativePublish'] | null; clock?: Clock } = {}) {
  const clock = o.clock ?? new Clock();
  const keys = hmacKeys();
  const posted: Array<{ origin: string; message: BridgeMessage }> = [];
  const rejected: string[] = [];
  const publish = vi.fn(o.publish === undefined ? async () => ({ outcome: 'approved', approval }) as PublishApprovalPayload : (o.publish ?? undefined) as never);
  const host = createRenderBridgeHost<unknown>({
    verifier: createHostVerifier({ now: clock.now, apps: { smartvid: { origins: [POSTMILL], key: keys.verify }, go: { origins: [POSTMILL_GO], key: keys.verify } } }),
    issueToken: async () => { throw new Error('publish needs no token'); },
    masters: [], resolveMaster: async () => null,
    buildProjects: () => ({ projects: [], counts: { rows: 0, ready: 0, invalid: 0, duplicates: 0 } }),
    reshapeAspect: (p) => p, createQueue: () => { throw new Error('unused'); }, exportVideo: async () => { throw new Error('unused'); },
    ...(o.publish === null ? {} : { requestNativePublish: publish as never }),
    postTo: (_to, message, origin) => { posted.push({ origin, message }); },
    now: clock.now,
    onEvent: (e) => { if (e.kind === 'rejected') rejected.push(e.code); },
  });
  const win = { name: 'postmill-window' };
  const request = (o2: { appId?: BridgeAppId; batchId?: string; payload?: unknown; token?: string; now?: number } = {}) =>
    buildEnvelope('publish.request', o2.appId ?? 'smartvid', o2.batchId ?? REQ, (o2.payload ?? reqPayload()) as never, { now: o2.now ?? clock.t, token: o2.token });
  return {
    host, posted, rejected, publish, clock, request,
    send: (env: unknown, origin = POSTMILL) => host.handleEvent({ origin, data: env, source: win }),
    ofType: <T extends BridgeMessage['type']>(t: T) => posted.filter((p) => p.message.type === t).map((p) => p.message) as Array<Extract<BridgeMessage, { type: T }>>,
  };
}

describe('host: publish.request', () => {
  it('asks the dialog once, answers the allowed origin only, with the request id echoed and no token', async () => {
    const r = hostRig();
    await r.send(r.request());
    expect(r.publish).toHaveBeenCalledTimes(1);
    expect(r.publish.mock.calls[0][0]).toEqual(reqPayload());
    expect(r.publish.mock.calls[0][1]).toMatchObject({ appId: 'smartvid', origin: POSTMILL });
    const [m] = r.ofType('publish.approval');
    expect(m.batchId).toBe(REQ);
    expect(m.payload).toEqual({ outcome: 'approved', approval });
    expect(m.token).toBeUndefined();
    expect(r.posted.every((p) => p.origin === POSTMILL)).toBe(true);
  });

  it('does nothing for origins that are not allowed, or an origin allowed for the other app', async () => {
    const r = hostRig();
    for (const origin of ['https://evil.example', 'http://postmill.smartvid.app', 'https://postmill.smartvid.app.evil.example', 'null']) await r.send(r.request(), origin);
    expect(r.posted).toHaveLength(0);
    await r.send(r.request({ appId: 'smartvid' }), POSTMILL_GO);
    expect(r.publish).not.toHaveBeenCalled();
    expect(r.ofType('publish.approval')).toHaveLength(0);
    expect(r.rejected.every((c) => c === 'bad-origin')).toBe(true);
  });

  it('refuses malformed, expired, token-carrying and replayed requests', async () => {
    const r = hostRig();
    await r.send({ ...r.request(), payload: reqPayload({ contentHash: 'zz' }) });
    await r.send({ ...r.request(), expiresAt: r.clock.t - 1 });
    await r.send({ ...r.request(), expiresAt: r.clock.t + 10 * 60_000 });
    await r.send({ ...r.request(), extra: 1 });
    expect(r.publish).not.toHaveBeenCalled();
    const ok = r.request();
    await r.send(ok);
    await r.send(ok);
    expect(r.publish).toHaveBeenCalledTimes(1);
    expect(r.rejected).toContain('replay');
  });

  it('a decline is reported as a decline (nothing approved)', async () => {
    const r = hostRig({ publish: async () => ({ outcome: 'declined' }) });
    await r.send(r.request());
    expect(r.ofType('publish.approval')[0].payload).toEqual({ outcome: 'declined' });
  });

  it('only one approval dialog at a time', async () => {
    let release!: (a: PublishApprovalPayload) => void;
    const r = hostRig({ publish: () => new Promise((res) => { release = res; }) });
    const first = r.send(r.request({ batchId: 'p0000000000000001' }));
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    await r.send(r.request({ batchId: 'p0000000000000002' }));
    expect(r.ofType('error').map((m) => m.payload.code)).toEqual(['publish-busy']);
    release({ outcome: 'declined' });
    await first;
    expect(r.ofType('publish.approval')).toHaveLength(1);
  });

  it('rate-limits one origin to six requests a minute', async () => {
    const r = hostRig();
    for (let i = 0; i < 8; i++) await r.send(r.request({ batchId: `p00000000000000${i}x` }));
    expect(r.publish).toHaveBeenCalledTimes(6);
    expect(r.ofType('error').map((m) => m.payload.code)).toEqual(['rate-limited', 'rate-limited']);
  });

  it('a host without the hook answers publish-unavailable (older hosts never publish or approve)', async () => {
    const r = hostRig({ publish: null });
    await r.send(r.request());
    expect(r.ofType('error')[0].payload).toMatchObject({ code: 'publish-unavailable' });
    expect(r.ofType('publish.approval')).toHaveLength(0);
  });

  it('a throwing hook answers failed without leaking the cause', async () => {
    const r = hostRig({ publish: async () => { throw new Error('boom sk-abcdefghijklmnopqrstuvwxyz'); } });
    await r.send(r.request());
    const [m] = r.ofType('publish.approval');
    expect(m.payload).toMatchObject({ outcome: 'failed', code: 'approval-failed' });
    expect(JSON.stringify(m)).not.toContain('sk-');
  });

  it('a dialog that is never answered ends in a timeout failure', async () => {
    vi.useFakeTimers();
    try {
      const r = hostRig({ publish: () => new Promise(() => {}) });
      const p = r.send(r.request());
      await vi.advanceTimersByTimeAsync(10 * 60_000 + 1000);
      await p;
      expect(r.ofType('publish.approval')[0].payload).toMatchObject({ outcome: 'failed', code: 'timeout' });
    } finally { vi.useRealTimers(); }
  });

  it('an approval the content guard would drop is not sent (error instead)', async () => {
    const r = hostRig({ publish: async () => ({ outcome: 'approved', approval: { ...approval, postId: 'sk-abcdefghijklmnopqrstuvwxyz' } }) });
    await r.send(r.request());
    expect(r.ofType('publish.approval')).toHaveLength(0);
    expect(r.ofType('error')[0].payload.code).toBe('approval-failed');
  });
});

// ---- Postmill side -----------------------------------------------------------------------------------------------------------------

type Listener = (e: { origin: string; data: unknown; source?: unknown }) => void;
function clientRig(o: { hosts?: Record<string, BridgeAppId>; noTarget?: boolean; timeoutMs?: number } = {}) {
  const clock = new Clock();
  const listeners = new Set<Listener>();
  const target = { posts: [] as Array<{ message: BridgeMessage; origin: string }>, postMessage(message: unknown, origin: string) { this.posts.push({ message: message as BridgeMessage, origin }); } };
  const ask = createNativePublishAsk({
    hosts: o.hosts ?? { 'https://smartvid.app': 'smartvid' },
    target: o.noTarget ? null : target,
    listen: { addEventListener: (_t, fn) => listeners.add(fn), removeEventListener: (_t, fn) => listeners.delete(fn) },
    now: clock.now,
    timeoutMs: o.timeoutMs ?? 1000,
  });
  const reply = (over: { payload?: unknown; origin?: string; source?: unknown; appId?: BridgeAppId; batchId?: string; type?: 'publish.approval' | 'error'; nonce?: string; expiresAt?: number } = {}) => {
    const req = target.posts[target.posts.length - 1].message;
    const env = over.type === 'error'
      ? buildEnvelope('error', over.appId ?? 'smartvid', over.batchId ?? req.batchId, ('payload' in over ? over.payload : { code: 'publish-busy', message: 'x', fatal: false }) as never, { now: clock.t })
      : buildEnvelope('publish.approval', over.appId ?? 'smartvid', over.batchId ?? req.batchId, ('payload' in over ? over.payload : { outcome: 'approved', approval }) as never, { now: clock.t });
    if (over.nonce) env.nonce = over.nonce;
    if (over.expiresAt !== undefined) env.expiresAt = over.expiresAt;
    for (const l of [...listeners]) l({ origin: over.origin ?? 'https://smartvid.app', data: env, source: over.source ?? target });
    return env;
  };
  return { ask, target, listeners, reply, clock };
}

describe('Postmill side: nativePublish.ask', () => {
  it('posts one request to the host origin and resolves with the host approval', async () => {
    const c = clientRig();
    const p = c.ask.ask(reqPayload());
    expect(c.target.posts).toHaveLength(1);
    expect(c.target.posts[0].origin).toBe('https://smartvid.app');
    expect(c.target.posts[0].message.type).toBe('publish.request');
    c.reply();
    expect(await p).toEqual({ state: 'approved', approval });
    expect(c.listeners.size).toBe(0);
  });

  it('reports a decline and a host failure', async () => {
    const a = clientRig(); const pa = a.ask.ask(reqPayload()); a.reply({ payload: { outcome: 'declined' } });
    expect(await pa).toEqual({ state: 'declined' });
    const b = clientRig(); const pb = b.ask.ask(reqPayload()); b.reply({ payload: { outcome: 'failed', code: 'timeout', message: 'm' } });
    expect(await pb).toEqual({ state: 'host-error', code: 'timeout', message: 'm' });
    const c = clientRig(); const pc = c.ask.ask(reqPayload()); c.reply({ type: 'error', payload: { code: 'publish-unavailable', message: 'old host', fatal: false } });
    expect(await pc).toMatchObject({ state: 'host-error', code: 'publish-unavailable' });
  });

  it('ignores answers from the wrong origin, the wrong window, the wrong request id, the wrong app, and replays', async () => {
    const c = clientRig({ hosts: { 'https://smartvid.app': 'smartvid', 'https://go.smartvid.app': 'go' } });
    const p = c.ask.ask(reqPayload());
    let settled = false; void p.then(() => { settled = true; });
    c.reply({ origin: 'https://evil.example' });
    c.reply({ source: { name: 'someone else' } });
    c.reply({ batchId: 'p00000000000other' });
    c.reply({ appId: 'go' }); // go answering from the smartvid origin
    c.reply({ expiresAt: c.clock.t - 1 });
    c.reply({ payload: { outcome: 'approved', approval: { ...approval, platforms: ['bluesky', 'x'] } } });
    await Promise.resolve();
    expect(settled).toBe(false);
    const good = c.reply();
    expect(await p).toMatchObject({ state: 'approved' });
    // a replay of the very same envelope after completion has nobody listening
    expect(c.listeners.size).toBe(0);
    void good;
  });

  it('the same envelope twice is accepted once', async () => {
    const c = clientRig();
    const p = c.ask.ask(reqPayload());
    const env = c.reply({ payload: { outcome: 'declined' } });
    expect(await p).toEqual({ state: 'declined' });
    const p2 = c.ask.ask(reqPayload());
    const req2 = c.target.posts[1].message;
    for (const l of [...c.listeners]) l({ origin: 'https://smartvid.app', data: { ...env, batchId: req2.batchId }, source: c.target });
    c.reply({ payload: { outcome: 'declined' }, nonce: 'n'.repeat(16) });
    expect(await p2).toEqual({ state: 'declined' });
  });

  it('one request at a time, no host, and a timeout that never approves', async () => {
    const c = clientRig();
    const first = c.ask.ask(reqPayload());
    expect(await c.ask.ask(reqPayload())).toEqual({ state: 'busy' });
    c.reply({ payload: { outcome: 'declined' } });
    await first;
    expect(await clientRig({ noTarget: true }).ask.ask(reqPayload())).toEqual({ state: 'no-host' });
    expect(await clientRig({ hosts: {} }).ask.ask(reqPayload())).toEqual({ state: 'no-host' });
    vi.useFakeTimers();
    try {
      const t = clientRig({ timeoutMs: 500 });
      const pt = t.ask.ask(reqPayload());
      await vi.advanceTimersByTimeAsync(600);
      expect(await pt).toEqual({ state: 'timeout' });
    } finally { vi.useRealTimers(); }
  });

  it('dispose resolves an open request as no-host and refuses new ones', async () => {
    const c = clientRig();
    const p = c.ask.ask(reqPayload());
    c.ask.dispose();
    expect(await p).toEqual({ state: 'no-host' });
    expect(await c.ask.ask(reqPayload())).toEqual({ state: 'no-host' });
  });
});
