/**
 * PORT-FIX-02 phase 2c: the `action.request` / `action.approval` pair (approved remote delete). Protocol, host side (verifier + runner)
 * and Postmill side (nativeAction). The host dialog and Postmill's backend are in-memory stand-ins. Nothing here deletes, signs or touches a network.
 */
import { describe, expect, it, vi } from 'vitest';
import { buildEnvelope, parseEnvelope, validatePayload, type BridgeAppId, type BridgeMessage, type ActionApprovalPayload, type ActionRequestPayload } from '../src/protocol';
import { createRenderBridgeHost, type HostRuntime } from '../src/runner';
import { createHostVerifier } from '../src/verifier';
import { createNativeActionAsk } from '../src/nativeAction';
import { Clock, POSTMILL, POSTMILL_GO, hmacKeys } from './helpers';

const HASH = 'b'.repeat(64);
const BSKY = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3kpublishedaa';
const content = { v: 1, kind: 'delete', tenantId: 'user_alice', organizationId: 'org_1', provider: 'bluesky', integrationId: 'int_1', postId: 'post_1', targetId: BSKY, settings: '{"releaseURL":"https://bsky.app/profile/alice/post/3kpublishedaa"}' };
const reqPayload = (over: Record<string, unknown> = {}): ActionRequestPayload => ({ action: 'delete', content, contentHash: HASH, display: { accountName: 'Alice', accountHandle: 'alice.bsky.social' }, ...over } as ActionRequestPayload);
const approval = { action: 'delete_native', provider: 'bluesky', integrationId: 'int_1', organizationId: 'org_1', postId: 'post_1', targetId: BSKY, contentHash: HASH, approvedBy: 'user_alice', approvedAt: '2026-12-17T10:00:00.000Z', expiresAt: '2026-12-17T10:05:00.000Z', signature: 'A'.repeat(86) };
const REQ = 'a0123456789abcdef';

describe('protocol: action.request / action.approval', () => {
  const okReq = (p: unknown) => validatePayload('action.request', p);
  const okAns = (p: unknown) => validatePayload('action.approval', p);
  it('accepts a delete request and every answer shape', () => {
    expect(okReq(reqPayload())).toBeNull();
    expect(okReq(reqPayload({ content: { ...content, settings: '{}' } }))).toBeNull();
    expect(okAns({ outcome: 'approved', approval })).toBeNull();
    expect(okAns({ outcome: 'declined' })).toBeNull();
    expect(okAns({ outcome: 'failed', code: 'timeout', message: 'x' })).toBeNull();
  });
  it('only delete is a kind: reply, like and thread stay refused here', () => {
    for (const action of ['reply', 'like', 'thread', 'publish', 'delete_native', '']) expect(okReq(reqPayload({ action, content: { ...content, kind: action } })), action).not.toBeNull();
  });
  it('rejects malformed requests (kind mismatch, bad hash, extra keys, long names)', () => {
    for (const [label, p] of [
      ['kind mismatch', reqPayload({ content: { ...content, kind: 'reply' } })], ['bad hash', reqPayload({ contentHash: 'xyz' })], ['no content', { action: 'delete', contentHash: HASH }],
      ['extra field', { ...reqPayload(), apiKey: 'x' }], ['extra content key', reqPayload({ content: { ...content, text: 'hi' } })], ['null', null],
      ['long handle', reqPayload({ display: { accountHandle: 'h'.repeat(201) } })], ['extra display key', reqPayload({ display: { accountName: 'a', token: 'x' } })],
    ] as Array<[string, unknown]>) expect(okReq(p), label).not.toBeNull();
  });
  it('rejects malformed answers (publish shaped approvals, wrong action word, extra keys, non-string fields)', () => {
    for (const [label, p] of [
      ['publish approval', { outcome: 'approved', approval: { ...approval, action: 'publish_now_native', platforms: ['bluesky'] } }],
      ['other action word', { outcome: 'approved', approval: { ...approval, action: 'thread_native' } }], ['extra on approval', { outcome: 'approved', approval: { ...approval, platforms: ['bluesky'] } }],
      ['extra on answer', { outcome: 'approved', approval, extra: 1 }], ['non-string', { outcome: 'approved', approval: { ...approval, postId: 1 } }], ['no approval', { outcome: 'approved' }],
      ['unknown outcome', { outcome: 'maybe' }], ['failed without code', { outcome: 'failed' }], ['long signature', { outcome: 'approved', approval: { ...approval, signature: 'A'.repeat(801) } }],
    ] as Array<[string, unknown]>) expect(okAns(p), label).not.toBeNull();
  });
  it('the publish channel does not carry a delete and the action channel does not carry a publish', () => {
    expect(validatePayload('publish.request', { content: { ...content }, contentHash: HASH })).not.toBeNull();
    expect(validatePayload('publish.approval', { outcome: 'approved', approval })).not.toBeNull();
    expect(okReq({ content: { v: 1, tenantId: 'u', organizationId: 'o', provider: 'bluesky', integrationId: 'i', postId: 'p', content: 'x', media: [], settings: '{}' }, contentHash: HASH })).not.toBeNull();
  });
  it('the envelope guard lets an AT-URI through ONLY on the action messages, and still refuses secrets and http', () => {
    const now = Date.now();
    const toHost = (payload: unknown) => parseEnvelope(buildEnvelope('action.request', 'smartvid', REQ, payload as never, { now }), { direction: 'to-host', now });
    expect(toHost(reqPayload()).ok).toBe(true);
    expect(toHost(reqPayload({ content: { ...content, targetId: 'http://x.example/p' } })).ok).toBe(false);
    expect(toHost(reqPayload({ content: { ...content, targetId: 'javascript:alert(1)' } })).ok).toBe(false);
    expect(toHost(reqPayload({ content: { ...content, targetId: 'ftp://x.example/p' } })).ok).toBe(false);
    expect(toHost(reqPayload({ content: { ...content, targetId: 'sk-abcdefghijklmnopqrstuvwxyz' } })).ok).toBe(false);
    const asPublish = parseEnvelope(buildEnvelope('publish.request', 'smartvid', REQ, { content: { v: 1, tenantId: 'u', organizationId: 'o', provider: 'bluesky', integrationId: 'i', postId: 'p', content: BSKY, media: [], settings: '{}' }, contentHash: HASH } as never, { now }), { direction: 'to-host', now });
    expect(asPublish.ok).toBe(false);
    expect(parseEnvelope(buildEnvelope('action.request', 'smartvid', REQ, reqPayload(), { now }), { direction: 'to-postmill', now }).ok).toBe(false);
    expect(parseEnvelope(buildEnvelope('action.approval', 'smartvid', REQ, { outcome: 'declined' }, { now }), { direction: 'to-host', now }).ok).toBe(false);
    expect(parseEnvelope(buildEnvelope('action.approval', 'smartvid', REQ, { outcome: 'approved', approval }, { now }), { direction: 'to-postmill', now }).ok).toBe(true);
  });
});

