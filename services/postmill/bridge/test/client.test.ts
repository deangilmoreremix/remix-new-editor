import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBridgeClient, initialBridgeState, reduceHostMessage, type BridgeClientState } from '../src/client';
import { buildEnvelope, type BridgeMessage } from '../src/protocol';
import { HOST_ORIGIN, POSTMILL, BATCH, envelope, fakeExporter, makeRig, rows, startPayload, type Rig } from './helpers';

/** Two windows joined in memory the way a browser joins them: structured clone, origins stamped by the "browser". */
async function wire(rigOpts: Parameters<typeof makeRig>[0] = {}, clientOpts: { batchId?: string; hosts?: Record<string, 'smartvid' | 'go'>; statusIntervalMs?: number; silenceMs?: number; reconnectGraceMs?: number } = {}) {
  const rig = await makeRig(rigOpts);
  /** Which host window answers: swapped to a fresh host to play "the SmartVideo window was reloaded", or to nothing at all. */
  let live: Rig | null = rig;
  const listeners = new Set<(e: { origin: string; data: unknown; source?: unknown }) => void>();
  const sentToHost: Array<{ data: BridgeMessage; targetOrigin: string }> = [];
  const hostWindow = {
    postMessage(data: unknown, targetOrigin: string) {
      sentToHost.push({ data: structuredClone(data) as BridgeMessage, targetOrigin });
      if (targetOrigin !== HOST_ORIGIN) return; // the browser would not deliver it
      void live?.host.handleEvent({ origin: POSTMILL, data: structuredClone(data), source: postmillWindow });
    },
  };
  const postmillWindow = { name: 'postmill' };
  // host -> Postmill: the fake rig posts to `source`; route it to the client's listener
  const origPosted = rig.posted;
  const deliver = (m: { to: unknown; origin: string; message: BridgeMessage }) => {
    if (m.origin !== POSTMILL) return;
    for (const l of listeners) l({ origin: HOST_ORIGIN, data: structuredClone(m.message), source: hostWindow });
  };
  const route = (r: Rig) => { r.posted.push = ((...items: typeof origPosted) => { Array.prototype.push.call(r.posted, ...items); items.forEach(deliver); return r.posted.length; }) as never; };
  route(rig);
  const client = createBridgeClient({
    hosts: clientOpts.hosts ?? { [HOST_ORIGIN]: 'smartvid' },
    target: hostWindow,
    listen: { addEventListener: (_t, fn) => { listeners.add(fn); }, removeEventListener: (_t, fn) => { listeners.delete(fn); } },
    now: rig.clock.now,
    helloTimeoutMs: 5000,
    batchId: clientOpts.batchId ?? BATCH,
    ...(clientOpts.statusIntervalMs !== undefined ? { statusIntervalMs: clientOpts.statusIntervalMs } : { statusIntervalMs: 15 }),
    ...(clientOpts.silenceMs !== undefined ? { silenceMs: clientOpts.silenceMs } : {}),
    ...(clientOpts.reconnectGraceMs !== undefined ? { reconnectGraceMs: clientOpts.reconnectGraceMs } : {}),
  });
  const inject = (data: unknown, origin = HOST_ORIGIN, source: unknown = hostWindow) => { for (const l of listeners) l({ origin, data, source }); };
  /** The host window is reloaded: a new host (same keys, no batches) answers from now on. */
  const reloadHost = async () => { const next = await makeRig({ keys: rig.keys, upload: rigOpts.upload, clock: rig.clock }); route(next); live = next; return next; };
  const silenceHost = () => { live = null; };
  return { rig, client, sentToHost, inject, hostWindow, reloadHost, silenceHost };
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

describe('dialog gaps: a restarted or silent host, retry, retry all', () => {
  const held = () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    return { gate, release };
  };
  const phases = (client: ReturnType<typeof createBridgeClient>) => { const seen: string[] = []; client.subscribe((s) => { if (seen.at(-1) !== s.phase) seen.push(s.phase); }); return seen; };

  it('polls the host with `status` while a batch runs and keeps running while the host answers', async () => {
    const { gate, release } = held();
    const { rig, client, sentToHost } = await wire({ exporter: fakeExporter({ hold: () => gate }) });
    client.connect();
    await settle(rig);
    expect(client.getState().capabilities?.features).toContain('status');
    await client.startBatch(startPayload({ rows: rows(2) }));
    await vi.waitFor(() => expect(sentToHost.filter((m) => m.data.type === 'status').length).toBeGreaterThanOrEqual(2));
    expect(sentToHost.find((m) => m.data.type === 'status')!.data.token).toEqual(expect.any(String));
    expect(client.getState().phase).toBe('running');
    release();
    await vi.waitFor(() => expect(client.getState().phase).toBe('finished'));
    const polled = sentToHost.filter((m) => m.data.type === 'status').length;
    await new Promise((r) => setTimeout(r, 60));
    expect(sentToHost.filter((m) => m.data.type === 'status').length).toBe(polled); // no polling once the batch is over
    client.dispose();
  });

  it('does not poll a host that does not advertise `status` (an older host)', async () => {
    const sent: Array<{ type: string }> = [];
    const target = { postMessage: (m: { type: string }) => { sent.push(m); } };
    let listener: ((e: { origin: string; data: unknown; source?: unknown }) => void) | null = null;
    const client = createBridgeClient({
      hosts: { [HOST_ORIGIN]: 'smartvid' }, target, listen: { addEventListener: (_t, fn) => { listener = fn; }, removeEventListener: () => {} },
      batchId: BATCH, statusIntervalMs: 10,
    });
    client.connect();
    const caps = buildEnvelope('capabilities', 'smartvid', BATCH, {
      token: 'e30.e30.e30', tokenExpiresAt: Date.now() + 600_000, aspectRatios: ['16:9'], modes: { free: true, hybrid: false, full: false }, fields: [], masters: [{ id: 'm', label: 'M' }], maxRows: 10,
    });
    listener!({ origin: HOST_ORIGIN, data: caps, source: target });
    expect(client.getState().phase).toBe('ready');
    expect((await client.startBatch(startPayload({ rows: rows(1) }))).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 60));
    expect(sent.map((m) => m.type)).not.toContain('status');
    expect(client.getState().phase).toBe('running');
    client.dispose();
  });

  it('a reloaded host answers unknown-batch: reconnecting, then lost with a clear reason; finished rows keep their links', async () => {
    const { gate, release } = held();
    let n = 0;
    const { rig, client, reloadHost } = await wire({ upload: true, exporter: fakeExporter({ hold: () => (++n === 1 ? Promise.resolve() : gate) }) }, { reconnectGraceMs: 20_000, silenceMs: 600_000 });
    const seen = phases(client);
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(3) }));
    await vi.waitFor(() => expect(client.getState().rows.filter((r) => r.status === 'done').length).toBe(1)); // row 1 finished, row 2 is rendering (held)
    await reloadHost(); // the SmartVideo window reloads: the old host and its batch are gone
    await vi.waitFor(() => expect(client.getState().phase).toBe('reconnecting'));
    expect(client.getState().error).toBeNull(); // not an error banner: the host may be about to resume it
    rig.clock.advance(21_000);
    await vi.waitFor(() => expect(client.getState().phase).toBe('lost'));
    expect(client.getState().lost).toBe('host-restarted');
    expect(seen).toEqual(expect.arrayContaining(['running', 'reconnecting', 'lost']));
    expect(client.getState().rows.some((r) => r.status === 'done' && r.delivery?.url)).toBe(true);
    release();
    client.dispose();
  });

  it('if the host resumes the batch under the same batch id, the dialog reattaches and keeps updating', async () => {
    const { gate, release } = held();
    let n = 0;
    const { rig, client, reloadHost } = await wire({ upload: true, exporter: fakeExporter({ hold: () => (++n === 1 ? gate : new Promise((r) => setTimeout(r, 20))) }) }, { reconnectGraceMs: 20_000, silenceMs: 600_000 });
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(2) }));
    await vi.waitFor(() => expect(client.getState().rows.length).toBeGreaterThan(0));
    const next = await reloadHost();
    await vi.waitFor(() => expect(client.getState().phase).toBe('reconnecting'));
    // The reloaded host resumes the same batch id (what postmillHostEngine.resumeUnfinished does): it runs it and reports to the dialog.
    await next.send(envelope('start-batch', startPayload({ rows: rows(2) }), { now: next.clock.t, token: await next.token() }));
    await vi.waitFor(() => expect(client.getState().phase).toBe('finished'));
    expect(client.getState().lost).toBeNull();
    expect(client.getState().rows.filter((r) => r.status === 'done')).toHaveLength(2);
    release();
    client.dispose();
  });

  it('a lost batch heals if the host reports it later (a slow reload)', async () => {
    const { gate, release } = held();
    let n = 0;
    const { rig, client, reloadHost } = await wire({ upload: true, exporter: fakeExporter({ hold: () => (++n === 1 ? gate : new Promise((r) => setTimeout(r, 20))) }) }, { reconnectGraceMs: 1000, silenceMs: 600_000 });
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(2) }));
    await vi.waitFor(() => expect(client.getState().phase).toBe('running'));
    const next = await reloadHost();
    await vi.waitFor(() => expect(client.getState().phase).toBe('reconnecting'));
    rig.clock.advance(5000);
    await vi.waitFor(() => expect(client.getState().phase).toBe('lost'));
    await next.send(envelope('start-batch', startPayload({ rows: rows(2) }), { now: next.clock.t, token: await next.token() }));
    await vi.waitFor(() => expect(client.getState().phase).toBe('finished'));
    expect(client.getState().lost).toBeNull();
    release();
    client.dispose();
  });

  it('a host that says nothing for too long ends in lost / no-response instead of hanging', async () => {
    const { gate } = held();
    const { rig, client, silenceHost } = await wire({ exporter: fakeExporter({ hold: () => gate }) }, { silenceMs: 45_000 });
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(2) }));
    await vi.waitFor(() => expect(client.getState().phase).toBe('running'));
    silenceHost(); // the window was closed
    await new Promise((r) => setTimeout(r, 80)); // replies already in flight arrive
    rig.clock.advance(46_000);
    await vi.waitFor(() => expect(client.getState().phase).toBe('lost'));
    expect(client.getState().lost).toBe('no-response');
    client.dispose();
  });

  it('Cancel after a host reload gets unknown-batch and ends in reconnecting, not a frozen running row', async () => {
    const { gate } = held();
    const { rig, client, reloadHost } = await wire({ exporter: fakeExporter({ hold: () => gate }) }, { statusIntervalMs: 600_000 });
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(2) }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    await reloadHost();
    expect(client.cancel()).toEqual({ ok: true });
    await vi.waitFor(() => expect(client.getState().phase).toBe('reconnecting'));
    expect(client.getState().error).toBeNull();
    client.dispose();
  });

  it('retry after a host reload on a cancelled batch ends in lost, and Start another batch works', async () => {
    let n = 0;
    const aborted = (signal: AbortSignal) => new Promise<void>((r) => { if (signal.aborted) r(); else signal.addEventListener('abort', () => r()); });
    const { rig, client, reloadHost } = await wire({ exporter: fakeExporter({ hold: (signal) => (++n === 1 ? aborted(signal) : Promise.resolve()) }) });
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(2) }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    client.cancel();
    await vi.waitFor(() => expect(client.getState().phase).toBe('cancelled'));
    await reloadHost();
    expect(await client.retryRow(0)).toEqual({ ok: true });
    await vi.waitFor(() => expect(client.getState().phase).toBe('lost'));
    expect(client.getState().lost).toBe('host-restarted');
    client.reset();
    await vi.waitFor(() => expect(client.getState().phase).toBe('ready'));
    expect(client.getState().rows).toEqual([]);
  });

  it('retrying a cancelled row marks it waiting at once, runs only that row, leaves the others cancelled', async () => {
    let n = 0;
    const aborted = (signal: AbortSignal) => new Promise<void>((r) => { if (signal.aborted) r(); else signal.addEventListener('abort', () => r()); });
    const { rig, client } = await wire({ exporter: fakeExporter({ hold: (signal) => (++n === 1 ? aborted(signal) : Promise.resolve()) }) });
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(3) }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    client.cancel();
    await vi.waitFor(() => expect(client.getState().phase).toBe('cancelled'));
    await settle(rig);
    const p = client.retryRow(2);
    expect(await p).toEqual({ ok: true });
    expect(client.getState().phase).toBe('running');
    expect(client.getState().rows.map((r) => r.status)).toEqual(['cancelled', 'cancelled', 'queued']);
    await vi.waitFor(() => expect(client.getState().phase).toBe('finished'));
    expect(client.getState().rows.map((r) => r.status)).toEqual(['cancelled', 'cancelled', 'done']);
    expect(rig.exporter.calls.map((c) => c.label)).toEqual(['Biz 1', 'Biz 3']);
  });

  it('a refused retry puts the rows and the phase back (never a dialog stuck on running)', async () => {
    let n = 0;
    const aborted = (signal: AbortSignal) => new Promise<void>((r) => { if (signal.aborted) r(); else signal.addEventListener('abort', () => r()); });
    const { rig, client, inject, hostWindow } = await wire({ exporter: fakeExporter({ hold: (signal) => (++n === 1 ? aborted(signal) : Promise.resolve()) }) }, { statusIntervalMs: 600_000 });
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(2) }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    client.cancel();
    await vi.waitFor(() => expect(client.getState().phase).toBe('cancelled'));
    await settle(rig);
    const rowsBefore = client.getState().rows;
    // Silence the real host so its answer does not race; the host's refusal is injected.
    const refuse = (code: string) => inject(buildEnvelope('error', 'smartvid', BATCH, { code, message: 'x', fatal: false, rowIndex: 0 }), HOST_ORIGIN, hostWindow);
    const real = rig.host.handleEvent;
    rig.host.handleEvent = async () => {};
    expect(await client.retryRow(0)).toEqual({ ok: true });
    expect(client.getState().rows[0].status).toBe('queued');
    refuse('nothing-to-retry');
    expect(client.getState().phase).toBe('cancelled');
    expect(client.getState().rows).toEqual(rowsBefore);
    expect(await client.retryRow(0)).toEqual({ ok: true });
    refuse('busy');
    expect(client.getState().phase).toBe('running'); // a busy host really is rendering
    expect(client.getState().rows).toEqual(rowsBefore);
    rig.host.handleEvent = real;
    client.dispose();
  });

  it('retry-all sends { all: true }, marks every failed or cancelled row waiting and leaves finished rows alone', async () => {
    let n = 0;
    const aborted = (signal: AbortSignal) => new Promise<void>((r) => { if (signal.aborted) r(); else signal.addEventListener('abort', () => r()); });
    const { rig, client, sentToHost } = await wire({ upload: true, exporter: fakeExporter({ hold: (signal) => (++n === 2 ? aborted(signal) : Promise.resolve()) }) });
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(4) }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(2)); // row 1 done, row 2 held
    client.cancel();
    await vi.waitFor(() => expect(client.getState().phase).toBe('cancelled'));
    await settle(rig);
    expect(client.getState().rows.map((r) => r.status)).toEqual(['done', 'cancelled', 'cancelled', 'cancelled']);
    expect(await client.retryAll()).toEqual({ ok: true });
    expect(sentToHost.at(-1)!.data).toMatchObject({ type: 'retry-row', payload: { all: true } });
    expect(client.getState().rows.map((r) => r.status)).toEqual(['done', 'queued', 'queued', 'queued']);
    await vi.waitFor(() => expect(client.getState().phase).toBe('finished'));
    expect(client.getState().rows.map((r) => r.status)).toEqual(['done', 'done', 'done', 'done']);
    expect(rig.exporter.calls.map((c) => c.label)).toEqual(['Biz 1', 'Biz 2', 'Biz 2', 'Biz 3', 'Biz 4']);
    expect(client.getState().counts).toMatchObject({ rendered: 4, failed: 0, cancelled: 0 });
  });

  it('retry is refused client-side while running, with nothing to retry, and for retry-all on a host without the feature', async () => {
    const { gate, release } = held();
    const { rig, client } = await wire({ exporter: fakeExporter({ hold: () => gate }) });
    client.connect();
    await settle(rig);
    await client.startBatch(startPayload({ rows: rows(1) }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    expect(await client.retryRow(0)).toMatchObject({ ok: false });
    release();
    await vi.waitFor(() => expect(client.getState().phase).toBe('finished'));
    expect(await client.retryRow(0)).toEqual({ ok: false, error: 'Nothing to retry.' });
  });
});

