import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBridgeClient, initialBridgeState, reduceHostMessage, type BridgeClientState } from '../src/client';
import { buildEnvelope, type BridgeMessage } from '../src/protocol';
import { HOST_ORIGIN, POSTMILL, BATCH, envelope, fakeExporter, makeRig, rows, startPayload, type Rig } from './helpers';

/** Two windows joined in memory the way a browser joins them: structured clone, origins stamped by the "browser". */
async function wire(rigOpts: Parameters<typeof makeRig>[0] = {}, clientOpts: { batchId?: string; hosts?: Record<string, 'smartvid' | 'go'> } = {}) {
  const rig = await makeRig(rigOpts);
  const listeners = new Set<(e: { origin: string; data: unknown; source?: unknown }) => void>();
  const sentToHost: Array<{ data: BridgeMessage; targetOrigin: string }> = [];
  const hostWindow = {
    postMessage(data: unknown, targetOrigin: string) {
      sentToHost.push({ data: structuredClone(data) as BridgeMessage, targetOrigin });
      if (targetOrigin !== HOST_ORIGIN) return; // the browser would not deliver it
      void rig.host.handleEvent({ origin: POSTMILL, data: structuredClone(data), source: postmillWindow });
    },
  };
  const postmillWindow = { name: 'postmill' };
  // host -> Postmill: the fake rig posts to `source`; route it to the client's listener
  const origPosted = rig.posted;
  const deliver = (m: { to: unknown; origin: string; message: BridgeMessage }) => {
    if (m.origin !== POSTMILL) return;
    for (const l of listeners) l({ origin: HOST_ORIGIN, data: structuredClone(m.message), source: hostWindow });
  };
  origPosted.push = ((...items: typeof origPosted) => { Array.prototype.push.call(origPosted, ...items); items.forEach(deliver); return origPosted.length; }) as never;
  const client = createBridgeClient({
    hosts: clientOpts.hosts ?? { [HOST_ORIGIN]: 'smartvid' },
    target: hostWindow,
    listen: { addEventListener: (_t, fn) => { listeners.add(fn); }, removeEventListener: (_t, fn) => { listeners.delete(fn); } },
    now: rig.clock.now,
    helloTimeoutMs: 5000,
    batchId: clientOpts.batchId ?? BATCH,
  });
  const inject = (data: unknown, origin = HOST_ORIGIN, source: unknown = hostWindow) => { for (const l of listeners) l({ origin, data, source }); };
  return { rig, client, sentToHost, inject, hostWindow };
}
/** Wait until the host has stopped producing messages (async signature checks take a variable number of ticks). */
const settle = async (rig: Rig) => {
  let last = -1; let stable = 0;
  for (let i = 0; i < 500 && stable < 5; i++) {
    await new Promise((r) => setTimeout(r, 2));
    await rig.host.whenIdle();
    stable = rig.posted.length === last ? stable + 1 : 0;
    last = rig.posted.length;
  }
};
afterEach(() => { vi.useRealTimers(); });

describe('client <-> host, end to end in memory', () => {
  it('handshakes, renders a batch sequentially and ends finished with the results', async () => {
    const { rig, client, sentToHost } = await wire({ upload: true });
    client.connect();
    await settle(rig);
    expect(sentToHost[0]).toMatchObject({ targetOrigin: HOST_ORIGIN, data: { type: 'hello', appId: 'smartvid', batchId: BATCH } });
    expect(sentToHost[0].data.token).toBeUndefined();
    expect(client.getState().phase).toBe('ready');
    expect(client.getState().capabilities?.masters).toEqual([{ id: 'master-1', label: 'Master one' }]);

    const r = await client.startBatch(startPayload({ rows: rows(3), aspectRatios: ['16:9', '1:1'] }));
    expect(r).toEqual({ ok: true });
    expect(sentToHost.at(-1)).toMatchObject({ targetOrigin: HOST_ORIGIN, data: { type: 'start-batch', token: expect.any(String) } });
    await settle(rig);
    const s = client.getState();
    expect(s.phase).toBe('finished');
    expect(s.counts).toMatchObject({ rows: 3, ready: 3, rendered: 6, failed: 0 });
    expect(s.rows.map((x) => `${x.rowIndex}:${x.aspect}:${x.status}`)).toEqual(['0:16:9:done', '0:1:1:done', '1:16:9:done', '1:1:1:done', '2:16:9:done', '2:1:1:done']);
    expect(s.rows[0].delivery).toMatchObject({ kind: 'uploaded', url: expect.stringMatching(/^https:\/\//) });
    expect(rig.exporter.peak()).toBe(1);
  });

  it('cancel, then retry a cancelled row', async () => {
    let n = 0;
    const aborted = (signal: AbortSignal) => new Promise<void>((r) => { if (signal.aborted) r(); else signal.addEventListener('abort', () => r()); });
    const { rig, client } = await wire({ exporter: fakeExporter({ hold: (signal) => (++n === 1 ? aborted(signal) : Promise.resolve()) }) });
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(3) }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1)); // row 1 is rendering and held
    expect(client.cancel()).toEqual({ ok: true });
    await vi.waitFor(() => expect(client.getState().phase).toBe('cancelled'));
    await settle(rig);
    expect(client.getState().rows.map((x) => x.status)).toEqual(['cancelled', 'cancelled', 'cancelled']);
    expect(await client.retryRow(1)).toEqual({ ok: true });
    await vi.waitFor(() => expect(client.getState().rows.find((x) => x.rowIndex === 1)?.status).toBe('done'));
    expect(client.getState().rows.find((x) => x.rowIndex === 0)?.status).toBe('cancelled');
  });

  it('refreshes a nearly-expired token with a new hello before commanding', async () => {
    const { rig, client, sentToHost } = await wire();
    client.connect();
    await settle(rig);
    rig.clock.advance(290_000); // 10 s left on a 300 s token
    const before = sentToHost.filter((m) => m.data.type === 'hello').length;
    const p = client.startBatch(startPayload({ rows: rows(1) }));
    await settle(rig);
    expect(await p).toEqual({ ok: true });
    expect(sentToHost.filter((m) => m.data.type === 'hello').length).toBe(before + 1);
    await settle(rig);
    expect(client.getState().phase).toBe('finished');
  });

  it('the host refuses a client whose origin is not allow-listed (nothing renders, nothing comes back)', async () => {
    const { rig, client, hostWindow } = await wire();
    client.connect();
    await settle(rig);
    const forged = envelope('cancel', {}, { now: rig.clock.t });
    await rig.host.handleEvent({ origin: 'https://evil.example', data: forged, source: hostWindow });
    expect(rig.exporter.calls).toHaveLength(0);
  });
});

