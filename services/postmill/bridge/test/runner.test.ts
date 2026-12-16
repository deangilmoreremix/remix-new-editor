import { describe, expect, it, vi } from 'vitest';
import type { BridgeMessage } from '../src/protocol';
import { BATCH, POSTMILL, POSTMILL_GO, envelope, fakeExporter, makeRig, rows, startPayload, startedBatch, type Rig } from './helpers';

const rowDones = (rig: Rig) => rig.of('row-done').map((m) => m.payload);
const errors = (rig: Rig) => rig.of('error').map((m) => m.payload.code);
const hello = (rig: Rig, o = {}) => rig.send(envelope('hello', { client: 'postmill-bulk-create', protocol: 1 }, { now: rig.clock.t, ...o }));

describe('handshake', () => {
  it('answers hello with capabilities and a token bound to this batch and origin', async () => {
    const rig = await makeRig();
    await hello(rig);
    expect(rig.issued).toEqual([{ appId: 'smartvid', origin: POSTMILL, batchId: BATCH }]);
    const caps = rig.of('capabilities');
    expect(caps).toHaveLength(1);
    expect(rig.posted[0].origin).toBe(POSTMILL); // replies go to the verified origin, never '*'
    expect(caps[0].payload).toMatchObject({
      aspectRatios: ['16:9', '9:16', '1:1'], modes: { free: true, hybrid: false, full: false }, masters: [{ id: 'master-1' }], maxRows: 200,
    });
    expect(caps[0].payload.spendAuthorization).toBeUndefined();
    expect(caps[0].payload.fields.find((f) => f.target === 'businessName')?.required).toBe(true);
  });

  it('offers paid modes only with a spend authorization and a generate hook', async () => {
    const withBoth = await makeRig({ spend: true, generate: async () => ({ ok: false, error: 'x' }) });
    await hello(withBoth);
    expect(withBoth.of('capabilities')[0].payload).toMatchObject({ modes: { hybrid: true, full: true }, spendAuthorization: { approved: true, maxJobs: 10, maxSpendUsd: 5 } });
    const spendOnly = await makeRig({ spend: true });
    await hello(spendOnly);
    expect(spendOnly.of('capabilities')[0].payload.modes).toMatchObject({ hybrid: false, full: false });
  });

  it('says nothing to an origin that is not allowed, and never issues a token to it', async () => {
    const rig = await makeRig();
    await rig.send(envelope('hello', { client: 'postmill-bulk-create', protocol: 1 }, { now: rig.clock.t }), 'https://evil.example');
    expect(rig.posted).toHaveLength(0);
    expect(rig.issued).toHaveLength(0);
    expect(rig.rejected).toEqual([{ code: 'bad-origin', detail: undefined }]);
  });

  it('rate-limits hello per origin', async () => {
    const rig = await makeRig();
    for (let i = 0; i < 35; i++) await hello(rig);
    expect(rig.issued.length).toBe(30);
    expect(errors(rig)).toContain('rate-limited');
  });

  it('reports a backend failure without leaking it', async () => {
    const rig = await makeRig();
    // reach into a fresh host whose issueToken throws
    const broken = await makeRig();
    const { createRenderBridgeHost } = await import('../src/runner');
    const posted: BridgeMessage[] = [];
    const host = createRenderBridgeHost({
      verifier: { isOriginAllowed: () => true, verify: async (e) => ({ ok: true, message: e.data as BridgeMessage, claims: null, origin: e.origin }) },
      issueToken: async () => { throw new Error('secret backend detail sk-abcdefghijklmnopqrstuvwxyz'); },
      masters: [], resolveMaster: async () => null, buildProjects: () => ({ projects: [], counts: { rows: 0, ready: 0, invalid: 0, duplicates: 0 } }),
      reshapeAspect: (p) => p, createQueue: () => { throw new Error('unused'); }, exportVideo: async () => { throw new Error('unused'); },
      postTo: (_t, m) => { posted.push(m); },
    });
    await host.handleEvent({ origin: POSTMILL, data: envelope('hello', { client: 'postmill-bulk-create', protocol: 1 }, { now: broken.clock.t }), source: {} });
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ type: 'error', payload: { code: 'token-unavailable', fatal: true } });
    expect(JSON.stringify(posted[0])).not.toContain('sk-');
    expect(rig.posted).toHaveLength(0);
  });
});