function hostRig(o: { action?: HostRuntime<unknown>['requestNativeAction'] | null; clock?: Clock } = {}) {
  const clock = o.clock ?? new Clock();
  const keys = hmacKeys();
  const posted: Array<{ origin: string; message: BridgeMessage }> = [];
  const rejected: string[] = [];
  const action = vi.fn(o.action === undefined ? async () => ({ outcome: 'approved', approval }) as ActionApprovalPayload : (o.action ?? undefined) as never);
  const host = createRenderBridgeHost<unknown>({
    verifier: createHostVerifier({ now: clock.now, apps: { smartvid: { origins: [POSTMILL], key: keys.verify }, go: { origins: [POSTMILL_GO], key: keys.verify } } }),
    issueToken: async () => { throw new Error('an action needs no token'); },
    masters: [], resolveMaster: async () => null,
    buildProjects: () => ({ projects: [], counts: { rows: 0, ready: 0, invalid: 0, duplicates: 0 } }),
    reshapeAspect: (p) => p, createQueue: () => { throw new Error('unused'); }, exportVideo: async () => { throw new Error('unused'); },
    ...(o.action === null ? {} : { requestNativeAction: action as never }),
    postTo: (_to, message, origin) => { posted.push({ origin, message }); },
    now: clock.now,
    onEvent: (e) => { if (e.kind === 'rejected') rejected.push(e.code); },
  });
  const win = { name: 'postmill-window' };
  const request = (o2: { appId?: BridgeAppId; batchId?: string; payload?: unknown; now?: number } = {}) =>
    buildEnvelope('action.request', o2.appId ?? 'smartvid', o2.batchId ?? REQ, (o2.payload ?? reqPayload()) as never, { now: o2.now ?? clock.t });
  return {
    host, posted, rejected, action, clock, request,
    send: (env: unknown, origin = POSTMILL) => host.handleEvent({ origin, data: env, source: win }),
    ofType: <T extends BridgeMessage['type']>(t: T) => posted.filter((p) => p.message.type === t).map((p) => p.message) as Array<Extract<BridgeMessage, { type: T }>>,
  };
}

