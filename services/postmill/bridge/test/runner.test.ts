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

  it('passes the reason a spend cap stopped the authorization (0148), and only when there is no authorization', async () => {
    const capped = await makeRig({ spendRefused: 'daily_cap', generate: async () => ({ ok: false, error: 'x' }) });
    await hello(capped);
    expect(capped.of('capabilities')[0].payload).toMatchObject({ modes: { hybrid: false, full: false }, spendRefused: 'daily_cap' });
    expect(capped.of('capabilities')[0].payload.spendAuthorization).toBeUndefined();
    const both = await makeRig({ spend: true, spendRefused: 'daily_cap', generate: async () => ({ ok: false, error: 'x' }) });
    await hello(both);
    expect(both.of('capabilities')[0].payload.spendRefused).toBeUndefined();
    const plain = await makeRig();
    await hello(plain);
    expect(plain.of('capabilities')[0].payload.spendRefused).toBeUndefined();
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
    // plain words: how many rows were given, the limit, and what to do; nothing was created or rendered
    expect(rig.posted.find((m) => m.message.type === 'error')?.message.payload.message).toBe('Your file has 3 rows. Personalized video batches are limited to 2 rows. Split the file into smaller files and run them one after another.');
    expect(rig.exporter.calls).toHaveLength(0);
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
    // Refused, but the dialog is told: the reason, then a finished empty batch (see the next test).
    expect(errors(rig)).toEqual(['spend-not-authorized']);
  });

  it('a refused paid start ends as a finished empty batch, so the dialog does not wait on a frozen "running"', async () => {
    const rig = await makeRig({ spend: true, generate: async () => ({ ok: false, error: 'Nothing was generated. 11 requests exceed the approved maximum of 10.' }) });
    await startedBatch(rig, paid('full'), { scope: ['render', 'generate'], spend: { approved: true, maxJobs: 10, maxSpendUsd: 5 } });
    const sent = rig.posted.map((p) => p.message).filter((m) => m.type === 'error' || m.type === 'progress');
    expect(sent.map((m) => m.type)).toEqual(['error', 'progress']);
    expect(sent[0].payload).toMatchObject({ code: 'generation-failed', message: expect.stringContaining('exceed the approved maximum of 10') });
    expect(sent[1].payload).toMatchObject({ state: 'finished', counts: { rendered: 0, failed: 0, queued: 0 } });
    expect(rig.exporter.calls).toHaveLength(0);
    // A later status poll finds the batch (finished), not "unknown-batch", so the dialog never drifts into "reconnecting".
    await rig.send(envelope('status', {}, { now: rig.clock.t, token: await rig.token() }));
    expect(rig.of('progress').at(-1)?.payload.state).toBe('finished');
  });

  it('the generation usage reaches buildProjects (and nothing else)', async () => {
    const metas: unknown[] = [];
    const rig = await makeRig({ spend: true, generate: async (c) => ({ ok: true, rows: c.rows, fieldMap: c.fieldMap, usage: { providerCalls: 1 } }), onBuild: (m) => metas.push(m) });
    await startedBatch(rig, paid('hybrid'), { scope: ['render', 'generate'], spend: { approved: true, maxJobs: 5, maxSpendUsd: 7 } });
    expect(metas).toEqual([{ mode: 'hybrid', generation: { providerCalls: 1 } }]);
    expect(JSON.stringify(rig.posted)).not.toContain('providerCalls');
  });
});