describe('unauthenticated or invalid commands never reach the exporter', () => {
  it.each([
    ['no token', async (rig: Rig) => envelope('start-batch', startPayload(), { now: rig.clock.t })],
    ['a token for another batch', async (rig: Rig) => envelope('start-batch', startPayload(), { now: rig.clock.t, token: await rig.token({ batchId: 'someone_elses_batch' }) })],
    ['a render-less token', async (rig: Rig) => envelope('start-batch', startPayload(), { now: rig.clock.t, token: await rig.token({ scope: ['generate'] }) })],
    ['an api key in a cell', async (rig: Rig) => envelope('start-batch', startPayload({ rows: rows(2, { logoUrl: 'sk-abcdefghijklmnopqrstuvwxyz123456' }) }), { now: rig.clock.t, token: await rig.token() })],
    ['an http image', async (rig: Rig) => envelope('start-batch', startPayload({ rows: rows(2, { logoUrl: 'http://x.example/a.png' }) }), { now: rig.clock.t, token: await rig.token() })],
  ])('refuses %s', async (_n, make) => {
    const rig = await makeRig();
    await rig.send(await make(rig));
    await rig.host.whenIdle();
    expect(rig.exporter.calls).toHaveLength(0);
    expect(rig.host.batchIds()).toHaveLength(0);
    expect(rig.rejected).toHaveLength(1);
    expect(errors(rig)).toHaveLength(1); // allowed origin gets a refusal it can show
  });

  it('refuses from an unknown origin and replies to nobody', async () => {
    const rig = await makeRig();
    await rig.send(envelope('start-batch', startPayload(), { now: rig.clock.t, token: await rig.token() }), 'https://evil.example');
    expect(rig.exporter.calls).toHaveLength(0);
    expect(rig.posted).toHaveLength(0);
  });

  it('does not run a replayed start-batch a second time', async () => {
    const rig = await makeRig();
    const env = envelope('start-batch', startPayload(), { now: rig.clock.t, token: await rig.token() });
    await rig.send(env);
    await rig.host.whenIdle();
    const calls = rig.exporter.calls.length;
    await rig.send(env);
    await rig.host.whenIdle();
    expect(rig.exporter.calls.length).toBe(calls);
    expect(rig.rejected.map((r) => r.code)).toEqual(['replay']);
    expect(errors(rig)).toEqual([]); // replays are dropped silently
  });

  it('refuses a second start with a fresh nonce for the same batch', async () => {
    const rig = await makeRig();
    await startedBatch(rig);
    await rig.send(envelope('start-batch', startPayload(), { now: rig.clock.t, token: await rig.token() }));
    expect(errors(rig)).toEqual(['batch-exists']);
    expect(rig.exporter.calls).toHaveLength(3);
  });

  it('rejects an expired message', async () => {
    const rig = await makeRig();
    const env = envelope('start-batch', startPayload(), { now: rig.clock.t, token: await rig.token() });
    rig.clock.advance(31_000);
    await rig.send(env);
    expect(rig.exporter.calls).toHaveLength(0);
    expect(rig.rejected[0].code).toBe('expired');
  });

  it('refuses too many rows and unknown masters', async () => {
    const rig = await makeRig({ maxRows: 2 });
    await startedBatch(rig, startPayload({ rows: rows(3) }));
    expect(errors(rig)).toEqual(['too-many-rows']);
    const rig2 = await makeRig();
    await startedBatch(rig2, startPayload({ masterId: 'nope' }));
    expect(errors(rig2)).toEqual(['unknown-master']);
    expect(rig2.exporter.calls).toHaveLength(0);
  });
});