describe('client: what it accepts and refuses', () => {
  const capsFor = (rig: Rig, over: Record<string, unknown> = {}) => buildEnvelope('capabilities', 'smartvid', BATCH, {
    token: 'eyJhbGciOiJFZERTQSJ9.eyJpc3MiOiJhIn0.c2ln', tokenExpiresAt: rig.clock.t + 300_000, aspectRatios: ['16:9'], modes: { free: true, hybrid: false, full: false },
    fields: [{ target: 'businessName', label: 'Business name', kind: 'text', required: true }], masters: [{ id: 'm', label: 'M' }], maxRows: 200, ...over,
  } as never, { now: rig.clock.t });

  it('ignores messages from other origins, other batches, other apps, replays and bad shapes', async () => {
    const { rig, client, inject } = await wire();
    client.connect();
    await settle(rig);
    const seen: BridgeClientState[] = [];
    client.subscribe((s) => seen.push(s));
    const prog = (o: Partial<{ appId: 'smartvid' | 'go'; batchId: string }> = {}) => buildEnvelope('progress', o.appId ?? 'smartvid', o.batchId ?? BATCH,
      { state: 'running', counts: { rows: 1, ready: 1, invalid: 0, duplicates: 0, rendered: 0, failed: 0, cancelled: 0, queued: 1 } }, { now: rig.clock.t });
    inject(prog(), 'https://evil.example');
    inject(prog(), POSTMILL);
    inject(prog({ batchId: 'another_batch_1' }));
    inject(prog({ appId: 'go' }));
    inject({ ...prog(), v: 9 });
    inject({ ...prog(), expiresAt: rig.clock.t - 1 });
    inject({ ...prog(), nonce: 'short' });
    inject('not an envelope');
    inject(prog(), HOST_ORIGIN, { some: 'other window' });
    expect(seen).toHaveLength(0);
    const ok = prog();
    inject(ok);
    inject(ok);
    expect(seen).toHaveLength(1); // the replay is dropped
  });

  it('ignores a forged host message carrying a key, an http URL or a javascript URL', async () => {
    const { rig, client, inject } = await wire();
    client.connect();
    await settle(rig);
    const seen: BridgeClientState[] = [];
    client.subscribe((s) => seen.push(s));
    const done = (extra: Record<string, unknown>) => buildEnvelope('row-done', 'smartvid', BATCH, { rowIndex: 0, aspect: '16:9', status: 'failed', label: 'x', ...extra } as never, { now: rig.clock.t });
    inject(done({ error: 'Bearer abcdef0123456789' }));
    inject(done({ label: 'javascript:alert(1)' }));
    inject(done({ status: 'done', delivery: { kind: 'uploaded', url: 'http://cdn.example/a.mp4', mimeType: 'video/mp4', extension: 'mp4', bytes: 1 } }));
    inject(done({ status: 'done', delivery: { kind: 'blob-url', url: 'javascript:alert(1)', mimeType: 'video/mp4', extension: 'mp4', bytes: 1 } }));
    inject(done({ apiKey: 'x' }));
    expect(seen).toHaveLength(0);
  });

  it('a new capabilities message from the host replaces the token silently, without leaving ready', async () => {
    const { rig, client, inject } = await wire();
    client.connect();
    inject(capsFor(rig));
    expect(client.getState().phase).toBe('ready');
    expect(JSON.stringify(client.getState())).toContain('"token"'); // kept in memory for the next command only
  });

  it('reports no-host when nobody answers, and immediately when there is no parent window', async () => {
    vi.useFakeTimers();
    const { rig, client } = await wire({}, { hosts: { 'https://smartvid.app': 'smartvid' } });
    // a window that never answers
    const quiet = createBridgeClient({ hosts: { [HOST_ORIGIN]: 'smartvid' }, target: { postMessage() {} }, listen: { addEventListener() {}, removeEventListener() {} }, helloTimeoutMs: 1000 });
    quiet.connect();
    expect(quiet.getState().phase).toBe('connecting');
    vi.advanceTimersByTime(1001);
    expect(quiet.getState().phase).toBe('no-host');
    const none = createBridgeClient({ target: null, listen: { addEventListener() {}, removeEventListener() {} } });
    none.connect();
    expect(none.getState().phase).toBe('no-host');
    expect(await none.startBatch(startPayload())).toEqual({ ok: false, error: 'SmartVideo is not ready.' });
    expect(rig).toBeTruthy(); expect(client).toBeTruthy();
  });

  it('refuses to send a batch with a forbidden cell and explains it; nothing is posted', async () => {
    const { rig, client, sentToHost } = await wire();
    client.connect();
    await settle(rig);
    const before = sentToHost.length;
    const r = await client.startBatch(startPayload({ rows: rows(1, { logoUrl: 'http://cdn.example/a.png' }) }));
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/only plain text and https links/i);
    expect(sentToHost).toHaveLength(before);
    expect(client.getState().phase).toBe('ready');
  });

  it('only posts to the exact host origin and never to *', async () => {
    const { rig, client, sentToHost } = await wire({}, { hosts: { [HOST_ORIGIN]: 'smartvid', 'https://go.smartvid.app': 'go' } });
    client.connect();
    await settle(rig);
    expect(new Set(sentToHost.map((m) => m.targetOrigin))).toEqual(new Set([HOST_ORIGIN, 'https://go.smartvid.app']));
    await client.startBatch(startPayload({ rows: rows(1) }));
    const starts = sentToHost.filter((m) => m.data.type === 'start-batch');
    expect(starts.map((m) => m.targetOrigin)).toEqual([HOST_ORIGIN]);
    expect(sentToHost.some((m) => m.targetOrigin === '*')).toBe(false);
  });

  it('refuses to be configured with a wildcard host', async () => {
    const posted: string[] = [];
    const c = createBridgeClient({ hosts: { '*': 'smartvid', 'https://*.evil.example': 'smartvid' }, target: { postMessage: (_m, o) => { posted.push(o); } }, listen: { addEventListener() {}, removeEventListener() {} } });
    c.connect();
    expect(posted).toEqual([]);
    expect(c.getState().phase).toBe('no-host');
  });

  it('reset starts a fresh batch id and handshake; dispose stops listening', async () => {
    const { rig, client, sentToHost } = await wire();
    client.connect();
    await settle(rig);
    client.reset();
    await settle(rig);
    const hellos = sentToHost.filter((m) => m.data.type === 'hello');
    expect(new Set(hellos.map((h) => h.data.batchId)).size).toBe(2);
    expect(client.getState().batchId).not.toBe(BATCH);
    client.dispose();
  });
});