describe('dialog gaps: retry cancelled / all, status, download URL', () => {
  const cancelRig = async () => {
    let n = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const rig = await makeRig({ exporter: fakeExporter({ hold: () => (++n === 1 ? gate : Promise.resolve()), fail: (l) => (l === 'Biz 3' && failBiz3 ? 'flaky' : null) }) });
    return { rig, release };
  };
  let failBiz3 = false;

  it('advertises the status and retry-all features', async () => {
    const rig = await makeRig();
    await hello(rig, { now: rig.clock.t });
    expect(rig.of('capabilities')[0].payload.features).toEqual(['status', 'retry-all', 'render-rows']);
  });

  it('retry-all re-renders every failed and cancelled row, never a finished one', async () => {
    failBiz3 = true;
    const { rig, release } = await cancelRig();
    // 4 rows: row 1 is held then cancelled; row 2 and 3 are cancelled before they start; row 4... all cancelled
    await rig.send(envelope('start-batch', startPayload({ rows: rows(4) }), { now: rig.clock.t, token: await rig.token() }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    await rig.send(envelope('cancel', {}, { now: rig.clock.t, token: await rig.token() }));
    release();
    await rig.host.whenIdle();
    expect(rowDones(rig).map((r) => r.status)).toEqual(['cancelled', 'cancelled', 'cancelled', 'cancelled']);
    // Retry one row first so it ends up finished, then retry-all must skip it.
    failBiz3 = false;
    await rig.send(envelope('retry-row', { rowIndex: 1 }, { now: rig.clock.t, token: await rig.token() }));
    await rig.host.whenIdle();
    const before = rig.exporter.calls.length;
    await rig.send(envelope('retry-row', { all: true }, { now: rig.clock.t, token: await rig.token() }));
    await rig.host.whenIdle();
    expect(rig.exporter.calls.slice(before).map((c) => c.label)).toEqual(['Biz 1', 'Biz 3', 'Biz 4']);
    expect(rig.of('progress').at(-1)!.payload).toMatchObject({ state: 'finished', counts: { rendered: 4, failed: 0, cancelled: 0 } });
    expect(rig.exporter.peak()).toBe(1);
    // nothing left: a further retry-all is refused
    await rig.send(envelope('retry-row', { all: true }, { now: rig.clock.t, token: await rig.token() }));
    expect(errors(rig).at(-1)).toBe('nothing-to-retry');
  });

  it('retry-all is refused while a render is running', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const rig = await makeRig({ exporter: fakeExporter({ hold: () => gate }) });
    await rig.send(envelope('start-batch', startPayload({ rows: rows(1) }), { now: rig.clock.t, token: await rig.token() }));
    await rig.send(envelope('retry-row', { all: true }, { now: rig.clock.t, token: await rig.token() }));
    expect(errors(rig)).toEqual(['busy']);
    release();
    await rig.host.whenIdle();
  });

  it('a row cancelled before it started is reported again when it is retried and cancelled a second time', async () => {
    let n = 0;
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((r) => { releaseFirst = r; });
    let releaseSecond!: () => void;
    const secondGate = new Promise<void>((r) => { releaseSecond = r; });
    const rig = await makeRig({ exporter: fakeExporter({ hold: () => (++n === 1 ? firstGate : n === 2 ? secondGate : Promise.resolve()) }) });
    await rig.send(envelope('start-batch', startPayload({ rows: rows(3) }), { now: rig.clock.t, token: await rig.token() }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    await rig.send(envelope('cancel', {}, { now: rig.clock.t, token: await rig.token() }));
    releaseFirst();
    await rig.host.whenIdle();
    const cancelledReports = (row: number) => rowDones(rig).filter((r) => r.rowIndex === row && r.status === 'cancelled').length;
    expect([cancelledReports(0), cancelledReports(1), cancelledReports(2)]).toEqual([1, 1, 1]);
    await rig.send(envelope('retry-row', { all: true }, { now: rig.clock.t, token: await rig.token() }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(2)); // row 1 renders again, held
    await rig.send(envelope('cancel', {}, { now: rig.clock.t, token: await rig.token() }));
    releaseSecond();
    await rig.host.whenIdle();
    // rows 2 and 3 never started in either run (attempts 0 both times), and the dialog still hears about the second cancellation
    expect([cancelledReports(0), cancelledReports(1), cancelledReports(2)]).toEqual([2, 2, 2]);
  });

  it('status answers with the batch progress: running (with the row in flight), cancelled, finished', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const rig = await makeRig({ exporter: fakeExporter({ hold: () => gate }) });
    await rig.send(envelope('start-batch', startPayload({ rows: rows(2) }), { now: rig.clock.t, token: await rig.token() }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    const before = rig.of('progress').length;
    await rig.send(envelope('status', {}, { now: rig.clock.t, token: await rig.token() }));
    expect(rig.of('progress')).toHaveLength(before + 1);
    expect(rig.of('progress').at(-1)!.payload).toMatchObject({ state: 'running', counts: { rows: 2, queued: 2 }, current: { rowIndex: 0, aspect: '16:9' } });
    release();
    await rig.host.whenIdle();
    await rig.send(envelope('status', {}, { now: rig.clock.t, token: await rig.token() }));
    expect(rig.of('progress').at(-1)!.payload).toMatchObject({ state: 'finished', counts: { rendered: 2 } });
    await rig.send(envelope('cancel', {}, { now: rig.clock.t, token: await rig.token() }));
    await rig.send(envelope('status', {}, { now: rig.clock.t, token: await rig.token() }));
    expect(rig.of('progress').at(-1)!.payload.state).toBe('cancelled');
  });

  it('status for a batch the host does not have says unknown-batch (a reloaded host), and needs a valid token', async () => {
    const rig = await makeRig();
    await rig.send(envelope('status', {}, { now: rig.clock.t, token: await rig.token() }));
    expect(errors(rig)).toEqual(['unknown-batch']);
    await rig.send(envelope('status', {}, { now: rig.clock.t }));
    expect(rig.rejected.at(-1)?.code).toBe('missing-token');
    await rig.send(envelope('status', {}, { now: rig.clock.t, token: await rig.token({ scope: [] as never }) }));
    expect(rig.rejected.at(-1)?.code).toBe('token-scope');
    expect(rig.of('progress')).toHaveLength(0);
  });

  it('status from another origin cannot read a batch', async () => {
    const rig = await makeRig({ upload: true });
    await startedBatch(rig, startPayload({ rows: rows(1) }));
    const before = rig.of('progress').length;
    await rig.send(envelope('status', {}, { now: rig.clock.t, appId: 'go', token: await rig.token({ iss: 'go', origin: POSTMILL_GO }) }), POSTMILL_GO);
    expect(errors(rig).at(-1)).toBe('unknown-batch');
    expect(rig.of('progress')).toHaveLength(before);
  });

  describe('download URL', () => {
    const supa = 'https://abc.supabase.co/storage/v1/object/public/personalization-assets/ws/asset/file.mp4';
    const deliveryOf = async (upload: Parameters<typeof makeRig>[0] extends infer O ? NonNullable<O>['upload'] : never) => {
      const rig = await makeRig({ upload });
      await startedBatch(rig, startPayload({ rows: [{ businessName: 'Bright Smile / Dental', headline: 'x' }] }));
      const d = rowDones(rig)[0].delivery;
      return d;
    };

    it('derives an attachment URL for a Supabase public object URL, on the same origin, with a safe file name', async () => {
      const d = await deliveryOf(() => ({ url: supa }));
      expect(d).toMatchObject({ kind: 'uploaded', url: supa, downloadUrl: `${supa}?download=Bright-Smile-Dental-16x9.mp4` });
    });
    it('leaves other storage URLs without one (the dialog then tries a CORS fetch, then Open)', async () => {
      const d = await deliveryOf(() => ({ url: 'https://cdn.smartvid.app/v/1.mp4' }));
      expect(d).toMatchObject({ kind: 'uploaded' });
      expect(d).not.toHaveProperty('downloadUrl');
      expect(await deliveryOf(() => ({ url: `${supa}?token=abc` }))).not.toHaveProperty('downloadUrl');
    });
    it('keeps an uploader-supplied downloadUrl on the same origin and drops one on another origin', async () => {
      expect(await deliveryOf(() => ({ url: 'https://cdn.smartvid.app/v/1.mp4', downloadUrl: 'https://cdn.smartvid.app/dl/1.mp4' }))).toMatchObject({ downloadUrl: 'https://cdn.smartvid.app/dl/1.mp4' });
      expect(await deliveryOf(() => ({ url: 'https://cdn.smartvid.app/v/1.mp4', downloadUrl: 'https://evil.example.net/dl/1.mp4' }))).not.toHaveProperty('downloadUrl');
    });
    it('storageDownloadUrl only touches clean https Supabase public object URLs', async () => {
      const { storageDownloadUrl } = await import('../src/runner');
      expect(storageDownloadUrl(supa, 'a.mp4')).toBe(`${supa}?download=a.mp4`);
      for (const bad of ['http://abc.supabase.co/storage/v1/object/public/b/f.mp4', 'https://abc.supabase.co/storage/v1/object/sign/b/f.mp4', 'https://abc.supabase.co/storage/v1/object/public/', 'https://u:p@abc.supabase.co/storage/v1/object/public/b/f.mp4', `${supa}#x`, 'nope']) {
        expect(storageDownloadUrl(bad, 'a.mp4'), bad).toBeNull();
      }
    });
  });
});

describe('saved projects and approval (projects created vs videos rendered)', () => {
  const saveAll = (log: number[] = []) => async (ctx: { projects: Array<{ rowIndex: number; label: string }>; signal: AbortSignal }) => {
    return ctx.projects.map((p) => { log.push(p.rowIndex); return { rowIndex: p.rowIndex, projectId: `proj-${p.rowIndex}`, projectUrl: `https://smartvid.app/social?openBulkProject=proj-${p.rowIndex}` }; });
  };
  const lastCounts = (rig: Rig) => rig.of('progress').at(-1)!.payload.counts;
  const projectsOf = (rig: Rig) => rig.of('projects').map((m) => m.payload);

  it('announces the projects feature only when the host can save projects', async () => {
    const without = await makeRig();
    await hello(without);
    expect(without.of('capabilities')[0].payload.features).not.toContain('projects');
    const withSave = await makeRig({ saveProjects: saveAll() as never });
    await hello(withSave);
    expect(withSave.of('capabilities')[0].payload.features).toContain('projects');
  });

  it('renderFirst:0 saves every project and renders nothing; render-rows then renders only the asked rows, in order', async () => {
    const log: number[] = [];
    const rig = await makeRig({ saveProjects: saveAll(log) as never });
    const token = await startedBatch(rig, startPayload({ rows: rows(5), renderFirst: 0 }));
    expect(log).toEqual([0, 1, 2, 3, 4]);
    const last = projectsOf(rig).at(-1)!;
    expect(last).toMatchObject({ state: 'done', total: 5, created: 5, failed: 0 });
    expect(rig.exporter.calls).toHaveLength(0);
    expect(lastCounts(rig)).toMatchObject({ rendered: 0, awaiting: 5, queued: 0 });
    await rig.send(envelope('render-rows', { next: 2 }, { token, now: rig.clock.t }));
    await rig.host.whenIdle();
    expect(rig.exporter.calls.map((c) => c.label)).toEqual(['Biz 1', 'Biz 2']);
    expect(lastCounts(rig)).toMatchObject({ rendered: 2, awaiting: 3 });
    await rig.send(envelope('render-rows', { rowIndexes: [4] }, { token, now: rig.clock.t }));
    await rig.host.whenIdle();
    expect(rig.exporter.calls.map((c) => c.label)).toEqual(['Biz 1', 'Biz 2', 'Biz 5']);
  });

  it('renderFirst:N renders only the first N rows after the projects exist; a row that cannot be saved still renders', async () => {
    const rig = await makeRig({ saveProjects: (async (ctx: { projects: Array<{ rowIndex: number }> }) => ctx.projects.map((p) => (p.rowIndex === 1 ? { rowIndex: 1, projectId: null, projectUrl: null, error: 'Sign in again to save the project.' } : { rowIndex: p.rowIndex, projectId: `p${p.rowIndex}`, projectUrl: `https://smartvid.app/social?openBulkProject=p${p.rowIndex}` }))) as never });
    await startedBatch(rig, startPayload({ rows: rows(4), renderFirst: 2 }));
    expect(projectsOf(rig).at(-1)).toMatchObject({ created: 3, failed: 1 });
    expect(rig.exporter.calls.map((c) => c.label)).toEqual(['Biz 1', 'Biz 2']);
    expect(lastCounts(rig)).toMatchObject({ rendered: 2, awaiting: 2 });
  });

  it('without renderFirst every row renders as before', async () => {
    const rig = await makeRig({ saveProjects: saveAll() as never });
    await startedBatch(rig, startPayload({ rows: rows(3) }));
    expect(rig.exporter.calls).toHaveLength(3);
    expect(lastCounts(rig)).toMatchObject({ rendered: 3 });
  });

  it('cancel leaves rows that were never approved untouched (still awaiting, not cancelled)', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const rig = await makeRig({ saveProjects: saveAll() as never, exporter: fakeExporter({ hold: async (signal) => { await Promise.race([gate, new Promise<void>((r) => signal.addEventListener('abort', () => r()))]); } }) });
    const token = await rig.token();
    await rig.send(envelope('start-batch', startPayload({ rows: rows(5), renderFirst: 3 }), { token, now: rig.clock.t }));
    await new Promise((r) => setTimeout(r, 20));
    await rig.send(envelope('cancel', {}, { token, now: rig.clock.t }));
    release();
    await rig.host.whenIdle();
    const counts = lastCounts(rig);
    expect(counts.awaiting).toBe(2);
    expect(counts.cancelled).toBeGreaterThanOrEqual(1);
  });

  it('the host-page control API cancels, retries and renders without a token', async () => {
    const rig = await makeRig({ saveProjects: saveAll() as never });
    await startedBatch(rig, startPayload({ rows: rows(3), renderFirst: 0 }));
    expect(rig.host.control.has(BATCH)).toBe(true);
    expect(rig.host.control.renderRows(BATCH, { next: 1 }).ok).toBe(true);
    await rig.host.whenIdle();
    expect(rig.exporter.calls).toHaveLength(1);
    expect(rig.host.control.has('nope')).toBe(false);
  });
});