describe('sequential rendering', () => {
  it('renders rows in order, one at a time, row-major across aspects', async () => {
    const rig = await makeRig({ exporter: fakeExporter({ delayMs: 3 }) });
    await startedBatch(rig, startPayload({ rows: rows(3), aspectRatios: ['16:9', '9:16'] }));
    expect(rig.exporter.peak()).toBe(1);
    expect(rig.exporter.calls.map((c) => `${c.label}@${c.aspect}`)).toEqual([
      'Biz 1@16:9', 'Biz 1@9:16', 'Biz 2@16:9', 'Biz 2@9:16', 'Biz 3@16:9', 'Biz 3@9:16',
    ]);
    // no render started before the previous one ended
    const c = rig.exporter.calls;
    for (let i = 1; i < c.length; i++) expect(c[i].startedAt).toBeGreaterThan(c[i - 1].endedAt);
    expect(rowDones(rig).map((r) => `${r.rowIndex}:${r.aspect}:${r.status}`)).toEqual(['0:16:9:done', '0:9:16:done', '1:16:9:done', '1:9:16:done', '2:16:9:done', '2:9:16:done']);
  });

  it('reshapes each aspect from the immutable row project', async () => {
    const rig = await makeRig();
    await startedBatch(rig, startPayload({ rows: rows(1), aspectRatios: ['1:1', '9:16'] }));
    expect(rig.exporter.calls.map((c) => c.aspect)).toEqual(['1:1', '9:16']);
  });

  it('streams progress and ends with a finished state and true counts', async () => {
    const rig = await makeRig();
    await startedBatch(rig);
    const states = rig.of('progress').map((m) => m.payload.state);
    expect(states[0]).toBe('accepted');
    expect(states).toContain('running');
    expect(states.at(-1)).toBe('finished');
    const last = rig.of('progress').at(-1)!.payload;
    expect(last.counts).toMatchObject({ rows: 3, ready: 3, invalid: 0, rendered: 3, failed: 0, queued: 0 });
    const current = rig.of('progress').find((m) => m.payload.current)?.payload.current;
    expect(current).toMatchObject({ rowIndex: 0, aspect: '16:9', label: 'Biz 1' });
  });

  it('reports invalid and duplicate rows without rendering them', async () => {
    const rig = await makeRig();
    const data = [{ businessName: 'Acme', headline: 'A' }, { businessName: '', headline: 'B' }, { businessName: 'Acme', headline: 'A' }, { businessName: 'Zed', headline: 'Z' }];
    await startedBatch(rig, startPayload({ rows: data }));
    expect(rig.exporter.calls.map((c) => c.label)).toEqual(['Acme', 'Zed']);
    const done = rowDones(rig);
    expect(done.filter((r) => r.status === 'invalid').map((r) => [r.rowIndex, r.aspect])).toEqual([[1, null], [2, null]]);
    expect(done.find((r) => r.rowIndex === 1)?.issues?.[0].message).toMatch(/business name/i);
    expect(done.find((r) => r.rowIndex === 2)?.issues?.[0].message).toMatch(/duplicate/i);
    expect(rig.of('progress').at(-1)!.payload.counts).toMatchObject({ rows: 4, ready: 2, invalid: 1, duplicates: 1, rendered: 2 });
  });

  it('finishes immediately when no row is renderable', async () => {
    const rig = await makeRig();
    await startedBatch(rig, startPayload({ rows: [{ businessName: '' }] }));
    expect(rig.exporter.calls).toHaveLength(0);
    expect(rig.of('progress').map((m) => m.payload.state)).toEqual(['accepted', 'finished']);
  });

  it('a failing row fails alone; the batch carries on', async () => {
    const rig = await makeRig({ exporter: fakeExporter({ fail: (l) => (l === 'Biz 2' ? 'codec error' : null) }) });
    await startedBatch(rig);
    expect(rowDones(rig).map((r) => r.status)).toEqual(['done', 'failed', 'done']);
    expect(rowDones(rig)[1].error).toBe('codec error');
    expect(rig.of('progress').at(-1)!.payload.counts).toMatchObject({ rendered: 2, failed: 1 });
  });

  it('refuses a second batch while one is rendering', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const rig = await makeRig({ exporter: fakeExporter({ hold: () => gate }) });
    await rig.send(envelope('start-batch', startPayload({ rows: rows(1) }), { now: rig.clock.t, token: await rig.token() }));
    const other = 'batch_other_0001';
    await rig.send(envelope('start-batch', startPayload({ rows: rows(1) }), { now: rig.clock.t, batchId: other, token: await rig.token({ batchId: other }) }));
    expect(errors(rig)).toEqual(['busy']);
    release();
    await rig.host.whenIdle();
    expect(rig.exporter.calls).toHaveLength(1);
  });
});