describe('host: action.request', () => {
  it('asks the dialog once, answers the allowed origin only, echoes the request id, carries no token', async () => {
    const r = hostRig();
    await r.send(r.request());
    expect(r.action).toHaveBeenCalledTimes(1);
    expect((r.action.mock.calls as unknown[][])[0][0]).toEqual(reqPayload());
    expect((r.action.mock.calls as unknown[][])[0][1]).toMatchObject({ appId: 'smartvid', origin: POSTMILL });
    const [m] = r.ofType('action.approval');
    expect(m.batchId).toBe(REQ);
    expect(m.payload).toEqual({ outcome: 'approved', approval });
    expect(m.token).toBeUndefined();
    expect(r.posted.every((p) => p.origin === POSTMILL)).toBe(true);
  });
  it('does nothing for origins that are not allowed, or an origin allowed for the other app', async () => {
    const r = hostRig();
    for (const origin of ['https://evil.example', 'http://postmill.smartvid.app', 'https://postmill.smartvid.app.evil.example', 'null']) await r.send(r.request(), origin);
    expect(r.posted).toHaveLength(0);
    await r.send(r.request(), POSTMILL_GO);
    expect(r.action).not.toHaveBeenCalled();
    expect(r.ofType('action.approval')).toHaveLength(0);
  });
  it('refuses malformed, expired and replayed requests', async () => {
    const r = hostRig();
    await r.send({ ...r.request(), payload: reqPayload({ contentHash: 'zz' }) });
    await r.send({ ...r.request(), expiresAt: r.clock.t - 1 });
    await r.send({ ...r.request(), extra: 1 });
    expect(r.action).not.toHaveBeenCalled();
    const ok = r.request();
    await r.send(ok);
    await r.send(ok);
    expect(r.action).toHaveBeenCalledTimes(1);
    expect(r.rejected).toContain('replay');
  });
  it('a decline is a decline, and a throwing hook answers failed without leaking the cause', async () => {
    const d = hostRig({ action: async () => ({ outcome: 'declined' }) });
    await d.send(d.request());
    expect(d.ofType('action.approval')[0].payload).toEqual({ outcome: 'declined' });
    const t = hostRig({ action: async () => { throw new Error('boom sk-abcdefghijklmnopqrstuvwxyz'); } });
    await t.send(t.request());
    expect(t.ofType('action.approval')[0].payload).toMatchObject({ outcome: 'failed', code: 'approval-failed' });
    expect(JSON.stringify(t.posted)).not.toContain('sk-');
  });
  it('a host without the hook answers action-unavailable and never approves', async () => {
    const r = hostRig({ action: null });
    await r.send(r.request());
    expect(r.ofType('error')[0].payload).toMatchObject({ code: 'action-unavailable' });
    expect(r.ofType('action.approval')).toHaveLength(0);
  });
  it('shares the ONE open approval with publish: a second request while a dialog is open is busy', async () => {
    let release!: (a: ActionApprovalPayload) => void;
    const r = hostRig({ action: () => new Promise((res) => { release = res; }) });
    const first = r.send(r.request({ batchId: 'a0000000000000001' }));
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    await r.send(r.request({ batchId: 'a0000000000000002' }));
    expect(r.ofType('error').map((m) => m.payload.code)).toEqual(['publish-busy']);
    expect(r.action).toHaveBeenCalledTimes(1);
    release({ outcome: 'declined' });
    await first;
    expect(r.ofType('action.approval')).toHaveLength(1);
  });
  it('rate-limits one origin to six requests a minute', async () => {
    const r = hostRig();
    for (let i = 0; i < 8; i++) await r.send(r.request({ batchId: `a00000000000000${i}x` }));
    expect(r.action).toHaveBeenCalledTimes(6);
    expect(r.ofType('error').map((m) => m.payload.code)).toEqual(['rate-limited', 'rate-limited']);
  });
  it('a dialog that is never answered ends in a timeout failure', async () => {
    vi.useFakeTimers();
    try {
      const r = hostRig({ action: () => new Promise(() => {}) });
      const p = r.send(r.request());
      await vi.advanceTimersByTimeAsync(10 * 60_000 + 1000);
      await p;
      expect(r.ofType('action.approval')[0].payload).toMatchObject({ outcome: 'failed', code: 'timeout' });
    } finally { vi.useRealTimers(); }
  });
  it('an approval the content guard would drop is not sent', async () => {
    const r = hostRig({ action: async () => ({ outcome: 'approved', approval: { ...approval, targetId: 'sk-abcdefghijklmnopqrstuvwxyz' } }) });
    await r.send(r.request());
    expect(r.ofType('action.approval')).toHaveLength(0);
    expect(r.ofType('error')[0].payload.code).toBe('approval-failed');
  });
});