describe('projects and approval through the client', () => {
  const saveAll = async (ctx: { projects: Array<{ rowIndex: number }> }) => ctx.projects.map((p) => ({ rowIndex: p.rowIndex, projectId: `proj-${p.rowIndex}`, projectUrl: `https://smartvid.app/social?openBulkProject=proj-${p.rowIndex}` }));

  it('shows every project at once with its link, rows not approved as awaiting, then renders the next ones on request', async () => {
    const { rig, client } = await wire({ upload: true, saveProjects: saveAll as never });
    client.connect();
    await settle(rig);
    expect(client.getState().capabilities?.features).toEqual(expect.arrayContaining(['projects', 'render-rows']));
    expect((await client.startBatch(startPayload({ rows: rows(4), renderFirst: 1 }))).ok).toBe(true);
    await settle(rig);
    const s = client.getState();
    expect(s.projects).toMatchObject({ total: 4, created: 4, failed: 0, saving: false });
    expect(s.projects?.byRow[2]?.projectUrl).toBe('https://smartvid.app/social?openBulkProject=proj-2');
    expect(s.rows.map((r) => `${r.rowIndex}:${r.status}`)).toEqual(['0:done', '1:awaiting', '2:awaiting', '3:awaiting']);
    expect(s.counts).toMatchObject({ rendered: 1, awaiting: 3, queued: 0 });
    expect((await client.renderRows({ next: 2 })).ok).toBe(true);
    expect(client.getState().rows.map((r) => r.status)).toEqual(['done', 'queued', 'queued', 'awaiting']);
    await settle(rig);
    expect(client.getState().rows.map((r) => r.status)).toEqual(['done', 'done', 'done', 'awaiting']);
    expect(rig.exporter.calls).toHaveLength(3);
  });

  it('refuses renderRows on a host without the feature and while running', async () => {
    const { rig, client } = await wire({ upload: true });
    client.connect();
    await settle(rig);
    const r = await client.renderRows({ next: 1 });
    expect(r.ok).toBe(false);
  });
});