describe('delivery', () => {
  it('uploads through the host storage and sends only the https URL', async () => {
    const rig = await makeRig({ upload: true });
    await startedBatch(rig);
    expect(rig.uploads).toHaveLength(3);
    const d = rowDones(rig);
    expect(d.map((r) => r.delivery?.kind)).toEqual(['uploaded', 'uploaded', 'uploaded']);
    expect(d[0].delivery).toMatchObject({ url: 'https://cdn.smartvid.app/v/1.mp4', mimeType: 'video/mp4', extension: 'mp4' });
    expect(JSON.stringify(rig.posted)).not.toContain('video:'); // no file bytes on the wire
    expect(rig.posted.every((p) => p.origin === POSTMILL)).toBe(true);
  });

  it('falls back to blob URLs without an uploader, and revokes them on dispose', async () => {
    const rig = await makeRig();
    await startedBatch(rig);
    const d = rowDones(rig);
    expect(d.every((r) => r.delivery?.kind === 'blob-url' && r.delivery.url.startsWith('blob:'))).toBe(true);
    rig.host.dispose();
    expect(rig.revoked).toHaveLength(3);
  });

  it('a failed upload fails that row without leaking the storage error', async () => {
    const rig = await makeRig({ upload: 'fail' });
    await startedBatch(rig, startPayload({ rows: rows(2) }));
    expect(rowDones(rig).map((r) => r.status)).toEqual(['failed', 'failed']);
    expect(rowDones(rig)[0].error).toMatch(/could not be saved/);
    expect(JSON.stringify(rig.posted)).not.toContain('sk-');
  });

  it('replaces a render error that looks like a credential instead of sending it', async () => {
    const rig = await makeRig({ exporter: fakeExporter({ fail: () => 'upstream said: Bearer abcdef123456 denied' }) });
    await startedBatch(rig, startPayload({ rows: rows(1) }));
    expect(rowDones(rig)[0]).toMatchObject({ status: 'failed', error: 'The render failed.' });
    expect(JSON.stringify(rig.posted)).not.toContain('Bearer');
  });
});