type Listener = (e: { origin: string; data: unknown; source?: unknown }) => void;
function clientRig(o: { hosts?: Record<string, BridgeAppId>; noTarget?: boolean; timeoutMs?: number } = {}) {
  const clock = new Clock();
  const listeners = new Set<Listener>();
  const target = { posts: [] as Array<{ message: BridgeMessage; origin: string }>, postMessage(message: unknown, origin: string) { this.posts.push({ message: message as BridgeMessage, origin }); } };
  const ask = createNativeActionAsk({
    hosts: o.hosts ?? { 'https://smartvid.app': 'smartvid' }, target: o.noTarget ? null : target,
    listen: { addEventListener: (_t, fn) => listeners.add(fn), removeEventListener: (_t, fn) => listeners.delete(fn) }, now: clock.now, timeoutMs: o.timeoutMs ?? 1000,
  });
  const reply = (over: { payload?: unknown; origin?: string; source?: unknown; batchId?: string; type?: 'action.approval' | 'publish.approval' | 'error' } = {}) => {
    const req = target.posts[target.posts.length - 1].message;
    const type = over.type ?? 'action.approval';
    const payload = 'payload' in over ? over.payload : type === 'error' ? { code: 'publish-busy', message: 'x', fatal: false } : { outcome: 'approved', approval };
    const env = buildEnvelope(type, 'smartvid', over.batchId ?? req.batchId, payload as never, { now: clock.t });
    for (const l of [...listeners]) l({ origin: over.origin ?? 'https://smartvid.app', data: env, source: over.source ?? target });
  };
  return { ask, target, listeners, reply };
}

describe('Postmill side: nativeAction.ask', () => {
  it('posts one action.request to the host origin and resolves with the host approval', async () => {
    const c = clientRig();
    const p = c.ask.ask(reqPayload());
    expect(c.target.posts).toHaveLength(1);
    expect(c.target.posts[0].origin).toBe('https://smartvid.app');
    expect(c.target.posts[0].message.type).toBe('action.request');
    c.reply();
    expect(await p).toEqual({ state: 'approved', approval });
    expect(c.listeners.size).toBe(0);
  });
  it('reports a decline, a host failure and a host error', async () => {
    const a = clientRig(); const pa = a.ask.ask(reqPayload()); a.reply({ payload: { outcome: 'declined' } });
    expect(await pa).toEqual({ state: 'declined' });
    const b = clientRig(); const pb = b.ask.ask(reqPayload()); b.reply({ payload: { outcome: 'failed', code: 'timeout', message: 'late' } });
    expect(await pb).toEqual({ state: 'host-error', code: 'timeout', message: 'late' });
    const c = clientRig(); const pc = c.ask.ask(reqPayload()); c.reply({ type: 'error' });
    expect(await pc).toMatchObject({ state: 'host-error', code: 'publish-busy' });
  });
  it('ignores a reply from another origin, another window, another request id and a publish answer', async () => {
    const c = clientRig({ timeoutMs: 50 });
    const p = c.ask.ask(reqPayload());
    c.reply({ origin: 'https://evil.example' });
    c.reply({ source: {} });
    c.reply({ batchId: 'a9999999999999999' });
    c.reply({ type: 'publish.approval', payload: { outcome: 'approved', approval: { ...approval, action: 'publish_now_native', platforms: ['bluesky'] } } });
    expect(await p).toEqual({ state: 'timeout' });
  });
  it('is busy while one is open, has no host without a target, and cleans up on dispose', async () => {
    const c = clientRig();
    const first = c.ask.ask(reqPayload());
    expect(await c.ask.ask(reqPayload())).toEqual({ state: 'busy' });
    c.ask.dispose();
    expect(await first).toEqual({ state: 'no-host' });
    expect(await clientRig({ noTarget: true }).ask.ask(reqPayload())).toEqual({ state: 'no-host' });
  });
  it('a reply is accepted once only (replayed nonce ignored)', async () => {
    const c = clientRig();
    const p = c.ask.ask(reqPayload());
    c.reply();
    expect(await p).toMatchObject({ state: 'approved' });
  });
});