describe('reduceHostMessage', () => {
  const counts = { rows: 2, ready: 2, invalid: 0, duplicates: 0, rendered: 0, failed: 0, cancelled: 0, queued: 2 };
  const msg = <T extends BridgeMessage['type']>(type: T, payload: Extract<BridgeMessage, { type: T }>['payload']) => buildEnvelope(type, 'smartvid', BATCH, payload as never) as unknown as BridgeMessage;

  it('shows a row as rendering, then done, and never reverts a finished row', () => {
    let s = initialBridgeState(BATCH);
    s = reduceHostMessage(s, msg('progress', { state: 'running', counts, current: { rowIndex: 0, aspect: '16:9', progress: 0.5, label: 'A' } }));
    expect(s.phase).toBe('running');
    expect(s.rows).toEqual([{ rowIndex: 0, aspect: '16:9', label: 'A', status: 'rendering', progress: 0.5 }]);
    s = reduceHostMessage(s, msg('row-done', { rowIndex: 0, aspect: '16:9', status: 'done', label: 'A', delivery: { kind: 'blob-url', url: 'blob:https://smartvid.app/1', mimeType: 'video/mp4', extension: 'mp4', bytes: 1 } }));
    s = reduceHostMessage(s, msg('progress', { state: 'running', counts, current: { rowIndex: 0, aspect: '16:9', progress: 0.9, label: 'A' } }));
    expect(s.rows[0].status).toBe('done');
    s = reduceHostMessage(s, msg('progress', { state: 'finished', counts }));
    expect(s.phase).toBe('finished');
  });

  it('keeps the batch alive on a non-fatal error and stops on a fatal one', () => {
    let s = { ...initialBridgeState(BATCH), phase: 'running' as const };
    s = reduceHostMessage(s, msg('error', { code: 'busy', message: 'x', fatal: false }));
    expect(s.phase).toBe('running');
    expect(s.error?.code).toBe('busy');
    s = reduceHostMessage(s, msg('error', { code: 'render-crashed', message: 'x', fatal: true }));
    expect(s.phase).toBe('error');
  });
});