describe('cancel and retry', () => {
  it('cancel stops after the render in flight and cancels the rest', async () => {
    let n = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const rig = await makeRig({ exporter: fakeExporter({ hold: () => (++n === 2 ? gate : Promise.resolve()) }) });
    await rig.send(envelope('start-batch', startPayload({ rows: rows(4) }), { now: rig.clock.t, token: await rig.token() }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(2)); // row 1 done, row 2 is held
    await rig.send(envelope('cancel', {}, { now: rig.clock.t, token: await rig.token() }));
    release();
    await rig.host.whenIdle();
    expect(rowDones(rig).map((r) => r.status)).toEqual(['done', 'cancelled', 'cancelled', 'cancelled']);
    expect(rig.exporter.calls).toHaveLength(2);
    expect(rig.of('progress').at(-1)!.payload.state).toBe('cancelled');
  });

  it('cancel and retry from another batch or origin are refused', async () => {
    const rig = await makeRig({ exporter: fakeExporter({ fail: () => 'boom' }) });
    await startedBatch(rig, startPayload({ rows: rows(1) }));
    const other = 'batch_other_0001';
    await rig.send(envelope('cancel', {}, { now: rig.clock.t, batchId: other, token: await rig.token({ batchId: other }) }));
    await rig.send(envelope('retry-row', { rowIndex: 0 }, { now: rig.clock.t, batchId: other, token: await rig.token({ batchId: other }) }));
    expect(errors(rig)).toEqual(['unknown-batch', 'unknown-batch']);
    // the right batch id over the wrong origin fails token binding before anything else
    await rig.send(envelope('cancel', {}, { now: rig.clock.t, appId: 'go', token: await rig.token({ iss: 'go', origin: POSTMILL_GO }) }), POSTMILL_GO);
    expect(errors(rig).at(-1)).toBe('unknown-batch');
    expect(rig.exporter.calls).toHaveLength(1);
  });

  it('retry-row re-renders only that failed row, keeps the finished videos, and is sequential', async () => {
    let failBiz2 = true;
    const rig = await makeRig({ exporter: fakeExporter({ fail: (l) => (l === 'Biz 2' && failBiz2 ? 'flaky' : null) }) });
    await startedBatch(rig);
    expect(rowDones(rig).map((r) => r.status)).toEqual(['done', 'failed', 'done']);
    failBiz2 = false;
    await rig.send(envelope('retry-row', { rowIndex: 1 }, { now: rig.clock.t, token: await rig.token() }));
    await rig.host.whenIdle();
    expect(rig.exporter.calls.map((c) => c.label)).toEqual(['Biz 1', 'Biz 2', 'Biz 3', 'Biz 2']);
    expect(rowDones(rig).map((r) => `${r.rowIndex}:${r.status}`)).toEqual(['0:done', '1:failed', '2:done', '1:done']);
    expect(rig.of('progress').at(-1)!.payload).toMatchObject({ state: 'finished', counts: { rendered: 3, failed: 0 } });
    expect(rig.exporter.peak()).toBe(1);
  });

  it('retry-row on a finished, invalid or unknown row says there is nothing to retry; a busy batch says busy', async () => {
    const rig = await makeRig();
    await startedBatch(rig);
    await rig.send(envelope('retry-row', { rowIndex: 0 }, { now: rig.clock.t, token: await rig.token() }));
    await rig.send(envelope('retry-row', { rowIndex: 99 }, { now: rig.clock.t, token: await rig.token() }));
    expect(errors(rig)).toEqual(['nothing-to-retry', 'nothing-to-retry']);

    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const busy = await makeRig({ exporter: fakeExporter({ hold: () => gate }) });
    await busy.send(envelope('start-batch', startPayload({ rows: rows(1) }), { now: busy.clock.t, token: await busy.token() }));
    await busy.send(envelope('retry-row', { rowIndex: 0 }, { now: busy.clock.t, token: await busy.token() }));
    expect(errors(busy)).toEqual(['busy']);
    release();
    await busy.host.whenIdle();
  });

  it('can retry a cancelled row after the batch was cancelled', async () => {
    let n = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const rig = await makeRig({ exporter: fakeExporter({ hold: () => (++n === 1 ? gate : Promise.resolve()) }) });
    await rig.send(envelope('start-batch', startPayload({ rows: rows(2) }), { now: rig.clock.t, token: await rig.token() }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    await rig.send(envelope('cancel', {}, { now: rig.clock.t, token: await rig.token() }));
    release();
    await rig.host.whenIdle();
    expect(rowDones(rig).map((r) => r.status)).toEqual(['cancelled', 'cancelled']);
    await rig.send(envelope('retry-row', { rowIndex: 0 }, { now: rig.clock.t, token: await rig.token() }));
    await rig.host.whenIdle();
    expect(rowDones(rig).at(-1)).toMatchObject({ rowIndex: 0, status: 'done' });
  });
});

describe('paid modes (Hybrid / Full)', () => {
  const paid = (mode: 'hybrid' | 'full') => startPayload({ mode, rows: rows(2) });

  it('free mode never calls the generation hook', async () => {
    let called = 0;
    const rig = await makeRig({ spend: true, generate: async (c) => { called++; return { ok: true, rows: c.rows, fieldMap: c.fieldMap }; } });
    await startedBatch(rig, startPayload(), { scope: ['render', 'generate'] });
    expect(called).toBe(0);
    expect(rig.exporter.calls).toHaveLength(3);
  });

  it.each(['hybrid', 'full'] as const)('%s is refused without a spend authorization, and nothing renders', async (mode) => {
    let called = 0;
    const rig = await makeRig({ spend: false, generate: async (c) => { called++; return { ok: true, rows: c.rows, fieldMap: c.fieldMap }; } });
    await startedBatch(rig, paid(mode));
    expect(errors(rig)).toEqual(['spend-not-authorized']);
    expect(called).toBe(0);
    expect(rig.exporter.calls).toHaveLength(0);
  });

  it('is refused when the token has a spend claim but not the generate scope', async () => {
    const rig = await makeRig({ spend: true, generate: async (c) => ({ ok: true, rows: c.rows, fieldMap: c.fieldMap }) });
    await startedBatch(rig, paid('hybrid'), { scope: ['render'], spend: { approved: true, maxJobs: 5, maxSpendUsd: 5 } });
    expect(errors(rig)).toEqual(['spend-not-authorized']);
  });

  it('is refused when the host has no generation hook', async () => {
    const rig = await makeRig({ spend: true });
    await startedBatch(rig, paid('full'), { scope: ['render', 'generate'], spend: { approved: true, maxJobs: 5, maxSpendUsd: 5 } });
    expect(errors(rig)).toEqual(['generation-unavailable']);
    expect(rig.exporter.calls).toHaveLength(0);
  });

  it('with scope, spend claim and a hook: the hook sees the verified authorization, and its rows are rendered', async () => {
    const seen: unknown[] = [];
    const rig = await makeRig({
      spend: true,
      generate: async (c) => { seen.push({ mode: c.mode, spend: c.spend }); return { ok: true, rows: c.rows.map((r) => ({ ...r, headline: 'Generated' })), fieldMap: c.fieldMap }; },
    });
    await startedBatch(rig, paid('hybrid'), { scope: ['render', 'generate'], spend: { approved: true, maxJobs: 5, maxSpendUsd: 7 } });
    expect(seen).toEqual([{ mode: 'hybrid', spend: { approved: true, maxJobs: 5, maxSpendUsd: 7 } }]);
    expect(rig.exporter.calls).toHaveLength(2);
  });

  it('a hook failure stops the batch before any render', async () => {
    const rig = await makeRig({ spend: true, generate: async () => ({ ok: false, error: 'over the approved limit' }) });
    await startedBatch(rig, paid('full'), { scope: ['render', 'generate'], spend: { approved: true, maxJobs: 1, maxSpendUsd: 1 } });
    expect(errors(rig)).toEqual(['generation-failed']);
    expect(rig.exporter.calls).toHaveLength(0);
  });

  it('the spend authorization cannot come from the message itself', async () => {
    const rig = await makeRig({ spend: false, generate: async (c) => ({ ok: true, rows: c.rows, fieldMap: c.fieldMap }) });
    const env = envelope('start-batch', { ...paid('hybrid'), spend: { approved: true, maxJobs: 99, maxSpendUsd: 99 } } as never, { now: rig.clock.t, token: await rig.token() });
    await rig.send(env);
    expect(rig.exporter.calls).toHaveLength(0);
    expect(rig.host.batchIds()).toEqual([]);
  });
});
